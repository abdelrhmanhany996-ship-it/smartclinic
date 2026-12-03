import { z } from 'zod';
import { route, ALL_STAFF } from '@/lib/api';
import { vitalsHistory } from '@/lib/vitals';
import { find, findOne, get, getMany, searchTokens, update } from '@/lib/db';
import { audit, getClinic, HttpError, syncPatientCopies, afterChange } from '@/lib/service';
import { listPrescriptions } from '@/lib/records';
import { normalizePhone } from '@/lib/messages';

export const GET = route<{ id: string }>(ALL_STAFF, async ({ user, params }) => {
  const r = await get<any>('patients', params.id);
  if (!r || r.clinic_id !== user.clinicId) throw new HttpError(404, 'Patient not found');
  const p = { id: r.id, fullName: r.full_name, phone: r.phone, channel: r.channel, notes: r.notes ?? null, gender: r.gender ?? null, birthDate: r.birth_date ?? null, allergies: r.allergies ?? null, chronic: r.chronic_conditions ?? null, bloodType: r.blood_type ?? null };
  const rows = (await find('appointments', { clinic_id: user.clinicId, patient_id: params.id })).sort((a, b) => (b.appt_date + b.appt_time).localeCompare(a.appt_date + a.appt_time)).slice(0, 100);
  const docs = await getMany('doctors', rows.map((a) => a.doctor_id));
  const visits = rows.map((a) => ({ id: a.id, ticket: a.ticket_code, status: a.status, visitType: a.visit_type, reason: a.reason ?? null, doctorId: a.doctor_id, date: a.appt_date, time: a.appt_time, doctor: (docs.get(a.doctor_id) as any)?.name ?? null }));
  // nurses: demographics, allergies/chronic conditions and vitals — no prescriptions
  if (user.role === 'nurse') return { patient: p, visits, vitals: await vitalsHistory(user.clinicId!, params.id) };
  // medical content is for doctors only; reception sees demographics + visits
  if (user.role === 'doctor') { await audit(user, 'patient.view', 'patient', params.id); return { patient: p, visits, prescriptions: await listPrescriptions(user.clinicId!, params.id), vitals: await vitalsHistory(user.clinicId!, params.id) }; }
  return { patient: { ...p, allergies: undefined, chronic: undefined, bloodType: undefined }, visits };
});
export const PATCH = route<{ id: string }>(ALL_STAFF, async ({ user, req, params }) => {
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
  const b = z.object({ fullName: z.string().trim().min(2).max(80), phone: z.string().min(7).max(20), notes: z.string().max(2000).nullable(), channel: z.enum(['whatsapp', 'telegram', 'link']), birthDate: date.nullable(), gender: z.enum(['male', 'female']).nullable(),
    allergies: z.string().max(500).nullable(), chronic: z.string().max(500).nullable(), bloodType: z.string().max(5).nullable() }).partial().parse(await req.json());
  if (user.role === 'receptionist') { delete b.allergies; delete b.chronic; delete b.bloodType; }
  const cur = await get<any>('patients', params.id);
  if (!cur || cur.clinic_id !== user.clinicId) throw new HttpError(404, 'Patient not found');
  const cc = (await getClinic(user.clinicId!)).settings.country_code;
  let phone: string | undefined;
  if (b.phone) {
    phone = normalizePhone(b.phone, cc); if (phone.length < 8) throw new HttpError(422, 'Invalid phone number');
    if (normalizePhone(cur.phone, cc) === phone) phone = undefined; // same number written in another format → not a change
    else {
      const other = await findOne('patients', { clinic_id: user.clinicId, phone });
      if (other && other.id !== params.id) throw new HttpError(409, `This phone number already belongs to another patient: ${other.full_name}`);
    }
  }
  const data: Record<string, any> = {};
  if (b.fullName) data.full_name = b.fullName;
  if (phone) data.phone = phone;
  if ('notes' in b) data.notes = b.notes ?? null;
  if (b.channel) data.channel = b.channel;
  if ('birthDate' in b) data.birth_date = b.birthDate ?? null;
  if ('gender' in b) data.gender = b.gender ?? null;
  if ('allergies' in b) { data.allergies = b.allergies ?? null; data.has_allergies = !!b.allergies; }
  if ('chronic' in b) data.chronic_conditions = b.chronic ?? null;
  if ('bloodType' in b) data.blood_type = b.bloodType ?? null;
  data.search = searchTokens(data.full_name ?? cur.full_name, data.phone ?? cur.phone, cc);
  await update('patients', params.id, data);
  await audit(user, 'patient.update', 'patient', params.id, { fields: Object.keys(b) });
  if (data.full_name || data.phone || 'allergies' in data || 'chronic_conditions' in data) {
    await syncPatientCopies(params.id);
    const live = (await find('appointments', { patient_id: params.id })).filter((a) => ['booked', 'checked_in', 'in_consultation', 'skipped'].includes(a.status));
    for (const d of new Set(live.map((a) => a.doctor_id))) await afterChange(user.clinicId!, d, live.filter((a) => a.doctor_id === d).map((a) => a.appt_date), 'patient_updated');
  }
  return { ok: true };
});
