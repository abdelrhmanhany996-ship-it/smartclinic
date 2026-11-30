/** Load test: N concurrent staff + patients hammering the real endpoints for D seconds. BASE_URL=… npx tsx scripts/load.ts */
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const USERS = Number(process.env.USERS ?? 60), SECS = Number(process.env.SECS ?? 20);
async function login(email: string) { const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Demo@123' }) }); return (r.headers.get('set-cookie') ?? '').split(';')[0]; }
async function main() {
  const rc = await login('reception@nilecare.demo'), dc = await login('sara@nilecare.demo'), nc = await login('nurse@nilecare.demo');
  const cl = await (await fetch(BASE + '/api/clinic', { headers: { cookie: rc } })).json(); const d = cl.doctors[0].id, day = cl.today;
  const flows: [string, string][] = [[rc, `/api/queue?doctorId=${d}&date=${day}`], [rc, '/api/overview'], [rc, `/api/appointments?date=${day}`], [dc, '/api/queue'], [nc, `/api/queue?doctorId=${d}&date=${day}`], [rc, '/api/patients?q=a'], ['', '/api/track/demo-ahmed-A105-track-link-xyz'], [rc, `/api/slots?doctorId=${d}&date=${day}`]];
  const lat: number[] = []; const codes: Record<number, number> = {}; const end = Date.now() + SECS * 1000; let i = 0;
  await Promise.all(Array.from({ length: USERS }, async () => { while (Date.now() < end) { const [c, p] = flows[i++ % flows.length]; const t = performance.now(); try { const r = await fetch(BASE + p, { headers: c ? { cookie: c } : {} }); await r.arrayBuffer(); codes[r.status] = (codes[r.status] ?? 0) + 1; } catch { codes[0] = (codes[0] ?? 0) + 1; } lat.push(performance.now() - t); } }));
  lat.sort((a, b) => a - b); const pct = (q: number) => Math.round(lat[Math.floor(lat.length * q)]);
  const errs = Object.entries(codes).filter(([k]) => Number(k) >= 500 || k === '0').reduce((s, [, v]) => s + v, 0);
  console.log(`${USERS} concurrent users × ${SECS}s → ${lat.length} requests (${Math.round(lat.length / SECS)} req/s) · p50 ${pct(0.5)}ms · p95 ${pct(0.95)}ms · p99 ${pct(0.99)}ms · status ${JSON.stringify(codes)} · errors ${errs}`);
  if (errs) process.exit(1);
}
main();
export {};
