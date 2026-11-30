import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { col, findOne, get } from './db';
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
  await col('revoked_sessions').doc(s.jti).set({ expires_at: new Date(Date.now() + 13 * 3600_000) }); // Firestore TTL policy on expires_at cleans these up
  forgetLive(s.uid);
}
/** Short per-instance cache of the live account check (saves 3 reads per request); cleared on revocation on this instance. */
const g = globalThis as unknown as { __liveCache?: Map<string, { at: number; v: any }> };
const liveCache = (g.__liveCache ??= new Map());
export const forgetLive = (uid?: string) => { if (!uid) return liveCache.clear(); for (const k of liveCache.keys()) if (k.startsWith(uid + '|')) liveCache.delete(k); };
export async function liveAccount(uid: string, jti: string | null) {
  const key = `${uid}|${jti}`; const c = liveCache.get(key);
  if (c && Date.now() - c.at < 10_000) return c.v;
  const [u, revoked] = await Promise.all([get<any>('users', uid), jti ? col('revoked_sessions').doc(jti).get().then((x) => x.exists) : Promise.resolve(false)]);
  const clinic = u?.clinic_id ? await get<any>('clinics', u.clinic_id) : null;
  const v = u ? { active: u.active, role: u.role, clinic_id: u.clinic_id ?? null, token_version: u.token_version ?? 0, status: clinic?.status ?? null, revoked } : null;
  liveCache.set(key, { at: Date.now(), v }); if (liveCache.size > 5000) liveCache.clear();
  return v;
}
export async function clearSession() {
  (await cookies()).set(COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: COOKIE_SECURE, path: '/', maxAge: 0, expires: new Date(0) });
}

export async function login(email: string, password: string): Promise<Session | null> {
  const u = await findOne<any>('users', { email: email.toLowerCase() });
  const clinic = u?.clinic_id ? await get<any>('clinics', u.clinic_id) : null;
  const doc = u?.role === 'doctor' ? await findOne<any>('doctors', { user_id: u.id }) : null;
  if (u) { u.clinic_status = clinic?.status ?? null; u.doctor_id = doc?.id ?? null; }
  const ok = await bcrypt.compare(password.slice(0, 200), u?.password_hash ?? DUMMY_HASH); // always one real bcrypt run → no timing difference for unknown accounts
  if (!u || !ok || !u.active || u.clinic_status === 'suspended') return null;
  return { uid: u.id, role: u.role, clinicId: u.clinic_id ?? null, name: u.name, doctorId: u.doctor_id, tv: u.token_version ?? 0 };
}
export const hash = (p: string) => bcrypt.hashSync(p, 10);
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
