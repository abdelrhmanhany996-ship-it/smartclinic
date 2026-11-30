import { z } from 'zod';
import { route } from '@/lib/api';
import { get, update } from '@/lib/db';
import { audit, forgetClinic, getClinic, HttpError } from '@/lib/service';
import { DEFAULT_TEMPLATE } from '@/lib/messages';

const who = ['receptionist', 'nurse'] as const;
const tpl = z.string().max(1200).nullable().refine((v) => v == null || v.trim() === '' || v.includes('{link}'), { message: 'The message must contain {link} so the patient gets the tracking link' });
export const GET = route([...who], async ({ user }) => {
  const c = await getClinic(user.clinicId!);
  return { ar: c.settings.msg_ar ?? null, en: c.settings.msg_en ?? null, defaults: DEFAULT_TEMPLATE };
});
export const PATCH = route([...who], async ({ user, req }) => {
  const b = z.object({ ar: tpl.optional(), en: tpl.optional() }).parse(await req.json());
  if (b.ar === undefined && b.en === undefined) throw new HttpError(422, 'Nothing to update');
  const c = await get<any>('clinics', user.clinicId);
  const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
  const settings = { ...(c?.settings ?? {}), ...(b.ar !== undefined ? { msg_ar: clean(b.ar) } : {}), ...(b.en !== undefined ? { msg_en: clean(b.en) } : {}) };
  await update('clinics', user.clinicId!, { settings }); forgetClinic(user.clinicId!);
  await audit(user, 'clinic.message', 'clinic', user.clinicId, { ar: b.ar !== undefined, en: b.en !== undefined });
  return { ok: true };
});
