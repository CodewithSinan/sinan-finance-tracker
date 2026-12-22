// Paste your Firebase Web App config below to enable Email/Password login
// and real-time phone <-> laptop cloud sync via Firestore (Spark free plan).
// See README.md for the quick setup steps.
//
// Note: Firebase web config values are safe in a public repo when Firestore
// Security Rules (see firestore.rules) restrict access to your account only.
export const firebaseConfig = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_APP_ID',
};

// Optional extra lock: set this to your exact email address in lowercase
// if you want the login screen to reject any other email locally too.
export const ALLOWED_EMAIL = '';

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
