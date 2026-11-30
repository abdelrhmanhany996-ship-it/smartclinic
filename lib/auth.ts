import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { q1 } from './db';
import { signSession, verifyToken, homeFor, COOKIE, COOKIE_SECURE, Role, Session } from './jwt';
export { signSession, verifyToken, homeFor };
export type { Role, Session };


export async function getSession(): Promise<Session | null> {
  return verifyToken((await cookies()).get(COOKIE)?.value);
}
export async function setSessionCookie(s: Session) {
  (await cookies()).set(COOKIE, await signSession(s), {
    httpOnly: true, sameSite: 'lax', secure: COOKIE_SECURE, path: '/', maxAge: 60 * 60 * 12,
  });
}
/** Expire the session cookie. `__Host-` cookies are only accepted/removed when the Set-Cookie carries Secure + Path=/, so repeat the same attributes. */
/** Revoke the current token server-side (its jti), then expire the cookie. */
export async function revokeCurrentSession() {
  const s = await getSession(); if (!s?.jti) return;
  const { q } = await import('./db');
  await q('insert into revoked_sessions(jti, expires_at) values($1, now() + interval \'13 hours\') on conflict do nothing', [s.jti]);
  await q('delete from revoked_sessions where expires_at < now()');
}
export async function clearSession() {
  (await cookies()).set(COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: COOKIE_SECURE, path: '/', maxAge: 0, expires: new Date(0) });
}

export async function login(email: string, password: string): Promise<Session | null> {
  const u = await q1<any>(
    `select u.*, c.status as clinic_status, d.id as doctor_id from users u
       left join clinics c on c.id = u.clinic_id left join doctors d on d.user_id = u.id
      where lower(u.email) = lower($1)`, [email]);
  const ok = await bcrypt.compare(password.slice(0, 200), u?.password_hash ?? DUMMY_HASH); // always one real bcrypt run → no timing difference for unknown accounts
  if (!u || !ok || !u.active || u.clinic_status === 'suspended') return null;
  return { uid: u.id, role: u.role, clinicId: u.clinic_id, name: u.name, doctorId: u.doctor_id, tv: u.token_version };
}
export const hash = (p: string) => bcrypt.hashSync(p, 10);
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
