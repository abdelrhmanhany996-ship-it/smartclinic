import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { homeFor, login, setSessionCookie } from '@/lib/auth';
import { audit, HttpError } from '@/lib/service';
import { assertSameOrigin, noStore } from '@/lib/api';
import { blocked, clear, clientIp, hit } from '@/lib/ratelimit';
import { q } from '@/lib/db';

const IP_MAX = 20, ACCT_MAX = 8, WINDOW = 15 * 60;
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const ip = clientIp(req);
    const body = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) }).safeParse(await req.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: 'Enter a valid email and password' }, { status: 422, headers: noStore });
    const email = body.data.email.toLowerCase();
    const ipKey = `login:ip:${ip}`, acctKey = `login:acct:${email}`; // lock by account too (even unknown ones, so existence is not revealed)
    if ((await blocked(ipKey, IP_MAX)) || (await blocked(acctKey, ACCT_MAX))) return NextResponse.json({ error: 'Too many attempts. Try again in a few minutes.' }, { status: 429, headers: { ...noStore, 'Retry-After': '900' } });
    const s = await login(email, body.data.password);
    if (!s) {
      await Promise.all([hit(ipKey, IP_MAX, WINDOW), hit(acctKey, ACCT_MAX, WINDOW)]);
      q('insert into audit_logs(action,entity,meta) values($1,$2,$3)', ['auth.login_failed', 'user', { ip, email: email.slice(0, 80) }]).catch(() => {});
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401, headers: noStore });
    }
    await clear(acctKey);
    await setSessionCookie(s);
    await audit({ uid: s.uid, clinicId: s.clinicId }, 'auth.login', 'user', s.uid, { ip });
    return NextResponse.json({ ok: true, home: homeFor(s.role), role: s.role }, { headers: noStore });
  } catch (e: any) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status, headers: noStore });
    console.error(e); return NextResponse.json({ error: 'Server error' }, { status: 500, headers: noStore });
  }
}
