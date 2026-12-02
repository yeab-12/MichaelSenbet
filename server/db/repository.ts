import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, cert, getApps, applicationDefault, App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { isProductionEnv, parseServiceAccountJson } from '../env.ts';
import { classifyFirebaseAuthError } from '../firebaseErrors.ts';
import { createInitialSeedData } from '../seed.ts';
import {
  AuditLog,
  NotificationItem,
  StoreData,
  Enrollment,
  ExamAttempt,
  IssuedCertificate,
  Assessment,
  Course,
  UserRecord,
  AiUsageLog,
} from '../types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = [
  process.cwd(),
  path.resolve(__dirname, '../..'),
  path.resolve(__dirname, '..'),
].find((dir) => fs.existsSync(path.join(dir, 'firebase-applet-config.json'))) || path.resolve(__dirname, '../..');
const FIREBASE_CONFIG_PATH = path.resolve(ROOT_DIR, 'firebase-applet-config.json');

interface FirebaseConfigFile {
  projectId: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
}

export type StorageBackendMode = 'firestore' | 'runtime-fallback-dev';

export interface AuthAdminHealthInfo {
  status: 'ok' | 'error' | 'uninitialized';
  code?: string;
  httpStatus?: number;
  reason?: string;
  projectMismatch?: boolean;
}

export interface DbHealthInfo {
  mode: StorageBackendMode;
  firestoreProjectId: string;
  firestoreDatabaseId: string;
  reason?: string;
  lastSyncedAt?: string;
  lastError?: string | null;
  authAdmin?: AuthAdminHealthInfo;
}

function readFirebaseConfig(): FirebaseConfigFile {
  let base: FirebaseConfigFile = {
    projectId: 'alemgena-saint-michael',
    firestoreDatabaseId: '(default)',
    storageBucket: 'alemgena-saint-michael.firebasestorage.app',
  };
  try {
    const raw = fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<FirebaseConfigFile>;
    base = {
      projectId: parsed.projectId || base.projectId,
      firestoreDatabaseId: parsed.firestoreDatabaseId || base.firestoreDatabaseId,
      storageBucket: parsed.storageBucket || base.storageBucket,
    };
  } catch {
    // use defaults below
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID?.trim() || base.projectId,
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID?.trim() || base.firestoreDatabaseId,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET?.trim() || base.storageBucket,
  };
}

function createAdminFirestore(): {
  app: App | null;
  db: Firestore | null;
  config: FirebaseConfigFile;
  initError?: string;
  projectMismatch?: boolean;
} {
  const config = readFirebaseConfig();
  try {
    const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    const envProjectId = process.env.FIREBASE_PROJECT_ID?.trim();
    const effectiveStorageBucket = config.storageBucket || `${envProjectId || config.projectId}.firebasestorage.app`;

    let adminApp: App;
    let projectMismatch = false;
    const existing = getApps().find((a) => a.name === 'stmichael-server');
    if (existing) {
      adminApp = existing;
    } else if (saJson) {
      const parsedSa = parseServiceAccountJson(saJson);
      if (!parsedSa.ok || !parsedSa.value) {
        return {
          app: null,
          db: null,
          config,
          initError: parsedSa.error || 'Invalid FIREBASE_SERVICE_ACCOUNT_JSON',
        };
      }
      const targetProjectId = envProjectId || config.projectId || parsedSa.value.project_id;
      if (parsedSa.value.project_id !== targetProjectId) {
        projectMismatch = true;
        console.error(
          `[LMS Repository] Project mismatch: FIREBASE_SERVICE_ACCOUNT_JSON belongs to "${parsedSa.value.project_id}", but target projectId is "${targetProjectId}".`
        );
      }
      adminApp = initializeApp(
        {
          credential: cert(parsedSa.value),
          projectId: targetProjectId,
          storageBucket: effectiveStorageBucket,
        },
        'stmichael-server'
      );
    } else {
      adminApp = initializeApp(
        {
          credential: applicationDefault(),
          projectId: envProjectId || config.projectId,
          storageBucket: effectiveStorageBucket,
        },
        'stmichael-server'
      );
    }
    const db =
      config.firestoreDatabaseId && config.firestoreDatabaseId !== '(default)'
        ? getFirestore(adminApp, config.firestoreDatabaseId)
        : getFirestore(adminApp);
    db.settings({ ignoreUndefinedProperties: true });
    return { app: adminApp, db, config, projectMismatch };
  } catch (err) {
    return {
      app: null,
      db: null,
      config,
      initError: err instanceof Error ? err.message : String(err),
    };
  }
}

export class LmsRepository {
  public data: StoreData;
  private adminApp: App | null = null;
  private firestore: Firestore | null = null;
  private config: FirebaseConfigFile;
  private projectMismatch = false;
  private authAdmin: AuthAdminHealthInfo = { status: 'uninitialized' };
  private mode: StorageBackendMode = 'runtime-fallback-dev';
  private reason = 'Firestore probe pending';
  private lastSyncedAt: string | undefined;
  private lastError: string | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private pendingWriteCount = 0;
  private syncedDocIds: Record<string, Set<string>> = {};
  private initialized = false;
  private initPromise: Promise<DbHealthInfo> | null = null;
  private localSyncVersion = '';
  private lastVersionCheckAt = 0;

  constructor() {
    this.data = createInitialSeedData();
    const { app, db, config, initError, projectMismatch } = createAdminFirestore();
    this.adminApp = app;
    this.firestore = db;
    this.config = config;
    this.projectMismatch = Boolean(projectMismatch);
    this.authAdmin = app ? { status: 'uninitialized', projectMismatch: this.projectMismatch } : { status: 'uninitialized' };
    if (initError) {
      this.reason = initError;
    }
  }

  private readonly fallbackStorePath = path.resolve(ROOT_DIR, '.data', 'runtime-store.json');

  private canUseLocalFallbackFile(): boolean {
    if (isProductionEnv()) return false;
    return !process.env.VITEST && process.env.NODE_ENV !== 'test';
  }

  private loadLocalFallbackStore(): StoreData | null {
    if (!this.canUseLocalFallbackFile()) return null;
    try {
      if (!fs.existsSync(this.fallbackStorePath)) return null;
      const raw = fs.readFileSync(this.fallbackStorePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      if (!Array.isArray(parsed.users) || !Array.isArray(parsed.courses)) return null;
      const defaults = createInitialSeedData();
      return {
        ...defaults,
        ...parsed,
        siteContent: { ...defaults.siteContent, ...(parsed.siteContent || {}) },
        schoolSettings: { ...defaults.schoolSettings, ...(parsed.schoolSettings || {}) },
        rolePermissions: { ...defaults.rolePermissions, ...(parsed.rolePermissions || {}) },
        aiConfig: { ...defaults.aiConfig, ...(parsed.aiConfig || {}) },
      };
    } catch {
      return null;
    }
  }

  private saveLocalFallbackStore(): void {
    if (!this.canUseLocalFallbackFile()) return;
    try {
      const dir = path.dirname(this.fallbackStorePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.fallbackStorePath}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(this.data), 'utf-8');
      fs.renameSync(tmp, this.fallbackStorePath);
      this.lastError = null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      console.warn('[LMS Repository] Local fallback save failed:', msg);
    }
  }

  private async probeFirebaseAuthAdmin(): Promise<void> {
    if (!this.adminApp) {
      this.authAdmin = { status: 'uninitialized', projectMismatch: this.projectMismatch };
      return;
    }
    try {
      await getAuth(this.adminApp).getUser('__stmichael_auth_probe__');
      this.authAdmin = { status: 'ok', projectMismatch: this.projectMismatch };
    } catch (err) {
      const classified = classifyFirebaseAuthError(err);
      if (classified.category === 'NOT_FOUND') {
        this.authAdmin = { status: 'ok', projectMismatch: this.projectMismatch };
        return;
      }
      this.authAdmin = {
        status: 'error',
        code: classified.rawCode || classified.apiCode,
        httpStatus: classified.upstreamHttpStatus,
        reason: classified.safeDiagnostic,
        projectMismatch: this.projectMismatch,
      };
      const logFn =
        classified.category === 'AUTH_NOT_CONFIGURED' || classified.category === 'AUTH_PROVIDER_DISABLED'
          ? console.warn
          : console.error;
      logFn(
        `[LMS Repository] Firebase Auth Admin check failed (project=${this.config.projectId}, category=${classified.category}, code=${classified.rawCode || 'none'}, httpStatus=${classified.upstreamHttpStatus ?? 'n/a'}): ${classified.safeDiagnostic}`
      );
    }
  }

  async refreshAuthAdminHealth(): Promise<AuthAdminHealthInfo> {
    if (this.isFirestoreActive() && this.adminApp && this.authAdmin.status !== 'ok') {
      await this.probeFirebaseAuthAdmin();
    }
    return this.authAdmin;
  }

  async init(): Promise<DbHealthInfo> {
    const prod = isProductionEnv();

    if (!this.firestore && !this.adminApp) {
      const retry = createAdminFirestore();
      this.adminApp = retry.app;
      this.firestore = retry.db;
      this.config = retry.config;
      this.projectMismatch = Boolean(retry.projectMismatch);
      if (retry.initError) this.reason = retry.initError;
    }

    if (!this.firestore) {
      if (prod) {
        const msg = `FATAL: Authoritative Cloud Firestore Admin SDK could not initialize in production (${this.reason}). JSON runtime fallback is disabled in production.`;
        this.lastError = msg;
        throw new Error(msg);
      }
      this.mode = 'runtime-fallback-dev';
      const restored = this.loadLocalFallbackStore();
      if (restored) {
        this.data = restored;
      } else {
        this.saveLocalFallbackStore();
      }
      this.initialized = true;
      return this.getHealth();
    }

    try {
      const testSnap = await this.firestore.collection('systemMeta').doc('seedState').get();
      this.mode = 'firestore';
      this.reason = 'Connected via Firebase Admin SDK';
      this.lastError = null;

      if (!testSnap.exists) {
        await this.persistAllToFirestore(this.data);
        await this.firestore
          .collection('systemMeta')
          .doc('seedState')
          .set({ seededAt: new Date().toISOString(), version: 2 });
      } else {
        const loaded = await this.loadAllFromFirestore();
        if (loaded) {
          this.data = loaded;
        }
        const verSnap = await this.firestore.collection('systemMeta').doc('syncVersion').get();
        this.localSyncVersion = String(verSnap.data()?.version || '');
        this.lastVersionCheckAt = Date.now();
      }
      this.lastSyncedAt = new Date().toISOString();
      await this.probeFirebaseAuthAdmin();
      this.initialized = true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;

      // Fail closed in production so JSON fallback can NEVER silently become production storage
      if (prod) {
        throw new Error(
          `FATAL: Cloud Firestore connectivity check failed in production (${msg}). Check FIREBASE_SERVICE_ACCOUNT_JSON, IAM roles, and Firestore database "${this.config.firestoreDatabaseId}".`
        );
      }

      this.mode = 'runtime-fallback-dev';
      const restored = this.loadLocalFallbackStore();
      if (restored) {
        this.data = restored;
      } else {
        this.saveLocalFallbackStore();
      }
      this.reason = `Firestore Admin SDK unavailable in non-production runtime (${msg}). Using local dev fallback store.`;
      console.warn('[LMS Repository]', this.reason);
      this.firestore = null;
      this.initialized = true;
    }

    return this.getHealth();
  }

  async ensureInitialized(): Promise<DbHealthInfo> {
    if (this.initialized) {
      return this.getHealth();
    }
    if (!this.initPromise) {
      this.initPromise = this.init().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  async refreshIfStaleOnServerless(force = false): Promise<void> {
    if (!this.initialized || !this.isFirestoreActive() || !this.firestore) return;
    const now = Date.now();
    if (!force && now - this.lastVersionCheckAt < 1500) return;
    if (this.pendingWriteCount > 0) return;

    this.lastVersionCheckAt = now;
    try {
      const verSnap = await this.firestore.collection('systemMeta').doc('syncVersion').get();
      const remoteVersion = String(verSnap.data()?.version || '');
      if (remoteVersion && remoteVersion !== this.localSyncVersion) {
        const loaded = await this.loadAllFromFirestore();
        if (loaded) {
          this.data = loaded;
          this.localSyncVersion = remoteVersion;
          this.lastSyncedAt = new Date().toISOString();
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[LMS Repository] Serverless freshness check skipped:', msg);
    }
  }

  getHealth(): DbHealthInfo {
    return {
      mode: this.mode,
      firestoreProjectId: this.config.projectId,
      firestoreDatabaseId: this.config.firestoreDatabaseId,
      reason: this.reason,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
      authAdmin: this.authAdmin,
    };
  }

  isFirestoreActive(): boolean {
    return this.mode === 'firestore' && this.firestore !== null;
  }

  hasPendingWrites(): boolean {
    return this.pendingWriteCount > 0;
  }

  getFirestore(): Firestore | null {
    return this.firestore;
  }

  getAdminApp(): App | null {
    return this.adminApp;
  }

  getStorageBucketName(): string {
    return (
      this.config.storageBucket ||
      process.env.FIREBASE_STORAGE_BUCKET ||
      `${this.config.projectId}.firebasestorage.app`
    );
  }

  // Persist a normalized snapshot across top-level collections + systemMeta when Firestore is active,
  // including deleting removed document IDs so deletes propagate across restarts.
  private async persistAllToFirestore(snapshot: StoreData): Promise<void> {
    if (!this.firestore) return;
    const db = this.firestore;

    const syncCollectionArray = async <T extends { id: string }>(colName: string, items: T[]) => {
      const currentIds = new Set(items.map((item) => item.id));
      const prevIds = this.syncedDocIds[colName] || new Set<string>();
      const deletedIds = Array.from(prevIds).filter((id) => !currentIds.has(id));

      // Upsert current documents
      for (let i = 0; i < items.length; i += 400) {
        const batch = db.batch();
        items.slice(i, i + 400).forEach((item) => {
          batch.set(db.collection(colName).doc(item.id), item);
        });
        await batch.commit();
      }

      // Delete documents removed from arrays
      for (let i = 0; i < deletedIds.length; i += 400) {
        const batch = db.batch();
        deletedIds.slice(i, i + 400).forEach((id) => {
          batch.delete(db.collection(colName).doc(id));
        });
        await batch.commit();
      }

      this.syncedDocIds[colName] = currentIds;
    };

    const memoItems = snapshot.mezmurMemorizations.map((rec) => ({
      ...rec,
      id: `${rec.userId}_${rec.mezmurId}`,
    }));

    const nowMs = Date.now();
    const activeSessions: typeof snapshot.sessions = {};
    for (const [sid, sess] of Object.entries(snapshot.sessions || {})) {
      if (new Date(sess.expiresAt).getTime() > nowMs) {
        activeSessions[sid] = sess;
      }
    }

    const nextSyncVersion = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    await Promise.all([
      syncCollectionArray('users', snapshot.users),
      syncCollectionArray('academicYears', snapshot.academicYears),
      syncCollectionArray('academicTerms', snapshot.academicTerms),
      syncCollectionArray('courses', snapshot.courses),
      syncCollectionArray('modules', snapshot.modules),
      syncCollectionArray('lessons', snapshot.lessons),
      syncCollectionArray('enrollments', snapshot.enrollments),
      syncCollectionArray('lessonNotes', snapshot.lessonNotes),
      syncCollectionArray('assessments', snapshot.assessments),
      syncCollectionArray('examAttempts', snapshot.examAttempts),
      syncCollectionArray('attendanceSessions', snapshot.attendanceSessions),
      syncCollectionArray('attendanceExcuses', snapshot.attendanceExcuses),
      syncCollectionArray('mezmurs', snapshot.mezmurs),
      syncCollectionArray('mezmurCategories', snapshot.mezmurCategories),
      syncCollectionArray('playlists', snapshot.playlists),
      syncCollectionArray('rehearsalSchedules', snapshot.rehearsalSchedules),
      syncCollectionArray('mezmurSubmissions', snapshot.mezmurSubmissions),
      syncCollectionArray('announcements', snapshot.announcements),
      syncCollectionArray('events', snapshot.events),
      syncCollectionArray('dailyVerses', snapshot.dailyVerses),
      syncCollectionArray('contactMessages', snapshot.contactMessages),
      syncCollectionArray('auditLogs', snapshot.auditLogs),
      syncCollectionArray('files', snapshot.files),
      syncCollectionArray('notifications', snapshot.notifications),
      syncCollectionArray('dataRequests', snapshot.dataRequests),
      syncCollectionArray('achievementRules', snapshot.achievementRules),
      syncCollectionArray('studentAchievements', snapshot.studentAchievements),
      syncCollectionArray('certificateTemplates', snapshot.certificateTemplates),
      syncCollectionArray('issuedCertificates', snapshot.issuedCertificates),
      syncCollectionArray('aiConversations', snapshot.aiConversations),
      syncCollectionArray('mezmurMemorizations', memoItems as any),
      db.collection('config').doc('singleton').set({
        siteContent: snapshot.siteContent,
        schoolSettings: snapshot.schoolSettings,
        rolePermissions: snapshot.rolePermissions,
        aiConfig: snapshot.aiConfig,
        aiUsage: snapshot.aiUsage,
        learningStreaks: snapshot.learningStreaks,
        sessions: activeSessions,
        passwordResets: snapshot.passwordResets,
        examDrafts: snapshot.examDrafts,
      }),
      db.collection('systemMeta').doc('syncVersion').set({
        version: nextSyncVersion,
        updatedAt: new Date().toISOString(),
      }),
    ]);

    this.localSyncVersion = nextSyncVersion;
    this.lastVersionCheckAt = Date.now();
    this.lastSyncedAt = new Date().toISOString();
    this.lastError = null;
  }

  private async loadAllFromFirestore(): Promise<StoreData | null> {
    if (!this.firestore) return null;
    const db = this.firestore;
    const readCol = async <T>(name: string): Promise<T[]> => {
      const snap = await db.collection(name).get();
      this.syncedDocIds[name] = new Set(snap.docs.map((d) => d.id));
      return snap.docs.map((d) => d.data() as T);
    };

    const [
      configSnap,
      users,
      academicYears,
      academicTerms,
      courses,
      modules,
      lessons,
      enrollments,
      lessonNotes,
      assessments,
      examAttempts,
      attendanceSessions,
      attendanceExcuses,
      mezmurs,
      mezmurMemorizations,
      mezmurCategories,
      playlists,
      rehearsalSchedules,
      mezmurSubmissions,
      announcements,
      events,
      dailyVerses,
      contactMessages,
      auditLogs,
      files,
      notifications,
      dataRequests,
      aiConversations,
      achievementRules,
      studentAchievements,
      certificateTemplates,
      issuedCertificates,
    ] = await Promise.all([
      db.collection('config').doc('singleton').get(),
      readCol<UserRecord>('users'),
      readCol<StoreData['academicYears'][number]>('academicYears'),
      readCol<StoreData['academicTerms'][number]>('academicTerms'),
      readCol<Course>('courses'),
      readCol<StoreData['modules'][number]>('modules'),
      readCol<StoreData['lessons'][number]>('lessons'),
      readCol<Enrollment>('enrollments'),
      readCol<StoreData['lessonNotes'][number]>('lessonNotes'),
      readCol<Assessment>('assessments'),
      readCol<ExamAttempt>('examAttempts'),
      readCol<StoreData['attendanceSessions'][number]>('attendanceSessions'),
      readCol<StoreData['attendanceExcuses'][number]>('attendanceExcuses'),
      readCol<StoreData['mezmurs'][number]>('mezmurs'),
      readCol<StoreData['mezmurMemorizations'][number]>('mezmurMemorizations'),
      readCol<StoreData['mezmurCategories'][number]>('mezmurCategories'),
      readCol<StoreData['playlists'][number]>('playlists'),
      readCol<StoreData['rehearsalSchedules'][number]>('rehearsalSchedules'),
      readCol<StoreData['mezmurSubmissions'][number]>('mezmurSubmissions'),
      readCol<StoreData['announcements'][number]>('announcements'),
      readCol<StoreData['events'][number]>('events'),
      readCol<StoreData['dailyVerses'][number]>('dailyVerses'),
      readCol<StoreData['contactMessages'][number]>('contactMessages'),
      readCol<StoreData['auditLogs'][number]>('auditLogs'),
      readCol<StoreData['files'][number]>('files'),
      readCol<StoreData['notifications'][number]>('notifications'),
      readCol<StoreData['dataRequests'][number]>('dataRequests'),
      readCol<StoreData['aiConversations'][number]>('aiConversations'),
      readCol<StoreData['achievementRules'][number]>('achievementRules'),
      readCol<StoreData['studentAchievements'][number]>('studentAchievements'),
      readCol<StoreData['certificateTemplates'][number]>('certificateTemplates'),
      readCol<IssuedCertificate>('issuedCertificates'),
    ]);

    const cfg = (configSnap.exists ? configSnap.data() : {}) || {};
    const defaults = createInitialSeedData();

    return {
      users: users || defaults.users,
      academicYears: academicYears || defaults.academicYears,
      academicTerms: academicTerms || defaults.academicTerms,
      courses: courses || defaults.courses,
      modules: modules || defaults.modules,
      lessons: lessons || defaults.lessons,
      enrollments: enrollments || defaults.enrollments,
      lessonNotes: lessonNotes || defaults.lessonNotes,
      assessments: assessments || defaults.assessments,
      examDrafts: cfg.examDrafts || [],
      examAttempts: examAttempts || defaults.examAttempts,
      attendanceSessions: attendanceSessions || defaults.attendanceSessions,
      attendanceExcuses: attendanceExcuses || defaults.attendanceExcuses,
      mezmurs: mezmurs || defaults.mezmurs,
      mezmurMemorizations: mezmurMemorizations || defaults.mezmurMemorizations,
      mezmurCategories: mezmurCategories || defaults.mezmurCategories,
      playlists: playlists || defaults.playlists,
      rehearsalSchedules: rehearsalSchedules || defaults.rehearsalSchedules,
      mezmurSubmissions: mezmurSubmissions || defaults.mezmurSubmissions,
      announcements: announcements || defaults.announcements,
      events: events || defaults.events,
      dailyVerses: dailyVerses || defaults.dailyVerses,
      contactMessages: contactMessages || defaults.contactMessages,
      siteContent: cfg.siteContent || defaults.siteContent,
      schoolSettings: cfg.schoolSettings || defaults.schoolSettings,
      rolePermissions: cfg.rolePermissions || defaults.rolePermissions,
      auditLogs: auditLogs || defaults.auditLogs,
      files: files || defaults.files,
      sessions: cfg.sessions || {},
      passwordResets: cfg.passwordResets || [],
      notifications: notifications || defaults.notifications,
      dataRequests: dataRequests || defaults.dataRequests,
      aiConfig: cfg.aiConfig || defaults.aiConfig,
      aiUsage: cfg.aiUsage || defaults.aiUsage,
      aiConversations: aiConversations || defaults.aiConversations,
      achievementRules: achievementRules || defaults.achievementRules,
      studentAchievements: studentAchievements || defaults.studentAchievements,
      learningStreaks: cfg.learningStreaks || defaults.learningStreaks,
      certificateTemplates: certificateTemplates || defaults.certificateTemplates,
      issuedCertificates: issuedCertificates || defaults.issuedCertificates,
    };
  }

  public save(): void {
    this.lastSyncedAt = new Date().toISOString();
    if (!this.isFirestoreActive()) {
      this.saveLocalFallbackStore();
      return;
    }
    this.pendingWriteCount++;
    this.writeQueue = this.writeQueue
      .then(async () => {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            await this.persistAllToFirestore(this.data);
            return;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.lastError = msg;
            if (attempt === 2) {
              console.error('[LMS Repository] Firestore sync error after retry:', msg);
            } else {
              await new Promise((r) => setTimeout(r, 250));
            }
          }
        }
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.lastError = msg;
        console.error('[LMS Repository] Unexpected writeQueue error:', msg);
      })
      .finally(() => {
        this.pendingWriteCount = Math.max(0, this.pendingWriteCount - 1);
      });
  }

  public async flush(): Promise<void> {
    if (!this.isFirestoreActive()) {
      this.saveLocalFallbackStore();
      return;
    }
    await this.writeQueue;
    await this.persistAllToFirestore(this.data);
  }

  public async flushPending(): Promise<void> {
    if (this.pendingWriteCount === 0) return;
    if (!this.isFirestoreActive()) {
      this.saveLocalFallbackStore();
      return;
    }
    await this.writeQueue;
  }

  async findUserByEmail(email: string): Promise<UserRecord | undefined> {
    const normalized = email.toLowerCase().trim();
    const localMatch = this.data.users.find((u) => u.email.toLowerCase() === normalized);
    if (localMatch) return localMatch;

    if (this.isFirestoreActive() && this.firestore) {
      const snap = await this.firestore
        .collection('users')
        .where('email', '==', normalized)
        .limit(1)
        .get();
      if (!snap.empty) {
        const remoteUser = snap.docs[0].data() as UserRecord;
        if (!this.data.users.some((u) => u.id === remoteUser.id)) {
          this.data.users.push(remoteUser);
          this.syncedDocIds['users']?.add(remoteUser.id);
        }
        return remoteUser;
      }
    }
    return undefined;
  }

  async persistNewUserRegistration(
    user: UserRecord,
    newAuditLogs: AuditLog[],
    newNotifications: NotificationItem[]
  ): Promise<void> {
    if (!this.isFirestoreActive() || !this.firestore) {
      this.save();
      return;
    }

    const db = this.firestore;
    const batch = db.batch();
    batch.set(db.collection('users').doc(user.id), user);

    for (const log of newAuditLogs) {
      batch.set(db.collection('auditLogs').doc(log.id), log);
    }
    for (const notif of newNotifications) {
      batch.set(db.collection('notifications').doc(notif.id), notif);
    }

    const nextSyncVersion = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(db.collection('systemMeta').doc('syncVersion'), {
      version: nextSyncVersion,
      updatedAt: new Date().toISOString(),
    });

    await batch.commit();

    if (!this.syncedDocIds['users']) this.syncedDocIds['users'] = new Set<string>();
    this.syncedDocIds['users'].add(user.id);

    if (!this.syncedDocIds['auditLogs']) this.syncedDocIds['auditLogs'] = new Set<string>();
    for (const log of newAuditLogs) this.syncedDocIds['auditLogs'].add(log.id);

    if (!this.syncedDocIds['notifications']) this.syncedDocIds['notifications'] = new Set<string>();
    for (const notif of newNotifications) this.syncedDocIds['notifications'].add(notif.id);

    this.localSyncVersion = nextSyncVersion;
    this.lastVersionCheckAt = Date.now();
    this.lastSyncedAt = new Date().toISOString();
    this.lastError = null;
  }

  async persistSessionMutation(opts: {
    updatedUser?: UserRecord;
    newAuditLogs?: AuditLog[];
  } = {}): Promise<void> {
    this.lastSyncedAt = new Date().toISOString();
    if (!this.isFirestoreActive() || !this.firestore) {
      this.saveLocalFallbackStore();
      return;
    }

    const db = this.firestore;
    const nowMs = Date.now();
    const activeSessions: StoreData['sessions'] = {};
    for (const [sid, sess] of Object.entries(this.data.sessions || {})) {
      if (new Date(sess.expiresAt).getTime() > nowMs) {
        activeSessions[sid] = sess;
      } else {
        delete this.data.sessions[sid];
      }
    }

    const nextSyncVersion = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const batch = db.batch();
    batch.set(db.collection('config').doc('singleton'), { sessions: activeSessions }, { merge: true });

    if (opts.updatedUser) {
      batch.set(db.collection('users').doc(opts.updatedUser.id), opts.updatedUser);
    }
    for (const log of opts.newAuditLogs || []) {
      batch.set(db.collection('auditLogs').doc(log.id), log);
    }
    batch.set(db.collection('systemMeta').doc('syncVersion'), {
      version: nextSyncVersion,
      updatedAt: new Date().toISOString(),
    });

    await batch.commit();

    if (opts.updatedUser) {
      if (!this.syncedDocIds['users']) this.syncedDocIds['users'] = new Set<string>();
      this.syncedDocIds['users'].add(opts.updatedUser.id);
    }
    if ((opts.newAuditLogs || []).length > 0) {
      if (!this.syncedDocIds['auditLogs']) this.syncedDocIds['auditLogs'] = new Set<string>();
      for (const log of opts.newAuditLogs || []) {
        this.syncedDocIds['auditLogs'].add(log.id);
      }
    }

    this.localSyncVersion = nextSyncVersion;
    this.lastVersionCheckAt = Date.now();
    this.lastSyncedAt = new Date().toISOString();
    this.lastError = null;
  }

  // Transactional enrollment with waitlist / duplicate check
  async enrollStudentTransactional(studentId: string, courseId: string): Promise<Enrollment> {
    const course = this.data.courses.find((c) => c.id === courseId);
    if (!course) {
      throw new Error('COURSE_NOT_FOUND');
    }

    const executeInMemory = (): Enrollment => {
      const existing = this.data.enrollments.find((e) => e.studentId === studentId && e.courseId === courseId);
      if (existing) return existing;

      const enrolledCount = this.data.enrollments.filter(
        (e) => e.courseId === courseId && (e.status === 'ENROLLED' || e.status === 'COMPLETED')
      ).length;
      const atCapacity = course.capacity ? enrolledCount >= course.capacity : false;
      const status: Enrollment['status'] = atCapacity
        ? 'WAITLISTED'
        : course.enrollmentMode === 'APPROVAL_REQUIRED'
        ? 'PENDING_JOIN'
        : 'ENROLLED';

      const created: Enrollment = {
        id: `${studentId}_${courseId}`,
        studentId,
        courseId,
        status,
        progressPercent: 0,
        completedLessonIds: [],
        lessonPositions: {},
        enrolledAt: new Date().toISOString(),
      };
      this.data.enrollments.push(created);
      return created;
    };

    if (this.isFirestoreActive() && this.firestore) {
      const db = this.firestore;
      const docId = `${studentId}_${courseId}`;
      const result = await db.runTransaction(async (tx) => {
        const ref = db.collection('enrollments').doc(docId);
        const snap = await tx.get(ref);
        if (snap.exists) {
          return snap.data() as Enrollment;
        }
        const enrolledSnap = await tx.get(
          db.collection('enrollments').where('courseId', '==', courseId)
        );
        const activeCount = enrolledSnap.docs.filter((d) => {
          const st = (d.data() as Enrollment).status;
          return st === 'ENROLLED' || st === 'COMPLETED';
        }).length;
        const atCapacity = course.capacity ? activeCount >= course.capacity : false;
        const status: Enrollment['status'] = atCapacity
          ? 'WAITLISTED'
          : course.enrollmentMode === 'APPROVAL_REQUIRED'
          ? 'PENDING_JOIN'
          : 'ENROLLED';
        const created: Enrollment = {
          id: docId,
          studentId,
          courseId,
          status,
          progressPercent: 0,
          completedLessonIds: [],
          lessonPositions: {},
          enrolledAt: new Date().toISOString(),
        };
        tx.set(ref, created);
        return created;
      });
      if (!this.data.enrollments.some((e) => e.id === result.id)) {
        this.data.enrollments.push(result);
      }
      this.syncedDocIds['enrollments']?.add(docId);
      return result;
    }

    const result = executeInMemory();
    this.save();
    return result;
  }

  // Transactional exam submission honoring maxAttempts & saving attempt atomically
  async submitExamAttemptTransactional(attempt: ExamAttempt, maxAttempts: number): Promise<ExamAttempt> {
    if (this.isFirestoreActive() && this.firestore) {
      const db = this.firestore;
      await db.runTransaction(async (tx) => {
        const prevSnap = await tx.get(
          db
            .collection('examAttempts')
            .where('studentId', '==', attempt.studentId)
            .where('assessmentId', '==', attempt.assessmentId)
        );
        if (prevSnap.size >= maxAttempts) {
          throw new Error('MAX_ATTEMPTS_REACHED');
        }
        tx.set(db.collection('examAttempts').doc(attempt.id), attempt);
      });
      this.syncedDocIds['examAttempts']?.add(attempt.id);
      this.data.examAttempts.unshift(attempt);
      return attempt;
    }

    const existingAttempts = this.data.examAttempts.filter(
      (a) => a.studentId === attempt.studentId && a.assessmentId === attempt.assessmentId
    );
    if (existingAttempts.length >= maxAttempts) {
      throw new Error('MAX_ATTEMPTS_REACHED');
    }
    this.data.examAttempts.unshift(attempt);
    this.save();
    return attempt;
  }

  // Transactional AI quota consumption (enforces limits atomically in both Firestore & local modes)
  async consumeAiQuotaTransactional(
    user: { id: string; name: string; email: string; role: UserRecord['role'] },
    logEntry: AiUsageLog
  ): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);

    if (this.data.aiUsage.monthlyMonth !== month) {
      this.data.aiUsage.monthlyMonth = month;
      this.data.aiUsage.monthlyCount = 0;
    }
    const existing = this.data.aiUsage.users[user.id] || {
      userId: user.id,
      userName: user.name,
      email: user.email,
      role: user.role,
      dailyDate: today,
      dailyCount: 0,
      totalCount: 0,
      lastUsedAt: '',
    };
    if (existing.dailyDate !== today) {
      existing.dailyDate = today;
      existing.dailyCount = 0;
    }

    if (this.isFirestoreActive() && this.firestore) {
      const db = this.firestore;
      await db.runTransaction(async (tx) => {
        const cfgRef = db.collection('config').doc('singleton');
        const snap = await tx.get(cfgRef);
        const curAiUsage = snap.data()?.aiUsage || this.data.aiUsage;
        const curMonth = curAiUsage.monthlyMonth === month ? curAiUsage.monthlyCount : 0;
        if (curMonth >= this.data.aiConfig.monthlyGlobalLimit) {
          throw new Error('MONTHLY_QUOTA_EXCEEDED');
        }
        const uRec = curAiUsage.users?.[user.id];
        const curDaily = uRec && uRec.dailyDate === today ? uRec.dailyCount : 0;
        if (curDaily >= this.data.aiConfig.dailyLimitPerStudent) {
          throw new Error('DAILY_QUOTA_EXCEEDED');
        }

        existing.dailyCount = curDaily + 1;
        existing.totalCount = (uRec?.totalCount || 0) + 1;
        existing.lastUsedAt = logEntry.timestamp;
        this.data.aiUsage.users[user.id] = existing;
        this.data.aiUsage.monthlyMonth = month;
        this.data.aiUsage.monthlyCount = curMonth + 1;
        this.data.aiUsage.logs.unshift(logEntry);
        if (this.data.aiUsage.logs.length > 500) {
          this.data.aiUsage.logs = this.data.aiUsage.logs.slice(0, 500);
        }

        tx.set(cfgRef, { aiUsage: this.data.aiUsage }, { merge: true });
      });
      return;
    }

    if (this.data.aiUsage.monthlyCount >= this.data.aiConfig.monthlyGlobalLimit) {
      throw new Error('MONTHLY_QUOTA_EXCEEDED');
    }
    if (existing.dailyCount >= this.data.aiConfig.dailyLimitPerStudent) {
      throw new Error('DAILY_QUOTA_EXCEEDED');
    }

    existing.dailyCount += 1;
    existing.totalCount += 1;
    existing.lastUsedAt = logEntry.timestamp;
    this.data.aiUsage.users[user.id] = existing;
    this.data.aiUsage.monthlyCount += 1;
    this.data.aiUsage.logs.unshift(logEntry);
    if (this.data.aiUsage.logs.length > 500) {
      this.data.aiUsage.logs = this.data.aiUsage.logs.slice(0, 500);
    }
    this.save();
  }

  // Transactional certificate issuance with unified doc ID & duplicate prevention
  async issueCertificateTransactional(certRecord: IssuedCertificate): Promise<IssuedCertificate> {
    const docKey = `${certRecord.studentId}_${certRecord.courseId}`;
    certRecord.id = docKey;

    if (this.isFirestoreActive() && this.firestore) {
      const db = this.firestore;
      await db.runTransaction(async (tx) => {
        const ref = db.collection('issuedCertificates').doc(docKey);
        const snap = await tx.get(ref);
        if (snap.exists) {
          const existing = snap.data() as IssuedCertificate;
          throw new Error(existing.status === 'REVOKED' ? 'CERTIFICATE_REVOKED' : 'DUPLICATE_CERTIFICATE');
        }
        tx.set(ref, certRecord);
      });
      this.syncedDocIds['issuedCertificates']?.add(docKey);
      this.data.issuedCertificates.unshift(certRecord);
      return certRecord;
    }

    const dup = this.data.issuedCertificates.find(
      (c) => c.studentId === certRecord.studentId && c.courseId === certRecord.courseId
    );
    if (dup) {
      throw new Error(dup.status === 'REVOKED' ? 'CERTIFICATE_REVOKED' : 'DUPLICATE_CERTIFICATE');
    }
    this.data.issuedCertificates.unshift(certRecord);
    this.save();
    return certRecord;
  }

  exportBackupSnapshot(): { exportedAt: string; version: number; data: StoreData } {
    return {
      exportedAt: new Date().toISOString(),
      version: 2,
      data: JSON.parse(JSON.stringify(this.data)) as StoreData,
    };
  }

  async restoreFromBackupSnapshot(candidate: Partial<StoreData>): Promise<void> {
    if (!Array.isArray(candidate.users) || candidate.users.length === 0) {
      throw new Error('Invalid backup snapshot: missing users collection');
    }
    if (!Array.isArray(candidate.courses)) {
      throw new Error('Invalid backup snapshot: missing courses collection');
    }
    const defaults = createInitialSeedData();
    this.data = {
      ...defaults,
      ...candidate,
      siteContent: { ...defaults.siteContent, ...(candidate.siteContent || {}) },
      schoolSettings: { ...defaults.schoolSettings, ...(candidate.schoolSettings || {}) },
      rolePermissions: { ...defaults.rolePermissions, ...(candidate.rolePermissions || {}) },
      aiConfig: { ...defaults.aiConfig, ...(candidate.aiConfig || {}) },
      sessions: {}, // Never restore old sessions during disaster recovery
      passwordResets: [],
    };
    if (this.isFirestoreActive()) {
      await this.persistAllToFirestore(this.data);
    } else {
      this.saveLocalFallbackStore();
    }
  }
}

export const repo = new LmsRepository();
