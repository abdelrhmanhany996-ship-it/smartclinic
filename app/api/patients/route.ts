import { z } from 'zod';
import { route, ALL_STAFF } from '@/lib/api';
import { find, findOne, insert, page, PAGE_SIZE, searchKey, searchTokens } from '@/lib/db';
import { audit, getClinic, HttpError } from '@/lib/service';
import { normalizePhone } from '@/lib/messages';

const shape = (p: any) => ({ id: p.id, fullName: p.full_name, phone: p.phone, channel: p.channel, gender: p.gender ?? null, birthDate: p.birth_date ?? null,
  allergies: p.allergies ?? null, createdAt: p.created_at, visits: p.visits ?? 0, completed: p.completed ?? 0, noShows: p.no_shows ?? 0, lastVisit: p.last_visit ?? null });
/** Search + filters run as Firestore indexed queries. `page` → paginated object (10 per page); without it → first 50 matches (lookups). */
export const GET = route(ALL_STAFF, async ({ user, req }) => {
  const u = req.nextUrl.searchParams;
  const s = (u.get('q') ?? '').trim().slice(0, 80);
  const where: Record<string, unknown> = { clinic_id: user.clinicId };
  const g = u.get('gender'); if (g === 'male' || g === 'female') where.gender = g;
  if (u.get('allergies') === '1') where.has_allergies = true;
  const key = s ? searchKey(s) : '';
  const contains: [string, string] | undefined = key ? ['search', key] : undefined;
  if (s && !key) return u.get('page') ? { items: [], total: 0, page: 1, pages: 1, size: PAGE_SIZE } : [];
  if (u.get('page')) {
    const r = await page('patients', where, { order: ['full_name', 'asc'], contains, page: Number(u.get('page')) || 1 });
    return { ...r, items: r.items.map(shape) };
  }
  return (await find('patients', where, { order: ['full_name', 'asc'], contains, limit: 50 })).map(shape);
});

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const patientSchema = z.object({
  fullName: z.string().trim().min(2).max(80), phone: z.string().min(7).max(20), channel: z.enum(['whatsapp', 'telegram', 'link']).default('whatsapp'),
  birthDate: date.nullish(), gender: z.enum(['male', 'female']).nullish(), allergies: z.string().max(500).nullish(), chronic: z.string().max(500).nullish(), bloodType: z.string().max(5).nullish(), notes: z.string().max(2000).nullish(),
});
export const POST = route(ALL_STAFF, async ({ user, req }) => {
  const b = patientSchema.parse(await req.json());
  if (user.role === 'receptionist') { b.allergies = b.chronic = b.bloodType = null; }
  const clinic = await getClinic(user.clinicId!);
  const phone = normalizePhone(b.phone, clinic.settings.country_code);
  if (phone.length < 8 || phone.length > 15) throw new HttpError(422, 'Invalid phone number');
  if (await findOne('patients', { clinic_id: user.clinicId, phone })) throw new HttpError(409, 'A patient with this phone number already exists');
  const id = await insert('patients', { clinic_id: user.clinicId, full_name: b.fullName, phone, channel: b.channel, birth_date: b.birthDate || null, gender: b.gender || null, allergies: b.allergies || null,
    chronic_conditions: b.chronic || null, blood_type: b.bloodType || null, notes: b.notes || null, search: searchTokens(b.fullName, phone, clinic.settings.country_code), has_allergies: !!b.allergies, visits: 0, completed: 0, no_shows: 0, last_visit: null });
  await audit(user, 'patient.create', 'patient', id);
  return { id };
});
