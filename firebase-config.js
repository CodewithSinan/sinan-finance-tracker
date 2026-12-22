// Firebase Web App configuration for Sinan Financial Tracker
// Enables Email/Password login and real-time phone <-> laptop sync via Firestore.
// Note: Firebase web config values are safe in a public repo when Firestore
// Security Rules (see firestore.rules) restrict access to your account only.
export const firebaseConfig = {
  apiKey: 'AIzaSyAIB6TgMDXv3GlBFZmZv-THkh4Kwxd1KSs',
  authDomain: 'sinan-finance-tracker.firebaseapp.com',
  projectId: 'sinan-finance-tracker',
  storageBucket: 'sinan-finance-tracker.firebasestorage.app',
  messagingSenderId: '694510341234',
  appId: '1:694510341234:web:22c2d1336729f6731d46eb',
};

// Lock login strictly to Sinan's account email (enforced in both UI and firestore.rules).
export const ALLOWED_EMAIL = 'muhammedsinan22273@gmail.com';

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig &&
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.authDomain &&
    firebaseConfig.appId &&
    !firebaseConfig.apiKey.startsWith('YOUR_') &&
    !firebaseConfig.projectId.startsWith('YOUR_')
  );
}
