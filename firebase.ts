
import { initializeApp } from 'firebase/app';
import { 
  initializeFirestore, 
  memoryLocalCache,
  getFirestore
} from 'firebase/firestore';
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence
} from 'firebase/auth';
import { getStorage } from 'firebase/storage';

// Clean up any legacy or corrupt IndexedDB Firestore databases from previous sessions
// that may contain an exhausted backlog of queued offline writes
if (typeof window !== 'undefined' && window.indexedDB) {
  try {
    const staleDbNames = [
      'firestore/[DEFAULT]/tripmochi2026/(default)',
      'firestore/[DEFAULT]/tripmochi2026',
      '[DEFAULT]-tripmochi2026-(default)',
      'firestore/[DEFAULT]/tripmochi2026/(default)/main'
    ];
    for (const name of staleDbNames) {
      try {
        window.indexedDB.deleteDatabase(name);
      } catch (_) {}
    }
    if (typeof window.indexedDB.databases === 'function') {
      window.indexedDB.databases().then(databases => {
        for (const dbInfo of databases) {
          if (dbInfo.name && dbInfo.name.toLowerCase().includes('firestore')) {
            try {
              window.indexedDB.deleteDatabase(dbInfo.name);
            } catch (_) {}
          }
        }
      }).catch(() => {});
    }
  } catch (_) {}
}

// Hardcoded Firebase configuration as requested for robust connection
const firebaseConfig = {
  apiKey: "AIzaSyCQj0FvTNuk3mUj0Yc2BduSdnxegwY1xJs",
  authDomain: "tripmochi2026.firebaseapp.com",
  projectId: "tripmochi2026",
  storageBucket: "tripmochi2026.firebasestorage.app",
  messagingSenderId: "234123446942",
  appId: "1:234123446942:web:dbb5513393554a3868498f"
};

const app = initializeApp(firebaseConfig);

// Initialize Firestore with pure in-memory cache to prevent WriteStream queue exhaustion
// and force long polling immediately to eliminate the 15-20s probe timeout delay in iframes and proxies
let db: ReturnType<typeof getFirestore>;
try {
  db = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalForceLongPolling: true
  });
} catch (err) {
  console.warn('Memory local cache init fallback:', err);
  db = getFirestore(app);
}

const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Auth local persistence fallback:', err);
});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const storage = getStorage(app);

export { auth, googleProvider, db, storage };
