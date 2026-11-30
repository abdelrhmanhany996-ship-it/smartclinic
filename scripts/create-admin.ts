// Creates the first super admin from ADMIN_EMAIL / ADMIN_PASSWORD (never overwrites an existing account).
import './env';
import { findOne, insert } from '../lib/db';
import { hash } from '../lib/auth';
(async () => {
  const email = process.env.ADMIN_EMAIL?.toLowerCase(), pw = process.env.ADMIN_PASSWORD;
  if (!email || !pw) { console.log('create-admin: ADMIN_EMAIL/ADMIN_PASSWORD not set, skipping'); process.exit(0); }
  if (await findOne('users', { email })) console.log('create-admin: account already exists, left unchanged');
  else { await insert('users', { clinic_id: null, role: 'super_admin', email, password_hash: hash(pw), name: process.env.ADMIN_NAME || 'Platform Owner', active: true, token_version: 0 }); console.log('create-admin: super admin created for', email); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
