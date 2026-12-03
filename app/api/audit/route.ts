import { route, RECEPTION } from '@/lib/api';
import { getMany, page } from '@/lib/db';
/** Audit log, newest first, 10 per page; optional entity filter runs in Firestore. */
export const GET = route(RECEPTION, async ({ user, req }) => {
  const u = req.nextUrl.searchParams;
  const entity = u.get('entity') || undefined;
  const r = await page('audit_logs', { clinic_id: user.clinicId, entity }, { order: ['created_at', 'desc'], page: Number(u.get('page')) || 1 });
  const users = await getMany('users', r.items.map((x) => x.user_id).filter(Boolean));
  return { ...r, items: r.items.map((l) => ({ id: l.id, action: l.action, entity: l.entity, meta: l.meta ?? {}, createdAt: l.created_at, user: (users.get(l.user_id) as any)?.name ?? null })) };
});
