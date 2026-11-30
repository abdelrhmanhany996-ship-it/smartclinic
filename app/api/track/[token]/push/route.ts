import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { col, find, findOne, hashKey, nowIso } from '@/lib/db';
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
    const a = /^[A-Za-z0-9_-]{16,64}$/.test(token) ? await findOne('appointments', { token }) : null;
    if (!a || !b.success || !isAllowedPushEndpoint(b.data.endpoint)) return NextResponse.json({ error: 'Invalid' }, { status: 400, headers: noStore });
    await col('push_subscriptions').doc(hashKey(b.data.endpoint)).set({ appointment_id: a.id, clinic_id: a.clinic_id, endpoint: b.data.endpoint, p256dh: b.data.keys.p256dh, auth: b.data.keys.auth, created_at: nowIso() });
    const subs = (await find('push_subscriptions', { appointment_id: a.id })).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
    await Promise.all(subs.slice(5).map((s) => col('push_subscriptions').doc(s.id).delete())); // cap devices per appointment
    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (e: any) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status, headers: noStore });
    console.error(e); return NextResponse.json({ error: 'Server error' }, { status: 500, headers: noStore });
  }
}
