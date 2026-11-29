import { q, q1 } from './db';

/** Client IP as set by the hosting platform (Vercel overwrites these headers; they cannot be spoofed there). */
export function clientIp(req: Request): string {
  const h = req.headers;
  const v = h.get('x-vercel-forwarded-for') || h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',').pop()?.trim() || 'local';
  return v.slice(0, 64);
}

/** Count one event; returns false once `max` is exceeded inside the window. Shared through Postgres → works across serverless instances. */
export async function hit(key: string, max: number, windowSec: number): Promise<boolean> {
  const r = await q1<any>(
    `insert into rate_limits(key,count,reset_at) values($1,1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
       reset_at = case when rate_limits.reset_at < now() then now() + make_interval(secs => $2) else rate_limits.reset_at end
     returning count`, [key, windowSec]);
  if (Math.random() < 0.01) q(`delete from rate_limits where reset_at < now() - interval '1 day'`).catch(() => {});
  return r.count <= max;
}
/** Is this key already over its limit? (does not count) */
export async function blocked(key: string, max: number): Promise<boolean> {
  const r = await q1<any>('select count from rate_limits where key=$1 and reset_at > now()', [key]);
  return !!r && r.count >= max;
}
export const clear = (key: string) => q('delete from rate_limits where key=$1', [key]);
