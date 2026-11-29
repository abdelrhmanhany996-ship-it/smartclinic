'use client';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPlus, DoorOpen, Hourglass, MessageCircle, Phone, Plus, Stethoscope, UserCheck, Clock3 } from 'lucide-react';
import { PageHeader } from '@/components/shell';
import { Button, Empty, LiveDot, Select, Skeleton, StatTile, Time, cx, initials } from '@/components/ui';
import { usePrefs } from '@/components/providers';
import { useLive } from '@/lib/client';
import { useClinic } from '@/components/useClinic';
import { RowActions, ShareModal, useActions } from '@/components/queue-parts';
import { AddPatientModal } from '@/components/patient-form';
import { VitalsBadge, VitalsChips, VitalsForm } from '@/components/vitals';

type Col = { key: string; title: string; icon: any; tone: string; items: any[] };

/** Reception-nurse workspace: add patients, send WhatsApp/Telegram, take vitals, start/end visits, postpone/cancel. */
export default function Triage() {
  const { t } = usePrefs();
  const clinic = useClinic();
  const [doctorId, setDoctorId] = useState(''); const [form, setForm] = useState<any>(null); const [share, setShare] = useState<string | null>(null); const [add, setAdd] = useState(false);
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
  const done = (data?.items ?? []).filter((i: any) => i.status === 'completed').length;
  const day = clinic.data?.today ?? new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader title={t('nu.title')} sub={t('nu.sub')} right={<>
        <LiveDot ok={connected} />
        <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="!w-auto" aria-label={t('common.doctor')}>{clinic.data?.doctors.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.code} · {clinic.docName(d)}</option>)}</Select>
        <Button icon={<Plus className="size-4" />} onClick={() => setAdd(true)}>{t('pt.addPatient')}</Button></>} />

      <div className="stagger mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile tone="amber" icon={<Hourglass />} label={t('nu.arrived')} value={data ? cols[1].items.length : '–'} />
        <StatTile tone="green" icon={<UserCheck />} label={t('nu.ready')} value={data ? cols[2].items.length : '–'} />
        <StatTile tone="blue" icon={<Stethoscope />} label={t('nu.inRoom')} value={data ? cols[3].items.length : '–'} />
        <StatTile tone="teal" icon={<CheckCircle2 />} label={t('ov.completed')} value={data ? done : '–'} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {cols.map((c) => (
          <section key={c.key} className="surface flex min-h-[220px] flex-col" aria-label={c.title}>
            <header className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3"><h2 className="flex items-center gap-2 text-sm font-extrabold"><c.icon className="size-4" style={{ color: c.tone }} />{c.title}</h2><span className="tnum grid min-w-6 place-items-center rounded-md bg-surface px-2 text-xs font-extrabold" style={{ color: c.tone }}>{c.items.length}</span></header>
            <div className="stagger flex-1 space-y-3 p-3">
              {!data ? <Skeleton className="h-28" /> : c.items.length === 0 ? <Empty title={t('nu.noOne')} /> : c.items.map((i) => (
                <article key={i.id} className={cx('rounded-xl border bg-card p-3.5 transition hover:border-primary/40', i.allergies ? 'border-[var(--bad-fg)]/40' : 'border-line')}>
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-extrabold text-primary">{initials(i.patient)}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-bold">{i.patient}</p><p className="text-xs text-muted"><span className="font-bold text-ink">{i.ticket}</span> · <Time v={i.time} /> · {t(`visit.${i.visitType}`)}</p></div>
                    <VitalsBadge v={i.vitals} />
                  </div>
                  {i.allergies && <p className="mt-2 flex items-center gap-1.5 rounded-md bg-[var(--bad-bg)] px-2.5 py-1 text-xs font-bold text-[var(--bad-fg)]"><AlertTriangle className="size-3.5 shrink-0" />{t('nu.allergy')}: <span dir="auto" className="truncate">{i.allergies}</span></p>}
                  {i.chronic && <p dir="auto" className="mt-1.5 truncate text-xs text-muted">{i.chronic}</p>}
                  {i.reason && <p dir="auto" className="mt-1.5 line-clamp-2 text-xs">{i.reason}</p>}
                  {i.vitals && <div className="mt-2.5"><VitalsChips v={i.vitals} /></div>}
                  {i.vitals?.complaint && <p dir="auto" className="mt-1.5 line-clamp-2 text-xs text-muted">“{i.vitals.complaint}”</p>}

                  {/* contact */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-3">
                    <Button size="sm" variant="soft" icon={<MessageCircle className="size-4" />} onClick={() => setShare(i.id)}>{t('nu.send')}</Button>
                    <a href={`tel:+${String(i.phone).replace(/\D/g, '')}`} aria-label={`${t('nu.call')} ${i.patient}`} title={t('nu.call')} className="grid size-8 place-items-center rounded-lg border border-line text-muted transition hover:bg-surface hover:text-ink"><Phone className="size-4" /></a>
                    {c.key !== 'in' && <Button size="sm" variant="secondary" className="ms-auto" icon={i.triaged ? <CheckCircle2 className="size-4" /> : <ClipboardPlus className="size-4" />} onClick={() => setForm(i)}>{i.triaged ? t('nu.update') : t('nu.record')}</Button>}
                  </div>
                  {/* queue actions: check in · start · end · skip · postpone · cancel · no show */}
                  <div className="mt-2.5"><RowActions it={i} doctorId={doctorId} run={run} busy={busy} role="nurse" /></div>
                </article>))}
            </div>
          </section>))}
      </div>
      <VitalsForm appt={form} onClose={() => setForm(null)} onSaved={reload} />
      <ShareModal id={share} onClose={() => setShare(null)} />
      <AddPatientModal medical open={add} onClose={() => setAdd(false)} doctors={clinic.data?.doctors ?? []} today={day} onCreated={() => reload()} />
    </>
  );
}
