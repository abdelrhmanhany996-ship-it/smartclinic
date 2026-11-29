import { NextRequest, NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { assertSameOrigin } from '@/lib/api';
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try { assertSameOrigin(req); } catch { return NextResponse.json({ error: 'Cross-site request blocked' }, { status: 403 }); }
  const { token } = await params;
  if (/^[A-Za-z0-9_-]{16,64}$/.test(token)) await q(`update notifications set read_at=now() where read_at is null and appointment_id=(select id from appointments where token=$1)`, [token]);
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
