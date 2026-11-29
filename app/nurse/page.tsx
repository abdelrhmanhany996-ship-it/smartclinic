'use client';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPlus, DoorOpen, Stethoscope, UserCheck, Clock3 } from 'lucide-react';
import { PageHeader } from '@/components/shell';
import { Button, Empty, LiveDot, Select, Skeleton, Time, cx, initials } from '@/components/ui';
import { usePrefs } from '@/components/providers';
import { useLive } from '@/lib/client';
import { useClinic } from '@/components/useClinic';
import { useActions } from '@/components/queue-parts';
import { VitalsBadge, VitalsChips, VitalsForm } from '@/components/vitals';

type Col = { key: string; title: string; icon: any; tone: string; items: any[] };

export default function Triage() {
  const { t } = usePrefs();
  const clinic = useClinic();
  const [doctorId, setDoctorId] = useState(''); const [form, setForm] = useState<any>(null);
  useEffect(() => { if (!doctorId && clinic.data?.doctors.length) setDoctorId(clinic.data.doctors.find((d) => d.active)?.id ?? ''); }, [clinic.data, doctorId]);
  const { data, connected, reload } = useLive<any>(doctorId && clinic.data ? `/api/queue?doctorId=${doctorId}&date=${clinic.data.today}` : null, '/api/events', { poll: 10000 });
  const { run, busy } = useActions(reload);
  const cols: Col[] = useMemo(() => {
    const it: any[] = data?.items ?? []; const by = (f: (i: any) => boolean) => it.filter(f).sort((a, b) => (a.ahead ?? 99) - (b.ahead ?? 99) || a.time.localeCompare(b.time));
    return [
      { key: 'exp', title: t('nu.expected'), icon: Clock3, tone: 'var(--neutral-fg)', items: by((i) => i.status === 'booked') },
      { key: 'arr', title: t('nu.arrived'), icon: DoorOpen, tone: 'var(--wait-fg)', items: by((i) => ['checked_in', 'skipped'].includes(i.status) && !i.triaged) },
      { key: 'rdy', title: t('nu.ready'), icon: UserCheck, tone: 'var(--done-fg)', items: by((i) => ['checked_in', 'skipped'].includes(i.status) && i.triaged) },
      { key: 'in', title: t('nu.inRoom'), icon: Stethoscope, tone: 'var(--consult-fg)', items: by((i) => i.status === 'in_consultation') },
    ];
  }, [data, t]);
  const needs = cols[1].items.length;

  return (
    <>
      <PageHeader title={t('nu.title')} sub={t('nu.sub')} right={<>
        <LiveDot ok={connected} />
        <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="!w-auto" aria-label={t('common.doctor')}>{clinic.data?.doctors.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.code} · {clinic.docName(d)}</option>)}</Select></>} />
      {needs > 0 && <div role="status" className="slide-up mb-5 flex items-center gap-3 rounded-2xl bg-[var(--wait-bg)] px-4 py-3 text-sm font-semibold text-[var(--wait-fg)]"><ClipboardPlus className="size-5" />{needs} · {t('nu.arrived')}</div>}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {cols.map((c) => (
          <section key={c.key} className="surface flex min-h-[220px] flex-col" aria-label={c.title}>
            <header className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3.5"><h2 className="flex items-center gap-2 text-sm font-extrabold"><c.icon className="size-4" style={{ color: c.tone }} />{c.title}</h2><span className="tnum grid min-w-6 place-items-center rounded-full px-2 text-xs font-extrabold" style={{ background: 'var(--surface)', color: c.tone }}>{c.items.length}</span></header>
            <div className="stagger flex-1 space-y-3 p-3">
              {!data ? <Skeleton className="h-28" /> : c.items.length === 0 ? <Empty title={t('nu.noOne')} /> : c.items.map((i) => (
                <article key={i.id} className={cx('rounded-2xl border bg-card p-3.5 transition hover:-translate-y-0.5 hover:shadow-md', i.allergies ? 'border-[var(--bad-fg)]/40' : 'border-line')}>
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-extrabold text-primary">{initials(i.patient)}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-bold">{i.patient}</p><p className="text-xs text-muted"><span className="font-bold text-ink">{i.ticket}</span> · <Time v={i.time} /> · {t(`visit.${i.visitType}`)}</p></div>
                    <VitalsBadge v={i.vitals} />
                  </div>
                  {i.allergies && <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-[var(--bad-bg)] px-2.5 py-1 text-xs font-bold text-[var(--bad-fg)]"><AlertTriangle className="size-3.5 shrink-0" />{t('nu.allergy')}: <span dir="auto" className="truncate">{i.allergies}</span></p>}
                  {i.chronic && <p dir="auto" className="mt-1.5 truncate text-xs text-muted">{i.chronic}</p>}
                  {i.reason && <p dir="auto" className="mt-1.5 line-clamp-2 text-xs">{i.reason}</p>}
                  {i.vitals && <div className="mt-2.5"><VitalsChips v={i.vitals} /></div>}
                  {i.vitals?.complaint && <p dir="auto" className="mt-1.5 line-clamp-2 text-xs text-muted">“{i.vitals.complaint}”</p>}
                  {c.key !== 'in' && <div className="mt-3 flex gap-2">
                    {c.key === 'exp' && <Button size="sm" variant="secondary" icon={<DoorOpen className="size-4" />} loading={busy === i.id + 'check_in'} onClick={() => run(i.id, 'check_in')}>{t('nu.checkIn')}</Button>}
                    <Button size="sm" variant={c.key === 'rdy' ? 'secondary' : 'primary'} className="flex-1" icon={c.key === 'rdy' ? <CheckCircle2 className="size-4" /> : <ClipboardPlus className="size-4" />} onClick={() => setForm(i)}>{c.key === 'rdy' ? t('nu.update') : t('nu.record')}</Button>
                  </div>}
                </article>))}
            </div>
          </section>))}
      </div>
      <VitalsForm appt={form} onClose={() => setForm(null)} onSaved={reload} />
    </>
  );
}
