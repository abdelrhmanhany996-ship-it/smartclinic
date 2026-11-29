'use client';
import { Link2, MessageCircle, Send, UserRound } from 'lucide-react';
import { Field, FormSection, Input, Segmented } from './ui';
import { usePrefs } from './providers';

export interface PatientValues { fullName: string; phone: string; channel: string; birthDate: string; gender: string; bloodType: string; allergies: string; chronic: string; notes: string }
export const blankPatient: PatientValues = { fullName: '', phone: '', channel: 'whatsapp', birthDate: '', gender: '', bloodType: '', allergies: '', chronic: '', notes: '' };

/** The patient-data form: identical for "Add patient" and "Edit patient". Medical fields are doctor-only. */
export function PatientFields({ v, set, medical }: { v: PatientValues; set: (k: keyof PatientValues, val: string) => void; medical: boolean }) {
  const { t } = usePrefs();
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <FormSection icon={<UserRound />} title={t('pt.basic')}>
        <Field label={t('new.fullName')}>{(id) => <Input id={id} required value={v.fullName} onChange={(e) => set('fullName', e.target.value)} maxLength={80} autoComplete="off" />}</Field>
        <Field label={t('new.phone')} hint={t('new.phoneHint')}>{(id) => <div className="relative"><Input id={id} required dir="ltr" inputMode="tel" autoComplete="off" value={v.phone} onChange={(e) => set('phone', e.target.value)} className="pl-14 text-left" /><span aria-hidden dir="ltr" className="pointer-events-none absolute left-0 top-0 grid h-11 w-12 place-items-center rounded-l-xl border-r border-line bg-surface text-xs font-extrabold text-muted">+20</span></div>}</Field>
        <Field label={t('pt.dob')}>{(id) => <Input id={id} type="date" max={today} value={v.birthDate} onChange={(e) => set('birthDate', e.target.value)} />}</Field>
        <div className="space-y-1.5"><p className="text-sm font-medium">{t('pt.gender')}</p><Segmented label={t('pt.gender')} value={v.gender as any} onChange={(g) => set('gender', g === v.gender ? '' : g)} options={[{ value: 'male', label: t('pt.male') }, { value: 'female', label: t('pt.female') }]} /></div>
        <div className="space-y-1.5 sm:col-span-2"><p className="text-sm font-medium">{t('new.channel')}</p>
          <Segmented label={t('new.channel')} value={v.channel as any} onChange={(c) => set('channel', c)} options={[{ value: 'whatsapp', label: 'WhatsApp', icon: <MessageCircle /> }, { value: 'telegram', label: 'Telegram', icon: <Send /> }, { value: 'link', label: t('new.channelLink'), icon: <Link2 /> }]} /></div>
      </FormSection>
    </>
  );
}
