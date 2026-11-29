import { NextRequest, NextResponse } from 'next/server';
import { clearSession } from '@/lib/auth';
import { assertSameOrigin, noStore } from '@/lib/api';
export async function POST(req: NextRequest) {
  try { assertSameOrigin(req); } catch { return NextResponse.json({ error: 'Cross-site request blocked' }, { status: 403 }); }
  await clearSession(); return NextResponse.json({ ok: true }, { headers: noStore });
}
