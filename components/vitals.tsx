'use client';
import { useMemo, useState } from 'react';
import { Activity, Droplet, HeartPulse, Ruler, Thermometer, Wind } from 'lucide-react';
import { Button, Field, Input, Modal, Textarea, cx } from './ui';
import { Dictate } from './dictate';
import { usePrefs } from './providers';
import { api } from '@/lib/client';
import { joinText } from '@/lib/voice';
import { Vitals, bmi, levelOf, vitalFlags, worst, Level } from '@/lib/clinical';

const tone: Record<Level, string> = { ok: 'bg-surface text-ink', warn: 'bg-[var(--wait-bg)] text-[var(--wait-fg)]', crit: 'bg-[var(--bad-bg)] text-[var(--bad-fg)] ring-1 ring-[var(--bad-fg)]/40' };

/** Compact one-line summary (queue rows, board cards). */
export function VitalsChips({ v, max = 4 }: { v: Vitals | null | undefined; max?: number }) {
  const { t } = usePrefs();
  if (!v) return null;
  const f = vitalFlags(v);
  const items: [string, string, string][] = [];
  if (v.bpSys != null) items.push(['bp', t('vt.bp'), `${v.bpSys}/${v.bpDia}`]);
  if (v.tempC != null) items.push(['temp', t('vt.temp'), `${v.tempC}°`]);
  if (v.pulse != null) items.push(['pulse', t('vt.pulse'), `${v.pulse}`]);
  if (v.spo2 != null) items.push(['spo2', t('vt.spo2'), `${v.spo2}%`]);
  if (v.glucose != null) items.push(['glucose', t('vt.glucose'), `${v.glucose}`]);
  return <div className="flex flex-wrap gap-1.5">{items.slice(0, max).map(([k, l, val]) => <span key={k} title={l} className={cx('tnum rounded-lg px-2 py-0.5 text-[11px] font-bold', tone[levelOf(f, k)])}>{val}</span>)}</div>;
}

/** Full vitals panel (doctor snapshot, history). */
export function VitalsGrid({ v }: { v: Vitals | null | undefined }) {
  const { t } = usePrefs();
  if (!v) return <p className="rounded-xl bg-surface p-4 text-sm text-muted">{t('vt.none')}</p>;
  const f = vitalFlags(v); const b = bmi(v.weightKg, v.heightCm);
  const cells: [string, string, string | null, string, any][] = [
    ['bp', t('vt.bp'), v.bpSys != null ? `${v.bpSys}/${v.bpDia}` : null, 'mmHg', HeartPulse], ['pulse', t('vt.pulse'), v.pulse != null ? String(v.pulse) : null, '/min', Activity],
    ['temp', t('vt.temp'), v.tempC != null ? String(v.tempC) : null, '°C', Thermometer], ['spo2', t('vt.spo2'), v.spo2 != null ? String(v.spo2) : null, '%', Wind],
    ['glucose', t('vt.glucose'), v.glucose != null ? String(v.glucose) : null, 'mg/dL', Droplet], ['rr', t('vt.rr'), v.respRate != null ? String(v.respRate) : null, '/min', Wind],
    ['wh', t('vt.weight'), v.weightKg != null ? String(v.weightKg) : null, 'kg', Ruler], ['bmi', t('vt.bmi'), b != null ? String(b) : null, '', Ruler],
  ];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cells.filter((c) => c[2] != null).map(([k, l, val, unit, I]) => (
          <div key={k} className={cx('rounded-xl p-3', tone[levelOf(f, k)])}><p className="flex items-center gap-1 text-[11px] font-semibold opacity-80"><I className="size-3.5" />{l}</p><p className="tnum mt-0.5 text-xl font-extrabold leading-none">{val}<span className="ms-1 text-[10px] font-semibold opacity-70">{unit}</span></p></div>))}
      </div>
      {v.complaint && <p dir="auto" className="rounded-xl bg-primary-soft p-3 text-sm"><b>{t('vt.complaint')}:</b> {v.complaint}</p>}
    </div>
  );
}

export const VitalsBadge = ({ v }: { v: Vitals | null | undefined }) => {
  const { t } = usePrefs(); const w = v ? worst(vitalFlags(v)) : 'ok';
  return w === 'ok' ? null : <span className={cx('chip', w === 'crit' ? 'chip-cancelled' : 'chip-waiting')}>{t('vt.abnormal')}</span>;
};

/** Triage form. Saving also checks the patient in. */
export function VitalsForm({ appt, onClose, onSaved }: { appt: { id: string; ticket: string; patient: string; vitals?: Vitals | null } | null; onClose: () => void; onSaved: () => void }) {
  const { t, toast, locale } = usePrefs();
  const v0 = appt?.vitals;
  const [f, setF] = useState<Record<string, string>>({});
  const [init, setInit] = useState<string | null>(null);
  if (appt && init !== appt.id) { setInit(appt.id); setF({ bpSys: v0?.bpSys?.toString() ?? '', bpDia: v0?.bpDia?.toString() ?? '', pulse: v0?.pulse?.toString() ?? '', tempC: v0?.tempC?.toString() ?? '', spo2: v0?.spo2?.toString() ?? '', respRate: v0?.respRate?.toString() ?? '', weightKg: v0?.weightKg?.toString() ?? '', heightCm: v0?.heightCm?.toString() ?? '', glucose: v0?.glucose?.toString() ?? '', complaint: v0?.complaint ?? '', notes: '' }); }
  if (!appt && init) setInit(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k: string, val: string) => setF((x) => ({ ...x, [k]: val }));
  const num = (k: string) => (f[k] === '' || f[k] == null ? null : Number(f[k]));
  const live: Vitals = useMemo(() => ({ bpSys: num('bpSys'), bpDia: num('bpDia'), pulse: num('pulse'), tempC: num('tempC'), spo2: num('spo2'), respRate: num('respRate'), weightKg: num('weightKg'), heightCm: num('heightCm'), glucose: num('glucose') }), [f]); // eslint-disable-line react-hooks/exhaustive-deps
  const flags = vitalFlags(live); const b = bmi(live.weightKg, live.heightCm);
  const save = async () => {
    setBusy(true); setErr('');
    try { await api(`/api/appointments/${appt!.id}/vitals`, { body: { ...live, complaint: f.complaint || null, notes: f.notes || null } }); toast(t('vt.saved')); onSaved(); onClose(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const field = (k: string, label: string, unit: string, step = '1') => (
    <Field label={label}>{(id) => <div className="relative"><Input id={id} type="number" inputMode="decimal" step={step} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} className={cx('pe-12 tnum', levelOf(flags, k) === 'crit' && '!border-[var(--bad-fg)] !bg-[var(--bad-bg)]', levelOf(flags, k) === 'warn' && '!border-[var(--wait-fg)]')} dir="ltr" /><span className="pointer-events-none absolute end-3 top-3 text-xs font-semibold text-muted">{unit}</span></div>}</Field>
  );
  return (
    <Modal open={!!appt} onClose={onClose} title={appt ? `${t('nu.record')} · ${appt.ticket} · ${appt.patient}` : ''} wide>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="grid grid-cols-2 gap-3 sm:col-span-2">{field('bpSys', t('vt.sys'), 'mmHg')}{field('bpDia', t('vt.dia'), 'mmHg')}</div>
          {field('pulse', t('vt.pulse'), '/min')}{field('tempC', t('vt.temp'), '°C', '0.1')}
          {field('spo2', t('vt.spo2'), '%')}{field('respRate', t('vt.rr'), '/min')}{field('glucose', t('vt.glucose'), 'mg/dL')}
          {field('weightKg', t('vt.weight'), 'kg', '0.1')}{field('heightCm', t('vt.height'), 'cm')}
          <div className="rounded-xl bg-surface p-3"><p className="text-xs font-semibold text-muted">{t('vt.bmi')}</p><p className="tnum text-2xl font-extrabold">{b ?? '—'}</p></div>
        </div>
        {flags.some((x) => x.level !== 'ok') && <p role="status" className="rounded-xl bg-[var(--wait-bg)] px-3 py-2 text-sm font-medium text-[var(--wait-fg)]">{t('vt.flagHint')}</p>}
        <Field label={t('vt.complaint')}>{(id) => <div className="space-y-2"><Textarea id={id} dir="auto" rows={2} value={f.complaint ?? ''} onChange={(e) => set('complaint', e.target.value)} placeholder={t('vt.complaintHint')} /><Dictate lang={locale === 'ar' ? 'ar-EG' : 'en-US'} onText={(x) => set('complaint', joinText(f.complaint ?? '', x))} /></div>}</Field>
        <Field label={t('vt.notes')}>{(id) => <Textarea id={id} dir="auto" rows={2} value={f.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />}</Field>
        {err && <p role="alert" className="rounded-lg bg-[var(--bad-bg)] px-3 py-2 text-sm text-[var(--bad-fg)]">{err}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" loading={busy}>{t('vt.save')}</Button></div>
      </form>
    </Modal>
  );
}
