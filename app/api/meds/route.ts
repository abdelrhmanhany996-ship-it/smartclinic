import { route } from '@/lib/api';
import { find } from '@/lib/db';
/** The doctor's own most-used medicine names (autocomplete for the prescription pad). */
export const GET = route(['doctor'], async ({ user }) => {
  const rx = await find('prescriptions', { clinic_id: user.clinicId, doctor_id: user.doctorId }, { order: ['created_at', 'desc'], limit: 400 });
  const n = new Map<string, number>();
  rx.forEach((p) => (p.items ?? []).forEach((i: any) => { const k = String(i?.name ?? '').trim(); if (k) n.set(k, (n.get(k) ?? 0) + 1); }));
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 150).map(([k]) => k);
});
