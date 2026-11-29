'use client';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { fmtTime } from '@/lib/i18n';

export interface RxPrintData { clinicName: string; clinicAddress?: string | null; clinicPhone?: string | null; brandColor?: string; doctorName: string; specialty?: string | null; patientName: string; age?: number | null; gender?: string | null;
  date: string; diagnosis?: string | null; items: { name: string; dose?: string; frequency?: string; duration?: string; notes?: string }[]; orders?: { kind: 'lab' | 'imaging'; name: string }[]; advice?: string | null; followUpDate?: string | null }

/** Printable prescription (A5, 148×210 mm). Rendered into <body> and shown only by @media print (see globals.css). */
export function RxPrint({ data, labels, dir }: { data: RxPrintData | null; labels: Record<string, string>; dir: 'rtl' | 'ltr' }) {
  useEffect(() => { /* mount flag so SSR never renders the portal */ }, []);
  if (!data || typeof document === 'undefined') return null;
  const c = data.brandColor || '#087E83';
  return createPortal(
    <div id="rx-print" dir={dir} style={{ ['--rx' as any]: c }}>
      <header className="rx-head">
        <div><div className="rx-clinic">{data.clinicName}</div>{(data.clinicAddress || data.clinicPhone) && <div className="rx-small">{[data.clinicAddress, data.clinicPhone].filter(Boolean).join(' · ')}</div>}</div>
        <div className="rx-doc"><b>{data.doctorName}</b>{data.specialty && <div className="rx-small">{data.specialty}</div>}</div>
      </header>
      <section className="rx-patient">
        <span><b>{labels.patient}:</b> {data.patientName}{data.age != null && <> &nbsp;·&nbsp; <b>{labels.age}:</b> {data.age}</>}</span><span className="rx-date">{data.date}</span>
      </section>
      {data.diagnosis && <p className="rx-dx"><b>{labels.diagnosis}:</b> {data.diagnosis}</p>}
      <div className="rx-mark">℞</div>
      <ol className="rx-list">
        {data.items.map((i, k) => (
          <li key={k}><div><b>{i.name}</b>{i.dose && <span> — {i.dose}</span>}</div>
            {(i.frequency || i.duration || i.notes) && <div className="rx-small">{[i.frequency, i.duration].filter(Boolean).join(' · ')}{i.notes ? ` — ${i.notes}` : ''}</div>}</li>))}
      </ol>
      {(['lab', 'imaging'] as const).map((k) => { const o = (data.orders ?? []).filter((x) => x.kind === k); return o.length ? <div key={k} className="rx-orders"><b>{labels[k]}:</b><ul>{o.map((x, n) => <li key={n}>{x.name}</li>)}</ul></div> : null; })}
      {data.advice && <p className="rx-note"><b>{labels.advice}:</b> {data.advice}</p>}
      {data.followUpDate && <p className="rx-note"><b>{labels.followUp}:</b> {data.followUpDate}</p>}
      <footer className="rx-foot"><div className="rx-sign">{labels.signature}</div></footer>
    </div>, document.body);
}
export const rxLabels = (t: (k: string) => string) => ({ patient: t('rx.patient'), age: t('rx.age'), diagnosis: t('rx.diagnosis'), advice: t('rx.advice'), followUp: t('rx.followUp'), signature: t('rx.signature'), lab: t('rx.labTests'), imaging: t('rx.imaging') });
export const ageOf = (birth?: string | null) => { if (!birth) return null; const d = new Date(birth), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a; };
void fmtTime;
