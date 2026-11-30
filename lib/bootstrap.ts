import { findOne, insert } from './db';
import { hash } from './auth';

/** First start on a fresh Firestore: create the platform owner from ADMIN_EMAIL / ADMIN_PASSWORD (never overwrites). Runs once per instance. */
const g = globalThis as unknown as { __boot?: Promise<void> };
export function bootstrap() {
  return (g.__boot ??= (async () => {
    const email = process.env.ADMIN_EMAIL?.toLowerCase(), pw = process.env.ADMIN_PASSWORD;
    if (!email || !pw) return;
    if (await findOne('users', { email })) return;
    await insert('users', { clinic_id: null, role: 'super_admin', email, password_hash: hash(pw), name: process.env.ADMIN_NAME || 'Platform Owner', active: true, token_version: 0 });
    console.log('bootstrap: super admin created');
  })().catch((e) => { g.__boot = undefined; console.error('bootstrap failed', e); }));
}
