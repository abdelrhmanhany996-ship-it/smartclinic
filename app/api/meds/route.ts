import { route } from '@/lib/api';
import { q } from '@/lib/db';
/** The doctor's own most-used medicine names (autocomplete for the prescription pad). */
export const GET = route(['doctor'], async ({ user }) => (await q<any>(
  `select item->>'name' as name, count(*)::int n from prescriptions p, jsonb_array_elements(p.items) item
    where p.clinic_id=$1 and p.doctor_id=$2 and coalesce(item->>'name','') <> '' group by 1 order by 2 desc, 1 limit 150`, [user.clinicId, user.doctorId])).map((r) => r.name));
