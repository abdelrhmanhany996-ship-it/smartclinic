import { route, RECEPTION } from '@/lib/api';
import { monthlyAnalysis } from '@/lib/ai';

/** GET: today's cached analysis (or a fresh one). POST {refresh:true}: regenerate. Owner/reception only. */
export const GET = route(RECEPTION, async ({ user, req }) => monthlyAnalysis(user.clinicId!, req.nextUrl.searchParams.get('lang') === 'en' ? 'en' : 'ar'));
export const POST = route(RECEPTION, async ({ user, req }) => monthlyAnalysis(user.clinicId!, req.nextUrl.searchParams.get('lang') === 'en' ? 'en' : 'ar', true));
