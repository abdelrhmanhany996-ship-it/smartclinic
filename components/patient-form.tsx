'use client';
import { useEffect, useState } from 'react';
import { CalendarClock, ClipboardCheck, FlaskConical, ScanLine, Stethoscope } from 'lucide-react';
import { Button, Field, FormSection, Input, Modal, Select, Time, cx } from './ui';
import { ShareBody } from './queue-parts';
import { PatientFields, PatientValues, blankPatient } from './patient-fields';
import { usePrefs } from './providers';
import { api, openBlank } from '@/lib/client';
import { dayOffKey } from '@/lib/schedule';

const CHIPS = [['consultation', Stethoscope], ['follow_up', ClipboardCheck], ['xray', ScanLine], ['lab', FlaskConical]] as const;

/** Add patient + book the visit, then open WhatsApp/Telegram with the message containing the patient's private link. */
export interface EditTarget { patientId: string; values: PatientValues; appt: null | { id: string; date: string; time: string; visitType: string; reason: string | null; doctorId: string; status: string } }

/** Add patient AND edit patient share this exact dialog (patient data + current visit). Saving opens WhatsApp/Telegram with the patient-app link. */
export function AddPatientModal({ open, onClose, onCreated, doctors, myDoctorId, today, medical, edit }: { open: boolean; onClose: () => void; onCreated: (patientId: string) => void; doctors: any[]; myDoctorId?: string | null; today: string; medical?: boolean; edit?: EditTarget | null }) {
  const { t, toast, locale } = usePrefs();
  const blank = { ...blankPatient, date: today, time: '', visitType: 'consultation', reason: '', doctorId: myDoctorId ?? '' };
  const [f, setF] = useState(blank); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [done, setDone] = useState<any>(null); const [lang, setLang] = useState<string>(locale); const [bookNew, setBookNew] = useState(false);
  useEffect(() => {
    if (!open) return;
    const a = edit?.appt;
    setF(edit ? { ...edit.values, date: a?.date ?? today, time: a?.time ?? '', visitType: a?.visitType ?? 'consultation', reason: a?.reason ?? '', doctorId: a?.doctorId ?? myDoctorId ?? doctors.find((d) => d.active)?.id ?? '' }
      : { ...blank, date: today, doctorId: myDoctorId ?? doctors.find((d) => d.active)?.id ?? '' });
    setDone(null); setErr(''); setBookNew(false);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [open]); // initialise once per opening — a background refresh after saving must not wipe the "send" panel
  useEffect(() => { if (open && !f.doctorId) { const d = myDoctorId ?? doctors.find((x) => x.active)?.id; if (d) setF((x) => ({ ...x, doctorId: d })); } }, [open, doctors, myDoctorId, f.doctorId]);
  const hasVisit = !edit || !!edit.appt || bookNew;
  const locked = edit?.appt?.status === 'in_consultation'; // date/time of a visit in progress cannot move
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const pv: PatientValues = f;
  const chName = f.channel === 'telegram' ? 'Telegram' : f.channel === 'whatsapp' ? 'WhatsApp' : t('act.copy');

  const visitBody = () => ({ fullName: f.fullName, phone: f.phone, date: f.date, time: f.time || null, doctorId: f.doctorId, visitType: f.visitType, channel: f.channel, birthDate: f.birthDate || null, gender: f.gender || null, reason: f.reason || null, ...(medical ? { allergies: f.allergies || null, chronic: f.chronic || null, bloodType: f.bloodType || null } : {}), notes: f.notes || null });
  const save = async () => {
    setBusy(true); setErr('');
    // open the window synchronously (inside the click) so the browser does not block it; navigate once we have the link
    const win = hasVisit && f.channel !== 'link' ? openBlank() : null;
    try {
      let share: any = null; let patientId = edit?.patientId ?? '';
      if (!edit) { share = await api<any>('/api/appointments', { body: visitBody() }); patientId = share.patientId; }
      else {
        await api(`/api/patients/${edit.patientId}`, { method: 'PATCH', body: { fullName: f.fullName, phone: f.phone, channel: f.channel, birthDate: f.birthDate || null, gender: f.gender || null, notes: f.notes || null, ...(medical ? { allergies: f.allergies || null, chronic: f.chronic || null, bloodType: f.bloodType || null } : {}) } });
        const a = edit.appt; let apptId: string | null = null;
        if (a) {
          if (!locked && (f.date !== a.date || (f.time && f.time !== a.time))) await api(`/api/appointments/${a.id}/action`, { body: { action: 'reschedule', date: f.date, time: f.time || a.time } });
          if (f.visitType !== a.visitType || (f.reason || '') !== (a.reason || '')) await api(`/api/appointments/${a.id}`, { method: 'PATCH', body: { visitType: f.visitType, reason: f.reason || null } });
          apptId = a.id;
        } else if (bookNew) { share = await api<any>('/api/appointments', { body: visitBody() }); apptId = share.id; }
        if (apptId && !share) share = await api<any>(`/api/appointments/${apptId}/share`);
      }
      onCreated(patientId);
      if (!share) { toast(t('common.saved')); win?.close(); onClose(); return; }
      if (share.lang !== lang) share = await api<any>(`/api/appointments/${share.id}/share?lang=${lang}`); // message in the language picked in the UI
      setDone(share);
      const url = f.channel === 'whatsapp' ? share.whatsappUrl : f.channel === 'telegram' ? share.telegramUrl : null;
      if (url && win) { win.location.href = url; toast(t('new.savedOpen')); }
      else { win?.close(); if (f.channel === 'link') { try { await navigator.clipboard.writeText(share.link); toast(t('common.copied')); } catch {} } }
    } catch (e: any) { win?.close(); setErr(e.message); } finally { setBusy(false); }
  };
  const changeLang = async (l: string) => { setLang(l); try { setDone(await api(`/api/appointments/${done.id}/share?lang=${l}`)); } catch (e: any) { toast(e.message, 'err'); } };
  const copy = async () => { try { await navigator.clipboard.writeText(done.link); toast(t('common.copied')); } catch {} };
  const [sl, setSl] = useState<{ slots: { time: string; available: boolean; reason?: string }[]; dayOff: boolean; reason?: string } | null>(null);
  useEffect(() => {
    if (!open || !hasVisit || !f.doctorId || !f.date) return;
    let live = true; setSl(null);
    api(`/api/slots?doctorId=${f.doctorId}&date=${f.date}`).then((r) => live && setSl({ slots: r.slots, dayOff: r.dayOff, reason: r.reason })).catch(() => live && setSl({ slots: [], dayOff: false }));
    return () => { live = false; };
  }, [open, hasVisit, f.doctorId, f.date]);
  const own = edit?.appt && edit.appt.date === f.date && edit.appt.doctorId === f.doctorId ? edit.appt.time : null; // the visit's own slot stays selectable
  const timeErr = sl?.dayOff ? t(dayOffKey(sl.reason)) : '';
  const valid = f.fullName.trim().length >= 2 && f.phone.replace(/\D/g, '').length >= 8 && (!hasVisit || (!!f.date && !!f.doctorId && !timeErr));

  return (
    <Modal open={open} onClose={onClose} title={done ? t('conf.title') : edit ? t('pt.editProfile') : t('pt.addPatient')} wide>
      {done ? <div className="space-y-3"><p className="text-sm text-muted">{t('new.sendManual')}</p><ShareBody d={done} lang={lang} change={changeLang} copy={copy} />
        <div className="flex justify-end"><Button onClick={onClose}>{t('common.close')}</Button></div></div> : (
      <form className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (valid) save(); }}>
        <PatientFields v={pv} set={(k, val) => set(k, val)} medical={!!medical} />
        <FormSection icon={<CalendarClock />} title={t('dr.currentVisit')}>
          {edit && !edit.appt && <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={bookNew} onChange={(e) => setBookNew(e.target.checked)} />{t('new.bookVisit')}</label>}
          {!hasVisit && <p className="text-sm text-muted sm:col-span-2">{t('new.noActiveVisit')}</p>}
          {hasVisit && <>
            <Field label={t('new.examDate')} error={sl?.dayOff ? t(dayOffKey(sl?.reason)) : undefined}>{(id) => <Input id={id} type="date" required min={today} disabled={locked} value={f.date} onChange={(e) => set('date', e.target.value)} />}</Field>
            {!myDoctorId && <Field label={t('common.doctor')}>{(id) => <Select id={id} value={f.doctorId} onChange={(e) => set('doctorId', e.target.value)}>{doctors.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{locale === 'ar' && d.name_ar ? d.name_ar : d.name}</option>)}</Select>}</Field>}
            <div className="space-y-2 sm:col-span-2"><p className="text-sm font-medium">{t('new.visitType')}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={t('new.visitType')}>{CHIPS.map(([c, I]) => { const on = f.visitType === c; return (
                <button key={c} type="button" role="radio" aria-checked={on} onClick={() => set('visitType', c)} className={cx('flex flex-col items-center gap-1.5 rounded-2xl border px-3 py-3 text-sm font-semibold transition [&>svg]:size-5', on ? 'border-primary bg-primary-soft text-primary shadow-sm ring-1 ring-primary/30' : 'border-line bg-card text-muted hover:border-primary/40 hover:text-ink')}><I />{t(`visit.${c}`)}</button>); })}</div></div>
            <div className="space-y-2 sm:col-span-2"><p className="text-sm font-medium">{t('new.slots')} <span className="font-normal text-muted">· {t('new.timeHint')}</span></p>
              {sl === null ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{Array.from({ length: 10 }).map((_, i) => <span key={i} className="h-10 animate-pulse rounded-lg bg-surface" />)}</div>
                : sl.dayOff ? <p className="rounded-lg bg-[var(--wait-bg)] p-3 text-sm font-medium text-[var(--wait-fg)]">{timeErr}</p>
                : sl.slots.length === 0 ? <p className="rounded-lg bg-surface p-3 text-sm text-muted">{t('new.noSlots')}</p>
                : <div role="radiogroup" aria-label={t('new.slots')} className="grid max-h-56 grid-cols-3 gap-2 overflow-auto scroll-thin sm:grid-cols-5">
                  {sl.slots.map((x) => { const ok = x.available || x.time === own; return (
                    <button key={x.time} type="button" role="radio" aria-checked={f.time === x.time} disabled={locked || !ok} onClick={() => set('time', f.time === x.time ? '' : x.time)}
                      className={cx('h-10 rounded-lg border text-sm font-semibold tabular-nums transition', f.time === x.time ? 'border-primary bg-primary text-primary-fg shadow' : 'border-line hover:border-primary hover:bg-primary-soft', !ok && 'cursor-not-allowed opacity-35 line-through hover:border-line hover:bg-transparent')}><Time v={x.time} /></button>); })}</div>}
            </div>
          </>}
        </FormSection>
        {err && <p role="alert" className="rounded-xl bg-[var(--bad-bg)] px-4 py-3 text-sm font-medium text-[var(--bad-fg)] sm:col-span-2">{err}</p>}
        <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card/95 p-3 shadow-[0_-12px_24px_-16px_rgba(0,0,0,.25)] backdrop-blur sm:col-span-2">
          {hasVisit ? <p className="text-xs text-muted">{t('new.openChannel', { channel: chName })}</p> : <span />}
          <div className="flex gap-2"><Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" loading={busy} disabled={!valid} title={t('new.openChannel', { channel: chName })}>{t('common.save')}</Button></div></div>
      </form>)}
    </Modal>
  );
}
