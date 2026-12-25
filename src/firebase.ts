import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  type UserCredential,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
function createDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        ...(typeof window !== 'undefined'
          ? { experimentalForceLongPolling: true }
          : {}),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = createDb();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'rajanishyadav250@gmail.com';

let activeGooglePopup: Promise<UserCredential> | null = null;
let popupGuardInstalled = false;

function installFirebasePopupAssertionGuard() {
  if (popupGuardInstalled || typeof window === 'undefined') return;
  popupGuardInstalled = true;

  // Guard against Firebase Auth 13.4.0 PopupOperation orphaned 8s pollUserCancellation timer
  // throwing "INTERNAL ASSERTION FAILED: Pending promise was never set" when a popup is closed/blocked in an iframe.
  window.addEventListener('error', (event) => {
    const msg =
      event.error instanceof Error
        ? event.error.message
        : String(event.message || '');
    if (msg.includes('Pending promise was never set')) {
      event.preventDefault();
      activeGooglePopup = null;
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const msg =
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason || '');
    if (msg.includes('Pending promise was never set')) {
      event.preventDefault();
      activeGooglePopup = null;
    }
  });
}

installFirebasePopupAssertionGuard();

function formatPopupAuthError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('Pending promise was never set') || raw.includes('popup-closed-by-user')) {
    return new Error('Google sign-in popup was closed before finishing. Please try again.');
  }
  if (raw.includes('popup-blocked')) {
    return new Error(
      'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.'
    );
  }
  if (raw.includes('cancelled-popup-request')) {
    return new Error('A sign-in window is already open. Finish or close it first.');
  }
  return err instanceof Error ? err : new Error(raw);
}

export function safeSignInWithGooglePopup(): Promise<UserCredential> {
  if (activeGooglePopup) {
    return activeGooglePopup;
  }
  activeGooglePopup = signInWithPopup(auth, googleProvider)
    .catch((err) => {
      throw formatPopupAuthError(err);
    })
    .finally(() => {
      activeGooglePopup = null;
    });
  return activeGooglePopup;
}

async function isFirebaseConfigReachable(): Promise<'valid' | 'invalid' | 'offline'> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents/test/connection?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    const body = await res.text().catch(() => '');
    if (res.ok || (res.status === 404 && body.includes('Document'))) {
      return 'valid';
    }
    return 'invalid';
  } catch {
    return 'offline';
  }
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      typeof navigator !== 'undefined' &&
      navigator.onLine &&
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (!navigator.onLine) {
        return;
      }
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
        return;
      } catch {
        const probe = await isFirebaseConfigReachable();
        if (probe === 'invalid') {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}
if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    void testConnection();
  }, 1500);
}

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

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function reportFirestoreListenerError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  onError?: (err: Error) => void
): void {
  if (!auth.currentUser) {
    return;
  }
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.warn('Firestore Listener Warning: ', JSON.stringify(errInfo));
  onError?.(new Error(errInfo.error));
}
