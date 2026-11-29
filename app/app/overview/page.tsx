'use client';
import Link from 'next/link';
import { CalendarDays, CalendarPlus, CheckCircle2, Clock, Hourglass, Stethoscope, Timer, UserRoundX } from 'lucide-react';
import { Button, Card, CardHeader, Empty, LiveDot, Skeleton, StatTile, StatusChip, Time } from '@/components/ui';
import { usePrefs } from '@/components/providers';
import { useLive } from '@/lib/client';
import { useClinic } from '@/components/useClinic';

export default function Overview() {
  const { t } = usePrefs();
  const { docName } = useClinic();
  const me = useLive<any>('/api/auth/me', null);
  const { data, connected } = useLive<any>('/api/overview', '/api/events');
  const sched = useLive<any>('/api/appointments?date=' + new Date().toLocaleDateString('en-CA'), '/api/events');
  const h = new Date().getHours();
  const greet = h < 12 ? t('ov.greetMorning') : h < 18 ? t('ov.greetDay') : t('ov.greetEve');
  const late = data ? Math.max(0, ...data.queues.map((q: any) => q.delayMin)) : 0;
  return (
    <>
      <section className="hero-brand rise relative mb-6 overflow-hidden rounded-[28px] p-6 shadow-[var(--glow)] sm:p-8">
        <div aria-hidden className="dot-grid absolute inset-0 opacity-20 [mask-image:linear-gradient(120deg,transparent_30%,black)]" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div><p className="text-sm font-semibold opacity-85">{greet}{me.data?.user?.name ? `, ${me.data.user.name.split(' ')[0]}` : ''}</p>
            <h1 className="mt-1 max-w-xl text-[28px] font-extrabold leading-tight sm:text-[36px]">{t('ov.today')}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2"><LiveDot ok={connected} />
              {late >= 10 && <span className="chip chip-waiting"><Clock className="size-3" />{t('ov.delay')} +{late} {t('common.min')}</span>}</div></div>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/app/new"><Button size="lg" variant="secondary" className="!border-white/30 !bg-white !text-[#06222B] hover:!bg-white/90" icon={<CalendarPlus className="size-5" />}>{t('nav.new')}</Button></Link>
            <Link href="/app/queue"><Button size="lg" className="!border !border-white/40 !bg-white/15 !shadow-none backdrop-blur hover:!bg-white/25" icon={<Timer className="size-5" />}>{t('nav.queue')}</Button></Link>
          </div>
        </div>
      </section>

      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {!data ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[88px]" />) : <>
          <StatTile tone="teal" icon={<CalendarDays />} label={t('ov.appointments')} value={data.total} />
          <StatTile tone="amber" icon={<Hourglass />} label={t('ov.waiting')} value={data.waiting} />
          <StatTile tone="blue" icon={<Stethoscope />} label={t('ov.inConsult')} value={data.inConsultation} />
          <StatTile tone="green" icon={<CheckCircle2 />} label={t('ov.completed')} value={data.completed} />
        </>}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <h2 className="mb-3 text-lg font-extrabold">{t('ov.doctors')}</h2>
          <div className="stagger grid gap-4 md:grid-cols-2">
            {!data ? <Skeleton className="h-56" /> : data.queues.map((q: any) => {
              const pct = q.total ? Math.round((q.done / q.total) * 100) : 0; const late = q.delayMin >= 10;
              return (
                <Link key={q.doctor.id} href={`/app/queue?doctor=${q.doctor.id}`} className="surface group relative block overflow-hidden p-5 transition duration-200 hover:-translate-y-1 hover:border-primary/40">
                  <div aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ background: late ? 'var(--wait-fg)' : 'linear-gradient(90deg, var(--primary-2), var(--primary))' }} />
                  <div className="flex items-center gap-3.5">
                    <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-[var(--primary-2)] to-[var(--primary)] text-lg font-extrabold text-[var(--primary-fg)] shadow-[var(--glow)]">{q.doctor.code}</span>
                    <div className="min-w-0 flex-1"><p className="truncate font-bold">{docName(q.doctor)}</p><p className="text-xs text-muted">{q.waiting} {t('ov.waitingCount')}</p></div>
                    <span className={`chip ${late ? 'chip-waiting' : 'chip-completed'}`}>{late ? `+${q.delayMin} ${t('common.min')}` : t('ov.onTime')}</span>
                  </div>
                  <div className="mt-4"><div className="mb-1.5 flex justify-between text-xs font-semibold text-muted"><span>{t('ov.progress')}</span><span className="tnum">{q.done} {t('ov.of')} {q.total} · {pct}%</span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface"><div className="h-full rounded-full bg-gradient-to-r from-[var(--primary-2)] to-[var(--primary)] transition-all duration-700" style={{ width: `${pct}%` }} /></div></div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-xl bg-surface p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t('ov.current')}</p>{q.current ? <p className="mt-0.5 truncate font-bold">{q.current.ticket} · {q.current.patient}</p> : <p className="mt-0.5 text-muted">{t('ov.idle')}</p>}</div>
                    <div className="rounded-xl bg-surface p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t('ov.next')}</p>{q.next ? <p className="mt-0.5 truncate font-bold">{q.next.ticket} · {q.next.patient}</p> : <p className="mt-0.5 text-muted">{t('ov.noNext')}</p>}</div>
                  </div>
                </Link>);
            })}
          </div>
        </div>
        <Card className="h-fit">
          <CardHeader title={t('ov.schedule')} right={data && data.noShow > 0 ? <span className="chip chip-no_show"><UserRoundX className="size-3" />{data.noShow} {t('ov.noShow')}</span> : null} />
          <div className="max-h-[560px] divide-y divide-line/70 overflow-auto scroll-thin">
            {!sched.data ? <div className="p-5"><Skeleton className="h-32" /></div> : sched.data.length === 0 ? <Empty title={t('cal.noAppts')} /> : sched.data.map((a: any) => (
              <div key={a.id} className="flex items-center gap-3 px-5 py-3.5"><span className="tnum w-[68px] text-sm font-bold"><Time v={a.time} /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{a.patient}</p><p className="text-xs text-muted">{a.ticket} · {a.doctor}</p></div><StatusChip status={a.status} /></div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
