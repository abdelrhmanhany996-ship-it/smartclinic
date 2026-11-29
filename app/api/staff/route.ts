import { z } from 'zod';
import { route, RECEPTION } from '@/lib/api';
import { q, q1 } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { hash } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';

/** Clinic staff accounts managed by reception: nurses. (Doctors are created under Settings → Doctors.) */
export const GET = route(RECEPTION, async ({ user }) => q(`select id, name, email, role, active, created_at "createdAt" from users where clinic_id=$1 and role='nurse' order by name`, [user.clinicId]));
export const POST = route(RECEPTION, async ({ user, req }) => {
  const b = z.object({ name: z.string().trim().min(2).max(80), email: z.string().email().max(200), password: z.string().min(1).max(128) }).parse(await req.json());
  const pw = passwordProblem(b.password); if (pw) throw new HttpError(422, pw);
  if (await q1('select 1 from users where lower(email)=lower($1)', [b.email])) throw new HttpError(409, 'This email is already in use');
  const r = await q1<any>(`insert into users(clinic_id,role,email,password_hash,name) values($1,'nurse',$2,$3,$4) returning id`, [user.clinicId, b.email.toLowerCase(), hash(b.password), b.name]);
  await audit(user, 'staff.create', 'user', r.id, { role: 'nurse' });
  return { id: r.id };
});
