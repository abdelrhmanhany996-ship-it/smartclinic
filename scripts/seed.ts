// Demo data for Firestore (emulator or a real project). Skips if any clinic exists.
import './env';
import crypto from 'crypto';
import { col, db, find, findOne, newId, nowIso as isoNow, searchTokens } from '../lib/db';
import { hash } from '../lib/auth';
import { DEFAULT_SETTINGS } from '../lib/queue';
import { clinicNow, fromMin, addDays } from '../lib/time';
import { normalizePhone } from '../lib/messages';

let seed = 42; const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const tok = () => crypto.randomBytes(18).toString('base64url');
const ADMIN = 'Admin@123', DEMO = 'Demo@123';
const PW = { [DEMO]: hash(DEMO), [ADMIN]: hash(ADMIN) } as Record<string, string>;

let batch = db.batch(); let ops = 0;
const put = async (c: string, id: string, data: any) => { batch.set(col(c).doc(id), { created_at: isoNow(), ...data }); if (++ops >= 400) { await batch.commit(); batch = db.batch(); ops = 0; } return id; };
const flush = async () => { if (ops) await batch.commit(); batch = db.batch(); ops = 0; };

async function user(clinicId: string | null, role: string, email: string, name: string, pw: string) {
  return put('users', newId(), { clinic_id: clinicId, role, email, password_hash: PW[pw], name, active: true, token_version: 0 });
}
async function doctor(clinicId: string, o: any) {
  const uid = await user(clinicId, 'doctor', o.email, o.name, DEMO);
  return put('doctors', newId(), { clinic_id: clinicId, user_id: uid, name: o.name, name_ar: o.nameAr, specialty: o.spec, specialty_ar: o.specAr, code: o.code, avg_duration_min: o.avg, work_start: o.start, work_end: o.end, break_start: o.bs ?? null, break_end: o.be ?? null, work_days: [0, 1, 2, 3, 4, 6], active: true });
}
const patients = new Map<string, any>();
async function patient(clinicId: string, name: string, phone: string, channel = 'whatsapp') {
  const ph = normalizePhone(phone, '20'); const k = clinicId + ph;
  if (patients.has(k)) return patients.get(k).id as string;
  const p = { id: newId(), clinic_id: clinicId, full_name: name, phone: ph, channel, birth_date: null, gender: null, allergies: null, chronic_conditions: null, blood_type: null, notes: null, search: searchTokens(name, ph, '20'), has_allergies: false, visits: 0, completed: 0, no_shows: 0, last_visit: null as string | null };
  patients.set(k, p); return p.id;
}
const counters = new Map<string, number>();
const byId = () => new Map([...patients.values()].map((p) => [p.id, p]));
async function appt(clinicId: string, doc: { id: string; code: string }, pid: string, date: string, min: number, status: string, o: any = {}) {
  const k = doc.id + '_' + date; const seq = (counters.get(k) ?? 100) + 1; counters.set(k, seq);
  const time = fromMin(min);
  const at = (m: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + m * 60000 - 2 * 3600000).toISOString(); // Cairo ≈ UTC+2 (approximate; history only)
  const ci = o.ci ?? (['checked_in', 'in_consultation', 'completed'].includes(status) ? o.nowCi ?? at(min - 10) : null);
  const st = o.st ?? (['in_consultation', 'completed'].includes(status) ? at(min + (o.late ?? 0)) : null);
  const en = o.en ?? (status === 'completed' ? at(min + (o.late ?? 0) + (o.dur ?? 15)) : null);
  const p = byId().get(pid)!; p.visits++; if (status === 'completed') p.completed++; if (status === 'no_show') p.no_shows++; if (!p.last_visit || date > p.last_visit) p.last_visit = date;
  const id = newId(); const token = o.token ?? tok();
  await put('appointments', id, { clinic_id: clinicId, doctor_id: doc.id, patient_id: pid, appt_date: date, appt_time: time, visit_type: o.vt ?? 'consultation', channel: 'whatsapp', ticket_seq: seq, ticket_code: `${doc.code}-${seq}`, token, status,
    sort_key: new Date(`${date}T${time}:00Z`).getTime() / 60000 + seq / 1000, checked_in_at: ci, started_at: st, ended_at: en, notified_est: min, notified_upcoming: status !== 'booked', notified_turn: status !== 'booked',
    created_by: null, reason: o.reason ?? null, vitals: null, p_name: p.full_name, p_phone: p.phone, p_allergies: null, p_chronic: null, p_search: [...p.search, `${doc.code.toLowerCase()}-${seq}`] });
  await put('ticket_counters', k, { n: seq, clinic_id: clinicId });
  return { id, token };
}

async function main() {
  if ((await find('clinics', {}, { limit: 1 })).length) { console.log('Database already seeded (run `npm run db:reset` to start over).'); return; }
  // never create the public demo super admin if a real one already exists (production)
  if (!(await findOne('users', { role: 'super_admin' }))) await user(null, 'super_admin', 'admin@smartclinic.app', 'Platform Owner', ADMIN);
  const c1 = newId(), c2 = newId(); const d = (n: number) => addDays(new Date().toISOString().slice(0, 10), n);
  await put('clinics', c1, { slug: 'nile-care', name: 'Nile Care Clinic', name_ar: 'عيادة نايل كير', tagline: 'Less Waiting. Better Care.', address: '12 Corniche El Nile, Maadi, Cairo', phone: '+20 2 2735 1100', email: 'hello@nilecare.demo', brand_color: '#087E83', timezone: 'Africa/Cairo', status: 'active', settings: { ...DEFAULT_SETTINGS, language: 'en' } });
  await put('clinics', c2, { slug: 'al-noor-dental', name: 'Al-Noor Dental Center', name_ar: 'مركز النور لطب الأسنان', tagline: 'Less Waiting. Better Care.', address: '45 Makram Ebeid St, Nasr City, Cairo', phone: '+20 2 2402 7788', email: 'info@alnoor.demo', brand_color: '#1D5FA8', timezone: 'Africa/Cairo', status: 'active', settings: { ...DEFAULT_SETTINGS, language: 'ar', notify_ahead_threshold: 2 } });
  await put('subscriptions', c1, { clinic_id: c1, plan: 'pro', status: 'active', max_doctors: 10, price_monthly: 1200, current_period_end: d(21) });
  await put('subscriptions', c2, { clinic_id: c2, plan: 'starter', status: 'trialing', max_doctors: 3, price_monthly: 0, current_period_end: d(9) });

  await user(c1, 'receptionist', 'reception@nilecare.demo', 'Mona Hassan', DEMO);
  await user(c2, 'receptionist', 'reception@alnoor.demo', 'Hadeer Ali', DEMO);
  const dA = { id: await doctor(c1, { email: 'sara@nilecare.demo', name: 'Dr. Sara Mahmoud', nameAr: 'د. سارة محمود', spec: 'Internal Medicine', specAr: 'الباطنة', code: 'A', avg: 15, start: '09:00', end: '21:00', bs: '14:00', be: '14:30' }), code: 'A' };
  const dB = { id: await doctor(c1, { email: 'omar@nilecare.demo', name: 'Dr. Omar Fathy', nameAr: 'د. عمر فتحي', spec: 'Pediatrics', specAr: 'الأطفال', code: 'B', avg: 20, start: '10:00', end: '20:00' }), code: 'B' };
  const dC = { id: await doctor(c2, { email: 'laila@alnoor.demo', name: 'Dr. Laila Samir', nameAr: 'د. ليلى سمير', spec: 'Orthodontics', specAr: 'تقويم الأسنان', code: 'A', avg: 30, start: '10:00', end: '20:00' }), code: 'A' };

  const now = clinicNow('Africa/Cairo');
  const base = Math.min(Math.max(Math.floor(now.min / 15) * 15, 600), 1140);
  const nowIso = new Date().toISOString();
  const names = ['Sara Mostafa', 'Omar Khaled', 'Lina Fouad', 'Nour Zaki', 'Youssef Adel', 'Mariam Tarek', 'Karim Nabil', 'Hana Gamal', 'Ali Ramadan', 'Dina Salah', 'Tamer Wagdy', 'Reem Ashraf'];
  const P: string[] = []; for (let i = 0; i < names.length; i++) P.push(await patient(c1, names[i], '010' + String(10000000 + i * 7919).slice(0, 8)));
  const ahmed = await patient(c1, 'Ahmed Hassan', '01001234567');

  await appt(c1, dA, P[0], now.date, base - 30, 'completed', { dur: 14 });
  await appt(c1, dA, P[1], now.date, base - 15, 'in_consultation', { st: nowIso, nowCi: nowIso });
  await appt(c1, dA, P[2], now.date, base, 'checked_in', { nowCi: nowIso });
  await appt(c1, dA, P[3], now.date, base + 15, 'checked_in', { nowCi: nowIso });
  const A105 = await appt(c1, dA, ahmed, now.date, base + 60, 'booked', { token: 'demo-ahmed-A105-track-link-xyz' });
  await appt(c1, dA, P[4], now.date, base + 30, 'booked');
  await appt(c1, dA, P[5], now.date, base + 45, 'booked');
  await appt(c1, dA, P[6], now.date, base + 75, 'booked', { vt: 'follow_up' });
  await appt(c1, dA, P[7], now.date, base + 90, 'booked', { vt: 'checkup' });
  await appt(c1, dB, P[8], now.date, Math.max(600, base - 20), 'completed', { dur: 20 });
  await appt(c1, dB, P[9], now.date, Math.max(600, base), 'checked_in', { nowCi: nowIso });
  await appt(c1, dB, P[10], now.date, base + 20, 'booked');
  await appt(c1, dB, P[11], now.date, base + 40, 'booked', { vt: 'follow_up' });
  await put('notifications', newId(), { clinic_id: c1, appointment_id: A105.id, audience: 'patient', kind: 'confirmed', title: 'Appointment confirmed', body: 'Your queue number is A-105', data: { ticket: 'A-105', time: fromMin(base + 60), date: now.date }, read_at: null });

  // Demo scenario: a realistic month (30 days) so reports and the AI analysis have something to read.
  const more = ['Ahmed Samir', 'Mona Adel', 'Hossam Fathy', 'Rania Magdy', 'Mostafa Ali', 'Yasmin Hany', 'Sherif Lotfy', 'Aya Mahmoud', 'Bassem Nour', 'Heba Saad', 'Walid Ezz', 'Nadia Kamal', 'Islam Reda', 'Salma Gaber', 'Ehab Morsy', 'Doaa Hamdy', 'Fady Michel', 'Marwa Tawfik'];
  for (let i = 0; i < more.length; i++) P.push(await patient(c1, more[i], '012' + String(30000000 + i * 4111).slice(0, 8)));
  const reasons = ['Fever and cough', 'Follow-up of blood pressure', 'Stomach pain', 'Headache', 'Routine check-up', 'Diabetes review', 'Back pain', 'Child vaccination advice', 'Sore throat', 'Allergy symptoms'];
  for (let dd = 1; dd <= 30; dd++) {
    const date = addDays(now.date, -dd); const dow = new Date(date + 'T12:00:00Z').getUTCDay(); if (dow === 5) continue;
    for (const doc of [dA, dB]) {
      const avg = doc === dA ? 15 : 20, n = 8 + Math.floor(rnd() * 8) + (dow === 0 ? 4 : 0); let t = 600;
      for (let i = 0; i < n; i++) {
        const r = rnd(); const pid = P[Math.floor(rnd() * P.length)];
        const status = r < 0.08 ? 'no_show' : r < 0.14 ? 'cancelled' : 'completed';
        const late = Math.floor(rnd() * 25), dur = avg + Math.floor(rnd() * 10) - 3;
        // busier evenings and Sundays, more lateness later in the day → patterns the analysis can spot
        const lateBoost = t >= 1020 ? 12 : 0, sunday = dow === 0 ? 1 : 0;
        await appt(c1, doc, pid, date, t, status, { late: late + lateBoost + sunday * 6, dur, vt: rnd() < 0.3 ? 'follow_up' : rnd() < 0.1 ? 'checkup' : 'consultation', reason: reasons[Math.floor(rnd() * reasons.length)] });
        t += avg;
      }
    }
  }
  const Q = ['Mahmoud Saeed', 'Salma Ibrahim', 'Khaled Younes', 'Nada Mourad'];
  const bT = Math.min(Math.max(Math.floor(now.min / 30) * 30, 600), 1080);
  for (let i = 0; i < Q.length; i++) {
    const pid = await patient(c2, Q[i], '011' + String(20000000 + i * 1013).slice(0, 8));
    await appt(c2, dC, pid, now.date, bT + (i - 1) * 30, i === 0 ? 'completed' : i === 1 ? 'in_consultation' : 'booked', i === 1 ? { st: nowIso, nowCi: nowIso } : {});
  }
  for (const p of patients.values()) { const { id, ...data } = p; await put('patients', id, data); }
  await flush();
  console.log(`Seeded. Demo logins (password ${DEMO}; super admin ${ADMIN}):
  admin@smartclinic.app | reception@nilecare.demo | sara@nilecare.demo | omar@nilecare.demo | reception@alnoor.demo | laila@alnoor.demo
  Patient demo link: /t/demo-ahmed-A105-track-link-xyz`);
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
