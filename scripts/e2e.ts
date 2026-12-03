/**
 * End-to-end test of the full patient journey against a running server.
 *   npm run db:reset && npm run build && npm start   (other terminal)
 *   BASE_URL=http://localhost:3000 npm run test:e2e
 */
import './env';
import { count, findOne } from '../lib/db';
import fs from 'fs';
import { applyVoiceCommands, joinText, parseMedicine } from '../lib/voice';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c: any, m: string) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };
const addD = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Client {
  cookie = '';
  async req(path: string, body?: any, method?: string) {
    const r = await fetch(BASE + path, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    let j: any = null; try { j = await r.json(); } catch {}
    return { status: r.status, j };
  }
  async login(email: string, password: string) { const r = await this.req('/api/auth/login', { email, password }); if (r.status !== 200) throw new Error('login failed ' + email); return this; }
}
const track = async (token: string) => (await fetch(`${BASE}/api/track/${token}`)).json();
const notes = async (token: string) => (await track(token)).notifications.map((n: any) => n.kind) as string[];

async function main() {
  console.log('SmartClinic E2E →', BASE);
  console.log('\n[0] Voice dictation parser');
  const pm = (x: string, l: 'ar' | 'en') => parseMedicine(x, l); const eq = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
  ok(eq(pm('Augmentin 1 gram twice daily for 7 days after meals', 'en'), { name: 'Augmentin', dose: '1 g', frequency: 'Twice daily', duration: '7 days', notes: 'After meals' }), 'English: name, dose, frequency, duration and instructions are split correctly');
  ok(eq(pm('Panadol two tablets three times daily for 5 days', 'en'), { name: 'Panadol', dose: '2 tablets', frequency: '3 times daily', duration: '5 days', notes: '' }), 'English number words (two, three) understood');
  ok(eq(pm('Metformin 500 mg every 12 hours with food', 'en'), { name: 'Metformin', dose: '500 mg', frequency: 'Every 12 hours', duration: '', notes: 'With food' }), 'English: "every 12 hours" and "with food"');
  ok(eq(pm('أوجمنتين ألف مجم مرتين يومياً لمدة سبعة أيام بعد الأكل', 'ar'), { name: 'أوجمنتين', dose: '1000 مجم', frequency: 'مرتين يوميًا', duration: '7 أيام', notes: 'بعد الأكل' }), 'Arabic: spoken number words, tanween and original spelling of the name are handled');
  ok(eq(pm('بانادول حبتين ثلاث مرات يومياً لمدة خمسة أيام', 'ar'), { name: 'بانادول', dose: 'قرصين', frequency: '3 مرات يوميًا', duration: '5 أيام', notes: '' }), 'Arabic: "حبتين" = 2 tablets, "ثلاث مرات" = 3 times');
  ok(eq(pm('بروفين ٤٠٠ مجم كل ٨ ساعات عند اللزوم', 'ar'), { name: 'بروفين', dose: '400 مجم', frequency: 'كل 8 ساعات', duration: '', notes: 'عند اللزوم' }), 'Arabic-Indic digits (٤٠٠) and "as needed"');
  ok(eq(pm('اوتريفين بخه كل 6 ساعات لمدة اسبوع', 'ar'), { name: 'اوتريفين', dose: '1 بخة', frequency: 'كل 6 ساعات', duration: 'أسبوع', notes: '' }), 'Arabic: puff without a number, "اسبوع"');
  ok(joinText('Fever', 'comma cough') === 'Fever, cough' && joinText('fever, cough', 'period new line rest') === 'fever, cough.\nrest', 'English spoken punctuation (comma, period, new line) is converted and spaced correctly');
  ok(applyVoiceCommands('حرارة فاصلة كحة نقطة سطر جديد راحة') === 'حرارة، كحة.\nراحة', 'Arabic spoken punctuation (فاصلة، نقطة، سطر جديد) uses Arabic marks and a real new line');

  const rec = await new Client().login('reception@nilecare.demo', 'Demo@123');
  const doc = await new Client().login('sara@nilecare.demo', 'Demo@123');
  // keep the test independent of the time of day: use a zone that has the same calendar date as Cairo but a daytime clock
  const loc = (tz: string) => { const x = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date()); const g = (k: string) => x.find((y) => y.type === k)!.value; return { date: `${g('year')}-${g('month')}-${g('day')}`, min: Number(g('hour')) * 60 + Number(g('minute')) }; };
  const cairo = loc('Africa/Cairo');
  const tzPick = ['Africa/Cairo', 'Europe/London', 'America/Sao_Paulo', 'America/New_York', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Tokyo', 'Pacific/Auckland'].find((z) => { const l = loc(z); return l.date === cairo.date && l.min >= 60 && l.min <= 1200; }) ?? 'Africa/Cairo';
  await rec.req('/api/clinic', { timezone: tzPick }, 'PATCH');
  const { j: cl } = await rec.req('/api/clinic');
  const sara = cl.doctors.find((d: any) => d.code.trim() === 'A');
  const today = cl.today;
  await doc.req(`/api/doctors/${sara.id}`, { start: '00:00', end: '23:59', breakStart: null, breakEnd: null, workDays: [0, 1, 2, 3, 4, 5, 6] }, 'PATCH'); // slots available at any hour

  console.log('\n[1] Receptionist books an appointment');
  const slots = (await rec.req(`/api/slots?doctorId=${sara.id}&date=${today}`)).j.slots.filter((s: any) => s.available);
  ok(slots.length > 0, `available slots found (${slots.length})`);
  const slot = slots[slots.length - 1];
  const bk = await rec.req('/api/appointments', { fullName: 'Test Patient Ahmed', phone: '0100 555 7777', date: today, time: slot.time, doctorId: sara.id, visitType: 'consultation', channel: 'whatsapp' });
  ok(bk.status === 200 && /^A-\d+$/.test(bk.j.ticket), `queue number generated: ${bk.j.ticket}`);
  const token = bk.j.token;
  ok(token.length >= 24 && bk.j.link.endsWith('/t/' + token), 'unique secure tracking link generated');
  ok(bk.j.whatsappUrl.startsWith('https://wa.me/201005557777?text='), 'WhatsApp deep link targets patient number');
  const msg = decodeURIComponent(bk.j.whatsappUrl.split('text=')[1]);
  ok(['Nile Care Clinic', 'Dr. Sara Mahmoud', bk.j.ticket, bk.j.link].every((x) => msg.includes(x)), 'message has clinic, doctor, queue number and link');
  ok(bk.j.telegramUrl.startsWith('https://t.me/share/url?url='), 'Telegram share link generated');
  const dup = await rec.req('/api/appointments', { fullName: 'Someone Else', phone: '01001111111', date: today, time: slot.time, doctorId: sara.id, visitType: 'consultation', channel: 'link' });
  ok(dup.status === 409, 'double-booking the same slot is rejected');

  console.log('\n[2] Patient opens private link (no login)');
  const v1 = await track(token);
  ok(v1.appointment.ticket === bk.j.ticket && v1.appointment.status === 'booked', 'tracking page shows confirmed appointment');
  ok(v1.appointment.time === slot.time && v1.queue.estimatedTime, 'original time and estimated time both present');
  const leak = ['Sara Mostafa', 'Omar Khaled', 'Lina Fouad', 'Nour Zaki', 'Youssef Adel', 'Mariam Tarek', 'Karim Nabil', '010'];
  ok(!leak.some((n) => JSON.stringify(v1).includes(n)), "no other patient's personal data in patient payload");
  ok((await fetch(`${BASE}/api/track/not-a-real-token-123456789`)).status === 404, 'invalid token → 404');
  let ahead = v1.queue.ahead; console.log('     patients ahead:', ahead);
  ok(ahead >= 2, 'patient has people ahead of them');
  ok((await notes(token)).includes('confirmed'), 'confirmation notification stored');

  console.log('\n[3] Realtime: SSE stream open on patient link');
  const ac = new AbortController(); let refreshes = 0;
  fetch(`${BASE}/api/track/${token}/events`, { signal: ac.signal }).then(async (r) => { const rd = r.body!.getReader(); const dec = new TextDecoder(); for (;;) { const { value, done } = await rd.read(); if (done) break; refreshes += (dec.decode(value).match(/event: refresh/g) ?? []).length; } }).catch(() => {});
  await sleep(500);

  console.log('\n[4] Start Visit updates patient queue live');
  const queue = async () => (await rec.req(`/api/queue?doctorId=${sara.id}&date=${today}`)).j;
  let qs = await queue();
  const cur = qs.items.find((i: any) => i.status === 'in_consultation');
  if (cur) ok((await rec.req(`/api/appointments/${cur.id}/action`, { action: 'end' })).status === 200, `ended consultation ${cur.ticket}`);
  qs = await queue();
  const nextW = qs.items.filter((i: any) => ['booked', 'checked_in'].includes(i.status)).sort((a: any, b: any) => a.ahead - b.ahead)[0];
  const before = (await track(token)).queue.ahead;
  const r0 = refreshes;
  ok((await rec.req(`/api/appointments/${nextW.id}/action`, { action: 'start' })).status === 200, `Start Visit → ${nextW.ticket}`);
  await sleep(600);
  const after = (await track(token)).queue.ahead;
  ok(after === before - 1, `patients ahead decreased ${before} → ${after}`);
  ok(refreshes > r0, 'SSE pushed refresh to patient without polling');
  ok((await track(token)).queue.nowServing === nextW.ticket, 'patient sees "now serving" ticket');
  const second = await rec.req(`/api/appointments/${qs.items.find((i: any) => ['booked', 'checked_in'].includes(i.status) && i.id !== nextW.id).id}/action`, { action: 'start' });
  ok(second.status === 409, 'cannot start a second consultation while doctor is busy');

  console.log('\n[5] Smart delay management');
  const t0 = (await track(token)).queue.estimatedTime;
  ok((await doc.req(`/api/doctors/${sara.id}`, { avg: 180 }, 'PATCH')).status === 200, 'doctor sets avg consultation to 180 min (consultations run very long)');
  await sleep(500);
  const v2 = await track(token);
  const mins = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
  ok(mins(v2.queue.estimatedTime) !== mins(t0), `estimate recalculated ${t0} → ${v2.queue.estimatedTime}`);
  ok(v2.queue.delayMin >= 10, `delay shown: +${v2.queue.delayMin} min; original booked time kept: ${v2.appointment.time}`);
  ok(v2.appointment.time === slot.time, 'original booking time unchanged');
  ok((await notes(token)).includes('delay'), 'delay notification sent to patient');
  await doc.req(`/api/doctors/${sara.id}`, { avg: 15 }, 'PATCH');

  console.log('\n[6] Upcoming-turn notification (configurable threshold)');
  for (let i = 0; i < 20; i++) {
    const t = await track(token); if (t.queue.ahead <= 1) break;
    qs = await queue(); const c = qs.items.find((x: any) => x.status === 'in_consultation'); if (c) await doc.req(`/api/appointments/${c.id}/action`, { action: 'end' });
    qs = await queue(); const n = qs.items.filter((x: any) => ['booked', 'checked_in'].includes(x.status)).sort((a: any, b: any) => a.ahead - b.ahead)[0];
    if (n.id === (await findOne('appointments', { token }))!.id) break;
    await rec.req(`/api/appointments/${n.id}/action`, { action: 'start' });
  }
  const v3 = await track(token);
  ok(v3.queue.ahead === 1, 'exactly one patient ahead');
  ok((await notes(token)).includes('upcoming'), '"Your turn is approaching" notification sent');
  const cnt = async () => (await notes(token)).filter((k) => k === 'upcoming').length;
  ok((await cnt()) === 1, 'upcoming notification sent only once');
  // threshold is configurable
  ok((await rec.req('/api/clinic', { settings: { notify_ahead_threshold: 3 } }, 'PATCH')).status === 200, 'clinic changes notification threshold to 3');
  await rec.req('/api/clinic', { settings: { notify_ahead_threshold: 1 } }, 'PATCH');

  console.log('\n[7] Doctor permissions');
  const meds = await doc.req('/api/meds'); ok(meds.status === 200 && Array.isArray(meds.j), 'doctor gets medicine-name suggestions from own history');
  ok((await rec.req('/api/meds')).status === 403, 'reception cannot read the medicine suggestions');
  const omar = cl.doctors.find((d: any) => d.code.trim() === 'B');
  const oq = (await rec.req(`/api/queue?doctorId=${omar.id}&date=${today}`)).j.items.find((i: any) => ['booked', 'checked_in'].includes(i.status));
  ok((await doc.req(`/api/appointments/${oq.id}/action`, { action: 'cancel' })).status === 403, "doctor cannot cancel another doctor's patient");
  ok((await doc.req(`/api/appointments/${nextW.id}/action`, { action: 'check_in' })).status === 403, 'doctor cannot do reception-only actions (check-in)');
  ok((await doc.req('/api/appointments', { fullName: 'X Y', phone: '01000000000', date: today, time: '10:00', doctorId: omar.id, visitType: 'consultation', channel: 'link' })).status === 403, "doctor cannot book into another doctor's queue");
  const dreg = await doc.req('/api/appointments', { fullName: 'Doctor Added', phone: '01055500011', date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10), doctorId: sara.id, visitType: 'xray', channel: 'telegram', birthDate: '1985-02-02', gender: 'male', reason: 'Chest X-ray, bring old films', allergies: 'Latex', chronic: 'Hypertension', bloodType: 'B+', notes: 'Prefers morning visits' });
  ok(dreg.status === 200 || (dreg.j?.error ?? '').includes('off'), 'add-patient flow: doctor registers patient + visit (first free time)');
  const off = await doc.req('/api/appointments', { fullName: 'Off Grid', phone: '01055500022', date: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10), time: '10:22', doctorId: sara.id, visitType: 'consultation', channel: 'link' });
  ok(off.status === 200 && off.j.time === '10:22', 'booking accepts a typed time that is not on the 15-min grid (10:22)');
  const early = await doc.req('/api/appointments', { fullName: 'Too Early', phone: '01055500033', date: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10), time: '23:59', doctorId: sara.id, visitType: 'consultation', channel: 'link' });
  ok(early.status === 409 && /working hours/i.test(early.j.error), 'time outside working hours gives a clear error naming the hours');
  if (dreg.status === 200) {
    const pr = (await doc.req(`/api/patients/${dreg.j.patientId}`)).j.patient;
    ok(pr.allergies === 'Latex' && pr.chronic === 'Hypertension' && pr.bloodType === 'B+' && pr.notes === 'Prefers morning visits', 'add form saves the same data fields as the edit form (allergies, chronic, blood type, notes)');
    ok(dreg.j.telegramUrl.startsWith('https://t.me/share/url') && dreg.j.link.includes('/t/'), 'telegram message with the patient app link is ready');
    const tv = await track(dreg.j.token); ok(tv.appointment.reason === 'Chest X-ray, bring old films' && tv.appointment.visitType === 'xray', 'visit details (X-ray note) saved and visible in patient app');
    ok((await doc.req(`/api/appointments/${dreg.j.id}/action`, { action: 'reschedule', date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10), time: '10:07' })).status === 200, 'doctor postpones with a typed time (10:07)');
    ok((await track(dreg.j.token)).appointment.time === '10:07', 'patient app shows the new typed time');
    ok((await doc.req(`/api/appointments/${dreg.j.id}`, { visitType: 'lab', reason: 'Updated from the edit dialog' }, 'PATCH')).status === 200, 'edit dialog: doctor updates visit type and details of the active visit');
    const tv2 = await track(dreg.j.token); ok(tv2.appointment.reason === 'Updated from the edit dialog' && tv2.appointment.visitType === 'lab', 'patient app shows the updated visit details');
    ok((await doc.req(`/api/appointments/${oq.id}`, { reason: 'x' }, 'PATCH')).status === 403, "doctor cannot edit another doctor's visit");
    ok((await doc.req(`/api/appointments/${dreg.j.id}/action`, { action: 'reschedule', time: '23:59' })).status === 409, 'typed time outside working hours is rejected');
    ok((await doc.req(`/api/appointments/${dreg.j.id}/action`, { action: 'cancel' })).status === 200 && (await track(dreg.j.token)).appointment.status === 'cancelled', 'doctor cancels the booking');
  }

  console.log('\n[8] Your turn → complete');
  qs = await queue(); const c2 = qs.items.find((x: any) => x.status === 'in_consultation'); if (c2) await doc.req(`/api/appointments/${c2.id}/action`, { action: 'end' });
  const me = (await findOne('appointments', { token }))!.id;
  ok((await doc.req(`/api/appointments/${me}/action`, { action: 'start' })).status === 200, 'doctor starts consultation for test patient');
  await sleep(300);
  const v4 = await track(token);
  ok(v4.appointment.status === 'in_consultation' && (await notes(token)).includes('your_turn'), 'patient status "in consultation" + "your turn" notification');
  ok((await doc.req(`/api/appointments/${me}/action`, { action: 'end' })).status === 200, 'doctor ends consultation');
  const v5 = await track(token);
  ok(v5.appointment.status === 'completed' && (await notes(token)).includes('completed'), 'appointment completed, patient notified');
  ac.abort();

  console.log('\n[9] Other receptionist actions');
  let day = today, s2: any[] = [];
  for (let i = 1; i < 10 && s2.length < 8; i++) { day = new Date(Date.now() + i * 86400000).toISOString().slice(0, 10); s2 = (await rec.req(`/api/slots?doctorId=${sara.id}&date=${day}`)).j.slots.filter((s: any) => s.available); }
  const mk = async (n: string, ph: string, i: number) => (await rec.req('/api/appointments', { fullName: n, phone: ph, date: day, time: s2[i].time, doctorId: sara.id, visitType: 'follow_up', channel: 'telegram' })).j;
  const a1 = await mk('Cancel Me', '01012345671', s2.length - 1), a2 = await mk('No Show', '01012345672', s2.length - 2), a3 = await mk('Skip Me', '01012345673', s2.length - 3), a4 = await mk('Move Me', '01012345674', s2.length - 4);
  ok((await rec.req(`/api/appointments/${a1.id}/action`, { action: 'cancel' })).status === 200 && (await track(a1.token)).appointment.status === 'cancelled', 'cancel → patient sees cancelled');
  ok((await rec.req(`/api/appointments/${a2.id}/action`, { action: 'no_show' })).status === 200, 'mark no-show');
  ok((await rec.req(`/api/appointments/${a3.id}/action`, { action: 'check_in' })).status === 200 && (await rec.req(`/api/appointments/${a3.id}/action`, { action: 'skip' })).status === 200 && (await rec.req(`/api/appointments/${a3.id}/action`, { action: 'recall' })).status === 200, 'check-in → skip → recall');
  const rs = await rec.req(`/api/appointments/${a4.id}/action`, { action: 'reschedule', date: day, time: s2[0].time }); const t4 = await track(a4.token);
  ok(rs.status === 200 && t4.appointment.time === s2[0].time && (await rec.req(`/api/appointments/${a4.id}/share`)).j.token === a4.token, 'reschedule keeps the same private link, new time + ticket');
  ok((await rec.req(`/api/appointments/${a1.id}/action`, { action: 'start' })).status === 409, 'illegal transition rejected');

  console.log('\n[9b] Patient records & prescriptions');
  const np = await rec.req('/api/patients', { fullName: 'Records Patient', phone: '01099887766', channel: 'whatsapp', birthDate: '1990-05-01', gender: 'female' });
  ok(np.status === 200, 'reception adds a patient directly');
  ok((await rec.req('/api/patients', { fullName: 'Dup', phone: '01099887766' })).status === 409, 'duplicate phone rejected');
  const pid = np.j.id;
  ok((await doc.req(`/api/patients/${pid}`, { fullName: 'Records Patient', phone: '01099887766' }, 'PATCH')).status === 200, 'saving a patient with the same number in local format is not a conflict');
  const clash = await doc.req(`/api/patients/${pid}`, { phone: '01055500011' }, 'PATCH');
  ok(clash.status === 409 && /Doctor Added/.test(clash.j.error), 'changing to another patient’s number is refused and names that patient');
  ok((await doc.req(`/api/patients/${pid}`, { allergies: 'Aspirin', chronic: 'Asthma', bloodType: 'A+' }, 'PATCH')).status === 200, 'doctor records allergies / chronic conditions');
  ok((await rec.req(`/api/patients/${pid}`)).j.patient.allergies === undefined, 'reception cannot see medical fields');
  ok((await doc.req(`/api/patients?q=Records`)).j.some((p: any) => p.id === pid), 'doctor can search patients');
  ok((await rec.req(`/api/patients/${pid}/prescriptions`, { items: [], send: true, diagnosis: 'x' })).status === 403, 'reception cannot write prescriptions');
  const rxBody = { diagnosis: 'Common cold', items: [{ name: 'Panadol', dose: '500mg', frequency: 'Every 8h', duration: '3 days' }], orders: [{ kind: 'lab', name: 'CBC' }, { kind: 'imaging', name: 'Chest X-ray' }], advice: 'Rest and fluids', followUpDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), send: true };
  ok((await doc.req(`/api/patients/${pid}/prescriptions`, { items: [], send: true })).status === 422, 'empty prescription rejected');
  ok((await doc.req(`/api/patients/${pid}/prescriptions`, { ...rxBody, orders: [{ kind: 'dental', name: 'x' }] })).status === 422, 'invalid test/imaging kind rejected');
  const rx = await doc.req(`/api/patients/${pid}/prescriptions`, rxBody); ok(rx.status === 200, 'doctor saves & sends prescription');
  const pb = (await rec.req('/api/appointments', { fullName: 'Records Patient', phone: '01099887766', date: day, time: s2[s2.length - 5].time, doctorId: sara.id, visitType: 'consultation', channel: 'whatsapp' })).j;
  const pt = await track(pb.token);
  ok(pt.record.prescriptions.length === 1 && pt.record.prescriptions[0].items[0].name === 'Panadol', 'patient app shows the full prescription');
  ok(pt.record.prescriptions[0].orders.length === 2 && pt.record.prescriptions[0].orders.some((o: any) => o.kind === 'imaging' && o.name === 'Chest X-ray'), 'prescription carries lab tests and imaging to the patient app');
  ok(pt.record.followUps.length === 1 && pt.record.upcoming.length >= 1, 'patient app shows follow-up and upcoming appointments');
  ok(pt.record.profile.allergies === 'Aspirin', 'patient sees own medical profile');
  ok((await doc.req(`/api/prescriptions/${rx.j.id}/send`, {})).status === 200, 'doctor re-sends prescription to the patient app');
  ok((await notes(pb.token)).includes('prescription'), 'patient notified of new prescription');
  ok(!JSON.stringify(pt).includes('Sara Mostafa'), 'record view leaks no other patient');
  const other0 = await new Client().login('reception@alnoor.demo', 'Demo@123');
  ok((await other0.req(`/api/patients/${pid}`)).status === 404, 'other clinic cannot open this patient');
  const doc2 = await new Client().login('laila@alnoor.demo', 'Demo@123');
  ok((await doc2.req(`/api/patients/${pid}/prescriptions`)).j.length === 0, "other clinic's doctor cannot read these prescriptions");
  ok((await doc2.req(`/api/prescriptions/${rx.j.id}/send`, {})).status === 404, "other clinic cannot send this prescription");

  console.log('\n[9c] Clinic schedule: open days, hours, holidays');
  const hd = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  ok((await rec.req('/api/clinic', { settings: { holidays: [{ date: hd, note: 'Test holiday' }] } }, 'PATCH')).status === 200, 'reception adds a holiday');
  const hs = (await rec.req(`/api/slots?doctorId=${sara.id}&date=${hd}`)).j; ok(hs.dayOff === true && hs.reason === 'holiday', 'holiday: no slots, reason = holiday');
  const hb = await rec.req('/api/appointments', { fullName: 'Holiday Try', phone: '01055500044', date: hd, time: '10:00', doctorId: sara.id, visitType: 'consultation', channel: 'link' });
  ok(hb.status === 409 && /holiday/i.test(hb.j.error), 'booking on a holiday is stopped');
  ok((await rec.req('/api/clinic', { settings: { holidays: [] } }, 'PATCH')).status === 200 && (await rec.req(`/api/slots?doctorId=${sara.id}&date=${hd}`)).j.dayOff === false, 'removing the holiday re-opens the date');
  const dwk = new Date(hd + 'T12:00:00Z').getUTCDay();
  const sched = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ open: d !== dwk, from: '12:00', to: '14:00' }));
  ok((await rec.req('/api/clinic', { settings: { schedule: sched } }, 'PATCH')).status === 200, 'reception sets clinic hours 12:00–14:00 and closes one weekday');
  const cs = (await rec.req(`/api/slots?doctorId=${sara.id}&date=${hd}`)).j; ok(cs.dayOff === true && cs.reason === 'clinic_closed', 'closed weekday: no slots');
  const od = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10); const odw = new Date(od + 'T12:00:00Z').getUTCDay();
  if (odw !== dwk) { const os = (await rec.req(`/api/slots?doctorId=${sara.id}&date=${od}`)).j; ok(os.window.from === '12:00' && os.window.to === '14:00' && os.slots.every((x: any) => x.time >= '12:00' && x.time < '14:00'), 'open day: slots limited to clinic hours');
    const ob = await rec.req('/api/appointments', { fullName: 'Early Bird', phone: '01055500055', date: od, time: '10:00', doctorId: sara.id, visitType: 'consultation', channel: 'link' }); ok(ob.status === 409 && /12:00/.test(ob.j.error), 'booking outside clinic hours is rejected and names the hours'); }
  ok((await rec.req('/api/clinic', { settings: { schedule: null } }, 'PATCH')).status === 200, 'schedule can be reset to doctor hours');
  ok((await doc.req('/api/clinic', { settings: { holidays: [] } }, 'PATCH')).status === 403, 'doctor cannot edit clinic schedule');

  console.log('\n[9d] Nurse role: triage & vitals');
  const nemail = 'nurse-' + Date.now().toString(36) + '@e2e.test';
  ok((await rec.req('/api/staff', { name: 'Test Nurse', email: nemail, password: 'weak1' })).status === 422, 'weak nurse password rejected');
  const nn = await rec.req('/api/staff', { name: 'Test Nurse', email: nemail, password: 'Nurse-Pass-2026' }); ok(nn.status === 200, 'reception creates a nurse account');
  ok((await doc.req('/api/staff')).status === 403, 'doctor cannot manage staff');
  const nurse = await new Client().login(nemail, 'Nurse-Pass-2026');
  const nap = (await rec.req('/api/appointments', { fullName: 'Triage Patient', phone: '01077712345', date: day, time: s2[Math.min(5, s2.length - 1)].time, doctorId: sara.id, visitType: 'consultation', channel: 'link' })).j;
  ok(!!nap.id, 'a booking exists for the nurse to triage');
  ok((await nurse.req('/api/appointments?date=' + day)).status === 200 && (await nurse.req('/api/doctors', { name: 'X Y' })).status === 403 && (await nurse.req(`/api/patients/${pid}/prescriptions`)).status === 403, 'nurse sees bookings but cannot reach doctor admin or prescriptions');
  const nb = await nurse.req('/api/appointments', { fullName: 'Nurse Booked', phone: '01066612345', date: day, time: s2[Math.min(7, s2.length - 1)].time, doctorId: sara.id, visitType: 'consultation', channel: 'link' }); ok(nb.status === 200 && !!nb.j.id, 'nurse can add a patient / booking');
  ok((await nurse.req(`/api/appointments/${nb.j.id}/share`)).status === 200, 'nurse can get the WhatsApp / Telegram link');
  ok((await nurse.req(`/api/appointments/${nb.j.id}/action`, { action: 'start' })).status === 200 && (await nurse.req(`/api/appointments/${nb.j.id}/action`, { action: 'end' })).status === 200, 'nurse can start and end a visit');
  const nb2 = await nurse.req('/api/appointments', { fullName: 'Nurse Cancel', phone: '01066612346', date: day, time: s2[Math.min(8, s2.length - 1)].time, doctorId: sara.id, visitType: 'consultation', channel: 'link' }); ok((await nurse.req(`/api/appointments/${nb2.j.id}/action`, { action: 'cancel' })).status === 200, 'nurse can cancel a booking');
  const nq = await nurse.req(`/api/queue?doctorId=${sara.id}&date=${day}`); ok(nq.status === 200 && nq.j.items.every((i: any) => !i.token), 'nurse sees the doctor queue without patient links');
  const bad = (b: any) => nurse.req(`/api/appointments/${nap.id}/vitals`, b);
  ok((await bad({})).status === 422 && (await bad({ bpSys: 80, bpDia: 90 })).status === 422 && (await bad({ bpSys: 120 })).status === 422 && (await bad({ tempC: 80 })).status === 422, 'vitals validation: empty, systolic<=diastolic, half a BP pair, impossible temperature');
  const vr = await bad({ bpSys: 150, bpDia: 95, pulse: 104, tempC: 38.4, spo2: 93, weightKg: 82, heightCm: 176, glucose: 150, complaint: 'Headache and fever' }); ok(vr.status === 200, 'nurse records vitals');
  const dv = (await doc.req(`/api/queue?doctorId=${sara.id}&date=${day}`)).j.items.find((i: any) => i.id === nap.id);
  ok(dv.status === 'checked_in' && dv.triaged && dv.vitals.bpSys === 150 && dv.vitals.complaint === 'Headache and fever', 'recording vitals checks the patient in and the doctor sees the readings');
  const rq = (await rec.req(`/api/queue?doctorId=${sara.id}&date=${day}`)).j.items.find((i: any) => i.id === nap.id);
  ok(rq.triaged === true && rq.allergies === null && rq.vitals.notes === null, 'reception sees that triage is done but not allergies / nurse notes');
  ok(!JSON.stringify(await track(nap.token)).includes('bpSys'), 'vitals are not exposed in the patient app payload');
  const npat = await nurse.req(`/api/patients/${pid}`); ok(npat.status === 200 && npat.j.prescriptions === undefined && npat.j.patient.allergies === 'Aspirin', 'nurse sees allergies/chronic but no prescriptions');
  ok((await nurse.req(`/api/patients/${nap.patientId ?? pid}/vitals`)).status === 200, 'nurse can read vitals history');
  const foreign = (await (await new Client().login('reception@alnoor.demo', 'Demo@123')).req('/api/clinic')).j.doctors[0].id; ok((await nurse.req(`/api/queue?doctorId=${foreign}&date=${today}`)).status === 404, "nurse cannot read another clinic's queue");
  ok((await nurse.req('/api/clinic/message', { ar: 'بدون رابط' }, 'PATCH')).status === 422, 'message template must contain {link}');
  ok((await doc.req('/api/clinic/message')).status === 403, 'doctor cannot edit the patient message');
  ok((await nurse.req('/api/clinic/message', { en: 'Hi {patient}, ticket {ticket} at {time}: {link} {unknown}' }, 'PATCH')).status === 200, 'nurse saves a custom message');
  const cm = (await nurse.req(`/api/appointments/${nb.j.id}/share?lang=en`)).j; ok(cm.lang === 'en' && /^Hi Nurse Booked, ticket A-\d+ at \d+:\d\d [AP]M: https?:\/\/\S+ \{unknown\}$/.test(cm.message), 'share message uses the custom template');
  const ca = (await nurse.req(`/api/appointments/${nb.j.id}/share?lang=ar`)).j; ok(ca.lang === 'ar' && ca.message.startsWith('مرحباً'), 'Arabic message still uses the default when no Arabic template is set');
  ok((await nurse.req('/api/clinic/message', { en: null }, 'PATCH')).status === 200 && (await nurse.req(`/api/appointments/${nb.j.id}/share?lang=en`)).j.message.startsWith('Hello'), 'resetting restores the default message');
  ok((await rec.req(`/api/staff/${nn.j.id}`, { active: false }, 'PATCH')).status === 200 && (await nurse.req(`/api/queue?doctorId=${sara.id}&date=${day}`)).status === 401, 'disabling a nurse revokes the session immediately');
  ok((await doc.req(`/api/appointments/${nap.id}/vitals`, { pulse: 80 })).status === 200, 'doctor can also record vitals for own patient');

  console.log('\n[9e] Server-side search, filters & pagination; monthly analysis');
  const pg1 = (await rec.req('/api/patients?page=1')).j;
  ok(pg1.items.length === 10 && pg1.size === 10 && pg1.pages === Math.ceil(pg1.total / 10) && pg1.total > 10, `patients: 10 per page, total ${pg1.total}, ${pg1.pages} pages`);
  const pgLast = (await rec.req(`/api/patients?page=${pg1.pages}`)).j; ok(pgLast.page === pg1.pages && pgLast.items.length === pg1.total - (pg1.pages - 1) * 10, 'last page holds the remainder');
  ok((await rec.req('/api/patients?page=999')).j.page === pg1.pages, 'page beyond the end is clamped');
  const names = [...pg1.items.map((x: any) => x.fullName)]; ok(names.join() === [...names].sort((a, b) => a.localeCompare(b)).join(), 'sorted by name in Firestore');
  const srch = (await rec.req('/api/patients?page=1&q=ahmed')).j; ok(srch.total >= 1 && srch.items.every((x: any) => /ahmed/i.test(x.fullName)), `search by name prefix (${srch.total} found)`);
  const byPhone = (await rec.req('/api/patients?page=1&q=01001234567')).j; ok(byPhone.total === 1 && byPhone.items[0].fullName === 'Ahmed Hassan', 'search by local phone number');
  const alg = (await doc.req('/api/patients?page=1&allergies=1')).j; ok(alg.total >= 1 && alg.items.every((x: any) => !!x.allergies), 'filter: patients with allergies');
  const algQ = (await doc.req('/api/patients?page=1&allergies=1&q=ahm')).j; ok(algQ.items.every((x: any) => !!x.allergies && /^ahm/i.test(x.fullName)), 'search + filter combined in one indexed query');
  const wk = (await rec.req(`/api/appointments?from=${addD(today, -6)}&to=${today}&page=1`)).j; ok(wk.items.length <= 10 && wk.total > 10, `appointments paged (${wk.total} in 7 days)`);
  const st = (await rec.req(`/api/appointments?from=${addD(today, -6)}&to=${today}&status=completed&page=1`)).j; ok(st.total > 0 && st.items.every((x: any) => x.status === 'completed'), 'filter appointments by status (server-side)');
  const dr = (await rec.req(`/api/appointments?from=${addD(today, -6)}&to=${today}&doctorId=${sara.id}&status=no_show`)).j; ok(Array.isArray(dr) && dr.every((x: any) => x.doctorId === sara.id && x.status === 'no_show'), 'doctor + status filters combined');
  const tk = (await rec.req(`/api/appointments?date=${today}&q=A-105`)).j; ok(tk.length === 1 && tk[0].ticket === 'A-105', 'search appointments by ticket');
  const au = (await rec.req('/api/audit?page=1')).j; ok(au.items.length <= 10 && au.total >= au.items.length && au.items.every((x: any, i: number, a: any[]) => i === 0 || a[i - 1].createdAt >= x.createdAt), 'audit log: newest first, 10 per page');
  const ap = (await rec.req('/api/audit?page=1&entity=appointment')).j; ok(ap.items.every((x: any) => x.entity === 'appointment'), 'audit log filter by entity');
  ok((await doc.req('/api/reports/ai')).status === 403, 'doctors cannot run the clinic AI analysis');
  const ai = await rec.req('/api/reports/ai?lang=ar'); ok(ai.status === 200 && typeof ai.j.text === 'string' && ai.j.text.length > 80 && /\d/.test(ai.j.text), `monthly analysis generated (${ai.j.source})`);
  ok(!/01001234567|Ahmed Hassan|Penicillin/.test(JSON.stringify(ai.j)), 'analysis contains no patient data');
  ok((await rec.req('/api/reports/ai?lang=ar')).j.createdAt === ai.j.createdAt, 'analysis is cached for the day');

  console.log('\n[10] Multi-clinic isolation');
  const other = await new Client().login('reception@alnoor.demo', 'Demo@123');
  const list = await other.req(`/api/appointments?date=${today}`);
  ok(list.j.every((a: any) => !['Ahmed', 'Sara M', 'Omar'].some((n) => a.patient.includes(n))) && list.j.length > 0, "clinic B only sees its own appointments");
  ok((await other.req(`/api/appointments/${me}/action`, { action: 'cancel' })).status === 404, "clinic B cannot act on clinic A's appointment");
  ok((await other.req(`/api/queue?doctorId=${sara.id}&date=${today}`)).status === 404, "clinic B cannot read clinic A's doctor queue");
  ok((await other.req(`/api/appointments/${me}/share`)).status === 404, "clinic B cannot get clinic A's tracking link");
  ok((await other.req('/api/patients')).j.every((p: any) => !p.fullName.includes('Ahmed')), 'patient directories are separate');
  ok((await other.req(`/api/doctors/${sara.id}`, { avg: 5 }, 'PATCH')).status === 404, "clinic B cannot edit clinic A's doctor");
  ok((await other.req('/api/admin/clinics')).status === 403, 'receptionist cannot access super admin API');
  ok((await new Client().req('/api/appointments?date=' + today)).status === 401, 'unauthenticated API access rejected');

  console.log('\n[11] Super admin');
  const adm = await new Client().login('admin@smartclinic.app', 'Admin@123');
  const cls = await adm.req('/api/admin/clinics'); ok(cls.j.length >= 2, 'lists all clinics');
  const slug = 'e2e-' + Date.now().toString(36);
  const nc = await adm.req('/api/admin/clinics', { name: 'E2E Clinic', slug, plan: 'starter', ownerName: 'Owner', ownerEmail: slug + '@e2e.test', ownerPassword: 'Passw0rd!x', language: 'en' });
  ok(nc.status === 200, 'creates a new clinic with receptionist account');
  const newRec = await new Client().login(slug + '@e2e.test', 'Passw0rd!x'); ok((await newRec.req('/api/appointments?date=' + today)).j.length === 0, 'new clinic starts empty (isolated)');
  await adm.req(`/api/admin/clinics/${nc.j.id}`, { status: 'suspended' }, 'PATCH');
  ok((await newRec.req('/api/clinic')).status === 401, 'suspended clinic loses access immediately');
  ok((await new Client().req('/api/auth/login', { email: slug + '@e2e.test', password: 'Passw0rd!x' })).status === 401, 'suspended clinic cannot log in');
  const al = (await count('audit_logs')) - (await count('audit_logs', { clinic_id: null })); ok(al > 5, `audit log recorded actions (${al} entries)`);

  console.log('\n[12] Security hardening');
  const lo = await new Client().login('nurse@nilecare.demo', 'Demo@123'); const stolen = lo.cookie; await lo.req('/api/auth/logout', {});
  const thief = new Client(); thief.cookie = stolen; ok((await thief.req('/api/queue?doctorId=' + sara.id + '&date=' + today)).status === 401, 'logout revokes the token server-side (a copied cookie stops working)');
  const post = (path: string, headers: Record<string, string>, body: any = {}) => fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: rec.cookie, ...headers }, body: JSON.stringify(body) });
  ok((await post(`/api/appointments/${me}/action`, { Origin: 'https://evil.example' }, { action: 'cancel' })).status === 403, 'CSRF: cross-origin request with a valid cookie is blocked');
  ok((await post(`/api/appointments/${me}/action`, { 'Sec-Fetch-Site': 'cross-site' }, { action: 'cancel' })).status === 403, 'CSRF: Sec-Fetch-Site cross-site is blocked');
  const lg = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'reception@nilecare.demo', password: 'Demo@123' }) });
  const ck = lg.headers.get('set-cookie') ?? ''; ok(/HttpOnly/i.test(ck) && /SameSite=lax/i.test(ck), 'session cookie is HttpOnly + SameSite=Lax');
  const pg = await fetch(BASE + '/login'); const csp = pg.headers.get('content-security-policy') ?? ''; const html = await pg.text();
  ok(/script-src[^;]*'nonce-/.test(csp) && /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp), 'CSP with per-request nonce, frame-ancestors none');
  ok(!/unsafe-inline/.test((csp.match(/script-src[^;]*/) ?? [''])[0]), 'CSP: no unsafe-inline for scripts');
  ok(/strict-transport-security/i.test([...pg.headers.keys()].join(',')) && pg.headers.get('x-frame-options') === 'DENY' && /microphone=\(self\)/.test(pg.headers.get('permissions-policy') ?? ''), 'HSTS, X-Frame-Options DENY, Permissions-Policy set');
  const nonce = (csp.match(/'nonce-([^']+)'/) ?? [])[1]; ok(!!nonce && html.includes(`nonce="${nonce}"`), 'inline theme script carries the nonce');
  let last = 0; for (let i = 0; i < 9; i++) last = (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'lockout@e2e.test', password: 'wrong-password-' + i }) })).status;
  ok(last === 429, 'account lock-out after repeated failures (works for unknown accounts too → no enumeration)');
  const tms = async (email: string) => { const t0 = Date.now(); await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'wrong-password-x' }) }); return Date.now() - t0; };
  const tKnown = Math.min(await tms('sara@nilecare.demo'), await tms('sara@nilecare.demo')), tUnknown = Math.min(await tms('nobody1@e2e.test'), await tms('nobody2@e2e.test'));
  ok(Math.abs(tKnown - tUnknown) < Math.max(40, tKnown * 0.5), `login timing is the same for known and unknown accounts (${tKnown}ms vs ${tUnknown}ms)`);
  // password change revokes other sessions
  const sslug = 'sec-' + Date.now().toString(36);
  const sc = await adm.req('/api/admin/clinics', { name: 'Sec Clinic', slug: sslug, plan: 'starter', ownerName: 'Sec Owner', ownerEmail: sslug + '@e2e.test', ownerPassword: 'Passw0rd!x', language: 'en' });
  ok((await adm.req('/api/admin/clinics', { name: 'Weak', slug: sslug + 'w', plan: 'trial', ownerName: 'Weak Owner', ownerEmail: sslug + 'w@e2e.test', ownerPassword: 'short1', language: 'en' })).status === 422, 'weak passwords are rejected when creating accounts');
  const A = await new Client().login(sslug + '@e2e.test', 'Passw0rd!x'), B = await new Client().login(sslug + '@e2e.test', 'Passw0rd!x');
  ok((await A.req('/api/auth/password', { current: 'Passw0rd!x', next: 'short' })).status === 422, 'password change rejects weak passwords');
  ok((await A.req('/api/auth/password', { current: 'wrong-current-1', next: 'Another-Pass-2026' })).status === 403, 'password change requires the current password');
  ok((await A.req('/api/auth/password', { current: 'Passw0rd!x', next: 'Another-Pass-2026' })).status === 200, 'user changes own password');
  ok((await B.req('/api/clinic')).status === 401, 'other sessions of that user are revoked immediately');
  ok((await A.req('/api/clinic')).status === 200, 'the session that changed the password stays signed in');
  ok((await new Client().req('/api/auth/login', { email: sslug + '@e2e.test', password: 'Passw0rd!x' })).status === 401, 'old password no longer works');
  ok((await new Client().req('/api/auth/password', { current: 'a', next: 'b' })).status === 401, 'password endpoint requires a session');
  // SSRF through web-push subscriptions
  const sub = (endpoint: string) => fetch(`${BASE}/api/track/${token}/push`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } }) });
  ok((await sub('http://169.254.169.254/latest/meta-data/')).status === 400, 'SSRF: cloud-metadata endpoint rejected');
  ok((await sub('https://127.0.0.1/x')).status === 400 && (await sub('https://evil.example/push')).status === 400 && (await sub('https://fcm.googleapis.com.evil.example/x')).status === 400, 'SSRF: non-push hosts (loopback, attacker domains, look-alikes) rejected');
  ok((await sub('https://fcm.googleapis.com/fcm/send/abc123')).status === 200, 'genuine push-service endpoint accepted');
  // doctors cannot reach other doctors' patients' links
  ok((await doc.req(`/api/appointments/${oq.id}/share`)).status === 403, "doctor cannot fetch another doctor's patient link");
  ok((await doc.req(`/api/queue?doctorId=${sara.id}&date=${today}`)).j.items.every((i: any) => !i.token), 'doctor queue responses contain no patient private links');
  ok((await new Client().req('/api/events')).status === 401 && (await new Client().req('/api/patients')).status === 401, 'private endpoints reject anonymous requests');
  // clinic deletion needs the slug
  ok((await adm.req(`/api/admin/clinics/${sc.j.id}`, { confirm: 'wrong' }, 'DELETE')).status === 422, 'deleting a clinic requires typing its slug');
  ok((await adm.req(`/api/admin/clinics/${sc.j.id}`, { confirm: sslug }, 'DELETE')).status === 200 && (await A.req('/api/clinic')).status === 401, 'clinic deleted with all its data; its users lose access');
  ok(/allow read, write: if false/.test(fs.readFileSync('firestore.rules', 'utf8')) && !/if true/.test(fs.readFileSync('firestore.rules', 'utf8')), 'database: Firestore security rules deny every client (server-only access)');

  await rec.req('/api/clinic', { timezone: 'Africa/Cairo' }, 'PATCH');
  console.log(`\n${fail ? '✗' : '✓'} ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
main().catch(async (e) => { console.error(e); process.exit(1); });
