'use client';
import { HeartPulse, Link2, MessageCircle, Send, UserRound } from 'lucide-react';
import { Field, FormSection, Input, Segmented, Textarea, cx } from './ui';
import { Dictate } from './dictate';
import { usePrefs } from './providers';
import { joinText } from '@/lib/voice';

export interface PatientValues { fullName: string; phone: string; channel: string; birthDate: string; gender: string; bloodType: string; allergies: string; chronic: string; notes: string }
export const blankPatient: PatientValues = { fullName: '', phone: '', channel: 'whatsapp', birthDate: '', gender: '', bloodType: '', allergies: '', chronic: '', notes: '' };
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** The patient-data form: identical for "Add patient" and "Edit patient". Medical fields are doctor-only. */
export function PatientFields({ v, set, medical }: { v: PatientValues; set: (k: keyof PatientValues, val: string) => void; medical: boolean }) {
  const { t, locale } = usePrefs();
  const today = new Date().toISOString().slice(0, 10); const vl = locale === 'ar' ? 'ar-EG' : 'en-US';
  return (
    <>
      <FormSection icon={<UserRound />} title={t('pt.basic')}>
        <Field label={t('new.fullName')}>{(id) => <Input id={id} required value={v.fullName} onChange={(e) => set('fullName', e.target.value)} maxLength={80} autoComplete="off" />}</Field>
        <Field label={t('new.phone')} hint={t('new.phoneHint')}>{(id) => <div className="relative"><Input id={id} required dir="ltr" inputMode="tel" autoComplete="off" value={v.phone} onChange={(e) => set('phone', e.target.value)} className="pl-14 text-left" /><span aria-hidden dir="ltr" className="pointer-events-none absolute left-0 top-0 grid h-11 w-12 place-items-center rounded-l-xl border-r border-line bg-surface text-xs font-extrabold text-muted">+20</span></div>}</Field>
        <Field label={t('pt.dob')}>{(id) => <Input id={id} type="date" max={today} value={v.birthDate} onChange={(e) => set('birthDate', e.target.value)} />}</Field>
        <div className="space-y-1.5"><p className="text-sm font-medium">{t('pt.gender')}</p><Segmented label={t('pt.gender')} value={v.gender as any} onChange={(g) => set('gender', g === v.gender ? '' : g)} options={[{ value: 'male', label: t('pt.male') }, { value: 'female', label: t('pt.female') }]} /></div>
        <div className="space-y-1.5 sm:col-span-2"><p className="text-sm font-medium">{t('new.channel')}</p>
          <Segmented label={t('new.channel')} value={v.channel as any} onChange={(c) => set('channel', c)} options={[{ value: 'whatsapp', label: 'WhatsApp', icon: <MessageCircle /> }, { value: 'telegram', label: 'Telegram', icon: <Send /> }, { value: 'link', label: t('new.channelLink'), icon: <Link2 /> }]} /></div>
        {!medical && <div className="sm:col-span-2"><Field label={t('pt.notes')}>{(id) => <Textarea id={id} dir="auto" rows={2} value={v.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} />}</Field></div>}
      </FormSection>
      {medical && (
        <FormSection icon={<HeartPulse />} title={t('dr.medical')}>
          <div className="space-y-2 sm:col-span-2"><p className="text-sm font-medium">{t('pt.blood')}</p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('pt.blood')}>{BLOOD.map((b) => <button key={b} type="button" role="radio" aria-checked={v.bloodType === b} onClick={() => set('bloodType', v.bloodType === b ? '' : b)}
              className={cx('h-9 min-w-12 rounded-lg border px-3 text-sm font-bold transition', v.bloodType === b ? 'border-primary bg-primary text-primary-fg shadow-sm' : 'border-line bg-card hover:border-primary/50')}>{b}</button>)}</div></div>
          <Field label={t('pt.allergies')}>{(id) => <div className="space-y-2"><Input id={id} dir="auto" value={v.allergies} onChange={(e) => set('allergies', e.target.value)} className={v.allergies ? '!border-[var(--bad-fg)]/50 !bg-[var(--bad-bg)]' : ''} /><Dictate compact lang={vl} onText={(x) => set('allergies', joinText(v.allergies, x))} /></div>}</Field>
          <Field label={t('pt.chronic')}>{(id) => <div className="space-y-2"><Input id={id} dir="auto" value={v.chronic} onChange={(e) => set('chronic', e.target.value)} /><Dictate compact lang={vl} onText={(x) => set('chronic', joinText(v.chronic, x))} /></div>}</Field>
          <div className="sm:col-span-2"><Field label={t('pt.notes')}>{(id) => <div className="space-y-2"><Textarea id={id} dir="auto" rows={3} value={v.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} /><Dictate lang={vl} onText={(x) => set('notes', joinText(v.notes, x))} /></div>}</Field></div>
        </FormSection>
      )}
    </>
  );
}
