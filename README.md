# Sinan Financial Tracker

Sinan Financial Tracker is a personal finance Progressive Web App (PWA) for tracking income, expenses, budgets, and savings goals — with optional **Firebase** Email/Password login and real-time **phone ↔ laptop cloud sync** (including offline support).

Live app: https://codewithsinan.github.io/sinan-finance-tracker/

## Install as an App (PWA)

- **Android (Chrome):** Open the live link, then tap **Install app** in the top bar (or menu **⋮ → Install app / Add to Home screen**).
- **iPhone / iPad (Safari):** Open the live link, tap the **Share** button, then choose **Add to Home Screen**.
- **Desktop (Chrome / Edge):** Open the live link, click **Install app** in the top bar (or the install icon in the address bar).

## Enable Phone ↔ Laptop Sync (Firebase Spark Free Plan)

Until `firebase-config.js` is filled in, the app works safely in local-only mode (`localStorage`). To turn on private Email/Password login and real-time cloud sync across your phone and laptop:

1. Go to [Firebase Console](https://console.firebase.google.com/) and create a free project (Spark plan — no credit card required).
2. **Authentication → Sign-in method:** Enable **Email/Password**.
3. **Authentication → Users:** Click **Add user** and create your personal email & password account.
4. **Authentication → Settings → User actions:** Disable **Enable create (sign-up)** so nobody else can register.
5. **Authentication → Settings → Authorized domains:** Confirm `codewithsinan.github.io` is listed (add it if missing).
6. **Firestore Database:** Create a database in **Production mode** (choose a nearby region such as `asia-south1` Mumbai).
7. **Firestore Database → Rules:** Paste the contents of [`firestore.rules`](firestore.rules) and click **Publish**.
8. **Project Settings → General → Your apps:** Add a Web app (`</>`), copy the `firebaseConfig` object, and paste it into [`firebase-config.js`](firebase-config.js).
9. Commit and push `firebase-config.js` to `main`. GitHub Pages will update automatically.

Once configured, sign in with your email and password on both your phone and laptop — changes sync automatically in real time (and queue automatically while offline).

## Important

- GitHub Pages repositories are public. Never commit actual financial records or passwords to the repository.
- Firebase web config values (`apiKey`, `projectId`, etc.) are safe to include publicly when `firestore.rules` locks data to `request.auth.uid == userId` and public sign-ups are disabled.
- Use **Export backup** and **Import backup** on the **Monthly Report** page for extra JSON backups at any time.
