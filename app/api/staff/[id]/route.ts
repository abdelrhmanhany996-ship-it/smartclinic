import { z } from 'zod';
import { route, RECEPTION } from '@/lib/api';
import { get, update } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { forgetLive, hash } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';

export const PATCH = route<{ id: string }>(RECEPTION, async ({ user, req, params }) => {
  const b = z.object({ active: z.boolean(), password: z.string().max(128) }).partial().parse(await req.json());
  const u = await get<any>('users', params.id);
  if (!u || u.clinic_id !== user.clinicId || u.role !== 'nurse') throw new HttpError(404, 'Not found'); // reception manages only this clinic's nurses
  if (b.password) { const pw = passwordProblem(b.password); if (pw) throw new HttpError(422, pw); }
  const data: Record<string, any> = {};
  if (b.active !== undefined) data.active = b.active;
  if (b.password) data.password_hash = hash(b.password);
  if (b.password || b.active === false) data.token_version = (u.token_version ?? 0) + 1; // revoke every session
  if (Object.keys(data).length) await update('users', params.id, data);
  forgetLive(params.id);
  await audit(user, 'staff.update', 'user', params.id, { active: b.active, password: b.password ? 'reset' : undefined });
  return { ok: true };
});
