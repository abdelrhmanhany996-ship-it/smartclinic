# Deployment — Firebase

SmartClinic runs on **Firebase App Hosting** (Next.js on Cloud Run) with **Cloud Firestore** as the database.

## One-time setup (project `smartclinical-app`)
1. Firebase console → project → **Upgrade to Blaze** (required by App Hosting; a few clinics stay inside the free quota).
2. Firestore (europe-west4) with rules + indexes: `firebase deploy --only firestore`.
3. Secrets (Cloud Secret Manager):
   ```bash
   firebase apphosting:secrets:set authSecret
   firebase apphosting:secrets:set vapidPrivateKey
   firebase apphosting:secrets:set adminEmail
   firebase apphosting:secrets:set adminPassword
   ```
4. Backend + deploy:
   ```bash
   firebase apphosting:backends:create --backend smartclinical --primary-region europe-west4
   firebase deploy --only apphosting
   ```
5. Sign in with the admin email/password secrets (the platform owner is created on first login) and change the password.

## Environment (apphosting.yaml)
| Variable | Purpose |
|---|---|
| `APP_URL` | public URL used in patient tracking links |
| `AUTH_SECRET` (secret) | JWT signing key, 32+ chars |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` (secrets) | first platform owner |
| `VAPID_*` | web-push keys |
| `FIREBASE_SERVICE_ACCOUNT` | only when hosting **outside** Google Cloud (e.g. Vercel): service-account key JSON (base64), role *Cloud Datastore User* |

## Local development
```bash
firebase emulators:start --only firestore      # or run the emulator jar on 127.0.0.1:8085
# .env.local: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085  FIREBASE_PROJECT_ID=smartclinic-local
npm run db:reset && npm run build && npm start
npm run test:e2e && npm run test:security && npm run test:ui && npm run test:load
```
`db:reset` refuses to run against anything but the emulator.
