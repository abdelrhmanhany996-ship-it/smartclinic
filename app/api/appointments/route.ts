import { z } from 'zod';
import { route, ALL_STAFF } from '@/lib/api';
import { HttpError, registerVisit } from '@/lib/service';
import { find, getMany, norm } from '@/lib/db';

export const GET = route(ALL_STAFF, async ({ user, req }) => {
  const u = req.nextUrl.searchParams;
  const from = u.get('from') ?? u.get('date'), to = u.get('to') ?? from;
  if (!from || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !to || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new HttpError(400, 'Invalid date');
  const doctor = user.role === 'doctor' ? user.doctorId : u.get('doctorId');
  let all = await find('appointments', { clinic_id: user.clinicId }, { range: ['appt_date', from, to] });
  if (doctor) all = all.filter((a) => a.doctor_id === doctor);
  if (u.get('status')) all = all.filter((a) => a.status === u.get('status'));
  const qs = u.get('q'); if (qs) { const n = norm(qs); all = all.filter((a) => norm(a.p_name ?? '').includes(n) || String(a.p_phone).includes(qs) || norm(a.ticket_code).includes(n)); }
  all.sort((a, b) => (a.appt_date + a.appt_time).localeCompare(b.appt_date + b.appt_time) || a.ticket_seq - b.ticket_seq);
  const docs = await getMany('doctors', all.map((a) => a.doctor_id));
  const rows = all.slice(0, 500).map((a) => { const d: any = docs.get(a.doctor_id) ?? {}; return { id: a.id, ticket: a.ticket_code, status: a.status, visitType: a.visit_type, date: a.appt_date, time: a.appt_time, doctorId: a.doctor_id, doctor: d.name ?? null, code: d.code ?? null,
    patient: a.p_name, phone: a.p_phone, patientId: a.patient_id, token: a.token, channel: a.channel }; });
  return user.role !== 'receptionist' ? rows.map((r: any) => ({ ...r, token: '' })) : rows;
});
export const POST = route(ALL_STAFF, async ({ user, req }) => {
  const b = z.object({ fullName: z.string().trim().min(2).max(80), phone: z.string().min(7).max(20), date: z.string(), time: z.string().nullish(), doctorId: z.string().uuid(), visitType: z.string().min(1).max(30),
    channel: z.enum(['whatsapp', 'telegram', 'link']), birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(), gender: z.enum(['male', 'female']).nullish(), reason: z.string().max(1000).nullish(),
    allergies: z.string().max(500).nullish(), chronic: z.string().max(500).nullish(), bloodType: z.string().max(5).nullish(), notes: z.string().max(2000).nullish() }).parse(await req.json());
  if (user.role === 'receptionist') { b.allergies = b.chronic = b.bloodType = null; } // medical fields: clinical staff only
  if (user.role === 'doctor' && b.doctorId !== user.doctorId) throw new HttpError(403, 'Doctors can only book into their own queue');
  return registerVisit(user, b);
});
