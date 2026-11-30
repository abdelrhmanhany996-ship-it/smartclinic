import { z } from 'zod';
import { route, RECEPTION } from '@/lib/api';
import { find, findOne, insert } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { hash } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';

/** Clinic staff accounts managed by reception: nurses. (Doctors are created under Settings → Doctors.) */
export const GET = route(RECEPTION, async ({ user }) => (await find('users', { clinic_id: user.clinicId, role: 'nurse' }))
  .sort((a, b) => String(a.name).localeCompare(String(b.name))).map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, createdAt: u.created_at })));
export const POST = route(RECEPTION, async ({ user, req }) => {
  const b = z.object({ name: z.string().trim().min(2).max(80), email: z.string().email().max(200), password: z.string().min(1).max(128) }).parse(await req.json());
  const pw = passwordProblem(b.password); if (pw) throw new HttpError(422, pw);
  if (await findOne('users', { email: b.email.toLowerCase() })) throw new HttpError(409, 'This email is already in use');
  const id = await insert('users', { clinic_id: user.clinicId, role: 'nurse', email: b.email.toLowerCase(), password_hash: hash(b.password), name: b.name, active: true, token_version: 0 });
  await audit(user, 'staff.create', 'user', id, { role: 'nurse' });
  return { id };
});
