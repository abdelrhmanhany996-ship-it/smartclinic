import { col, db, hashKey } from './db';

/** Client IP as set by the hosting platform (Vercel / Google front ends overwrite these headers). */
export function clientIp(req: Request): string {
  const h = req.headers;
  const v = h.get('x-vercel-forwarded-for') || h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',').pop()?.trim() || 'local';
  return v.slice(0, 64);
}
const ref = (key: string) => col('rate_limits').doc(hashKey(key));

/** Count one event; returns false once `max` is exceeded inside the window. Shared through Firestore → works across instances. */
export async function hit(key: string, max: number, windowSec: number): Promise<boolean> {
  const n = await db.runTransaction(async (t) => {
    const s = await t.get(ref(key)); const now = Date.now();
    const fresh = !s.exists || (s.get('reset_at') as number) < now;
    const count = fresh ? 1 : (s.get('count') as number) + 1;
    t.set(ref(key), { count, reset_at: fresh ? now + windowSec * 1000 : s.get('reset_at'), expires: new Date((fresh ? now + windowSec * 1000 : (s.get('reset_at') as number)) + 86400000) });
    return count;
  });
  return n <= max;
}
/** Is this key already over its limit? (does not count) */
export async function blocked(key: string, max: number): Promise<boolean> {
  const s = await ref(key).get();
  return s.exists && (s.get('reset_at') as number) > Date.now() && (s.get('count') as number) >= max;
}
export const clear = (key: string) => ref(key).delete();
