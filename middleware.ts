import { NextRequest, NextResponse } from 'next/server';
import { COOKIE, homeFor, verifyToken } from '@/lib/jwt';

/** Per-request CSP nonce: scripts run only if they carry the nonce (blocks injected inline scripts). */
function csp(nonce: string) {
  const dev = process.env.NODE_ENV !== 'production';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? ' ws:' : ''}`,
    "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const s = await verifyToken(req.cookies.get(COOKIE)?.value);
  const area = pathname.startsWith('/admin') ? 'super_admin' : pathname.startsWith('/doctor') ? 'doctor' : pathname.startsWith('/nurse') ? 'nurse' : pathname.startsWith('/app') ? 'receptionist' : null;
  if (area) {
    if (!s) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(pathname)}`, req.url));
    if (s.role !== area) return NextResponse.redirect(new URL(homeFor(s.role), req.url));
  }
  if (pathname === '/login' && s) return NextResponse.redirect(new URL(homeFor(s.role), req.url));

  const nonce = btoa(crypto.randomUUID());
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp(nonce)); // Next reads the nonce from here to tag its own scripts
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp(nonce));
  return res;
}
export const config = { matcher: ['/((?!api/|_next/static|_next/image|icons/|sw\\.js|manifest\\.webmanifest|offline\\.html|favicon\\.ico).*)'] };
