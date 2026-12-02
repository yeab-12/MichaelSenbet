import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

async function migrate() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const inputPathArg = args.find((a) => !a.startsWith('--'));

  const legacyPath = path.resolve(ROOT, '.data/lms-store.json');
  const runtimePath = path.resolve(ROOT, '.data/runtime-store.json');
  const defaultSnapshotPath = fs.existsSync(runtimePath) ? runtimePath : legacyPath;
  const sourcePath = inputPathArg ? path.resolve(ROOT, inputPathArg) : defaultSnapshotPath;

  if (!fs.existsSync(sourcePath)) {
    console.error(`Source JSON file not found: ${sourcePath}`);
    console.log('Usage: npx tsx scripts/migrate-to-firestore.ts [path/to/backup.json] [--dry-run]');
    process.exit(1);
  }

  const fbConfig = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'firebase-applet-config.json'), 'utf-8'));
  const targetProjectId = process.env.FIREBASE_PROJECT_ID?.trim() || fbConfig.projectId;
  const targetDatabaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || fbConfig.firestoreDatabaseId;
  const raw = JSON.parse(fs.readFileSync(sourcePath, 'utf-8'));
  const snapshot = raw.data || raw;

  if (!Array.isArray(snapshot.users) || !Array.isArray(snapshot.courses)) {
    console.error('Invalid snapshot format: expected "users" and "courses" arrays.');
    process.exit(1);
  }

  const arrayCollections = [
    'users',
    'academicYears',
    'academicTerms',
    'courses',
    'modules',
    'lessons',
    'enrollments',
    'lessonNotes',
    'assessments',
    'examAttempts',
    'attendanceSessions',
    'attendanceExcuses',
    'mezmurs',
    'mezmurCategories',
    'playlists',
    'rehearsalSchedules',
    'mezmurSubmissions',
    'announcements',
    'events',
    'dailyVerses',
    'contactMessages',
    'auditLogs',
    'files',
    'notifications',
    'dataRequests',
    'achievementRules',
    'studentAchievements',
    'certificateTemplates',
    'issuedCertificates',
    'aiConversations',
  ];

  let plannedDocs = 0;
  for (const colName of arrayCollections) {
    const items = snapshot[colName];
    if (Array.isArray(items)) plannedDocs += items.length;
  }
  if (Array.isArray(snapshot.mezmurMemorizations)) {
    plannedDocs += snapshot.mezmurMemorizations.length;
  }

  if (dryRun) {
    console.log(
      `[DRY RUN] Validated ${sourcePath}: ${plannedDocs} collection docs ready for project "${targetProjectId}" db "${targetDatabaseId}". No Firestore writes performed.`
    );
    return;
  }

  const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const parsedSa = saJson ? JSON.parse(saJson) : null;
  const app = initializeApp({
    credential: parsedSa ? cert(parsedSa) : applicationDefault(),
    projectId: parsedSa?.project_id || targetProjectId,
  });

  const db =
    targetDatabaseId && targetDatabaseId !== '(default)'
      ? getFirestore(app, targetDatabaseId)
      : getFirestore(app);
  db.settings({ ignoreUndefinedProperties: true });

  let totalDocs = 0;
  for (const colName of arrayCollections) {
    const items = snapshot[colName];
    if (!Array.isArray(items) || items.length === 0) continue;
    for (let i = 0; i < items.length; i += 400) {
      const batch = db.batch();
      items.slice(i, i + 400).forEach((item: { id?: string }, idx: number) => {
        const docId = item.id || `${colName}-${i + idx}`;
        batch.set(db.collection(colName).doc(docId), item, { merge: true });
        totalDocs++;
      });
      await batch.commit();
    }
    console.log(`Migrated ${items.length} docs -> ${colName}`);
  }

  if (Array.isArray(snapshot.mezmurMemorizations) && snapshot.mezmurMemorizations.length > 0) {
    const memos = snapshot.mezmurMemorizations;
    for (let i = 0; i < memos.length; i += 400) {
      const batch = db.batch();
      memos.slice(i, i + 400).forEach((rec: { userId: string; mezmurId: string }) => {
        batch.set(db.collection('mezmurMemorizations').doc(`${rec.userId}_${rec.mezmurId}`), rec, { merge: true });
        totalDocs++;
      });
      await batch.commit();
    }
  }

  await db.collection('config').doc('singleton').set(
    {
      siteContent: snapshot.siteContent || {},
      schoolSettings: snapshot.schoolSettings || {},
      rolePermissions: snapshot.rolePermissions || {},
      aiConfig: snapshot.aiConfig || {},
      aiUsage: snapshot.aiUsage || {},
      learningStreaks: snapshot.learningStreaks || {},
      examDrafts: snapshot.examDrafts || [],
    },
    { merge: true }
  );

  await db.collection('systemMeta').doc('seedState').set({
    migratedAt: new Date().toISOString(),
    totalDocsMigrated: totalDocs,
  });

  console.log(
    `Successfully migrated ${totalDocs} documents to project "${targetProjectId}" Firestore database "${targetDatabaseId}".`
  );
}

migrate().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
