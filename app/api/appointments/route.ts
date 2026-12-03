import { z } from 'zod';
import { route, ALL_STAFF } from '@/lib/api';
import { HttpError, registerVisit } from '@/lib/service';
import { find, page, PAGE_SIZE, searchKey } from '@/lib/db';

/** Filters run inside Firestore (indexed): date range, doctor, status, and the patient/ticket search token. `page` → 10 per page. */
export const GET = route(ALL_STAFF, async ({ user, req }) => {
  const u = req.nextUrl.searchParams;
  const from = u.get('from') ?? u.get('date'), to = u.get('to') ?? from;
  if (!from || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !to || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new HttpError(400, 'Invalid date');
  const doctor = user.role === 'doctor' ? user.doctorId ?? undefined : u.get('doctorId') || undefined;
  const status = u.get('status') || undefined;
  const qs = (u.get('q') ?? '').trim().slice(0, 80); const key = qs ? searchKey(qs) : '';
  if (qs && !key) return u.get('page') ? { items: [], total: 0, page: 1, pages: 1, size: PAGE_SIZE } : [];
  const where: Record<string, unknown> = { clinic_id: user.clinicId, doctor_id: doctor, status };
  const range: [string, string, string] = ['appt_date', from, to];
  const contains: [string, string] | undefined = key ? ['p_search', key] : undefined;
  const dmap = new Map((await find('doctors', { clinic_id: user.clinicId })).map((d) => [d.id, d]));
  const shape = (a: any) => { const d: any = dmap.get(a.doctor_id) ?? {}; return { id: a.id, ticket: a.ticket_code, status: a.status, visitType: a.visit_type, date: a.appt_date, time: a.appt_time, doctorId: a.doctor_id, doctor: d.name ?? null, code: d.code ?? null,
    patient: a.p_name, phone: a.p_phone, patientId: a.patient_id, token: user.role === 'receptionist' ? a.token : '', channel: a.channel }; };
  if (u.get('page')) {
    const r = await page('appointments', where, { range, contains, order: ['appt_date', 'asc'], page: Number(u.get('page')) || 1 });
    return { ...r, items: r.items.map(shape) };
  }
  const all = (await find('appointments', where, { range, contains, limit: 1000 }))
    .sort((a, b) => (a.appt_date + a.appt_time).localeCompare(b.appt_date + b.appt_time) || a.ticket_seq - b.ticket_seq);
  return all.slice(0, 500).map(shape);
});
export const POST = route(ALL_STAFF, async ({ user, req }) => {
  const b = z.object({ fullName: z.string().trim().min(2).max(80), phone: z.string().min(7).max(20), date: z.string(), time: z.string().nullish(), doctorId: z.string().uuid(), visitType: z.string().min(1).max(30),
    channel: z.enum(['whatsapp', 'telegram', 'link']), birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(), gender: z.enum(['male', 'female']).nullish(), reason: z.string().max(1000).nullish(),
    allergies: z.string().max(500).nullish(), chronic: z.string().max(500).nullish(), bloodType: z.string().max(5).nullish(), notes: z.string().max(2000).nullish() }).parse(await req.json());
  if (user.role === 'receptionist') { b.allergies = b.chronic = b.bloodType = null; } // medical fields: clinical staff only
  if (user.role === 'doctor' && b.doctorId !== user.doctorId) throw new HttpError(403, 'Doctors can only book into their own queue');
  return registerVisit(user, b);
});
