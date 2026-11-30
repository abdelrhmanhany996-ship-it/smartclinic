import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { route } from '@/lib/api';
import { get, update } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { forgetLive, hash, setSessionCookie } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';
import { blocked, hit } from '@/lib/ratelimit';

/** Change own password. Revokes every other session (token_version), keeps this one alive. */
export const POST = route(['super_admin', 'receptionist', 'doctor', 'nurse'], async ({ user, req }) => {
  const b = z.object({ current: z.string().min(1).max(200), next: z.string().min(1).max(200) }).parse(await req.json());
  const key = `pw:${user.uid}`;
  if (await blocked(key, 5)) throw new HttpError(429, 'Too many attempts. Try again later.');
  const u = await get<any>('users', user.uid);
  if (!u || !(await bcrypt.compare(b.current, u.password_hash))) { await hit(key, 5, 900); throw new HttpError(403, 'Current password is incorrect'); }
  const problem = passwordProblem(b.next); if (problem) throw new HttpError(422, problem);
  if (b.next === b.current) throw new HttpError(422, 'Choose a different password');
  const tv = (u.token_version ?? 0) + 1;
  await update('users', user.uid, { password_hash: hash(b.next), token_version: tv });
  forgetLive(user.uid);
  await audit(user, 'auth.password_change', 'user', user.uid);
  await setSessionCookie({ ...user, tv });
  return { ok: true };
});
