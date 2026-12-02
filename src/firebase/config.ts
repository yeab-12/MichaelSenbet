import { initializeApp } from 'firebase/app';
import { Auth, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const effectiveApiKey = String(import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey || '').trim();
const effectiveDatabaseId = String(firebaseConfig.firestoreDatabaseId || '(default)').trim();

const resolvedFirebaseConfig = {
  ...firebaseConfig,
  apiKey: effectiveApiKey,
  firestoreDatabaseId: effectiveDatabaseId,
};

const app = initializeApp(resolvedFirebaseConfig);
export const db =
  effectiveDatabaseId && effectiveDatabaseId !== '(default)'
    ? getFirestore(app, effectiveDatabaseId)
    : getFirestore(app);

export const isFirebaseAuthConfigured = Boolean(effectiveApiKey);
let resolvedAuth: Auth | null = null;
if (isFirebaseAuthConfigured) {
  try {
    resolvedAuth = getAuth(app);
  } catch (err) {
    console.warn('[Firebase Auth] Initialization skipped:', err instanceof Error ? err.message : err);
  }
}
export const auth = resolvedAuth;
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection() {
  if (!effectiveApiKey) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log('[Firebase Firestore] Connected successfully to:', effectiveDatabaseId);
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase client is offline, check connection.');
    }
  }
}

// Test on module init
void testConnection();
