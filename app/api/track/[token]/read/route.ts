import { NextRequest, NextResponse } from 'next/server';
import { db, findOne } from '@/lib/db';
import { assertSameOrigin } from '@/lib/api';
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try { assertSameOrigin(req); } catch { return NextResponse.json({ error: 'Cross-site request blocked' }, { status: 403 }); }
  const { token } = await params;
  const a = /^[A-Za-z0-9_-]{16,64}$/.test(token) ? await findOne('appointments', { token }) : null;
  if (a) { const s = await db.collection('notifications').where('appointment_id', '==', a.id).where('read_at', '==', null).limit(100).get(); if (!s.empty) { const b = db.batch(); const now = new Date().toISOString(); s.docs.forEach((d) => b.update(d.ref, { read_at: now })); await b.commit(); } }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
