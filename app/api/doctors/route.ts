import { z } from 'zod';
import { route, RECEPTION } from '@/lib/api';
import { audit, HttpError } from '@/lib/service';
import { col, count, find, findOne, get, newId, nowIso, tx } from '@/lib/db';
import { hash } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';

export const POST = route(RECEPTION, async ({ user, req }) => {
  const b = z.object({ name: z.string().min(2), nameAr: z.string().nullish(), specialty: z.string().nullish(), specialtyAr: z.string().nullish(), avg: z.number().int().min(3).max(180).default(15),
    start: z.string().regex(/^\d{2}:\d{2}$/).default('09:00'), end: z.string().regex(/^\d{2}:\d{2}$/).default('17:00'), email: z.string().email().optional(), password: z.string().min(8).optional() }).parse(await req.json());
  if (b.password) { const pw = passwordProblem(b.password); if (pw) throw new HttpError(422, pw); }
  const sub = await get<any>('subscriptions', user.clinicId);
  const n = await count('doctors', { clinic_id: user.clinicId, active: true });
  if (sub && n >= sub.max_doctors) throw new HttpError(402, `Your plan allows ${sub.max_doctors} doctors. Upgrade to add more.`);
  const used = (await find('doctors', { clinic_id: user.clinicId })).map((r) => String(r.code).trim());
  const code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((c) => !used.includes(c));
  if (!code) throw new HttpError(409, 'No more doctor codes available');
  if (b.email && (await findOne('users', { email: b.email.toLowerCase() }))) throw new HttpError(409, 'This email is already in use');
  const id = newId();
  await tx(async (t) => {
    let uid: string | null = null;
    if (b.email && b.password) { uid = newId(); t.create(col('users').doc(uid), { clinic_id: user.clinicId, role: 'doctor', email: b.email.toLowerCase(), password_hash: hash(b.password), name: b.name, active: true, token_version: 0, created_at: nowIso() }); }
    t.create(col('doctors').doc(id), { clinic_id: user.clinicId, user_id: uid, name: b.name, name_ar: b.nameAr ?? null, specialty: b.specialty ?? null, specialty_ar: b.specialtyAr ?? null, code,
      avg_duration_min: b.avg, work_start: b.start, work_end: b.end, break_start: null, break_end: null, work_days: [0, 1, 2, 3, 4, 6], active: true, created_at: nowIso() });
  });
  await audit(user, 'doctor.create', 'doctor', id, { name: b.name });
  return { id, code };
});
