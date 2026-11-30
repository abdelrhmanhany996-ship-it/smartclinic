// Firestore is schemaless: "migrating" = wiping the local emulator for a clean test run (`--reset`).
// It refuses to wipe anything except the emulator.
import './env';
async function main() {
  if (!process.argv.includes('--reset')) return console.log('Firestore needs no migrations (indexes/rules: firestore.indexes.json / firestore.rules).');
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error('Refusing to reset: FIRESTORE_EMULATOR_HOST is not set (only the local emulator can be wiped).');
  const project = process.env.FIREBASE_PROJECT_ID || 'smartclinic-local';
  const r = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  if (!r.ok) throw new Error('emulator reset failed: ' + r.status);
  console.log('emulator data reset');
}
main().catch((e) => { console.error(e); process.exit(1); });
