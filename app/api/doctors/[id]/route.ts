import { z } from 'zod';
import { route, STAFF } from '@/lib/api';
import { afterChange, audit, HttpError, getClinic } from '@/lib/service';
import { get, update } from '@/lib/db';
import { clinicNow } from '@/lib/time';

const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
export const PATCH = route<{ id: string }>(STAFF, async ({ user, req, params }) => {
  if (user.role === 'doctor' && user.doctorId !== params.id) throw new HttpError(403, 'Forbidden');
  const b = z.object({ avg: z.number().int().min(3).max(180), start: hhmm, end: hhmm, breakStart: hhmm.nullable(), breakEnd: hhmm.nullable(), workDays: z.array(z.number().int().min(0).max(6)), active: z.boolean(), specialty: z.string().nullable(), name: z.string().min(2) }).partial().parse(await req.json());
  if (b.start && b.end && b.start >= b.end) throw new HttpError(422, 'End time must be after start time');
  const d = await get<any>('doctors', params.id);
  if (!d || d.clinic_id !== user.clinicId) throw new HttpError(404, 'Doctor not found');
  if (user.role === 'doctor') delete b.active, delete b.name;
  const data: Record<string, any> = {};
  if (b.avg !== undefined) data.avg_duration_min = b.avg;
  if (b.start) data.work_start = b.start;
  if (b.end) data.work_end = b.end;
  if ('breakStart' in b || 'breakEnd' in b) { data.break_start = b.breakStart ?? null; data.break_end = b.breakEnd ?? null; }
  if (b.workDays) data.work_days = b.workDays;
  if (b.active !== undefined) data.active = b.active;
  if (b.specialty !== undefined && b.specialty !== null) data.specialty = b.specialty;
  if (b.name) data.name = b.name;
  if (Object.keys(data).length) await update('doctors', params.id, data);
  await audit(user, 'doctor.update', 'doctor', params.id, b);
  const c = await getClinic(user.clinicId!);
  await afterChange(user.clinicId!, params.id, [clinicNow(c.timezone).date], 'doctor_updated'); // recalculates estimates with new avg duration
  return { ok: true };
});
