/**
 * UI smoke test: logs in as every role, opens every screen in Arabic + English, light + dark, desktop + phone,
 * and fails on console errors, failed requests, horizontal overflow or a crashed page.
 *   BASE_URL=http://localhost:3000 npx tsx scripts/ui-smoke.ts
 */
// @ts-nocheck — Playwright is pre-installed globally, not a project dependency
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { chromium, devices } = require('playwright');
type Page = any;

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const ROLES: Record<string, { email: string; pages: string[] }> = {
  receptionist: { email: 'reception@nilecare.demo', pages: ['/app/overview', '/app/calendar', '/app/new', '/app/queue', '/app/patients', '/app/notifications', '/app/reports', '/app/settings'] },
  doctor: { email: 'sara@nilecare.demo', pages: ['/doctor', '/doctor/patients', '/doctor/stats', '/doctor/schedule'] },
  nurse: { email: 'nurse@nilecare.demo', pages: ['/nurse', '/nurse/calendar', '/nurse/patients', '/nurse/settings'] },
  super_admin: { email: 'admin@smartclinic.app', pages: ['/admin', '/admin/clinics', '/admin/accounts', '/admin/subscriptions'] },
};
let pass = 0; const fails: string[] = [];
const ok = (c: any, m: string) => { if (c) pass++; else { fails.push(m); console.log('  ✗', m); } };

async function check(page: Page, url: string, tag: string) {
  const errs: string[] = [];
  const onC = (m: any) => { if (m.type() === 'error' && !/favicon|Failed to load resource: the server responded with a status of 401/.test(m.text())) errs.push(m.text().slice(0, 140)); };
  const onE = (e: Error) => errs.push('pageerror ' + e.message.slice(0, 140));
  const onR = (r: any) => { if (r.status() >= 500) errs.push(`HTTP ${r.status()} ${r.url().replace(BASE, '')}`); };
  page.on('console', onC); page.on('pageerror', onE); page.on('response', onR);
  const t0 = Date.now();
  await page.goto(BASE + url, { waitUntil: 'networkidle' }).catch((e) => errs.push('nav ' + e.message.slice(0, 80)));
  await page.waitForTimeout(400);
  const ms = Date.now() - t0;
  const info = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, crashed: /Application error|Something went wrong|حدث خطأ/.test(document.body.innerText), h1: !!document.querySelector('h1'), path: location.pathname }));
  page.off('console', onC); page.off('pageerror', onE); page.off('response', onR);
  ok(errs.length === 0, `${tag} ${url}: ${errs.join(' | ')}`);
  ok(info.overflow <= 1, `${tag} ${url}: horizontal overflow ${info.overflow}px`);
  ok(!info.crashed, `${tag} ${url}: error screen shown`);
  ok(info.path === url, `${tag} ${url}: redirected to ${info.path}`);
  ok(ms < 8000, `${tag} ${url}: slow load ${ms}ms`);
  return ms;
}

async function main() {
  console.log('UI smoke →', BASE);
  const browser = await chromium.launch();
  const times: number[] = [];
  for (const [role, cfg] of Object.entries(ROLES)) {
    for (const vp of ['desktop', 'phone'] as const) {
      for (const lang of ['ar', 'en']) {
        const theme = lang === 'ar' ? 'dark' : 'light';
        const ctx = await browser.newContext(vp === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1366, height: 860 } });
        const host = new URL(BASE).hostname;
        await ctx.addCookies([{ name: 'sc_lang', value: lang, domain: host, path: '/' }, { name: 'sc_locale', value: lang, domain: host, path: '/' }, { name: 'sc_theme', value: theme, domain: host, path: '/' }]);
        const page = await ctx.newPage();
        const pw = role === 'super_admin' ? 'Admin@123' : 'Demo@123';
        const r = await page.request.post(BASE + '/api/auth/login', { data: { email: cfg.email, password: pw }, headers: { Origin: BASE } });
        ok(r.status() === 200, `${role} login (${r.status()})`);
        const tag = `[${role}/${vp}/${lang}/${theme}]`;
        for (const p of cfg.pages) times.push(await check(page, p, tag));
        await ctx.close();
      }
    }
  }
  // public pages
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  for (const p of ['/login', '/t/demo-ahmed-A105-track-link-xyz']) times.push(await check(page, p, '[public]'));
  // sign-out flow
  const r = await page.request.post(BASE + '/api/auth/login', { data: { email: 'nurse@nilecare.demo', password: 'Demo@123' }, headers: { Origin: BASE } }); ok(r.status() === 200, 'login for sign-out test');
  await page.goto(BASE + '/nurse', { waitUntil: 'networkidle' });
  const out = page.getByRole('button', { name: /sign out|تسجيل الخروج/i }).first();
  if (await out.count()) { await out.click(); await page.waitForURL(/\/login/, { timeout: 8000 }).catch(() => {}); ok(page.url().includes('/login'), `sign-out returns to login (${page.url()})`); await page.goto(BASE + '/nurse'); ok(page.url().includes('/login'), 'after sign-out the workspace is closed'); }
  else ok(false, 'sign-out button not found');
  await browser.close();
  times.sort((a, b) => a - b);
  console.log(`\n${pass} UI checks passed, ${fails.length} failed. Page loads: median ${times[Math.floor(times.length / 2)]}ms, p95 ${times[Math.floor(times.length * 0.95)]}ms, ${times.length} page views.`);
  if (fails.length) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(2); });
export {};
