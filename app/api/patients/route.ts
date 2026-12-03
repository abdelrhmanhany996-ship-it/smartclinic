import { z } from 'zod';
import { route, STAFF, ALL_STAFF } from '@/lib/api';
import { q, q1 } from '@/lib/db';
import { audit, getClinic, HttpError } from '@/lib/service';
import { normalizePhone } from '@/lib/messages';

/** LIKE pattern with the user's % _ \ escaped (they are literal characters, not wildcards). */
const like = (x: string) => '%' + x.replace(/[%_\\]/g, (c) => '\\' + c) + '%';
/** Search + filters run in the database; `page` → 10 per page with total count, without it → first 50 matches (quick lookups). */
export const GET = route(ALL_STAFF, async ({ user, req }) => {
  const u = req.nextUrl.searchParams;
  const s = (u.get('q') ?? '').trim().slice(0, 80);
  const p: any[] = [user.clinicId]; let f = '';
  if (s) {
    const digits = s.replace(/\D/g, ''); const cc = (await getClinic(user.clinicId!)).settings.country_code ?? '20';
    p.push(like(s)); f += ` and (p.full_name ilike $${p.length} or p.phone like $${p.length}`;
    if (digits.length >= 3) { p.push(like(digits.startsWith('0') ? cc + digits.slice(1) : digits)); f += ` or p.phone like $${p.length}`; }
    f += ')';
  }
  const g = u.get('gender'); if (g === 'male' || g === 'female') { p.push(g); f += ` and p.gender=$${p.length}`; }
  if (u.get('allergies') === '1') f += ` and coalesce(p.allergies,'') <> ''`;
  const size = 10, paged = !!u.get('page');
  const total = paged ? (await q1<any>(`select count(*)::int n from patients p where p.clinic_id=$1${f}`, p))!.n : 0;
  const pages = Math.max(1, Math.ceil(total / size)); const page = Math.min(Math.max(1, Number(u.get('page')) || 1), pages);
  const rows = await q(`with pg as (select p.* from patients p where p.clinic_id=$1${f} order by p.full_name, p.id limit ${paged ? size : 50} offset ${paged ? (page - 1) * size : 0})
    select pg.id, pg.full_name "fullName", pg.phone, pg.channel, pg.gender, to_char(pg.birth_date,'YYYY-MM-DD') "birthDate", pg.allergies, pg.created_at "createdAt", count(a.id)::int visits,
      count(a.id) filter (where a.status='completed')::int completed, count(a.id) filter (where a.status='no_show')::int "noShows", max(a.appt_date)::text "lastVisit"
      from pg left join appointments a on a.patient_id=pg.id group by pg.id, pg.full_name, pg.phone, pg.channel, pg.gender, pg.birth_date, pg.allergies, pg.created_at order by pg.full_name, pg.id`, p);
  return paged ? { items: rows, total, page, pages, size } : rows;
});

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const patientSchema = z.object({
  fullName: z.string().trim().min(2).max(80), phone: z.string().min(7).max(20), channel: z.enum(['whatsapp', 'telegram', 'link']).default('whatsapp'),
  birthDate: date.nullish(), gender: z.enum(['male', 'female']).nullish(), allergies: z.string().max(500).nullish(), chronic: z.string().max(500).nullish(), bloodType: z.string().max(5).nullish(), notes: z.string().max(2000).nullish(),
});
export const POST = route(ALL_STAFF, async ({ user, req }) => {
  const b = patientSchema.parse(await req.json());
  const clinic = await getClinic(user.clinicId!);
  const phone = normalizePhone(b.phone, clinic.settings.country_code);
  if (phone.length < 8 || phone.length > 15) throw new HttpError(422, 'Invalid phone number');
  if (await q1('select 1 from patients where clinic_id=$1 and phone=$2', [user.clinicId, phone])) throw new HttpError(409, 'A patient with this phone number already exists');
  const r = await q1<any>(`insert into patients(clinic_id,full_name,phone,channel,birth_date,gender,allergies,chronic_conditions,blood_type,notes) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
    [user.clinicId, b.fullName, phone, b.channel, b.birthDate || null, b.gender || null, b.allergies || null, b.chronic || null, b.bloodType || null, b.notes || null]);
  await audit(user, 'patient.create', 'patient', r.id);
  return { id: r.id };
});
