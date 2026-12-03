import crypto from 'crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { col, count, find, findOne, get, insert, newId, nowIso, searchTokens, set, tx, update } from './db';
import { emit, liveSeq } from './events';
import { pushToAppointment } from './push';
import { computeQueue, DEFAULT_SETTINGS, durationFor, LIVE, QItem, Status } from './queue';
import { addDays, clinicNow, fromMin, isDate, toMin } from './time';
import { effectiveWindow } from './schedule';
import { notifText } from './notiftext';
import { confirmationMessage, normalizePhone, telegramUrl, whatsappUrl, Lang } from './messages';
import type { Session } from './auth';
import { patientRecord } from './records';

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const bad = (m: string, s = 400) => new HttpError(s, m);
const ACTIVE: Status[] = ['booked', 'checked_in', 'in_consultation', 'completed', 'skipped'];

/* ---------- clinic (cached briefly per instance; every edit on this instance clears it) ---------- */
const g = globalThis as unknown as { __clinicCache?: Map<string, { at: number; c: any }>; __dayCache?: Map<string, { seq: number; at: number; rows: any[] }> };
const clinicCache = (g.__clinicCache ??= new Map());
export const forgetClinic = (id: string) => clinicCache.delete(id);
export async function getClinic(clinicId: string) {
  const hit = clinicCache.get(clinicId);
  if (hit && Date.now() - hit.at < 10_000) return structuredClone(hit.c);
  const c = await get<any>('clinics', clinicId);
  if (!c) throw bad('Clinic not found', 404);
  c.settings = { ...DEFAULT_SETTINGS, ...(c.settings || {}) };
  const stored: any[] = Array.isArray(c.settings.visit_types) ? c.settings.visit_types : [];
  c.settings.visit_types = [...DEFAULT_SETTINGS.visit_types, ...stored.filter((v) => !DEFAULT_SETTINGS.visit_types.some((d) => d.key === v.key))];
  clinicCache.set(clinicId, { at: Date.now(), c });
  return structuredClone(c);
}
export async function audit(s: Pick<Session, 'uid'> & { clinicId: string | null }, action: string, entity: string, entityId: string | null, meta: object = {}, t?: Transaction) {
  await insert('audit_logs', { clinic_id: s.clinicId ?? null, user_id: s.uid ?? null, action, entity, entity_id: entityId, meta: JSON.parse(JSON.stringify(meta ?? {})) }, newId(), t);
}
const newToken = () => crypto.randomBytes(18).toString('base64url');
export const trackLink = (token: string) => `${(process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '')}/t/${token}`;

/** A doctor's appointments for one day — cached until the clinic's change counter moves. */
async function dayRows(clinicId: string, doctorId: string, date: string): Promise<any[]> {
  const cache = (g.__dayCache ??= new Map());
  const key = `${clinicId}|${doctorId}|${date}`;
  const seq = await liveSeq(clinicId);
  const c = cache.get(key);
  if (c && c.seq === seq && Date.now() - c.at < 60_000) return c.rows;
  const rows = (await find('appointments', { clinic_id: clinicId, doctor_id: doctorId, appt_date: date })).sort((a, b) => a.sort_key - b.sort_key || a.ticket_seq - b.ticket_seq);
  cache.set(key, { seq, at: Date.now(), rows });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return rows;
}

/* ---------- slots ---------- */
export async function listSlots(clinicId: string, doctorId: string, date: string) {
  if (!isDate(date)) throw bad('Invalid date');
  const clinic = await getClinic(clinicId);
  const d = await get<any>('doctors', doctorId);
  if (!d || d.clinic_id !== clinicId || !d.active) throw bad('Doctor not found', 404);
  const win = effectiveWindow(clinic, d, date);
  if (!win.open) return { slots: [], dayOff: true, reason: win.reason, window: null as null | { from: string; to: string } };
  const rows = (await dayRows(clinicId, doctorId, date)).filter((a) => ACTIVE.includes(a.status));
  const cap = clinic.settings.slot_capacity ?? 1;
  const now = clinicNow(clinic.timezone);
  const step = d.avg_duration_min;
  const slots: { time: string; available: boolean; reason?: string }[] = [];
  const bs = d.break_start ? toMin(d.break_start) : null, be = d.break_end ? toMin(d.break_end) : null;
  for (let m = win.start; m + step <= win.end; m += step) {
    const time = fromMin(m);
    const n = rows.filter((a) => a.appt_time === time).length;
    let reason: string | undefined;
    if (bs != null && be != null && m < be && m + step > bs) reason = 'break';
    else if (date < now.date || (date === now.date && m < now.min - 5)) reason = 'past';
    else if (n >= cap) reason = 'booked';
    slots.push({ time, available: !reason, reason });
  }
  return { slots, dayOff: false, reason: undefined as string | undefined, window: { from: fromMin(win.start), to: fromMin(win.end) } as null | { from: string; to: string } };
}

/** Free-typed time: inside working hours, not in the break, not in the past (the capacity check runs inside the booking transaction). */
function assertTimeOk(clinic: any, doc: any, date: string, time: string) {
  if (!isDate(date) || !/^\d{2}:\d{2}$/.test(time)) throw bad('Invalid date/time');
  const m = toMin(time);
  const win = effectiveWindow(clinic, doc, date);
  if (!win.open) throw bad(win.reason === 'holiday' ? 'The clinic is closed on this date (holiday)' : win.reason === 'clinic_closed' ? 'The clinic is closed on this day' : 'Doctor is off on this day', 409);
  if (m < win.start || m >= win.end) throw bad(`Outside working hours (${fromMin(win.start)}–${fromMin(win.end)})`, 409);
  if (doc.break_start && doc.break_end && m >= toMin(doc.break_start) && m < toMin(doc.break_end)) throw bad('Doctor is on break at this time', 409);
  const now = clinicNow(clinic.timezone);
  if (date < now.date || (date === now.date && m < now.min - 5)) throw bad('This time has passed', 409);
}
/** Inside a transaction: the slot still has room, and the next ticket number for that doctor/day (counter doc serialises concurrent bookings). */
async function reserve(t: Transaction, clinic: any, doctorId: string, date: string, time: string, excludeId: string | null) {
  const ref = col('ticket_counters').doc(`${doctorId}_${date}`);
  const ctr = await t.get(ref);
  const same = await find('appointments', { doctor_id: doctorId, appt_date: date, appt_time: time }, { t });
  if (same.filter((a) => a.id !== excludeId && ACTIVE.includes(a.status)).length >= (clinic.settings.slot_capacity ?? 1)) throw bad('This time is already booked', 409);
  const seq = ((ctr.get('n') as number | undefined) ?? 100) + 1;
  return { seq, commit: () => t.set(ref, { n: seq, clinic_id: clinic.id }, { merge: true }) };
}

/** Add-patient flow: book the visit; when no time is given, take the first free slot of that day. */
export async function registerVisit(s: Session, input: Omit<NewAppt, 'time'> & { time?: string | null }) {
  let time = input.time;
  if (!time) {
    const { slots } = await listSlots(s.clinicId!, input.doctorId, input.date);
    time = slots.find((x) => x.available)?.time;
    if (!time) throw bad('No free time on this date. Pick another date.', 409);
  }
  return createAppointment(s, { ...input, time });
}

/* ---------- queue snapshot ---------- */
export async function queueSnapshot(clinicId: string, doctorId: string, date: string) {
  const clinic = await getClinic(clinicId);
  const doc = await get<any>('doctors', doctorId);
  if (!doc || doc.clinic_id !== clinicId) throw bad('Doctor not found', 404);
  const rows = await dayRows(clinicId, doctorId, date);
  const now = clinicNow(clinic.timezone);
  const avg = effectiveAvg(doc, rows);
  const vt = clinic.settings.visit_types;
  const items: QItem[] = rows.map((r) => ({ id: r.id, status: r.status, sortKey: r.sort_key, scheduledMin: toMin(r.appt_time), durationMin: durationFor(avg, r.visit_type, vt), startedAtMs: r.started_at ? new Date(r.started_at).getTime() : null }));
  const live = date === now.date;
  const est = live ? computeQueue(items, now.min, now.ms) : new Map();
  const list = rows.map((r) => {
    const e = est.get(r.id);
    const scheduledMin = toMin(r.appt_time);
    return {
      id: r.id, ticket: r.ticket_code, patient: r.p_name, phone: r.p_phone, patientId: r.patient_id, time: r.appt_time, status: r.status as Status,
      visitType: r.visit_type, reason: r.reason ?? null, channel: r.channel, token: r.token, checkedInAt: r.checked_in_at ?? null, startedAt: r.started_at ?? null, endedAt: r.ended_at ?? null,
      ahead: e?.ahead ?? null, estTime: live && LIVE.includes(r.status) ? fromMin(e?.estStartMin ?? scheduledMin) : null, estMin: live && LIVE.includes(r.status) ? (e?.estStartMin ?? scheduledMin) : null, delayMin: e?.delayMin ?? 0,
      durationMin: durationFor(avg, r.visit_type, vt), vitals: r.vitals ?? null, triaged: !!r.vitals, allergies: r.p_allergies ?? null, chronic: r.p_chronic ?? null,
    };
  });
  const delay = Math.max(0, ...list.map((l) => l.delayMin));
  return { doctor: { id: doc.id, name: doc.name, code: doc.code, avgDuration: doc.avg_duration_min, effectiveAvg: avg }, date, now: fromMin(now.min), delayMin: delay, items: list, serverTime: Date.now() };
}

/** Blend configured average with today's actual average (needs >=3 completed visits). */
function effectiveAvg(doc: any, rows: any[]) {
  const done = rows.filter((a) => a.status === 'completed' && a.started_at && a.ended_at && a.ended_at > a.started_at);
  if (done.length >= 3) {
    const m = done.reduce((s, a) => s + (new Date(a.ended_at).getTime() - new Date(a.started_at).getTime()) / 60000, 0) / done.length;
    return Math.max(3, Math.round((doc.avg_duration_min + m) / 2));
  }
  return doc.avg_duration_min;
}

/* ---------- notify engine ---------- */
async function notifyPatient(clinic: any, a: any, kind: string, data: Record<string, any>) {
  const lang: Lang = clinic.settings.language === 'ar' ? 'ar' : 'en';
  const en = notifText(kind, data, 'en');
  await insert('notifications', { clinic_id: clinic.id, appointment_id: a.id, audience: 'patient', kind, title: en.title, body: en.body, data, read_at: null });
  const txt = notifText(kind, data, lang);
  pushToAppointment(a.id, { ...txt, url: `/t/${a.token}`, tag: kind }).catch(() => {});
}
export async function notifyStaff(clinicId: string, kind: string, data: Record<string, any>, appointmentId: string | null = null) {
  const en = notifText(kind, data, 'en');
  await insert('notifications', { clinic_id: clinicId, appointment_id: appointmentId, audience: 'staff', kind, title: en.title, body: en.body, data, read_at: null });
}

/** Recalculate the doctor's queue, fire due notifications, broadcast realtime refresh. */
export async function afterChange(clinicId: string, doctorId: string, dates: string[], cause: string) {
  await emit({ clinicId, doctorId, date: dates[0], type: cause }); // invalidate cached day lists first
  const clinic = await getClinic(clinicId);
  const today = clinicNow(clinic.timezone).date;
  const th = Number(clinic.settings.notify_ahead_threshold ?? 1);
  const dth = Number(clinic.settings.delay_notify_minutes ?? 10);
  let maxDelay = 0; let touched = 0;
  for (const date of [...new Set(dates)]) {
    if (date !== today) continue;
    const snap = await queueSnapshot(clinicId, doctorId, date);
    const raw = new Map((await dayRows(clinicId, doctorId, date)).map((r) => [r.id, r]));
    for (const it of snap.items) {
      if (!LIVE.includes(it.status)) continue;
      const row = raw.get(it.id); if (!row) continue;
      if (it.status === 'in_consultation') {
        if (!row.notified_turn) { await update('appointments', it.id, { notified_turn: true, notified_upcoming: true }); await notifyPatient(clinic, row, 'your_turn', { ticket: it.ticket }); touched++; }
        continue;
      }
      maxDelay = Math.max(maxDelay, it.delayMin);
      const est = it.estMin!; // numeric minutes: estimates past midnight must not wrap around
      const prev = row.notified_est ?? toMin(it.time);
      if (Math.abs(est - prev) >= dth) {
        const later = est > prev;
        await update('appointments', it.id, { notified_est: est });
        await notifyPatient(clinic, row, later ? 'delay' : 'earlier', { ticket: it.ticket, time: it.estTime, delay: it.delayMin, original: it.time });
        touched++;
      }
      if ((it.ahead ?? 99) <= th && !row.notified_upcoming) {
        await update('appointments', it.id, { notified_upcoming: true });
        await notifyPatient(clinic, row, 'upcoming', { ticket: it.ticket, ahead: it.ahead, time: it.estTime });
        touched++;
      }
    }
  }
  if (touched) await emit({ clinicId, doctorId, date: dates[0], type: cause });
  return maxDelay;
}

/* ---------- patients ---------- */
export interface PatientFields { fullName: string; phone: string; channel: string; birthDate?: string | null; gender?: string | null; allergies?: string | null; chronic?: string | null; bloodType?: string | null; notes?: string | null }
export const patientSearch = (name: string, phone: string, cc: string) => searchTokens(name, phone, cc);
/** Copy the patient's display fields onto their appointments (the queue reads one collection only). */
export async function syncPatientCopies(patientId: string) {
  const p = await get<any>('patients', patientId); if (!p) return;
  const rows = await find('appointments', { patient_id: patientId });
  for (let i = 0; i < rows.length; i += 400) {
    const b = (await import('./db')).db.batch();
    rows.slice(i, i + 400).forEach((a) => b.update(col('appointments').doc(a.id), { p_name: p.full_name, p_phone: p.phone, p_allergies: p.allergies ?? null, p_chronic: p.chronic_conditions ?? null, p_search: [...(p.search ?? []), String(a.ticket_code).toLowerCase()] }));
    await b.commit();
  }
}

/* ---------- booking ---------- */
export interface NewAppt { fullName: string; phone: string; date: string; time: string; doctorId: string; visitType: string; channel: 'whatsapp' | 'telegram' | 'link'; patientId?: string; birthDate?: string | null; gender?: 'male' | 'female' | null; reason?: string | null; allergies?: string | null; chronic?: string | null; bloodType?: string | null; notes?: string | null }

export async function createAppointment(s: Session, input: NewAppt) {
  const clinicId = s.clinicId!;
  const clinic = await getClinic(clinicId);
  const doc = await get<any>('doctors', input.doctorId);
  if (!doc || doc.clinic_id !== clinicId || !doc.active) throw bad('Doctor not found', 404);
  if (!isDate(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) throw bad('Invalid date/time');
  const phone = normalizePhone(input.phone, clinic.settings.country_code);
  if (phone.length < 8 || phone.length > 15) throw bad('Invalid phone number');
  assertTimeOk(clinic, doc, input.date, input.time);
  const name = input.fullName.trim();

  const appt = await tx(async (t) => {
    const r = await reserve(t, clinic, input.doctorId, input.date, input.time, null);
    const existing = await findOne('patients', { clinic_id: clinicId, phone }, { t });
    const keep = (v: any, old: any) => (v === undefined || v === null || v === '' ? old ?? null : v);
    const pid = existing?.id ?? newId();
    const pdata = {
      clinic_id: clinicId, full_name: name, phone, channel: input.channel,
      birth_date: keep(input.birthDate, existing?.birth_date), gender: keep(input.gender, existing?.gender), allergies: keep(input.allergies, existing?.allergies),
      chronic_conditions: keep(input.chronic, existing?.chronic_conditions), blood_type: keep(input.bloodType, existing?.blood_type), notes: keep(input.notes, existing?.notes),
      search: searchTokens(name, phone, clinic.settings.country_code), has_allergies: !!keep(input.allergies, existing?.allergies),
      visits: (existing?.visits ?? 0) + 1, last_visit: !existing?.last_visit || input.date > existing.last_visit ? input.date : existing.last_visit,
    };
    if (existing) t.update(col('patients').doc(pid), pdata); else t.create(col('patients').doc(pid), { ...pdata, completed: 0, no_shows: 0, created_at: nowIso() });
    const id = newId();
    const a = {
      clinic_id: clinicId, doctor_id: input.doctorId, patient_id: pid, appt_date: input.date, appt_time: input.time, visit_type: input.visitType, channel: input.channel,
      ticket_seq: r.seq, ticket_code: `${doc.code}-${r.seq}`, token: newToken(), status: 'booked', sort_key: new Date(`${input.date}T${input.time}:00Z`).getTime() / 60000 + r.seq / 1000,
      checked_in_at: null, started_at: null, ended_at: null, notified_upcoming: false, notified_turn: false, notified_est: toMin(input.time),
      created_by: s.uid, reason: input.reason?.trim() || null, created_at: nowIso(), vitals: null,
      p_name: name, p_phone: phone, p_allergies: pdata.allergies, p_chronic: pdata.chronic_conditions, p_search: [...pdata.search, String(doc.code).toLowerCase() + '-' + r.seq],
    };
    t.create(col('appointments').doc(id), a);
    r.commit();
    await audit(s, 'appointment.create', 'appointment', id, { ticket: a.ticket_code }, t);
    const changed = !!existing && (existing.full_name !== name || (existing.allergies ?? null) !== pdata.allergies || (existing.chronic_conditions ?? null) !== pdata.chronic_conditions);
    return { ...a, id, changed };
  });
  if (appt.changed) await syncPatientCopies(appt.patient_id); // an existing patient's name/medical flags changed → refresh their other appointments
  await notifyPatient(clinic, appt, 'confirmed', { ticket: appt.ticket_code, time: input.time, date: input.date });
  await notifyStaff(clinicId, 'booked', { patient: name, ticket: appt.ticket_code, time: input.time }, appt.id);
  await afterChange(clinicId, input.doctorId, [input.date], 'booked');
  return appointmentShare(clinicId, appt.id);
}

export async function appointmentShare(clinicId: string, id: string, lang?: Lang, onlyDoctorId?: string | null) {
  const clinic = await getClinic(clinicId);
  const r = await get<any>('appointments', id);
  if (!r || r.clinic_id !== clinicId) throw bad('Appointment not found', 404);
  if (onlyDoctorId && r.doctor_id !== onlyDoctorId) throw bad('Not your patient', 403); // a doctor may only fetch links for their own patients
  const d = await get<any>('doctors', r.doctor_id);
  const l: Lang = lang ?? (clinic.settings.language === 'ar' ? 'ar' : 'en');
  const link = trackLink(r.token);
  const text = confirmationMessage({ clinic: l === 'ar' && clinic.name_ar ? clinic.name_ar : clinic.name, doctor: l === 'ar' && d?.name_ar ? d.name_ar : d?.name, date: r.appt_date, time: r.appt_time, ticket: r.ticket_code, link, patient: r.p_name, lang: l, template: clinic.settings[l === 'ar' ? 'msg_ar' : 'msg_en'] });
  return { id: r.id, patientId: r.patient_id, ticket: r.ticket_code, token: r.token, link, message: text, whatsappUrl: whatsappUrl(r.p_phone, text), telegramUrl: telegramUrl(link, text), time: r.appt_time, date: r.appt_date, patient: r.p_name, phone: r.p_phone, doctor: d?.name, lang: l };
}

/* ---------- actions ---------- */
const TRANSITIONS: Record<string, Status[]> = {
  check_in: ['booked', 'skipped'],
  start: ['booked', 'checked_in', 'skipped'],
  end: ['in_consultation'],
  skip: ['booked', 'checked_in'],
  recall: ['skipped'],
  cancel: ['booked', 'checked_in', 'skipped'],
  no_show: ['booked', 'checked_in', 'skipped'],
  reschedule: ['booked', 'checked_in', 'skipped', 'cancelled', 'no_show'],
};
export type Action = keyof typeof TRANSITIONS;
const bump = async (patientId: string, field: 'completed' | 'no_shows') => { const { FieldValue } = await import('firebase-admin/firestore'); await update('patients', patientId, { [field]: FieldValue.increment(1) }).catch(() => {}); };

export async function doAction(s: Session, id: string, action: Action, p: { date?: string; time?: string; doctorId?: string } = {}) {
  const clinicId = s.clinicId!;
  const a = await get<any>('appointments', id);
  if (!a || a.clinic_id !== clinicId) throw bad('Appointment not found', 404);
  if (s.role === 'doctor' && !['start', 'end', 'cancel', 'reschedule', 'no_show'].includes(action)) throw bad('Not allowed', 403);
  if (s.role === 'doctor' && a.doctor_id !== s.doctorId) throw bad('Not your patient', 403);
  if (!TRANSITIONS[action]?.includes(a.status)) throw bad(`Cannot ${action.replace('_', ' ')} an appointment that is ${a.status.replace('_', ' ')}`, 409);
  const clinic = await getClinic(clinicId);
  const dates = [a.appt_date];
  let doctorId = a.doctor_id;
  const info = { patient: a.p_name, ticket: a.ticket_code, time: a.appt_time };
  const now = nowIso();
  /** Status change guarded by a transaction so two screens cannot act on a stale state. */
  const move = (data: Record<string, any>, extra?: (t: Transaction) => Promise<void>) => tx(async (t) => {
    const cur = await get<any>('appointments', id, t);
    if (!cur || !TRANSITIONS[action].includes(cur.status)) throw bad(`Cannot ${action.replace('_', ' ')} an appointment that is ${(cur?.status ?? 'gone').replace('_', ' ')}`, 409);
    if (extra) await extra(t);
    t.update(col('appointments').doc(id), data);
  });

  if (action === 'check_in') await move({ status: 'checked_in', checked_in_at: a.checked_in_at ?? now });
  else if (action === 'start') {
    await move({ status: 'in_consultation', started_at: now, checked_in_at: a.checked_in_at ?? now }, async (t) => {
      const busy = (await find('appointments', { doctor_id: a.doctor_id, appt_date: a.appt_date, status: 'in_consultation' }, { t })).find((x) => x.id !== id);
      if (busy) throw bad(`Doctor is still with ${busy.ticket_code}. End that visit first.`, 409);
    });
  } else if (action === 'end') {
    await move({ status: 'completed', ended_at: now }); await bump(a.patient_id, 'completed');
    await notifyPatient(clinic, a, 'completed', { ticket: a.ticket_code });
    await notifyStaff(clinicId, 'staff_completed', info, id);
  } else if (action === 'skip') {
    await move({ status: 'skipped' });
    await notifyPatient(clinic, a, 'skipped', { ticket: a.ticket_code });
  } else if (action === 'recall') {
    const waiting = (await find('appointments', { doctor_id: a.doctor_id, appt_date: a.appt_date })).filter((x) => ['booked', 'checked_in'].includes(x.status));
    const k = Math.max(0, ...waiting.map((x) => x.sort_key)) + 0.5;
    await move({ status: 'checked_in', checked_in_at: now, sort_key: Math.max(k, a.sort_key) });
  } else if (action === 'cancel') {
    await move({ status: 'cancelled' });
    await notifyPatient(clinic, a, 'cancelled', { ticket: a.ticket_code });
    await notifyStaff(clinicId, 'staff_cancelled', info, id);
  } else if (action === 'no_show') {
    await move({ status: 'no_show' }); await bump(a.patient_id, 'no_shows');
    await notifyPatient(clinic, a, 'no_show', { ticket: a.ticket_code });
    await notifyStaff(clinicId, 'staff_no_show', info, id);
  } else if (action === 'reschedule') {
    const date = p.date ?? a.appt_date, time = p.time ?? a.appt_time, newDoc = s.role === 'doctor' ? a.doctor_id : p.doctorId ?? a.doctor_id;
    if (!isDate(date) || !/^\d{2}:\d{2}$/.test(time)) throw bad('Invalid date/time');
    const doc = await get<any>('doctors', newDoc);
    if (!doc || doc.clinic_id !== clinicId || !doc.active) throw bad('Doctor not found', 404);
    assertTimeOk(clinic, doc, date, time);
    const ticket = await tx(async (t) => {
      const r = await reserve(t, clinic, newDoc, date, time, id);
      const cur = await get<any>('appointments', id, t);
      if (!cur || !TRANSITIONS.reschedule.includes(cur.status)) throw bad('This appointment can no longer be rescheduled', 409);
      const code = `${doc.code}-${r.seq}`;
      t.update(col('appointments').doc(id), { doctor_id: newDoc, appt_date: date, appt_time: time, ticket_seq: r.seq, ticket_code: code, sort_key: new Date(`${date}T${time}:00Z`).getTime() / 60000 + r.seq / 1000,
        status: 'booked', checked_in_at: null, started_at: null, ended_at: null, notified_upcoming: false, notified_turn: false, notified_est: toMin(time),
        p_search: [...(cur.p_search ?? []).filter((x: string) => !/^[a-z]-\d+$/.test(x)), code.toLowerCase()] });
      r.commit();
      return code;
    });
    const pt = await get<any>('patients', a.patient_id); if (pt && (!pt.last_visit || date > pt.last_visit)) await update('patients', a.patient_id, { last_visit: date });
    dates.push(date);
    if (newDoc !== a.doctor_id) await afterChange(clinicId, a.doctor_id, [a.appt_date], 'rescheduled');
    doctorId = newDoc;
    await notifyPatient(clinic, a, 'rescheduled', { ticket, date, time });
  }
  await audit(s, `appointment.${action}`, 'appointment', id, { from: a.status, ticket: a.ticket_code, ...p });
  const delay = await afterChange(clinicId, doctorId, dates, action);
  if (['end', 'skip', 'start'].includes(action) && delay >= Number(clinic.settings.delay_notify_minutes ?? 10)) {
    const d = await get<any>('doctors', doctorId);
    const since = new Date(Date.now() - 20 * 60000).toISOString();
    const recent = (await find('notifications', { clinic_id: clinicId, audience: 'staff', kind: 'delay_alert' }, { order: ['created_at', 'desc'], limit: 5 })).some((n) => n.created_at > since && n.data?.doctor === d?.name);
    if (!recent) await notifyStaff(clinicId, 'delay_alert', { doctor: d?.name, delay }, null);
  }
  return { ok: true };
}

/** Edit visit type / details of a live appointment (reception, or the doctor who owns it). */
export async function updateVisitDetails(s: Session, id: string, d: { visitType?: string; reason?: string | null }) {
  const a = await get<any>('appointments', id);
  if (!a || a.clinic_id !== s.clinicId) throw bad('Appointment not found', 404);
  if (s.role === 'doctor' && a.doctor_id !== s.doctorId) throw bad('Not your patient', 403);
  if (!['booked', 'checked_in', 'in_consultation', 'skipped'].includes(a.status)) throw bad('This appointment can no longer be edited', 409);
  await update('appointments', id, { ...(d.visitType ? { visit_type: d.visitType } : {}), ...(d.reason !== undefined ? { reason: d.reason ?? null } : {}) });
  await audit(s, 'appointment.update', 'appointment', id, { visitType: d.visitType, reason: d.reason !== undefined });
  await afterChange(s.clinicId!, a.doctor_id, [a.appt_date], 'updated'); // visit type changes the expected duration
  return { ok: true };
}

/* ---------- patient tracking view (privacy-safe) ---------- */
export async function trackView(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw bad('Not found', 404);
  const a = await findOne('appointments', { token });
  if (!a) throw bad('Not found', 404);
  const clinic = await getClinic(a.clinic_id);
  const snap = await queueSnapshot(a.clinic_id, a.doctor_id, a.appt_date);
  const me = snap.items.find((i) => i.id === a.id)!;
  const doc = await get<any>('doctors', a.doctor_id);
  const serving = snap.items.find((i) => i.status === 'in_consultation');
  const notes = (await find('notifications', { appointment_id: a.id, audience: 'patient' }, { order: ['created_at', 'desc'], limit: 50 }))
    .map((n) => ({ id: n.id, kind: n.kind, data: n.data, created_at: n.created_at, read_at: n.read_at ?? null }));
  const live = LIVE.includes(me.status);
  const today = clinicNow(clinic.timezone).date;
  return {
    clinic: { name: clinic.name, nameAr: clinic.name_ar ?? null, address: clinic.address ?? null, phone: clinic.phone ?? null, brandColor: clinic.brand_color, tagline: clinic.tagline ?? null, threshold: clinic.settings.notify_ahead_threshold, language: clinic.settings.language },
    appointment: { ticket: me.ticket, patient: me.patient, date: a.appt_date, time: me.time, status: me.status, visitType: me.visitType, reason: a.reason ?? null, doctor: { name: doc?.name, nameAr: doc?.name_ar ?? null, specialty: doc?.specialty ?? null, specialtyAr: doc?.specialty_ar ?? null } },
    queue: {
      ahead: live ? me.ahead : null, estimatedTime: me.estTime, now: snap.now, delayMin: me.delayMin, nowServing: serving?.ticket ?? null,
      totalWaiting: snap.items.filter((i) => i.status === 'booked' || i.status === 'checked_in').length, isToday: snap.date === today,
    },
    record: await patientRecord(a.clinic_id, a.patient_id, today, a.id),
    notifications: notes, serverTime: Date.now(), pushKey: process.env.VAPID_PUBLIC_KEY || null,
  };
}

/* ---------- overview / reports ---------- */
export async function overview(clinicId: string, date?: string) {
  const clinic = await getClinic(clinicId);
  const day = date ?? clinicNow(clinic.timezone).date;
  const docs = (await find('doctors', { clinic_id: clinicId, active: true })).sort((a, b) => a.code.localeCompare(b.code));
  const snaps = await Promise.all(docs.map(async (d) => ({ d, s: await queueSnapshot(clinicId, d.id, day) })));
  const all = snaps.flatMap((x) => x.s.items);
  const n = (st: string[]) => all.filter((i) => st.includes(i.status)).length;
  const queues = snaps.map(({ d, s }) => ({ doctor: { id: d.id, name: d.name, name_ar: d.name_ar ?? null, code: d.code, specialty: d.specialty ?? null }, done: s.items.filter((i) => i.status === 'completed').length, total: s.items.filter((i) => i.status !== 'cancelled').length, delayMin: s.delayMin, current: s.items.find((i) => i.status === 'in_consultation') ?? null, next: s.items.find((i) => i.ahead === 0) ?? null, waiting: s.items.filter((i) => ['booked', 'checked_in'].includes(i.status)).length }));
  return { date: day, total: all.length - n(['cancelled']), waiting: n(['booked', 'checked_in', 'skipped']), inConsultation: n(['in_consultation']), completed: n(['completed']), noShow: n(['no_show']), cancelled: n(['cancelled']), queues };
}

const avgMin = (pairs: [string | null, string | null][]) => {
  const v = pairs.filter(([a, b]) => a && b && b >= a).map(([a, b]) => (new Date(b!).getTime() - new Date(a!).getTime()) / 60000);
  return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : 0;
};
export async function reports(clinicId: string, days: number, doctorId?: string | null) {
  const clinic = await getClinic(clinicId);
  const today = clinicNow(clinic.timezone).date;
  const from = addDays(today, -(days - 1));
  let rows = await find('appointments', { clinic_id: clinicId }, { range: ['appt_date', from, today] });
  if (doctorId) rows = rows.filter((a) => a.doctor_id === doctorId);
  const live = rows.filter((a) => a.status !== 'cancelled');
  const total = rows.length, completed = rows.filter((a) => a.status === 'completed').length, no_show = rows.filter((a) => a.status === 'no_show').length;
  const tot = { total, completed, no_show, cancelled: rows.filter((a) => a.status === 'cancelled').length,
    avg_wait: avgMin(rows.map((a) => [a.checked_in_at, a.started_at])), avg_consult: avgMin(rows.map((a) => [a.started_at, a.ended_at])) };
  const byDate = new Map<string, any[]>(); rows.forEach((a) => byDate.set(a.appt_date, [...(byDate.get(a.appt_date) ?? []), a]));
  const daily = [...byDate.keys()].sort().map((date) => { const r = byDate.get(date)!; return { date, total: r.filter((a) => a.status !== 'cancelled').length, completed: r.filter((a) => a.status === 'completed').length, no_show: r.filter((a) => a.status === 'no_show').length }; });
  const docs = await find('doctors', { clinic_id: clinicId });
  const byDoctor = docs.map((d) => { const r = rows.filter((a) => a.doctor_id === d.id); return { id: d.id, name: d.name, n: r.length, total: r.filter((a) => a.status !== 'cancelled').length, completed: r.filter((a) => a.status === 'completed').length, avg_wait: avgMin(r.map((a) => [a.checked_in_at, a.started_at])), avg_consult: avgMin(r.map((a) => [a.started_at, a.ended_at])) }; })
    .filter((x) => x.n > 0).sort((a, b) => b.total - a.total).map(({ n: _n, ...x }) => x);
  const hours = new Map<number, number>(); live.forEach((a) => { const h = Number(a.appt_time.slice(0, 2)); hours.set(h, (hours.get(h) ?? 0) + 1); });
  const byHour = [...hours.entries()].sort((a, b) => a[0] - b[0]).map(([hour, n]) => ({ hour, n }));
  const types = new Map<string, number>(); live.forEach((a) => types.set(a.visit_type, (types.get(a.visit_type) ?? 0) + 1));
  const byType = [...types.entries()].sort((a, b) => b[1] - a[1]).map(([visit_type, n]) => ({ visit_type, n }));
  return { from, to: today, days, totals: { ...tot, noShowRate: tot.total ? Math.round((tot.no_show / tot.total) * 1000) / 10 : 0 }, daily, byDoctor, byHour, byType };
}

export { count, set };
