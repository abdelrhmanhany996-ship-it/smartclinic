import { z } from 'zod';
import { route, RECEPTION } from '@/lib/api';
import { q, q1 } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { hash } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';

export const PATCH = route<{ id: string }>(RECEPTION, async ({ user, req, params }) => {
  const b = z.object({ active: z.boolean(), password: z.string().max(128) }).partial().parse(await req.json());
  const u = await q1<any>(`select id from users where id=$1 and clinic_id=$2 and role='nurse'`, [params.id, user.clinicId]); // reception manages only this clinic's nurses
  if (!u) throw new HttpError(404, 'Not found');
  if (b.password) { const pw = passwordProblem(b.password); if (pw) throw new HttpError(422, pw); }
  await q('update users set active=coalesce($2,active), password_hash=coalesce($3,password_hash), token_version=token_version + case when $3::text is not null or $2 = false then 1 else 0 end where id=$1', [params.id, b.active, b.password ? hash(b.password) : null]);
  await audit(user, 'staff.update', 'user', params.id, { active: b.active, password: b.password ? 'reset' : undefined });
  return { ok: true };
});
