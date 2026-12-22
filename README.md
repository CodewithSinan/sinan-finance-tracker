# Sinan Financial Tracker

Sinan Financial Tracker is a personal finance Progressive Web App (PWA) for tracking income, expenses, budgets, and savings goals — with **Firebase** Email/Password login and real-time **phone ↔ laptop cloud sync** (including offline support).

Live app: https://codewithsinan.github.io/sinan-finance-tracker/

## Install as an App (PWA)

- **Android (Chrome):** Open the live link, then tap **Install app** in the top bar (or menu **⋮ → Install app / Add to Home screen**).
- **iPhone / iPad (Safari):** Open the live link, tap the **Share** button, then choose **Add to Home Screen**.
- **Desktop (Chrome / Edge):** Open the live link, click **Install app** in the top bar (or the install icon in the address bar).

## Firebase Setup Status

Connected to Firebase project **`sinan-finance-tracker`** (Spark free plan, Firestore `(default)` in `asia-south1`).

- `firebase-config.js`: Configured with the project's Web app config and `ALLOWED_EMAIL` locked to `muhammedsinan22273@gmail.com`.
- `firestore.rules`: Strict owner-only schema-validated rules deployed to Cloud Firestore.
- **One-time Console steps (for login):**
  1. [Authentication → Users](https://console.firebase.google.com/project/sinan-finance-tracker/authentication/users): Add `muhammedsinan22273@gmail.com` with your chosen password.
  2. [Authentication → Settings → User actions](https://console.firebase.google.com/project/sinan-finance-tracker/authentication/settings): Turn **OFF** **Enable create (sign-up)**.
  3. [Authentication → Settings → Authorized domains](https://console.firebase.google.com/project/sinan-finance-tracker/authentication/settings): Verify `codewithsinan.github.io` is listed.

Once your user is added, sign in with your email and password on both your phone and laptop — changes sync automatically in real time (and queue automatically while offline).

## Important

- GitHub Pages repositories are public. Never commit actual financial records or passwords to the repository.
- Firebase web config values (`apiKey`, `projectId`, etc.) are safe to include publicly because `firestore.rules` locks all data strictly to your authenticated account (`uid` + `email`).
- Use **Export backup** and **Import backup** on the **Monthly Report** page for extra JSON backups at any time.
