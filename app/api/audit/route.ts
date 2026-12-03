import { route, RECEPTION } from '@/lib/api';
import { q, q1 } from '@/lib/db';
/** Audit log, newest first, 10 per page; optional entity filter. */
export const GET = route(RECEPTION, async ({ user, req }) => {
  const u = req.nextUrl.searchParams; const p: any[] = [user.clinicId]; let f = '';
  const e = u.get('entity'); if (e) { p.push(e.slice(0, 40)); f = ' and l.entity=$2'; }
  const total = (await q1<any>(`select count(*)::int n from audit_logs l where l.clinic_id=$1${f}`, p))!.n, size = 10;
  const pages = Math.max(1, Math.ceil(total / size)); const page = Math.min(Math.max(1, Number(u.get('page')) || 1), pages);
  const items = await q(`select l.id, l.action, l.entity, l.meta, l.created_at "createdAt", u.name "user" from audit_logs l left join users u on u.id=l.user_id where l.clinic_id=$1${f} order by l.id desc limit ${size} offset ${(page - 1) * size}`, p);
  return { items, total, page, pages, size };
});
