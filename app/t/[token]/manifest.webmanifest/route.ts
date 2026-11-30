import { NextRequest, NextResponse } from 'next/server';
import { findOne, get } from '@/lib/db';
export const dynamic = 'force-dynamic';
export async function GET(_: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c = /^[A-Za-z0-9_-]{16,64}$/.test(token) ? await findOne('appointments', { token }).then((a) => (a ? get<any>('clinics', a.clinic_id) : null)) : null;
  return NextResponse.json({
    name: c ? `${c.name} — SmartClinic` : 'SmartClinic', short_name: c ? c.name.slice(0, 12) : 'SmartClinic',
    description: 'Track your clinic queue live', id: `/t/${token}`, start_url: `/t/${token}`, scope: `/t/${token}`, display: 'standalone', orientation: 'portrait',
    background_color: '#ffffff', theme_color: c?.brand_color ?? '#087E83',
    icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  }, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' } });
}
