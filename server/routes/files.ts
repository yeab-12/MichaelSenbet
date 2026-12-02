import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { getStorage } from 'firebase-admin/storage';
import { repo } from '../db/repository.ts';
import { addAuditLog } from '../helpers.ts';
import { getRequestUser, requireAuth } from '../middleware.ts';
import {
  rateLimiter,
  signFileDownloadUrl,
  UPLOAD_ALLOWLIST,
  verifyFileSignature,
  verifyMagicBytes,
} from '../security.ts';
import { StoredFileMeta } from '../types.ts';
import { fileUploadSchema, validateBody } from '../validation.ts';

const FIRESTORE_BLOB_MAX_BYTES = 700 * 1024; // Keep safely below Firestore's 1MB doc limit after base64 overhead

function ensureDirSafe(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

async function persistBinaryBlob(
  fileId: string,
  storedFileName: string,
  mimeType: string,
  buffer: Buffer,
  uploadsDir: string
): Promise<{ stored: boolean; backend: 'disk' | 'firestore' | 'storage'; error?: string }> {
  const isVercel = process.env.VERCEL === '1';
  const dirOk = ensureDirSafe(uploadsDir);
  if (dirOk) {
    try {
      fs.writeFileSync(path.join(uploadsDir, storedFileName), buffer);
    } catch {
      // ignore local /tmp write failure if persistent backend handles it
    }
  }

  // On Vercel or whenever Firestore is active, persist binaries durably so files survive across cold starts
  const db = repo.getFirestore();
  if (repo.isFirestoreActive() && db) {
    if (buffer.length <= FIRESTORE_BLOB_MAX_BYTES) {
      await db.collection('fileBlobs').doc(fileId).set({
        id: fileId,
        mimeType,
        size: buffer.length,
        dataBase64: buffer.toString('base64'),
        updatedAt: new Date().toISOString(),
      });
      return { stored: true, backend: 'firestore' };
    }

    const adminApp = repo.getAdminApp();
    if (adminApp) {
      try {
        const bucket = getStorage(adminApp).bucket(repo.getStorageBucketName());
        await bucket.file(`uploads/${storedFileName}`).save(buffer, {
          contentType: mimeType,
          resumable: false,
        });
        return { stored: true, backend: 'storage' };
      } catch (err) {
        if (isVercel) {
          return {
            stored: false,
            backend: 'storage',
            error: err instanceof Error ? err.message : 'Firebase Storage upload failed',
          };
        }
      }
    }
  }

  if (isVercel) {
    return {
      stored: false,
      backend: 'disk',
      error:
        'Persistent file storage is unavailable on serverless for files over 700KB without Firebase Storage enabled.',
    };
  }

  if (!dirOk) {
    return { stored: false, backend: 'disk', error: 'Upload directory is not writable.' };
  }
  return { stored: true, backend: 'disk' };
}

async function loadBinaryBlob(
  meta: StoredFileMeta,
  uploadsDir: string
): Promise<Buffer | null> {
  const diskPath = path.join(uploadsDir, meta.storedFileName);
  if (fs.existsSync(diskPath)) {
    return fs.readFileSync(diskPath);
  }

  const db = repo.getFirestore();
  if (repo.isFirestoreActive() && db) {
    try {
      const snap = await db.collection('fileBlobs').doc(meta.id).get();
      if (snap.exists) {
        const b64 = String(snap.data()?.dataBase64 || '');
        if (b64) {
          const buf = Buffer.from(b64, 'base64');
          if (ensureDirSafe(uploadsDir)) {
            try {
              fs.writeFileSync(diskPath, buf);
            } catch {
              // cache best-effort
            }
          }
          return buf;
        }
      }
    } catch {
      // fall through to Storage probe
    }

    const adminApp = repo.getAdminApp();
    if (adminApp) {
      try {
        const bucket = getStorage(adminApp).bucket(repo.getStorageBucketName());
        const [downloaded] = await bucket.file(`uploads/${meta.storedFileName}`).download();
        if (ensureDirSafe(uploadsDir)) {
          try {
            fs.writeFileSync(diskPath, downloaded);
          } catch {
            // cache best-effort
          }
        }
        return downloaded;
      } catch {
        // missing in bucket
      }
    }
  }

  return null;
}

async function deleteBinaryBlob(meta: StoredFileMeta, uploadsDir: string): Promise<void> {
  const diskPath = path.join(uploadsDir, meta.storedFileName);
  try {
    if (fs.existsSync(diskPath)) {
      fs.unlinkSync(diskPath);
    }
  } catch {
    // ignore read-only error
  }

  const db = repo.getFirestore();
  if (repo.isFirestoreActive() && db) {
    await db
      .collection('fileBlobs')
      .doc(meta.id)
      .delete()
      .catch(() => {});
    const adminApp = repo.getAdminApp();
    if (adminApp) {
      await getStorage(adminApp)
        .bucket(repo.getStorageBucketName())
        .file(`uploads/${meta.storedFileName}`)
        .delete({ ignoreNotFound: true })
        .catch(() => {});
    }
  }
}

export function createFilesRouter(uploadsDir: string): express.Router {
  const router = express.Router();
  ensureDirSafe(uploadsDir);
  const uploadLimit = rateLimiter.middleware('files-upload', 20, 15 * 60 * 1000, (req) => (req as any).user?.id || '');

  router.post('/upload', requireAuth, uploadLimit, validateBody(fileUploadSchema), async (req, res) => {
    const reqUser = (req as any).user;
    const { fileName, mimeType, dataBase64, visibility, courseId } = (req as any).validatedBody;

    const normalizedMime = String(mimeType).toLowerCase().trim();
    const rule = UPLOAD_ALLOWLIST[normalizedMime];
    if (!rule) {
      return res.status(400).json({
        success: false,
        code: 'DISALLOWED_FILE_TYPE',
        message: 'Allowed upload formats: PDF, PNG/JPG/WEBP/GIF images, MP3/M4A audio, or MP4 video.',
      });
    }

    // Students may only upload profile photos (images); course/audio uploads require staff/admin
    const isStaff = ['COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN', 'TEACHER'].includes(reqUser.role);
    if (!isStaff && rule.category !== 'IMAGE') {
      return res.status(403).json({
        success: false,
        message: 'Only teachers and administrators may upload course documents or audio files.',
      });
    }

    const ext = path.extname(String(fileName)).toLowerCase();
    const finalExt = rule.allowedExtensions.includes(ext) ? ext : rule.allowedExtensions[0];

    const cleanBase64 = String(dataBase64).includes(',')
      ? String(dataBase64).split(',')[1]
      : String(dataBase64);
    const buffer = Buffer.from(cleanBase64, 'base64');

    if (buffer.length === 0) {
      return res.status(400).json({ success: false, message: 'Uploaded file is empty.' });
    }
    if (buffer.length > rule.maxBytes) {
      return res.status(413).json({
        success: false,
        code: 'FILE_TOO_LARGE',
        message: `File exceeds ${Math.round(rule.maxBytes / (1024 * 1024))}MB limit for ${rule.category.toLowerCase()} uploads.`,
      });
    }

    if (!verifyMagicBytes(normalizedMime, buffer)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_FILE_SIGNATURE',
        message: 'File signature does not match the declared file type.',
      });
    }

    const fileId = `file-${crypto.randomUUID()}`;
    const storedFileName = `${crypto.randomUUID()}${finalExt}`;

    const persistResult = await persistBinaryBlob(fileId, storedFileName, normalizedMime, buffer, uploadsDir);
    if (!persistResult.stored) {
      return res.status(503).json({
        success: false,
        code: 'PERSISTENT_STORAGE_LIMIT',
        message:
          'This file cannot be persisted in serverless mode. Please upload a file under 700KB, use an external HTTPS media URL, or enable Firebase Storage.',
      });
    }

    const meta: StoredFileMeta = {
      id: fileId,
      originalName: path.basename(String(fileName)).slice(0, 180),
      storedFileName,
      mimeType: normalizedMime,
      size: buffer.length,
      visibility: visibility || (isStaff ? 'AUTHENTICATED' : 'PUBLIC'),
      courseId,
      uploadedBy: reqUser.id,
      createdAt: new Date().toISOString(),
    };

    repo.data.files.push(meta);
    addAuditLog(
      reqUser.id,
      reqUser.name,
      'FILE_UPLOADED',
      `Uploaded ${rule.category} file (${meta.size} bytes via ${persistResult.backend})`,
      meta.id
    );
    repo.save();

    const signed = signFileDownloadUrl(meta.id, 3600);
    res.status(201).json({
      success: true,
      file: {
        id: meta.id,
        originalName: meta.originalName,
        mimeType: meta.mimeType,
        size: meta.size,
        url: `/api/v1/files/${meta.id}`,
        signedUrl: signed.url,
      },
    });
  });

  // Issue a short-lived signed download URL after verifying authorization
  router.get('/:id/signed-url', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const meta = repo.data.files.find((f) => f.id === req.params.id);
    if (!meta) return res.status(404).json({ success: false, message: 'File not found' });

    const isStaff = ['COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN', 'TEACHER'].includes(reqUser.role);
    if (meta.visibility === 'ADMIN' && reqUser.role !== 'SYSTEM_ADMIN') {
      return res.status(403).json({ success: false, message: 'Permission denied' });
    }
    if (meta.visibility === 'COURSE' && meta.courseId && !isStaff) {
      const enrolled = repo.data.enrollments.some(
        (e) => e.studentId === reqUser.id && e.courseId === meta.courseId && (e.status === 'ENROLLED' || e.status === 'COMPLETED')
      );
      if (!enrolled) {
        return res.status(403).json({ success: false, message: 'Enroll in the course to download this material' });
      }
    }

    const signed = signFileDownloadUrl(meta.id, 900);
    res.json({ success: true, ...signed });
  });

  // Serve file with authorization + expiring signed URL support + HTTP Range requests for audio/video streaming
  router.get('/:id', async (req, res) => {
    const meta = repo.data.files.find((f) => f.id === req.params.id);
    if (!meta) return res.status(404).json({ success: false, message: 'File not found' });

    const exp = String(req.query.exp || '');
    const sig = String(req.query.sig || '');
    const hasValidSig = Boolean(exp && sig && verifyFileSignature(meta.id, exp, sig));

    if (meta.visibility !== 'PUBLIC' && !hasValidSig) {
      const caller = getRequestUser(req);
      if (!caller || caller.role === 'PUBLIC') {
        return res.status(401).json({ success: false, message: 'Authentication or valid signed URL required' });
      }
      const isStaff = ['COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN', 'TEACHER'].includes(caller.role);
      if (meta.visibility === 'ADMIN' && caller.role !== 'SYSTEM_ADMIN') {
        return res.status(403).json({ success: false, message: 'Permission denied' });
      }
      if (meta.visibility === 'COURSE' && meta.courseId && !isStaff) {
        const enrolled = repo.data.enrollments.some(
          (e) => e.studentId === caller.id && e.courseId === meta.courseId && (e.status === 'ENROLLED' || e.status === 'COMPLETED')
        );
        if (!enrolled) {
          return res.status(403).json({ success: false, message: 'Course enrollment required' });
        }
      }
    }

    const diskPath = path.join(uploadsDir, meta.storedFileName);
    const hasDisk = fs.existsSync(diskPath);
    const buffer = hasDisk ? null : await loadBinaryBlob(meta, uploadsDir);
    if (!hasDisk && !buffer) {
      return res.status(404).json({ success: false, message: 'File binary missing from storage' });
    }

    const total = hasDisk ? fs.statSync(diskPath).size : buffer!.length;
    const rangeHeader = req.headers.range;

    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=300');
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(meta.originalName)}"`);
    }

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
      if (!match) {
        return res.status(416).set('Content-Range', `bytes */${total}`).end();
      }
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
      if (start > end || start >= total) {
        return res.status(416).set('Content-Range', `bytes */${total}`).end();
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      if (hasDisk) {
        fs.createReadStream(diskPath, { start, end }).pipe(res);
      } else {
        res.send(buffer!.subarray(start, end + 1));
      }
      return;
    }

    res.setHeader('Content-Length', String(total));
    if (hasDisk) {
      fs.createReadStream(diskPath).pipe(res);
    } else {
      res.send(buffer);
    }
  });

  router.delete('/:id', requireAuth, async (req, res) => {
    const reqUser = (req as any).user;
    const isStaff = ['COURSE_ADMIN', 'MEZMUR_ADMIN', 'SYSTEM_ADMIN', 'TEACHER'].includes(reqUser.role);
    const idx = repo.data.files.findIndex((f) => f.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'File not found' });

    const meta = repo.data.files[idx];
    if (!isStaff && meta.uploadedBy !== reqUser.id) {
      return res.status(403).json({ success: false, message: 'Permission denied' });
    }

    repo.data.files.splice(idx, 1);
    await deleteBinaryBlob(meta, uploadsDir);
    addAuditLog(reqUser.id, reqUser.name, 'FILE_DELETED', `Deleted file ${meta.originalName}`, meta.id);
    repo.save();
    res.json({ success: true, message: 'File deleted successfully' });
  });

  return router;
}
