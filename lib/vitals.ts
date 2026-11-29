import { q, q1 } from './db';
import { audit, doAction, HttpError, notifyStaff, afterChange } from './service';
import type { Session } from './auth';

export interface VitalsInput { bpSys?: number | null; bpDia?: number | null; pulse?: number | null; tempC?: number | null; spo2?: number | null; respRate?: number | null; weightKg?: number | null; heightCm?: number | null; glucose?: number | null; complaint?: string | null; notes?: string | null }
const COLS = `v.id, v.appointment_id "appointmentId", v.bp_sys "bpSys", v.bp_dia "bpDia", v.pulse, v.temp_c::float "tempC", v.spo2, v.resp_rate "respRate", v.weight_kg::float "weightKg", v.height_cm "heightCm", v.glucose, v.complaint, v.notes, v.created_at "createdAt", u.name "by"`;

/** Latest reading per appointment (used by the queue). */
export async function latestVitals(clinicId: string, ids: string[]) {
  if (!ids.length) return new Map<string, any>();
  const rows = await q<any>(`select distinct on (v.appointment_id) ${COLS} from vitals v left join users u on u.id=v.recorded_by where v.clinic_id=$1 and v.appointment_id = any($2) order by v.appointment_id, v.created_at desc`, [clinicId, ids]);
  return new Map(rows.map((r) => [r.appointmentId, r]));
}
export async function vitalsHistory(clinicId: string, patientId: string) {
  return q(`select ${COLS}, to_char(a.appt_date,'YYYY-MM-DD') date from vitals v left join users u on u.id=v.recorded_by join appointments a on a.id=v.appointment_id where v.clinic_id=$1 and v.patient_id=$2 order by v.created_at desc limit 30`, [clinicId, patientId]);
}

/** Nurse (or doctor) records triage vitals for a live appointment. Recording implies the patient has arrived → check-in. */
export async function recordVitals(s: Session, appointmentId: string, d: VitalsInput) {
  const a = await q1<any>(`select a.*, to_char(a.appt_date,'YYYY-MM-DD') dd, p.full_name from appointments a join patients p on p.id=a.patient_id where a.id=$1 and a.clinic_id=$2`, [appointmentId, s.clinicId]);
  if (!a) throw new HttpError(404, 'Appointment not found');
  if (s.role === 'doctor' && a.doctor_id !== s.doctorId) throw new HttpError(403, 'Not your patient');
  if (!['booked', 'checked_in', 'in_consultation', 'skipped'].includes(a.status)) throw new HttpError(409, 'This visit is closed');
  const has = Object.values(d).some((x) => x !== null && x !== undefined && x !== '');
  if (!has) throw new HttpError(422, 'Enter at least one measurement or a complaint');
  if ((d.bpSys == null) !== (d.bpDia == null)) throw new HttpError(422, 'Enter both systolic and diastolic pressure');
  if (d.bpSys != null && d.bpDia != null && d.bpSys <= d.bpDia) throw new HttpError(422, 'Systolic pressure must be higher than diastolic');
  if (['booked', 'skipped'].includes(a.status)) await doAction(s, appointmentId, 'check_in');
  const r = await q1<any>(
    `insert into vitals(clinic_id,appointment_id,patient_id,recorded_by,bp_sys,bp_dia,pulse,temp_c,spo2,resp_rate,weight_kg,height_cm,glucose,complaint,notes) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
    [s.clinicId, appointmentId, a.patient_id, s.uid, d.bpSys ?? null, d.bpDia ?? null, d.pulse ?? null, d.tempC ?? null, d.spo2 ?? null, d.respRate ?? null, d.weightKg ?? null, d.heightCm ?? null, d.glucose ?? null, d.complaint?.trim() || null, d.notes?.trim() || null]);
  await audit(s, 'vitals.record', 'appointment', appointmentId, { vitalsId: r.id });
  await notifyStaff(s.clinicId!, 'vitals_ready', { patient: a.full_name, ticket: a.ticket_code }, appointmentId);
  await afterChange(s.clinicId!, a.doctor_id, [a.dd], 'vitals'); // doctors' screens refresh
  return { id: r.id };
}
