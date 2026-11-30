import { NextRequest, NextResponse } from 'next/server';
import { clearSession, revokeCurrentSession } from '@/lib/auth';
import { assertSameOrigin, noStore } from '@/lib/api';
export async function POST(req: NextRequest) {
  try { assertSameOrigin(req); } catch { return NextResponse.json({ error: 'Cross-site request blocked' }, { status: 403 }); }
  try { await revokeCurrentSession(); } catch (e) { console.error(e); } // still clear the cookie if the DB is unreachable
  await clearSession(); return NextResponse.json({ ok: true }, { headers: noStore });
}
