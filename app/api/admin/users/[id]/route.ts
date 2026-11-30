import { z } from 'zod';
import { route } from '@/lib/api';
import { get, update } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { forgetLive, hash } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';

export const PATCH = route<{ id: string }>(['super_admin'], async ({ user, req, params }) => {
  const b = z.object({ active: z.boolean(), password: z.string().min(8) }).partial().parse(await req.json());
  if (params.id === user.uid && b.active === false) throw new HttpError(409, 'You cannot disable your own account');
  if (b.password) { const pw = passwordProblem(b.password); if (pw) throw new HttpError(422, pw); }
  const u = await get<any>('users', params.id); if (!u) throw new HttpError(404, 'Not found');
  // any password reset / disable revokes every session of that user
  const data: Record<string, any> = {};
  if (b.active !== undefined) data.active = b.active;
  if (b.password) data.password_hash = hash(b.password);
  if (b.password || b.active === false) data.token_version = (u.token_version ?? 0) + 1;
  if (Object.keys(data).length) await update('users', params.id, data);
  forgetLive(params.id);
  await audit({ uid: user.uid, clinicId: null }, 'user.update', 'user', params.id, { active: b.active, password: b.password ? 'reset' : undefined });
  return { ok: true };
});
