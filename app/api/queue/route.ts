import { route, ALL_STAFF } from '@/lib/api';
import { queueSnapshot, getClinic, HttpError } from '@/lib/service';
import { clinicNow } from '@/lib/time';
export const GET = route(ALL_STAFF, async ({ user, req }) => {
  const u = req.nextUrl.searchParams;
  const doctorId = user.role === 'doctor' ? user.doctorId : u.get('doctorId');
  if (!doctorId) throw new HttpError(400, 'doctorId required');
  const date = u.get('date') ?? clinicNow((await getClinic(user.clinicId!)).timezone).date;
  const snap = await queueSnapshot(user.clinicId!, doctorId, date);
  if (user.role === 'receptionist') snap.items = snap.items.map((i) => ({ ...i, allergies: null, chronic: null, vitals: i.vitals ? { ...i.vitals, notes: null } : null })); // reception sees that vitals exist, not the medical content of notes/allergies
  if (user.role !== 'receptionist') snap.items = snap.items.map((i) => ({ ...i, token: '', phone: i.phone })); // doctors never need the patients' private links
  return snap;
});
