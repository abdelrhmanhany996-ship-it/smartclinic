import { route, RECEPTION } from '@/lib/api';
import { find, getMany } from '@/lib/db';
export const GET = route(RECEPTION, async ({ user }) => {
  const rows = await find('audit_logs', { clinic_id: user.clinicId }, { order: ['created_at', 'desc'], limit: 100 });
  const users = await getMany('users', rows.map((r) => r.user_id).filter(Boolean));
  return rows.map((l) => ({ id: l.id, action: l.action, entity: l.entity, meta: l.meta ?? {}, createdAt: l.created_at, user: (users.get(l.user_id) as any)?.name ?? null }));
});
