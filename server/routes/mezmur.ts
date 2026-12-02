import express from 'express';
import { repo } from '../db/repository.ts';
import { addAuditLog, createNotification, evaluateStudentAchievements, recordStudentActivity } from '../helpers.ts';
import { getRequestUser, requireAuth, requireMezmurAdmin } from '../middleware.ts';
import { isSafeUrl } from '../security.ts';
import { Mezmur, MezmurCategory, Playlist } from '../types.ts';

function parseMezmurVersesServer(lyricsGeEz?: string): string[] {
  const normalized = (lyricsGeEz || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const blocks = normalized
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (blocks.length >= 2) return blocks;
  return normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

export function createMezmurRouter(): express.Router {
  const router = express.Router();

  router.get('/mezmurs', (req, res) => {
    const caller = getRequestUser(req);
    const canSeeUnpublished = ['MEZMUR_ADMIN', 'SYSTEM_ADMIN'].includes(caller.role);
    const result = canSeeUnpublished ? repo.data.mezmurs : repo.data.mezmurs.filter((m) => m.isPublished);
    res.json({ success: true, mezmurs: result });
  });

  router.post('/mezmurs', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const b = req.body || {};
    if (b.audioUrl && !isSafeUrl(String(b.audioUrl))) {
      return res.status(400).json({ success: false, message: 'Invalid audioUrl' });
    }
    if (b.coverImage && !isSafeUrl(String(b.coverImage))) {
      return res.status(400).json({ success: false, message: 'Invalid coverImage' });
    }
    const primaryLyrics = b.lyricsGeEz || b.lyricsAm || b.lyricsOm || b.lyricsEn || '';
    const newMezmur: Mezmur = {
      id: `mez-${Date.now()}`,
      title: b.title || b.titleAm || 'Untitled Mezmur',
      titleAm: b.titleAm || 'አዲስ መዝሙር',
      titleOm: b.titleOm || b.title || 'Faarfannaa Haaraa',
      artistChoir: b.artistChoir || 'St. Michael Choir',
      artistChoirAm: b.artistChoirAm || 'የሰንበት ት/ቤት መዘምራን',
      category: b.category || repo.data.mezmurCategories[0]?.nameAm || 'የበዓላት መዝሙራት (Feast Hymns)',
      language: b.language || 'AMHARIC',
      audioUrl: b.audioUrl || 'https://cdn.freesound.org/previews/612/612085_5674468-lq.mp3',
      audioFileId: b.audioFileId,
      audioFileName: b.audioFileName,
      duration: b.duration || '04:00',
      coverImage: b.coverImage || '/src/assets/images/mezmur_choir_worship_1794468953316.jpg',
      lyricsGeEz: primaryLyrics,
      lyricsAm: b.lyricsAm || primaryLyrics,
      lyricsOm: b.lyricsOm || '',
      lyricsEn: b.lyricsEn || '',
      copyrightSource: b.copyrightSource || 'Debre Mihret St. Michael Choir Archive',
      rehearsalNote: b.rehearsalNote || '',
      isPublished: b.isPublished !== undefined ? Boolean(b.isPublished) : true,
      plays: 1,
    };
    repo.data.mezmurs.unshift(newMezmur);
    addAuditLog(reqUser.id, reqUser.name, 'MEZMUR_ADDED', `Added Mezmur: ${newMezmur.titleAm}`, newMezmur.id);
    repo.save();
    res.status(201).json({ success: true, mezmur: newMezmur });
  });

  router.patch('/mezmurs/:id/publish', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const mez = repo.data.mezmurs.find((m) => m.id === req.params.id);
    if (!mez) return res.status(404).json({ success: false, message: 'Mezmur not found' });
    mez.isPublished = !mez.isPublished;
    addAuditLog(
      reqUser.id,
      reqUser.name,
      mez.isPublished ? 'MEZMUR_PUBLISHED' : 'MEZMUR_UNPUBLISHED',
      `${mez.isPublished ? 'Published' : 'Unpublished'} Mezmur: ${mez.titleAm}`,
      mez.id
    );
    repo.save();
    res.json({ success: true, mezmur: mez });
  });

  router.patch('/mezmurs/:id', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const mez = repo.data.mezmurs.find((m) => m.id === req.params.id);
    if (!mez) return res.status(404).json({ success: false, message: 'Mezmur not found' });
    const b = req.body || {};
    if (b.audioUrl !== undefined && b.audioUrl !== '' && !isSafeUrl(String(b.audioUrl))) {
      return res.status(400).json({ success: false, message: 'Invalid audioUrl' });
    }
    if (b.coverImage !== undefined && b.coverImage !== '' && !isSafeUrl(String(b.coverImage))) {
      return res.status(400).json({ success: false, message: 'Invalid coverImage' });
    }
    [
      'title',
      'titleAm',
      'titleOm',
      'artistChoirAm',
      'artistChoir',
      'category',
      'language',
      'lyricsGeEz',
      'lyricsAm',
      'lyricsOm',
      'lyricsEn',
      'copyrightSource',
      'rehearsalNote',
      'audioUrl',
      'audioFileId',
      'audioFileName',
      'duration',
    ].forEach((f) => {
      if (b[f] !== undefined) (mez as any)[f] = b[f];
    });
    if (b.isPublished !== undefined) mez.isPublished = Boolean(b.isPublished);
    addAuditLog(reqUser.id, reqUser.name, 'MEZMUR_UPDATED', `Updated Mezmur: ${mez.titleAm}`, mez.id);
    repo.save();
    res.json({ success: true, mezmur: mez });
  });

  router.post('/mezmurs/:id/play', (req, res) => {
    const mez = repo.data.mezmurs.find((m) => m.id === req.params.id);
    if (!mez) return res.status(404).json({ success: false, message: 'Mezmur not found' });
    mez.plays += 1;
    repo.save();
    res.json({ success: true, plays: mez.plays });
  });

  router.get('/mezmurs/memorization/my', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    res.json({
      success: true,
      records: repo.data.mezmurMemorizations.filter((r) => r.userId === reqUser.id),
    });
  });

  router.put('/mezmurs/:id/memorization', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const mez = repo.data.mezmurs.find((m) => m.id === req.params.id);
    if (!mez) return res.status(404).json({ success: false, message: 'Mezmur not found' });

    const verses = parseMezmurVersesServer(mez.lyricsGeEz || mez.lyricsAm);
    const totalVerses = verses.length;
    const { toggleVerseIndex, memorizedVerseIndices, songMemorized } = req.body || {};

    let existing = repo.data.mezmurMemorizations.find(
      (r) => r.userId === reqUser.id && r.mezmurId === mez.id
    );
    if (!existing) {
      existing = {
        userId: reqUser.id,
        mezmurId: mez.id,
        memorizedVerseIndices: [],
        songMemorized: false,
        updatedAt: new Date().toISOString(),
      };
      repo.data.mezmurMemorizations.push(existing);
    }

    const prevSongMemorized = existing.songMemorized;
    if (typeof songMemorized === 'boolean') {
      if (songMemorized) {
        existing.memorizedVerseIndices = Array.from({ length: totalVerses }, (_, idx) => idx);
        existing.songMemorized = true;
      } else {
        existing.memorizedVerseIndices = [];
        existing.songMemorized = false;
      }
    } else if (typeof toggleVerseIndex === 'number') {
      if (!Number.isInteger(toggleVerseIndex) || toggleVerseIndex < 0 || toggleVerseIndex >= totalVerses) {
        return res.status(400).json({ success: false, message: 'Invalid verse index' });
      }
      const nextSet = new Set(existing.memorizedVerseIndices);
      if (nextSet.has(toggleVerseIndex)) nextSet.delete(toggleVerseIndex);
      else nextSet.add(toggleVerseIndex);
      existing.memorizedVerseIndices = Array.from(nextSet).sort((a, b) => a - b);
      existing.songMemorized = totalVerses > 0 ? existing.memorizedVerseIndices.length === totalVerses : existing.songMemorized;
    } else if (Array.isArray(memorizedVerseIndices)) {
      const clean = Array.from(
        new Set(memorizedVerseIndices.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n < totalVerses))
      ).sort((a, b) => a - b);
      existing.memorizedVerseIndices = clean;
      existing.songMemorized = totalVerses > 0 ? clean.length === totalVerses : false;
    }

    existing.updatedAt = new Date().toISOString();
    if (!prevSongMemorized && existing.songMemorized) {
      addAuditLog(reqUser.id, reqUser.name, 'MEZMUR_MEMORIZED', `Memorized full Mezmur: ${mez.titleAm}`, mez.id);
    }
    recordStudentActivity(reqUser.id);
    const newlyUnlocked = evaluateStudentAchievements(reqUser.id, reqUser.name);
    repo.save();
    res.json({ success: true, record: existing, newlyUnlocked });
  });

  router.delete('/mezmurs/:id', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const index = repo.data.mezmurs.findIndex((m) => m.id === req.params.id);
    if (index === -1) return res.status(404).json({ success: false, message: 'Mezmur not found' });
    const deleted = repo.data.mezmurs.splice(index, 1)[0];
    addAuditLog(reqUser.id, reqUser.name, 'MEZMUR_DELETED', `Deleted Mezmur: ${deleted.titleAm}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Mezmur deleted successfully' });
  });

  router.get('/mezmurs/admin/stats', requireMezmurAdmin, (req, res) => {
    const stats = repo.data.mezmurs.map((m) => {
      const recs = repo.data.mezmurMemorizations.filter((r) => r.mezmurId === m.id);
      return {
        mezmurId: m.id,
        title: m.title,
        titleAm: m.titleAm,
        plays: m.plays,
        learnersCount: recs.length,
        fullyMemorizedCount: recs.filter((r) => r.songMemorized).length,
      };
    });
    res.json({ success: true, stats });
  });

  // Categories CRUD
  router.get('/mezmur-categories', (req, res) => {
    res.json({ success: true, categories: repo.data.mezmurCategories });
  });

  router.post('/mezmur-categories', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const { name, nameAm, nameOm, description } = req.body || {};
    if (!nameAm && !name) return res.status(400).json({ success: false, message: 'Category name required' });
    const newCat: MezmurCategory = {
      id: `cat-${Date.now()}`,
      name: name || nameAm,
      nameAm: nameAm || name,
      nameOm: nameOm || name || nameAm,
      description: description || '',
    };
    repo.data.mezmurCategories.push(newCat);
    addAuditLog(reqUser.id, reqUser.name, 'CATEGORY_CREATED', `Created category: ${newCat.nameAm}`, newCat.id);
    repo.save();
    res.status(201).json({ success: true, category: newCat });
  });

  router.patch('/mezmur-categories/:id', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const cat = repo.data.mezmurCategories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ success: false, message: 'Category not found' });
    const { name, nameAm, nameOm, description } = req.body || {};
    if (name !== undefined) cat.name = name;
    if (nameAm !== undefined) cat.nameAm = nameAm;
    if (nameOm !== undefined) cat.nameOm = nameOm;
    if (description !== undefined) cat.description = description;
    addAuditLog(reqUser.id, reqUser.name, 'CATEGORY_UPDATED', `Updated category: ${cat.nameAm}`, cat.id);
    repo.save();
    res.json({ success: true, category: cat });
  });

  router.delete('/mezmur-categories/:id', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const idx = repo.data.mezmurCategories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Category not found' });
    const deleted = repo.data.mezmurCategories.splice(idx, 1)[0];
    addAuditLog(reqUser.id, reqUser.name, 'CATEGORY_DELETED', `Deleted category: ${deleted.nameAm}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Category deleted' });
  });

  // Playlists CRUD
  router.get('/playlists', (req, res) => {
    const caller = getRequestUser(req);
    const visible = repo.data.playlists.filter(
      (p) => p.isPublic || p.ownerId === caller.id || ['MEZMUR_ADMIN', 'SYSTEM_ADMIN'].includes(caller.role)
    );
    res.json({ success: true, playlists: visible });
  });

  router.post('/playlists', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const { name, nameAm, nameOm, description, isPublic, mezmurIds } = req.body || {};
    if (!nameAm && !name) return res.status(400).json({ success: false, message: 'Playlist name required' });
    const isStaff = ['MEZMUR_ADMIN', 'SYSTEM_ADMIN'].includes(reqUser.role);
    const newPl: Playlist = {
      id: `pl-${Date.now()}`,
      name: name || nameAm,
      nameAm: nameAm || name,
      nameOm: nameOm || name || nameAm,
      description: description || '',
      ownerId: reqUser.id,
      isPublic: isStaff ? Boolean(isPublic ?? true) : false,
      mezmurIds: Array.isArray(mezmurIds) ? mezmurIds : [],
    };
    repo.data.playlists.push(newPl);
    addAuditLog(reqUser.id, reqUser.name, 'PLAYLIST_CREATED', `Created playlist: ${newPl.nameAm}`, newPl.id);
    repo.save();
    res.status(201).json({ success: true, playlist: newPl });
  });

  router.patch('/playlists/:id', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const pl = repo.data.playlists.find((p) => p.id === req.params.id);
    if (!pl) return res.status(404).json({ success: false, message: 'Playlist not found' });
    const isStaff = ['MEZMUR_ADMIN', 'SYSTEM_ADMIN'].includes(reqUser.role);
    if (pl.ownerId !== reqUser.id && !isStaff) {
      return res.status(403).json({ success: false, message: 'Permission denied' });
    }
    const { name, nameAm, nameOm, description, isPublic, mezmurIds } = req.body || {};
    if (name !== undefined) pl.name = name;
    if (nameAm !== undefined) pl.nameAm = nameAm;
    if (nameOm !== undefined) pl.nameOm = nameOm;
    if (description !== undefined) pl.description = description;
    if (isPublic !== undefined && isStaff) pl.isPublic = Boolean(isPublic);
    if (Array.isArray(mezmurIds)) pl.mezmurIds = mezmurIds;
    repo.save();
    res.json({ success: true, playlist: pl });
  });

  router.delete('/playlists/:id', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const idx = repo.data.playlists.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Playlist not found' });
    const pl = repo.data.playlists[idx];
    const isStaff = ['MEZMUR_ADMIN', 'SYSTEM_ADMIN'].includes(reqUser.role);
    if (pl.ownerId !== reqUser.id && !isStaff) {
      return res.status(403).json({ success: false, message: 'Permission denied' });
    }
    repo.data.playlists.splice(idx, 1);
    addAuditLog(reqUser.id, reqUser.name, 'PLAYLIST_DELETED', `Deleted playlist: ${pl.nameAm}`, pl.id);
    repo.save();
    res.json({ success: true, message: 'Playlist deleted' });
  });

  // Weekly Rehearsal Schedules CRUD
  router.get('/rehearsals', (req, res) => {
    res.json({ success: true, rehearsals: repo.data.rehearsalSchedules });
  });

  router.post('/rehearsals', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const b = req.body || {};
    if (!b.title && !b.titleAm) return res.status(400).json({ success: false, message: 'Rehearsal title required' });
    const reh = {
      id: `reh-${Date.now()}`,
      title: String(b.title || b.titleAm),
      titleAm: String(b.titleAm || b.title),
      titleOm: String(b.titleOm || b.title || b.titleAm),
      dayOfWeek: String(b.dayOfWeek || 'Saturday'),
      startTime: String(b.startTime || '14:00'),
      endTime: String(b.endTime || '16:00'),
      location: String(b.location || 'Main Sanctuary Choir Hall'),
      choirGroup: String(b.choirGroup || 'All Choir Members'),
      featuredMezmurIds: Array.isArray(b.featuredMezmurIds) ? b.featuredMezmurIds : [],
      notes: b.notes ? String(b.notes) : '',
      createdAt: new Date().toISOString(),
    };
    repo.data.rehearsalSchedules.push(reh);
    addAuditLog(reqUser.id, reqUser.name, 'REHEARSAL_CREATED', `Scheduled rehearsal: ${reh.title}`, reh.id);
    repo.save();
    res.status(201).json({ success: true, rehearsal: reh });
  });

  router.patch('/rehearsals/:id', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const reh = repo.data.rehearsalSchedules.find((r) => r.id === req.params.id);
    if (!reh) return res.status(404).json({ success: false, message: 'Rehearsal not found' });
    const b = req.body || {};
    ['title', 'titleAm', 'titleOm', 'dayOfWeek', 'startTime', 'endTime', 'location', 'choirGroup', 'notes'].forEach((f) => {
      if (b[f] !== undefined) (reh as any)[f] = String(b[f]);
    });
    if (Array.isArray(b.featuredMezmurIds)) reh.featuredMezmurIds = b.featuredMezmurIds;
    addAuditLog(reqUser.id, reqUser.name, 'REHEARSAL_UPDATED', `Updated rehearsal: ${reh.title}`, reh.id);
    repo.save();
    res.json({ success: true, rehearsal: reh });
  });

  router.delete('/rehearsals/:id', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const idx = repo.data.rehearsalSchedules.findIndex((r) => r.id === req.params.id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Rehearsal not found' });
    const deleted = repo.data.rehearsalSchedules.splice(idx, 1)[0];
    addAuditLog(reqUser.id, reqUser.name, 'REHEARSAL_DELETED', `Deleted rehearsal: ${deleted.title}`, deleted.id);
    repo.save();
    res.json({ success: true, message: 'Rehearsal deleted' });
  });

  // Student Mezmur Lyrics Submissions & "Promote to Library" Queue
  router.get('/mezmur-submissions', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const isAdmin = ['MEZMUR_ADMIN', 'SYSTEM_ADMIN'].includes(reqUser.role);
    const items = isAdmin
      ? repo.data.mezmurSubmissions
      : repo.data.mezmurSubmissions.filter((s) => s.studentId === reqUser.id);
    res.json({ success: true, submissions: items });
  });

  router.post('/mezmur-submissions', requireAuth, (req, res) => {
    const reqUser = (req as any).user;
    const b = req.body || {};
    if ((!b.title && !b.titleAm) || !b.lyrics || String(b.lyrics).trim().length < 10) {
      return res.status(400).json({ success: false, message: 'Title and lyrics are required' });
    }
    const sub = {
      id: `sub-mez-${Date.now()}`,
      studentId: reqUser.id,
      studentName: reqUser.name,
      title: String(b.title || b.titleAm),
      titleAm: String(b.titleAm || b.title),
      titleOm: b.titleOm ? String(b.titleOm) : '',
      language: b.language || 'AMHARIC',
      category: String(b.category || 'Youth Praise'),
      lyrics: String(b.lyrics).trim().slice(0, 8000),
      sourceNote: b.sourceNote ? String(b.sourceNote).slice(0, 300) : '',
      status: 'PENDING' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    repo.data.mezmurSubmissions.unshift(sub);
    addAuditLog(reqUser.id, reqUser.name, 'MEZMUR_LYRICS_SUBMITTED', `Submitted lyrics "${sub.titleAm}" for review`, sub.id);
    repo.save();
    res.status(201).json({ success: true, submission: sub });
  });

  router.post('/mezmur-submissions/:id/promote', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const sub = repo.data.mezmurSubmissions.find((s) => s.id === req.params.id);
    if (!sub) return res.status(404).json({ success: false, message: 'Submission not found' });

    const mezId = `mez-${Date.now()}`;
    const newMez: Mezmur = {
      id: mezId,
      title: sub.title,
      titleAm: sub.titleAm,
      titleOm: sub.titleOm || sub.title,
      artistChoir: sub.studentName,
      artistChoirAm: sub.studentName,
      category: sub.category,
      language: sub.language,
      audioUrl: req.body?.audioUrl || 'https://cdn.freesound.org/previews/612/612085_5674468-lq.mp3',
      duration: '04:00',
      coverImage: '/src/assets/images/mezmur_choir_worship_1794468953316.jpg',
      lyricsGeEz: sub.lyrics,
      lyricsAm: sub.language === 'AMHARIC' || sub.language === 'GEEZ' ? sub.lyrics : undefined,
      lyricsOm: sub.language === 'OROMO' ? sub.lyrics : undefined,
      copyrightSource: sub.sourceNote || `Submitted by ${sub.studentName}`,
      isPublished: true,
      plays: 0,
    };

    repo.data.mezmurs.unshift(newMez);
    sub.status = 'PROMOTED';
    sub.promotedMezmurId = mezId;
    sub.reviewNote = String(req.body?.reviewNote || 'Promoted to Official Mezmur Library');
    sub.updatedAt = new Date().toISOString();

    createNotification(sub.studentId, {
      type: 'MEZMUR',
      titleAm: `ያቀረቡት መዝሙር ጸድቋል፡ ${sub.titleAm}`,
      titleEn: `Your Mezmur Submission Was Published: ${sub.title}`,
      titleOm: `Faarfannaan Dhiheessite Maxxanfameera: ${sub.title}`,
      bodyAm: 'በመዝሙር ቤተ-መጻሕፍቱ ውስጥ ታትሟል።',
      bodyEn: 'Your submitted lyrics have been promoted to the Mezmur library.',
      bodyOm: 'Walaloon ergite gara kuusaa faarfannaatti dabalamera.',
      linkTab: 'mezmurs',
    });

    addAuditLog(reqUser.id, reqUser.name, 'MEZMUR_PROMOTED', `Promoted student submission ${sub.id} -> ${mezId}`, mezId);
    repo.save();
    res.json({ success: true, mezmur: newMez, submission: sub });
  });

  router.patch('/mezmur-submissions/:id/reject', requireMezmurAdmin, (req, res) => {
    const reqUser = (req as any).user;
    const sub = repo.data.mezmurSubmissions.find((s) => s.id === req.params.id);
    if (!sub) return res.status(404).json({ success: false, message: 'Submission not found' });
    sub.status = 'REJECTED';
    sub.reviewNote = String(req.body?.reviewNote || 'Needs liturgical review');
    sub.updatedAt = new Date().toISOString();
    addAuditLog(reqUser.id, reqUser.name, 'MEZMUR_SUBMISSION_REJECTED', `Rejected submission ${sub.id}`, sub.id);
    repo.save();
    res.json({ success: true, submission: sub });
  });

  return router;
}
