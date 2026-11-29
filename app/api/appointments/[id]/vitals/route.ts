import { z } from 'zod';
import { route, CLINICAL } from '@/lib/api';
import { recordVitals } from '@/lib/vitals';

const n = (min: number, max: number) => z.number().min(min).max(max).nullish();
export const POST = route<{ id: string }>(CLINICAL, async ({ user, req, params }) => {
  const b = z.object({
    bpSys: n(50, 260), bpDia: n(30, 160), pulse: n(20, 250), tempC: n(30, 45), spo2: n(50, 100), respRate: n(5, 70),
    weightKg: n(1, 400), heightCm: n(30, 250), glucose: n(20, 800), complaint: z.string().max(1000).nullish(), notes: z.string().max(2000).nullish(),
  }).parse(await req.json());
  return recordVitals(user, params.id, b);
});
