import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { q, q1 } from '@/lib/db';
import { assertSameOrigin, noStore } from '@/lib/api';
import { isAllowedPushEndpoint } from '@/lib/push';
import { clientIp, hit } from '@/lib/ratelimit';
import { HttpError } from '@/lib/service';

const b64url = /^[A-Za-z0-9_-]{8,200}={0,2}$/;
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    assertSameOrigin(req);
    const { token } = await params;
    if (!(await hit(`push:${clientIp(req)}`, 20, 600))) throw new HttpError(429, 'Too many requests');
    const b = z.object({ endpoint: z.string().url().max(600), keys: z.object({ p256dh: z.string().regex(b64url), auth: z.string().regex(b64url) }) }).safeParse(await req.json().catch(() => null));
    const a = /^[A-Za-z0-9_-]{16,64}$/.test(token) ? await q1<any>('select id from appointments where token=$1', [token]) : null;
    if (!a || !b.success || !isAllowedPushEndpoint(b.data.endpoint)) return NextResponse.json({ error: 'Invalid' }, { status: 400, headers: noStore });
    await q('insert into push_subscriptions(appointment_id,endpoint,p256dh,auth) values($1,$2,$3,$4) on conflict (endpoint) do update set appointment_id=$1, p256dh=$3, auth=$4', [a.id, b.data.endpoint, b.data.keys.p256dh, b.data.keys.auth]);
    await q('delete from push_subscriptions where appointment_id=$1 and id not in (select id from push_subscriptions where appointment_id=$1 order by id desc limit 5)', [a.id]); // cap devices per appointment
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (e: any) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status, headers: noStore });
    console.error(e); return NextResponse.json({ error: 'Server error' }, { status: 500, headers: noStore });
  }
}
