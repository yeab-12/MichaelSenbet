import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  Unsubscribe,
  DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config.ts';

/**
 * High-level Firebase Firestore helper module with error logging and security checks.
 */
export const firestoreService = {
  // Collection References
  collections: {
    users: () => collection(db, 'users'),
    courses: () => collection(db, 'courses'),
    lessons: () => collection(db, 'lessons'),
    enrollments: () => collection(db, 'enrollments'),
    assessments: () => collection(db, 'assessments'),
    examAttempts: () => collection(db, 'examAttempts'),
    attendanceSessions: () => collection(db, 'attendanceSessions'),
    mezmurs: () => collection(db, 'mezmurs'),
    announcements: () => collection(db, 'announcements'),
    auditLogs: () => collection(db, 'auditLogs'),
  },

  // Document Helpers
  async getDocument<T = DocumentData>(collectionName: string, id: string): Promise<T | null> {
    try {
      const docRef = doc(db, collectionName, id);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return { id: snap.id, ...snap.data() } as T;
      }
      return null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `${collectionName}/${id}`);
      return null;
    }
  },

  async setDocument<T extends Record<string, any>>(collectionName: string, id: string, data: T): Promise<void> {
    try {
      const docRef = doc(db, collectionName, id);
      await setDoc(docRef, { ...data, updatedAt: new Date().toISOString() }, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${collectionName}/${id}`);
    }
  },

  async deleteDocument(collectionName: string, id: string): Promise<void> {
    try {
      const docRef = doc(db, collectionName, id);
      await deleteDoc(docRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${collectionName}/${id}`);
    }
  },

  // Live Subscription
  subscribeCollection<T = DocumentData>(
    collectionName: string,
    callback: (items: T[]) => void,
    errorCallback?: (error: Error) => void
  ): Unsubscribe {
    const colRef = collection(db, collectionName);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as T));
        callback(items);
      },
      (error) => {
        console.warn(`Firestore subscription notice for ${collectionName}:`, error.message);
        if (errorCallback) errorCallback(error);
      }
    );
  },
};
