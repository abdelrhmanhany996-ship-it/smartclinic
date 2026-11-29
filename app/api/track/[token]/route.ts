import { NextRequest, NextResponse } from 'next/server';
import { HttpError, trackView } from '@/lib/service';
import { blocked, clientIp, hit } from '@/lib/ratelimit';
export const dynamic = 'force-dynamic';
const H = { 'Cache-Control': 'no-store' };
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const ip = clientIp(req);
  try {
    if (await blocked(`track404:${ip}`, 40)) return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: H }); // token-guessing brake
    return NextResponse.json(await trackView((await params).token), { headers: H });
  } catch (e) {
    if (e instanceof HttpError) { if (e.status === 404) await hit(`track404:${ip}`, 40, 60); return NextResponse.json({ error: e.message }, { status: e.status, headers: H }); }
    console.error(e); return NextResponse.json({ error: 'Server error' }, { status: 500, headers: H });
  }
}
