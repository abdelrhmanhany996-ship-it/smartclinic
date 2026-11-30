import { z } from 'zod';
import { route } from '@/lib/api';
import { find, findOne, get, getMany, insert } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { hash } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';

const ORDER = ['super_admin', 'receptionist', 'doctor', 'nurse'];
export const GET = route(['super_admin'], async () => {
  const users = await find('users'); const clinics = await getMany('clinics', users.map((u) => u.clinic_id).filter(Boolean));
  return users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, createdAt: u.created_at, clinic: (clinics.get(u.clinic_id) as any)?.name ?? null }))
    .sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || String(a.clinic ?? '').localeCompare(String(b.clinic ?? '')) || String(a.name).localeCompare(String(b.name)));
});
export const POST = route(['super_admin'], async ({ user, req }) => {
  const b = z.object({ clinicId: z.string().uuid(), name: z.string().min(2), email: z.string().email(), password: z.string().min(8), role: z.enum(['receptionist', 'nurse']) }).parse(await req.json());
  const pw = passwordProblem(b.password); if (pw) throw new HttpError(422, pw);
  if (!(await get('clinics', b.clinicId))) throw new HttpError(404, 'Clinic not found');
  if (await findOne('users', { email: b.email.toLowerCase() })) throw new HttpError(409, 'This email is already in use');
  const id = await insert('users', { clinic_id: b.clinicId, role: b.role, email: b.email.toLowerCase(), password_hash: hash(b.password), name: b.name, active: true, token_version: 0 });
  await audit({ uid: user.uid, clinicId: null }, 'user.create', 'user', id, { email: b.email });
  return { id };
});
