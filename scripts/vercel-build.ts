// Build step on any host: creates the super admin (and optional demo data) in Firestore when credentials are available, then builds Next.
import { execSync } from 'child_process';
const run = (c: string) => execSync(c, { stdio: 'inherit' });
if (process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIRESTORE_EMULATOR_HOST || process.env.K_SERVICE || process.env.FIREBASE_CONFIG) {
  try { run('npx tsx scripts/create-admin.ts'); if (process.env.SEED_DEMO === '1') { run('npx tsx scripts/seed.ts'); run('npx tsx scripts/seed-records.ts'); } }
  catch (e) { console.warn('⚠ Firestore setup step failed (build continues):', (e as Error).message); }
}
run('npx next build');
