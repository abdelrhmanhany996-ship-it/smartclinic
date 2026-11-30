import { z } from 'zod';
import { route, RECEPTION, ALL_STAFF } from '@/lib/api';
import { audit, forgetClinic, getClinic, HttpError } from '@/lib/service';
import { find, get, update } from '@/lib/db';
import { clinicNow } from '@/lib/time';

export const GET = route(ALL_STAFF, async ({ user }) => {
  const c = await getClinic(user.clinicId!);
  const doctors = (await find('doctors', { clinic_id: user.clinicId })).sort((a, b) => String(a.code).localeCompare(String(b.code)))
    .map((d) => ({ id: d.id, name: d.name, name_ar: d.name_ar ?? null, specialty: d.specialty ?? null, specialty_ar: d.specialty_ar ?? null, code: d.code, avg_duration_min: d.avg_duration_min, work_start: d.work_start, work_end: d.work_end, break_start: d.break_start ?? null, break_end: d.break_end ?? null, work_days: d.work_days, active: d.active }));
  const sub = user.role === 'receptionist' ? await get<any>('subscriptions', user.clinicId) : null;
  return { clinic: c, doctors, today: clinicNow(c.timezone).date, subscription: sub ? { plan: sub.plan, status: sub.status, max_doctors: sub.max_doctors, current_period_end: sub.current_period_end } : undefined };
});
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
const schema = z.object({
  name: z.string().min(2).max(80), nameAr: z.string().max(80).nullish(), tagline: z.string().max(120).nullish(),
  address: z.string().max(200).nullish(), phone: z.string().max(30).nullish(), email: z.string().email().nullish().or(z.literal('')),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/), timezone: z.string().min(3).max(60),
  settings: z.object({
    notify_ahead_threshold: z.number().int().min(1).max(10), delay_notify_minutes: z.number().int().min(5).max(120),
    country_code: z.string().regex(/^\d{1,4}$/), slot_capacity: z.number().int().min(1).max(5), language: z.enum(['en', 'ar']),
    schedule: z.array(z.object({ open: z.boolean(), from: hhmm, to: hhmm })).length(7).nullable(),
    holidays: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(80).optional() })).max(366),
  }).partial(),
}).partial();
export const PATCH = route(RECEPTION, async ({ user, req }) => {
  const b = schema.parse(await req.json());
  if (b.settings?.schedule && b.settings.schedule.some((d) => d.open && d.from >= d.to)) throw new HttpError(422, 'Opening time must be before closing time');
  try { if (b.timezone) new Intl.DateTimeFormat('en', { timeZone: b.timezone }); } catch { throw new HttpError(422, 'Invalid timezone'); }
  const cur = await get<any>('clinics', user.clinicId);
  const data: Record<string, any> = { settings: { ...(cur?.settings ?? {}), ...(b.settings ?? {}) } };
  const map: Record<string, string> = { name: 'name', nameAr: 'name_ar', tagline: 'tagline', address: 'address', phone: 'phone', email: 'email', brandColor: 'brand_color', timezone: 'timezone' };
  for (const [k, f] of Object.entries(map)) { const v = (b as any)[k]; if (v !== undefined && v !== null) data[f] = v; }
  await update('clinics', user.clinicId!, data); forgetClinic(user.clinicId!);
  await audit(user, 'clinic.update', 'clinic', user.clinicId, { fields: Object.keys(b) });
  return { ok: true };
});
