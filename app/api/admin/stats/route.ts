import { route } from '@/lib/api';
import { count, find } from '@/lib/db';
export const GET = route(['super_admin'], async () => {
  const today = new Date().toISOString().slice(0, 10);
  const [clinics, active_clinics, users, admins, doctors, appointments_today, appointments_total, subs] = await Promise.all([
    count('clinics'), count('clinics', { status: 'active' }), count('users'), count('users', { role: 'super_admin' }), count('doctors'),
    count('appointments', { appt_date: today }), count('appointments'), find('subscriptions', { status: 'active' })]);
  return { clinics, active_clinics, users: users - admins, doctors, appointments_today, appointments_total, mrr: subs.reduce((s, x) => s + Number(x.price_monthly ?? 0), 0) };
});
