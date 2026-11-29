'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, FileText, HeartPulse, Hourglass, Pill, Play, Stethoscope, Timer, UserRound } from 'lucide-react';
import { PageHeader } from '@/components/shell';
import { PulseLine, Button, Card, CardHeader, Empty, LiveDot, Ring, Skeleton, StatTile, StatusChip, Time, cx, initials } from '@/components/ui';
import { VitalsBadge, VitalsGrid } from '@/components/vitals';
import { usePrefs } from '@/components/providers';
import { useLive } from '@/lib/client';
import { RowActions, useActions } from '@/components/queue-parts';
import { ageOf } from '@/components/rx-print';
import { vitalFlags, worst } from '@/lib/clinical';

export default function DoctorHome() {
  const { t } = usePrefs();
  const { data, connected, reload } = useLive<any>('/api/queue', '/api/events', { poll: 10000 });
  const { run, busy } = useActions(reload);
  const [now, setNow] = useState(Date.now()); useEffect(() => { const x = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(x); }, []);
  const items: any[] = data?.items ?? [];
  const current = items.find((i) => i.status === 'in_consultation');
  const next = items.filter((i) => ['booked', 'checked_in'].includes(i.status)).sort((a, b) => (a.ahead ?? 0) - (b.ahead ?? 0))[0];
  const [sel, setSel] = useState<string | null>(null);
  const selected = items.find((i) => i.id === sel) ?? current ?? next ?? null;
  useEffect(() => { if (sel && data && !items.some((i) => i.id === sel)) setSel(null); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const det = useLive<any>(selected ? `/api/patients/${selected.patientId}` : null, null);
  const p = det.data?.patient;

  // list order: in consultation, waiting by queue position, then done
  const sorted = useMemo(() => { const rank = (i: any) => (i.status === 'in_consultation' ? 0 : ['booked', 'checked_in', 'skipped'].includes(i.status) ? 1 : 2); return [...items].sort((a, b) => rank(a) - rank(b) || (a.ahead ?? 99) - (b.ahead ?? 99) || a.time.localeCompare(b.time)); }, [items]);
  const secs = selected?.status === 'in_consultation' && selected.startedAt ? Math.max(0, Math.floor((now - new Date(selected.startedAt).getTime()) / 1000)) : 0;
  const over = selected && secs / 60 > selected.durationMin;
  const age = ageOf(p?.birthDate);
  const flagged = selected?.vitals ? worst(vitalFlags(selected.vitals)) : 'ok';

  return (
    <>
      <PageHeader title={t('dr.title')} sub={data?.doctor.name} right={<LiveDot ok={connected} />} />
      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile tone="teal" icon={<Stethoscope />} label={t('dr.today')} value={data ? items.filter((i) => i.status !== 'cancelled').length : '–'} />
        <StatTile tone="amber" icon={<Hourglass />} label={t('dr.queueLeft')} value={data ? items.filter((i) => ['booked', 'checked_in'].includes(i.status)).length : '–'} />
        <StatTile tone="green" icon={<CheckCircle2 />} label={t('dr.doneToday')} value={data ? items.filter((i) => i.status === 'completed').length : '–'} />
        <StatTile tone="blue" icon={<Timer />} label={t('q.avgConsult')} value={data ? `${data.doctor.effectiveAvg}′` : '–'} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* ── patient list ── */}
        <Card className="h-fit lg:sticky lg:top-4">
          <CardHeader title={t('dw.queue')} sub={`${items.length} · ${t('dr.today')}`} />
          <div className="max-h-[calc(100dvh-220px)] overflow-auto scroll-thin">
            {!data ? <div className="p-5"><Skeleton className="h-40" /></div> : items.length === 0 ? <Empty title={t('q.empty')} /> : sorted.map((i) => {
              const on = selected?.id === i.id; const done = ['completed', 'cancelled', 'no_show'].includes(i.status);
              return (
                <button key={i.id} onClick={() => setSel(i.id)} aria-pressed={on} className={cx('relative flex w-full items-center gap-3 border-b border-line/60 px-4 py-3 text-start transition', on ? 'bg-primary-soft' : 'hover:bg-surface', done && 'opacity-60')}>
                  {on && <span aria-hidden className="absolute inset-y-2 start-0 w-1 rounded-full bg-primary" />}
                  <span className={cx('grid size-10 shrink-0 place-items-center rounded-full text-xs font-extrabold', i.status === 'in_consultation' ? 'bg-primary text-primary-fg pulse' : 'bg-surface text-primary')}>{initials(i.patient)}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{i.patient}</p>
                    <p className="flex items-center gap-1.5 text-xs text-muted"><span className="tnum font-bold text-ink">{i.ticket}</span>·<Time v={i.time} />{i.allergies && <AlertTriangle className="size-3 text-[var(--bad-fg)]" aria-label="allergy" />}</p></div>
                  <div className="flex flex-col items-end gap-1"><StatusChip status={i.status} />{!done && (i.triaged ? <VitalsBadge v={i.vitals} /> : i.status === 'checked_in' ? <span className="text-[10px] font-semibold text-muted">{t('dw.notTriaged')}</span> : null)}{!done && i.triaged && worst(vitalFlags(i.vitals)) === 'ok' && <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--done-fg)]"><HeartPulse className="size-3" />{t('dw.triaged')}</span>}</div>
                </button>);
            })}
          </div>
        </Card>

        {/* ── clinical snapshot ── */}
        <div className="min-w-0 space-y-5">
          {!data ? <Skeleton className="h-96" /> : !selected ? (
            <Card><Empty icon={<UserRound className="size-10" />} title={t('dr.noCurrent')} sub={t('dw.pick')} /></Card>
          ) : (
            <>
              <section className={cx('slide-up relative overflow-hidden rounded-2xl p-5 sm:p-6', selected.status === 'in_consultation' ? 'hero-brand shadow-[var(--glow)]' : 'surface')} aria-label={t('dw.snapshot')}>
                {selected.status === 'in_consultation' && <PulseLine className="pointer-events-none absolute inset-x-0 bottom-0 h-10 w-full text-mint opacity-30 rtl:-scale-x-100" />}
                <div className="relative flex flex-wrap items-center gap-5">
                  {selected.status === 'in_consultation'
                    ? <Ring value={secs / 60 / selected.durationMin} size={96} stroke={8}><span className={cx('tnum text-xl font-extrabold', over && 'text-[#FFE08A]')}>{String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}</span></Ring>
                    : <span className="grid size-16 place-items-center rounded-2xl bg-primary-soft text-xl font-extrabold text-primary">{initials(selected.patient)}</span>}
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight"><span className={cx('rounded-xl px-2.5 py-0.5 text-xl', selected.status === 'in_consultation' ? 'bg-white/20' : 'bg-surface')}>{selected.ticket}</span><Link href={`/doctor/patients/${selected.patientId}?appt=${selected.id}`} className="hover:underline">{selected.patient}</Link></p>
                    <p className={cx('mt-1 text-sm', selected.status === 'in_consultation' ? 'opacity-85' : 'text-muted')}>{[age != null ? `${age} ${t('pt.years')}` : null, p?.gender ? t(`pt.${p.gender}`) : null, <Time key="t" v={selected.time} />, t(`visit.${selected.visitType}`)].filter(Boolean).map((x, k) => <span key={k}>{k > 0 && ' · '}{x}</span>)}</p>
                    {selected.reason && <p dir="auto" className={cx('mt-1 text-sm font-medium', selected.status !== 'in_consultation' && 'text-ink')}>“{selected.reason}”</p>}
                  </div>
                  <StatusChip status={selected.status} />
                </div>
                <div className="relative mt-5 flex flex-wrap items-center gap-2.5">
                  {selected.status === 'in_consultation'
                    ? <Button size="lg" className="!border-0 !bg-white !text-[#06222B] !shadow-none hover:!bg-white/90" icon={<CheckCircle2 className="size-5" />} loading={busy === selected.id + 'end'} onClick={() => run(selected.id, 'end')}>{t('act.end')}</Button>
                    : ['booked', 'checked_in'].includes(selected.status) && <Button size="lg" disabled={!!current} icon={<Play className="size-5" />} loading={busy === selected.id + 'start'} onClick={() => run(selected.id, 'start')}>{t('act.start')}</Button>}
                  <Link href={`/doctor/patients/${selected.patientId}?appt=${selected.id}`}><Button size="lg" variant={selected.status === 'in_consultation' ? 'secondary' : 'secondary'} className={selected.status === 'in_consultation' ? '!border-white/40 !bg-white/15 !text-current !shadow-none' : ''} icon={<Pill className="size-5" />}>{t('dw.prescribe')}</Button></Link>
                  {!['in_consultation', 'completed', 'cancelled', 'no_show'].includes(selected.status) && <RowActions it={selected} doctorId={data.doctor.id} run={run} busy={busy} role="doctor" labeled hidePrimary />}
                </div>
              </section>

              {(p?.allergies || p?.chronic || flagged !== 'ok') && (
                <section className="slide-up grid gap-3 sm:grid-cols-2" aria-label={t('dw.alerts')}>
                  {p?.allergies && <div className="flex items-start gap-3 rounded-2xl border border-[var(--bad-fg)]/40 bg-[var(--bad-bg)] p-4"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-[var(--bad-fg)]" /><div><p className="text-xs font-extrabold uppercase tracking-wide text-[var(--bad-fg)]">{t('pt.allergies')}</p><p dir="auto" className="font-bold">{p.allergies}</p></div></div>}
                  {p?.chronic && <div className="flex items-start gap-3 rounded-2xl border border-[var(--wait-fg)]/40 bg-[var(--wait-bg)] p-4"><HeartPulse className="mt-0.5 size-5 shrink-0 text-[var(--wait-fg)]" /><div><p className="text-xs font-extrabold uppercase tracking-wide text-[var(--wait-fg)]">{t('pt.chronic')}</p><p dir="auto" className="font-bold">{p.chronic}</p></div></div>}
                </section>
              )}

              <Card>
                <CardHeader title={<span className="inline-flex items-center gap-2"><HeartPulse className="size-5 text-primary" />{t('nav.triage')}</span>} sub={selected.vitals ? `${t('vt.by')} ${selected.vitals.by ?? '—'}` : undefined} right={<VitalsBadge v={selected.vitals} />} />
                <div className="p-5"><VitalsGrid v={selected.vitals} />{selected.vitals?.notes && <p dir="auto" className="mt-3 text-sm text-muted">{selected.vitals.notes}</p>}</div>
              </Card>

              <div className="grid gap-5 md:grid-cols-2">
                <Card><CardHeader title={t('dw.recent')} />
                  <div className="divide-y divide-line/70">{!det.data ? <div className="p-5"><Skeleton className="h-20" /></div> : det.data.visits.filter((v: any) => v.id !== selected.id).slice(0, 4).map((v: any) => (
                    <div key={v.id} className="flex items-center gap-3 px-5 py-2.5 text-sm"><span className="tnum w-24 font-semibold">{v.date}</span><span className="flex-1 truncate text-muted">{t(`visit.${v.visitType}`)}{v.reason ? ` — ${v.reason}` : ''}</span><StatusChip status={v.status} /></div>))}
                    {det.data && det.data.visits.filter((v: any) => v.id !== selected.id).length === 0 && <p className="p-5 text-sm text-muted">{t('dr.noPatients')}</p>}</div></Card>
                <Card><CardHeader title={t('dw.lastRx')} />
                  <div className="p-5 text-sm">{!det.data ? <Skeleton className="h-20" /> : det.data.prescriptions[0] ? (() => { const r = det.data.prescriptions[0]; return (
                    <div className="space-y-2"><p className="tnum font-bold">{String(r.createdAt).slice(0, 10)}</p>{r.diagnosis && <p dir="auto" className="text-muted">{r.diagnosis}</p>}
                      <ul className="space-y-1">{r.items.slice(0, 4).map((m: any, k: number) => <li key={k} dir="auto" className="rounded-lg bg-surface px-3 py-1.5"><b>{m.name}</b> <span className="text-muted">{[m.dose, m.frequency].filter(Boolean).join(' · ')}</span></li>)}</ul></div>); })() : <p className="text-muted">{t('dw.noRx')}</p>}</div></Card>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
