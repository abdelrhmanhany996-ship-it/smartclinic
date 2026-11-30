import { find, get, getMany, insert, newId, update } from './db';
import { audit, doAction, HttpError, notifyStaff, afterChange } from './service';
import type { Session } from './auth';

export interface VitalsInput { bpSys?: number | null; bpDia?: number | null; pulse?: number | null; tempC?: number | null; spo2?: number | null; respRate?: number | null; weightKg?: number | null; heightCm?: number | null; glucose?: number | null; complaint?: string | null; notes?: string | null }
const shape = (v: any, by: string | null) => ({ id: v.id, appointmentId: v.appointment_id, bpSys: v.bp_sys ?? null, bpDia: v.bp_dia ?? null, pulse: v.pulse ?? null, tempC: v.temp_c ?? null, spo2: v.spo2 ?? null, respRate: v.resp_rate ?? null,
  weightKg: v.weight_kg ?? null, heightCm: v.height_cm ?? null, glucose: v.glucose ?? null, complaint: v.complaint ?? null, notes: v.notes ?? null, createdAt: v.created_at, by });

export async function vitalsHistory(clinicId: string, patientId: string) {
  const rows = await find('vitals', { clinic_id: clinicId, patient_id: patientId }, { order: ['created_at', 'desc'], limit: 30 });
  const users = await getMany('users', rows.map((r) => r.recorded_by).filter(Boolean));
  const appts = await getMany('appointments', rows.map((r) => r.appointment_id));
  return rows.map((v) => ({ ...shape(v, (users.get(v.recorded_by) as any)?.name ?? null), date: (appts.get(v.appointment_id) as any)?.appt_date ?? null }));
}

/** Nurse (or doctor) records triage vitals for a live appointment. Recording implies the patient has arrived → check-in. */
export async function recordVitals(s: Session, appointmentId: string, d: VitalsInput) {
  const a = await get<any>('appointments', appointmentId);
  if (!a || a.clinic_id !== s.clinicId) throw new HttpError(404, 'Appointment not found');
  if (s.role === 'doctor' && a.doctor_id !== s.doctorId) throw new HttpError(403, 'Not your patient');
  if (!['booked', 'checked_in', 'in_consultation', 'skipped'].includes(a.status)) throw new HttpError(409, 'This visit is closed');
  const has = Object.values(d).some((x) => x !== null && x !== undefined && x !== '');
  if (!has) throw new HttpError(422, 'Enter at least one measurement or a complaint');
  if ((d.bpSys == null) !== (d.bpDia == null)) throw new HttpError(422, 'Enter both systolic and diastolic pressure');
  if (d.bpSys != null && d.bpDia != null && d.bpSys <= d.bpDia) throw new HttpError(422, 'Systolic pressure must be higher than diastolic');
  if (['booked', 'skipped'].includes(a.status)) await doAction(s, appointmentId, 'check_in');
  const id = newId();
  const row = { clinic_id: s.clinicId, appointment_id: appointmentId, patient_id: a.patient_id, recorded_by: s.uid, bp_sys: d.bpSys ?? null, bp_dia: d.bpDia ?? null, pulse: d.pulse ?? null, temp_c: d.tempC ?? null, spo2: d.spo2 ?? null,
    resp_rate: d.respRate ?? null, weight_kg: d.weightKg ?? null, height_cm: d.heightCm ?? null, glucose: d.glucose ?? null, complaint: d.complaint?.trim() || null, notes: d.notes?.trim() || null };
  await insert('vitals', row, id);
  await update('appointments', appointmentId, { vitals: shape({ ...row, id, created_at: new Date().toISOString() }, s.name ?? null) }); // latest reading travels with the queue row
  await audit(s, 'vitals.record', 'appointment', appointmentId, { vitalsId: id });
  await notifyStaff(s.clinicId!, 'vitals_ready', { patient: a.p_name, ticket: a.ticket_code }, appointmentId);
  await afterChange(s.clinicId!, a.doctor_id, [a.appt_date], 'vitals'); // doctors' screens refresh
  return { id };
}
