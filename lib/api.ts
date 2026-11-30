import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { getSession, Role, Session } from './auth';
import { HttpError } from './service';
import { q1 } from './db';

/** Same-origin check for state-changing requests (CSRF defence in depth on top of SameSite=Lax). */
export function assertSameOrigin(req: Request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const site = req.headers.get('sec-fetch-site');
  if (site && !['same-origin', 'none'].includes(site)) throw new HttpError(403, 'Cross-site request blocked');
  const origin = req.headers.get('origin');
  if (origin) {
    let host = ''; try { host = new URL(origin).host; } catch {}
    const mine = req.headers.get('x-forwarded-host') || req.headers.get('host');
    if (!host || host !== mine) throw new HttpError(403, 'Cross-site request blocked');
  }
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > 262144) throw new HttpError(413, 'Request too large'); // bounds validation cost (oversized collections)
}
export const noStore = { 'Cache-Control': 'no-store, max-age=0' };

type Ctx<P> = { user: Session; req: NextRequest; params: P };
/** Auth + role guard + CSRF guard + uniform error handling. Every staff handler gets a verified session; clinic scoping comes from user.clinicId only. */
export function route<P = Record<string, string>>(roles: Role[] | null, fn: (c: Ctx<P>) => Promise<unknown>) {
  return async (req: NextRequest, { params }: { params: Promise<P> }) => {
    try {
      assertSameOrigin(req);
      const user = await getSession();
      if (roles) {
        if (!user) throw new HttpError(401, 'Unauthorized');
        if (!roles.includes(user.role)) throw new HttpError(403, 'Forbidden');
        if (user.role !== 'super_admin' && !user.clinicId) throw new HttpError(403, 'No clinic');
        // The cookie is only a claim: re-check against the database on every request (revocation, role/clinic changes, suspension)
        const live = await q1<any>(`select u.active, u.role, u.clinic_id, u.token_version, c.status, exists(select 1 from revoked_sessions r where r.jti=$2) revoked from users u left join clinics c on c.id=u.clinic_id where u.id=$1`, [user.uid, user.jti ?? null]);
        if (!live?.active || live.revoked || !user.jti || live.status === 'suspended' || live.token_version !== user.tv || live.role !== user.role || (live.clinic_id ?? null) !== (user.clinicId ?? null)) throw new HttpError(401, 'Session expired');
      }
      const out = await fn({ user: user as Session, req, params: await params });
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true }, { headers: noStore });
    } catch (e: any) {
      if (e instanceof ZodError) return NextResponse.json({ error: (e.issues[0]?.path.join('.') || 'input') + ': ' + e.issues[0]?.message }, { status: 422, headers: noStore });
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status, headers: noStore });
      if (e?.code === '23505') return NextResponse.json({ error: 'Already exists' }, { status: 409, headers: noStore });
      // Malformed input must never surface as a 500 (or leak database details): bad JSON, and Postgres data-exception class 22 (bad uuid/date/number) or a dangling reference.
      if (e instanceof SyntaxError) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: noStore });
      if (typeof e?.code === 'string' && (e.code.startsWith('22') || e.code === '23503' || e.code === '23502' || e.code === '23514')) return NextResponse.json({ error: 'Invalid input' }, { status: 400, headers: noStore });
      console.error(e);
      return NextResponse.json({ error: 'Server error' }, { status: 500, headers: noStore });
    }
  };
}
export const STAFF: Role[] = ['receptionist', 'doctor'];
export const RECEPTION: Role[] = ['receptionist'];
export const CLINICAL: Role[] = ['doctor', 'nurse'];
export const ALL_STAFF: Role[] = ['receptionist', 'doctor', 'nurse'];
