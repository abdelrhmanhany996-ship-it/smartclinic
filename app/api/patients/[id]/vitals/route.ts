import { route, CLINICAL } from '@/lib/api';
import { vitalsHistory } from '@/lib/vitals';
export const GET = route<{ id: string }>(CLINICAL, async ({ user, params }) => vitalsHistory(user.clinicId!, params.id));
