import { find, get, getMany, insert, newId, nowIso, update } from './db';
import { emit } from './events';
import { pushToAppointment } from './push';
import { notifText } from './notiftext';
import { getClinic, audit, HttpError } from './service';
import type { Session } from './auth';
import type { Lang } from './messages';

export interface RxItem { name: string; dose?: string; frequency?: string; duration?: string; notes?: string }
export interface RxOrder { kind: 'lab' | 'imaging'; name: string; notes?: string }
export interface RxInput { appointmentId?: string | null; diagnosis?: string | null; items: RxItem[]; orders?: RxOrder[]; advice?: string | null; followUpDate?: string | null; send: boolean }

async function shape(rows: any[]) {
  const docs = await getMany('doctors', rows.map((r) => r.doctor_id));
  return rows.map((p) => { const d: any = docs.get(p.doctor_id) ?? {}; return {
    id: p.id, patientId: p.patient_id, appointmentId: p.appointment_id ?? null, diagnosis: p.diagnosis ?? null, items: p.items ?? [], orders: p.orders ?? [], advice: p.advice ?? null, followUpDate: p.follow_up_date ?? null,
    sentAt: p.sent_at ?? null, createdAt: p.created_at, doctorName: d.name ?? null, doctorNameAr: d.name_ar ?? null, specialty: d.specialty ?? null, specialtyAr: d.specialty_ar ?? null }; });
}
export async function listPrescriptions(clinicId: string, patientId: string, onlySent = false) {
  const rows = await find('prescriptions', { clinic_id: clinicId, patient_id: patientId }, { order: ['created_at', 'desc'], limit: 100 });
  return shape(onlySent ? rows.filter((r) => r.sent_at) : rows);
}

export async function createPrescription(s: Session, patientId: string, input: RxInput) {
  if (s.role !== 'doctor' || !s.doctorId) throw new HttpError(403, 'Only doctors can write prescriptions');
  const clinicId = s.clinicId!;
  const patient = await get<any>('patients', patientId);
  if (!patient || patient.clinic_id !== clinicId) throw new HttpError(404, 'Patient not found');
  if (input.appointmentId) {
    const a = await get<any>('appointments', input.appointmentId);
    if (!a || a.clinic_id !== clinicId || a.patient_id !== patientId) throw new HttpError(404, 'Appointment not found');
  }
  const items = input.items.filter((i) => i.name?.trim());
  const orders = (input.orders ?? []).filter((o) => o.name?.trim()).map((o) => ({ kind: o.kind, name: o.name.trim(), ...(o.notes?.trim() ? { notes: o.notes.trim() } : {}) }));
  if (!items.length && !orders.length && !input.diagnosis?.trim() && !input.advice?.trim()) throw new HttpError(422, 'Prescription is empty');
  const id = newId();
  await insert('prescriptions', { clinic_id: clinicId, patient_id: patientId, doctor_id: s.doctorId, appointment_id: input.appointmentId ?? null, diagnosis: input.diagnosis || null,
    items: JSON.parse(JSON.stringify(items)), orders, advice: input.advice || null, follow_up_date: input.followUpDate || null, sent_at: input.send ? nowIso() : null, printed_at: null }, id);
  await audit(s, 'prescription.create', 'prescription', id, { patientId, sent: input.send, items: items.length, orders: orders.length });
  if (input.send) await notifyPrescription(clinicId, patientId, s.doctorId, input.appointmentId ?? null, id);
  return { id };
}

/** Tell the patient's tracking app: in-app notification + push to every device linked to any of their appointments. */
export async function sendPrescription(s: Session, id: string) {
  const rx = await get<any>('prescriptions', id);
  if (!rx || rx.clinic_id !== s.clinicId) throw new HttpError(404, 'Prescription not found');
  await update('prescriptions', id, { sent_at: nowIso() });
  await audit(s, 'prescription.send', 'prescription', id);
  await notifyPrescription(s.clinicId!, rx.patient_id, rx.doctor_id, rx.appointment_id ?? null, id);
}

async function notifyPrescription(clinicId: string, patientId: string, doctorId: string, appointmentId: string | null, rxId: string) {
  const clinic = await getClinic(clinicId);
  const lang: Lang = clinic.settings.language === 'ar' ? 'ar' : 'en';
  const doc = await get<any>('doctors', doctorId);
  const appts = (await find('appointments', { clinic_id: clinicId, patient_id: patientId })).sort((a, b) => (b.appt_date + b.appt_time).localeCompare(a.appt_date + a.appt_time)).slice(0, 20);
  const target = appts.find((a) => a.id === appointmentId) ?? appts[0];
  const data = { doctor: doc?.name, rxId };
  if (target) {
    const en = notifText('prescription', data, 'en');
    await insert('notifications', { clinic_id: clinicId, appointment_id: target.id, audience: 'patient', kind: 'prescription', title: en.title, body: en.body, data, read_at: null });
  }
  const txt = notifText('prescription', data, lang);
  await Promise.all(appts.map((a) => pushToAppointment(a.id, { ...txt, url: `/t/${a.token}`, tag: 'prescription' }).catch(() => {})));
  await emit({ clinicId, type: 'prescription' }); // content-free refresh ping → every open tracker of this clinic refetches
}

/** Everything the patient may see about themselves, resolved from any of their private links. */
export async function patientRecord(clinicId: string, patientId: string, today: string, currentAppointmentId: string) {
  const prescriptions = await listPrescriptions(clinicId, patientId, true);
  const rows = (await find('appointments', { clinic_id: clinicId, patient_id: patientId })).sort((a, b) => (b.appt_date + b.appt_time).localeCompare(a.appt_date + a.appt_time)).slice(0, 80);
  const docs = await getMany('doctors', rows.map((r) => r.doctor_id));
  const appts = rows.map((a) => { const d: any = docs.get(a.doctor_id) ?? {}; return { id: a.id, ticket: a.ticket_code, status: a.status, visitType: a.visit_type, date: a.appt_date, time: a.appt_time, token: a.token, doctorName: d.name ?? null, doctorNameAr: d.name_ar ?? null }; });
  const live = ['booked', 'checked_in', 'in_consultation', 'skipped'];
  const upcoming = appts.filter((a) => a.date >= today && live.includes(a.status)).reverse().map((a) => ({ ...a, current: a.id === currentAppointmentId }));
  const past = appts.filter((a) => !(a.date >= today && live.includes(a.status))).map((a) => ({ ...a, token: undefined }));
  const followUps = prescriptions.filter((r: any) => r.followUpDate && r.followUpDate >= today).map((r: any) => ({ date: r.followUpDate, doctorName: r.doctorName, doctorNameAr: r.doctorNameAr, rxId: r.id })).reverse();
  const p = await get<any>('patients', patientId);
  const profile = p ? { fullName: p.full_name, birthDate: p.birth_date ?? null, gender: p.gender ?? null, allergies: p.allergies ?? null, chronic: p.chronic_conditions ?? null, bloodType: p.blood_type ?? null } : null;
  return { profile, prescriptions, upcoming, past, followUps };
}
