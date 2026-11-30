import { route, STAFF } from '@/lib/api';
import { db, find } from '@/lib/db';

export const GET = route(STAFF, async ({ user }) => {
  const rows = (await find('notifications', { clinic_id: user.clinicId, audience: 'staff' }, { order: ['created_at', 'desc'], limit: 100 }))
    .map((n) => ({ id: n.id, kind: n.kind, data: n.data, readAt: n.read_at ?? null, createdAt: n.created_at }));
  return { items: rows, unread: rows.filter((r) => !r.readAt).length };
});
export const POST = route(STAFF, async ({ user }) => {
  const s = await db.collection('notifications').where('clinic_id', '==', user.clinicId).where('audience', '==', 'staff').where('read_at', '==', null).limit(450).get();
  const b = db.batch(); const now = new Date().toISOString(); s.docs.forEach((d) => b.update(d.ref, { read_at: now })); if (!s.empty) await b.commit();
  return { ok: true };
});
