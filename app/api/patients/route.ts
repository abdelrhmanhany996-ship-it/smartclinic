import { z } from 'zod';
import { route, ALL_STAFF } from '@/lib/api';
import { find, findOne, insert, norm, searchKey, searchTokens } from '@/lib/db';
import { audit, getClinic, HttpError } from '@/lib/service';
import { normalizePhone } from '@/lib/messages';

export const GET = route(ALL_STAFF, async ({ user, req }) => {
  const s = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80);
  let rows: any[];
  if (s) {
    const key = searchKey(s);
    rows = key ? await find('patients', { clinic_id: user.clinicId }, { contains: ['search', key], limit: 300 }) : [];
    const words = norm(s).split(/\s+/).filter(Boolean); const digits = s.replace(/\D/g, '');
    rows = rows.filter((p) => (digits.length >= 3 && /^[\d+\s-]+$/.test(s)) || words.every((w) => norm(p.full_name).includes(w)));
  } else rows = await find('patients', { clinic_id: user.clinicId }, { order: ['full_name', 'asc'], limit: 300 });
  return rows.sort((a, b) => String(a.full_name).localeCompare(String(b.full_name))).map((p) => ({ id: p.id, fullName: p.full_name, phone: p.phone, channel: p.channel, gender: p.gender ?? null, birthDate: p.birth_date ?? null,
    allergies: p.allergies ?? null, createdAt: p.created_at, visits: p.visits ?? 0, completed: p.completed ?? 0, noShows: p.no_shows ?? 0, lastVisit: p.last_visit ?? null }));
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
    chronic_conditions: b.chronic || null, blood_type: b.bloodType || null, notes: b.notes || null, search: searchTokens(b.fullName, phone, clinic.settings.country_code), visits: 0, completed: 0, no_shows: 0, last_visit: null });
  await audit(user, 'patient.create', 'patient', id);
  return { id };
});
