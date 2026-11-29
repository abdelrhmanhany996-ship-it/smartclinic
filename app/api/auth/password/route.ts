import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { route } from '@/lib/api';
import { q1 } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { hash, setSessionCookie } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';
import { blocked, hit } from '@/lib/ratelimit';

/** Change own password. Revokes every other session (token_version), keeps this one alive. */
export const POST = route(['super_admin', 'receptionist', 'doctor', 'nurse'], async ({ user, req }) => {
  const b = z.object({ current: z.string().min(1).max(200), next: z.string().min(1).max(200) }).parse(await req.json());
  const key = `pw:${user.uid}`;
  if (await blocked(key, 5)) throw new HttpError(429, 'Too many attempts. Try again later.');
  const u = await q1<any>('select password_hash from users where id=$1', [user.uid]);
  if (!u || !(await bcrypt.compare(b.current, u.password_hash))) { await hit(key, 5, 900); throw new HttpError(403, 'Current password is incorrect'); }
  const problem = passwordProblem(b.next); if (problem) throw new HttpError(422, problem);
  if (b.next === b.current) throw new HttpError(422, 'Choose a different password');
  const r = await q1<any>('update users set password_hash=$2, token_version=token_version+1 where id=$1 returning token_version', [user.uid, hash(b.next)]);
  await audit(user, 'auth.password_change', 'user', user.uid);
  await setSessionCookie({ ...user, tv: r.token_version });
  return { ok: true };
});
