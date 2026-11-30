import { SignJWT, jwtVerify } from 'jose';
export type Role = 'super_admin' | 'receptionist' | 'doctor' | 'nurse';
export interface Session { uid: string; role: Role; clinicId: string | null; name: string; doctorId?: string | null; tv: number; jti?: string }

const ISS = 'smartclinic', AUD = 'smartclinic-app';
const secure = process.env.NODE_ENV === 'production' && !process.env.INSECURE_COOKIES;
/** `__Host-` cookies are only accepted over HTTPS, with Path=/ and no Domain — blocks cookie injection from sibling subdomains. */
export const COOKIE = secure ? '__Host-sc_session' : 'sc_session';
export const COOKIE_SECURE = secure;

function key() {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.NODE_ENV === 'production') throw new Error('AUTH_SECRET must be set (32+ characters) in production');
  return new TextEncoder().encode('dev-only-secret-not-for-production-use-0123456789'); // local development only
}
export const signSession = (s: Session) => new SignJWT({ ...s, jti: undefined }).setJti(crypto.randomUUID()).setProtectedHeader({ alg: 'HS256' }).setIssuer(ISS).setAudience(AUD).setIssuedAt().setExpirationTime('12h').sign(key());
export async function verifyToken(t?: string | null): Promise<Session | null> {
  if (!t) return null;
  try { return (await jwtVerify(t, key(), { algorithms: ['HS256'], issuer: ISS, audience: AUD })).payload as unknown as Session; } catch { return null; }
}
export const homeFor = (r: Role) => (r === 'super_admin' ? '/admin' : r === 'doctor' ? '/doctor' : r === 'nurse' ? '/nurse' : '/app/overview');
