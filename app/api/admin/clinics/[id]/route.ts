import { z } from 'zod';
import { route } from '@/lib/api';
import { col, get, removeWhere, update } from '@/lib/db';
import { audit, forgetClinic, HttpError } from '@/lib/service';
import { forgetLive } from '@/lib/auth';

export const PATCH = route<{ id: string }>(['super_admin'], async ({ user, req, params }) => {
  const b = z.object({ status: z.enum(['active', 'suspended']), plan: z.enum(['trial', 'starter', 'pro', 'enterprise']), subStatus: z.enum(['active', 'past_due', 'cancelled', 'trialing']), maxDoctors: z.number().int().min(1).max(500), price: z.number().min(0), periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).partial().parse(await req.json());
  if (!(await get('clinics', params.id))) throw new HttpError(404, 'Clinic not found');
  if (b.status) { await update('clinics', params.id, { status: b.status }); forgetClinic(params.id); forgetLive(); }
  const s: Record<string, any> = {};
  if (b.plan) s.plan = b.plan; if (b.subStatus) s.status = b.subStatus; if (b.maxDoctors) s.max_doctors = b.maxDoctors; if (b.price !== undefined) s.price_monthly = b.price; if (b.periodEnd) s.current_period_end = b.periodEnd;
  if (Object.keys(s).length) await col('subscriptions').doc(params.id).set(s, { merge: true });
  await audit({ uid: user.uid, clinicId: null }, 'clinic.update', 'clinic', params.id, b);
  return { ok: true };
});

/** Permanently delete a clinic and ALL its data. Requires typing the clinic slug as confirmation. */
export const DELETE = route<{ id: string }>(['super_admin'], async ({ user, req, params }) => {
  const b = z.object({ confirm: z.string().min(1) }).parse(await req.json());
  const c = await get<any>('clinics', params.id);
  if (!c) throw new HttpError(404, 'Clinic not found');
  if (b.confirm !== c.slug) throw new HttpError(422, 'Type the clinic slug to confirm deletion');
  await update('clinics', params.id, { status: 'suspended' }); forgetClinic(params.id); forgetLive(); // lock everyone out first
  for (const name of ['users', 'doctors', 'patients', 'appointments', 'notifications', 'prescriptions', 'vitals', 'push_subscriptions', 'ticket_counters', 'audit_logs']) await removeWhere(name, { clinic_id: params.id });
  await col('subscriptions').doc(params.id).delete(); await col('live').doc(params.id).delete(); await col('clinics').doc(params.id).delete();
  await audit({ uid: user.uid, clinicId: null }, 'clinic.delete', 'clinic', params.id, { slug: c.slug });
  return { ok: true };
});
