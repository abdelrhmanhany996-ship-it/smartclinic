import { z } from 'zod';
import { route } from '@/lib/api';
import { col, count, find, findOne, getMany, newId, nowIso, tx } from '@/lib/db';
import { audit, HttpError } from '@/lib/service';
import { hash } from '@/lib/auth';
import { passwordProblem } from '@/lib/password';
import { DEFAULT_SETTINGS } from '@/lib/queue';

export const GET = route(['super_admin'], async () => {
  const clinics = (await find('clinics')).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const subs = await getMany('subscriptions', clinics.map((c) => c.id));
  return Promise.all(clinics.map(async (c) => { const s: any = subs.get(c.id) ?? {}; return {
    id: c.id, slug: c.slug, name: c.name, nameAr: c.name_ar ?? null, status: c.status, brandColor: c.brand_color, createdAt: c.created_at, phone: c.phone ?? null, address: c.address ?? null,
    plan: s.plan ?? null, subStatus: s.status ?? null, maxDoctors: s.max_doctors ?? null, price: s.price_monthly ?? 0, periodEnd: s.current_period_end ?? null,
    doctors: await count('doctors', { clinic_id: c.id }), users: await count('users', { clinic_id: c.id }), appointments: await count('appointments', { clinic_id: c.id }) }; }));
});
export const POST = route(['super_admin'], async ({ user, req }) => {
  const b = z.object({ name: z.string().min(2), slug: z.string().regex(/^[a-z0-9-]{2,40}$/), plan: z.enum(['trial', 'starter', 'pro', 'enterprise']).default('trial'), ownerName: z.string().min(2), ownerEmail: z.string().email(), ownerPassword: z.string().min(8), language: z.enum(['en', 'ar']).default('en') }).parse(await req.json());
  const pw = passwordProblem(b.ownerPassword); if (pw) throw new HttpError(422, pw);
  if (await findOne('clinics', { slug: b.slug })) throw new HttpError(409, 'Already exists');
  if (await findOne('users', { email: b.ownerEmail.toLowerCase() })) throw new HttpError(409, 'This email is already in use');
  const price = { trial: 0, starter: 500, pro: 1200, enterprise: 3000 }[b.plan], max = { trial: 2, starter: 3, pro: 10, enterprise: 100 }[b.plan];
  const id = newId(); const end = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  await tx(async (t) => {
    t.create(col('clinics').doc(id), { slug: b.slug, name: b.name, name_ar: null, tagline: 'Less Waiting. Better Care.', address: null, phone: null, email: null, brand_color: '#087E83', timezone: 'Africa/Cairo', status: 'active', settings: { ...DEFAULT_SETTINGS, language: b.language }, created_at: nowIso() });
    t.create(col('subscriptions').doc(id), { clinic_id: id, plan: b.plan, status: b.plan === 'trial' ? 'trialing' : 'active', max_doctors: max, price_monthly: price, current_period_end: end, created_at: nowIso() });
    t.create(col('users').doc(newId()), { clinic_id: id, role: 'receptionist', email: b.ownerEmail.toLowerCase(), password_hash: hash(b.ownerPassword), name: b.ownerName, active: true, token_version: 0, created_at: nowIso() });
  });
  await audit({ uid: user.uid, clinicId: null }, 'clinic.create', 'clinic', id, { slug: b.slug });
  return { id };
});
