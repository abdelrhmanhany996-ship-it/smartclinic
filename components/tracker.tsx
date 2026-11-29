'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlarmClock, BellRing, CalendarCheck2, CheckCircle2, Clock4, Download, MapPin, Phone, Share, Smartphone, Stethoscope, UserX, XCircle, Bell, Hourglass, Footprints, ShieldCheck } from 'lucide-react';
import { Logo, PrefsToggles, Ring, Skeleton, cx, LiveDot } from './ui';
import { usePrefs } from './providers';
import { api, useLive } from '@/lib/client';
import { fmtTime } from '@/lib/i18n';
import { notifText } from '@/lib/notiftext';
import { toMin } from '@/lib/time';
import { ago } from '@/lib/format';
import { RecordTab } from './tracker-record';

const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };

export default function Tracker({ token }: { token: string }) {
  const { t, locale } = usePrefs();
  const { data, error, connected, setData } = useLive<any>(`/api/track/${token}`, `/api/track/${token}/events`, { poll: 20000 });
  const [tab, setTab] = useState<'queue' | 'record' | 'notes'>('queue');
  const [banner, setBanner] = useState<{ id: number; kind: string; data: any } | null>(null);
  const seen = useRef<Set<number> | null>(null);

  // PWA: per-appointment manifest + service worker
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, [token]);

  // In-app notification fallback: banner + vibration + (when allowed) system notification
  useEffect(() => {
    if (!data) return;
    const ids = new Set<number>(data.notifications.map((n: any) => n.id));
    if (seen.current) {
      const fresh = data.notifications.filter((n: any) => !seen.current!.has(n.id));
      if (fresh.length) {
        const n = fresh[0]; setBanner(n); setTimeout(() => setBanner((b) => (b?.id === n.id ? null : b)), 9000);
        try { navigator.vibrate?.([200, 100, 200]); } catch {}
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') { const x = notifText(n.kind, n.data, locale); try { new Notification(x.title, { body: x.body, tag: n.kind, icon: '/icons/icon-192.png' }); } catch {} }
      }
    } else if (data.clinic.language && !document.cookie.includes('sc_locale')) { /* first visit: nothing */ }
    seen.current = ids;
  }, [data, locale]);

  const unread = data?.notifications.filter((n: any) => !n.read_at).length ?? 0;
  const openNotes = async () => { setTab('notes'); if (unread) { await api(`/api/track/${token}/read`, { method: 'POST', body: {} }).catch(() => {}); setData((d: any) => d && { ...d, notifications: d.notifications.map((n: any) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })) }); } };

  if (error && !data) return (
    <div className="grid min-h-dvh place-items-center p-6 text-center"><div className="space-y-3"><Logo /><XCircle className="mx-auto size-14 text-danger" /><h1 className="text-xl font-bold">{t('tr.notFound')}</h1><p className="text-muted">{t('tr.notFoundSub')}</p></div></div>);
  if (!data) return <div className="mx-auto max-w-md space-y-4 p-4"><Skeleton className="h-16" /><Skeleton className="h-72" /><Skeleton className="h-40" /></div>;

  const { clinic, appointment: a, queue: q } = data;
  const brand = clinic.brandColor || '#087E83';
  const clinicName = locale === 'ar' && clinic.nameAr ? clinic.nameAr : clinic.name;
  const docName = locale === 'ar' && a.doctor.nameAr ? a.doctor.nameAr : a.doctor.name;
  const spec = locale === 'ar' && a.doctor.specialtyAr ? a.doctor.specialtyAr : a.doctor.specialty;
  const live = ['booked', 'checked_in'].includes(a.status);
  const upcoming = live && q.isToday && q.ahead != null && q.ahead <= (clinic.threshold ?? 1);
  const delayed = live && q.delayMin >= 10;
  const minsLeft = q.estimatedTime && q.now ? Math.max(0, Math.round(toMin(q.estimatedTime) - toMin(q.now))) : null;

  type Hero = { tone: string; icon: React.ReactNode; title: string; sub?: string };
  const hero: Hero | null =
    a.status === 'in_consultation' ? { tone: 'turn', icon: <Stethoscope className="size-7" />, title: t('tr.yourTurn'), sub: t('tr.yourTurnSub') }
    : a.status === 'completed' ? { tone: 'done', icon: <CheckCircle2 className="size-7" />, title: t('tr.completed'), sub: t('tr.completedSub') }
    : a.status === 'cancelled' ? { tone: 'bad', icon: <XCircle className="size-7" />, title: t('tr.cancelled'), sub: t('tr.cancelledSub') }
    : a.status === 'no_show' ? { tone: 'bad', icon: <UserX className="size-7" />, title: t('tr.noShow') }
    : a.status === 'skipped' ? { tone: 'warn', icon: <Footprints className="size-7" />, title: t('tr.skipped'), sub: t('tr.skippedSub') }
    : upcoming ? { tone: 'soon', icon: <BellRing className="size-7" />, title: t('tr.upcoming'), sub: t('tr.upcomingSub') }
    : delayed ? { tone: 'warn', icon: <AlarmClock className="size-7" />, title: t('tr.delayed'), sub: t('tr.delayedBy', { n: q.delayMin }) } : null;
  const toneCls: Record<string, string> = { turn: 'bg-[#12724A] text-white', done: 'bg-[var(--done-bg)] text-[var(--done-fg)]', bad: 'bg-[var(--bad-bg)] text-[var(--bad-fg)]', warn: 'bg-[var(--wait-bg)] text-[var(--wait-fg)]', soon: 'bg-[#0B6AA8] text-white' };

  const date = new Date(a.date + 'T12:00:00Z').toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 text-white shadow-md" style={{ background: brand }}>
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3"><div className="min-w-0"><p className="truncate text-[15px] font-bold leading-tight">{clinicName}</p><p className="truncate text-xs opacity-85">{clinic.tagline}</p></div>
          <div className="flex items-center gap-1 [&_button]:!text-white [&_button:hover]:!bg-white/15"><PrefsToggles /></div></div>
        <div className="mx-auto flex max-w-md border-t border-white/20 text-sm font-semibold">
          {([['queue', t('nav.queue')], ['record', t('tr.record')], ['notes', t('tr.notifications')]] as const).map(([k, l]) => <button key={k} onClick={() => (k === 'notes' ? openNotes() : setTab(k))} aria-pressed={tab === k} className={cx('relative flex-1 py-2.5 transition', tab === k ? 'text-white' : 'text-white/70')}>{l}{k === 'notes' && unread > 0 && <span className="ms-1.5 rounded-full bg-[#F5C451] px-1.5 text-[11px] font-bold text-[#102A43]">{unread}</span>}{tab === k && <span className="absolute inset-x-6 bottom-0 h-0.5 rounded bg-white" />}</button>)}</div>
      </header>

      {banner && <button onClick={openNotes} className="slide-up fixed inset-x-3 top-24 z-40 mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-line bg-card p-4 text-start shadow-2xl" role="alert">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: brand }}><Bell className="size-5" /></span>
        <span><span className="block font-bold">{notifText(banner.kind, banner.data, locale).title}</span><span className="text-sm text-muted">{notifText(banner.kind, banner.data, locale).body}</span></span></button>}

      <main className="mx-auto max-w-md space-y-4 p-4 pb-24">
        {tab === 'queue' ? <>
          <div className="flex items-center justify-between"><p className="text-sm text-muted">{t('tr.hello')}, <b className="text-ink">{a.patient.split(' ')[0]}</b></p><LiveDot ok={connected} /></div>
          {hero && <div className={cx('slide-up flex items-start gap-4 rounded-2xl p-5', toneCls[hero.tone], hero.tone === 'turn' && 'pulse')} role="status"><div className="mt-0.5">{hero.icon}</div><div><p className="text-lg font-bold leading-tight">{hero.title}</p>{hero.sub && <p className="mt-1 text-sm opacity-90">{hero.sub}</p>}</div></div>}

          {/* ticket + live position */}
          <section className="slide-up relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_24px_50px_-20px_rgba(0,0,0,.45)]" style={{ background: `radial-gradient(420px 220px at 100% 0%, rgba(255,255,255,.28), transparent 60%), linear-gradient(140deg, ${brand}, color-mix(in srgb, ${brand} 55%, #06222B))` }}>
            <div aria-hidden className="dot-grid absolute inset-0 opacity-20 [mask-image:linear-gradient(130deg,transparent_35%,black)]" />
            <div className="relative">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-xs font-semibold uppercase tracking-widest opacity-80">{t('tr.yourQueue')}</p><p className="text-[56px] font-extrabold leading-none tracking-tight">{a.ticket}</p></div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-bold backdrop-blur"><span className={cx('size-1.5 rounded-full bg-current', a.status === 'in_consultation' && 'pulse')} />{t(`status.${a.status}`)}</span>
              </div>
              {live && q.isToday && (
                <div className="mt-5 flex items-center gap-5">
                  <Ring value={1 / ((q.ahead ?? 0) + 1)} size={112} stroke={10} className="shrink-0">
                    <span key={q.ahead} className="block" style={{ animation: 'pop .35s ease-out' }}><span className="tnum block text-[40px] font-extrabold leading-none">{q.ahead}</span><span className="mt-0.5 block text-[10px] font-bold uppercase tracking-wide opacity-80">{q.ahead === 1 ? t('tr.aheadOne') : t('tr.ahead')}</span></span>
                  </Ring>
                  <div className="min-w-0 space-y-1.5 text-sm">
                    {minsLeft != null && <p><span className="tnum text-2xl font-extrabold">≈ {minsLeft}</span> <span className="opacity-85">{t('common.min')}</span></p>}
                    {q.nowServing && <p className="opacity-90">{t('tr.nowServing')}: <b>{q.nowServing}</b></p>}
                    <div className="flex flex-wrap gap-1" aria-hidden>{Array.from({ length: Math.min(q.ahead, 8) }).map((_, i) => <span key={i} className="grid size-6 place-items-center rounded-full bg-white/20"><Hourglass className="size-3" /></span>)}{q.ahead > 8 && <span className="text-xs">+{q.ahead - 8}</span>}<span className="grid size-6 place-items-center rounded-full bg-white text-[#06222B]"><CheckCircle2 className="size-3.5" /></span></div>
                  </div>
                </div>)}
              {!q.isToday && live && <p className="mt-4 text-sm opacity-90">{t('tr.futureDay', { date })}</p>}
              {a.status === 'in_consultation' && <p className="mt-4 rounded-2xl bg-white/20 p-3 text-sm font-bold backdrop-blur">{t('tr.inRoom')}</p>}
              {(() => { const step = { booked: 0, checked_in: 1, skipped: 1, in_consultation: 2, completed: 3 }[a.status as string]; if (step == null) return null;
                const labels = [t('status.booked'), t('status.checked_in'), t('status.in_consultation'), t('status.completed')];
                return <ol className="mt-6 grid grid-cols-4 gap-1.5" aria-label={t('tr.progress')}>{labels.map((l, i) => <li key={i} className="text-center"><div className={cx('h-1.5 rounded-full transition-all duration-500', i <= step ? 'bg-white' : 'bg-white/25')} /><p className={cx('mt-1.5 text-[10px] font-bold leading-tight', i === step ? 'opacity-100' : 'opacity-60')}>{l}</p></li>)}</ol>; })()}
            </div>
          </section>

          {/* original vs estimated — always separate */}
          <section className="grid grid-cols-2 gap-3">
            <div className="surface p-4"><p className="flex items-center gap-1.5 text-xs font-medium text-muted"><CalendarCheck2 className="size-4" />{t('tr.original')}</p><p className="mt-1 text-2xl font-bold tabular-nums">{fmtTime(a.time, locale)}</p><p className="text-xs text-muted">{date}</p></div>
            <div className={cx('p-4', delayed ? 'rounded-[20px] border border-[var(--wait-fg)]/40 bg-[var(--wait-bg)]' : 'surface')}><p className={cx('flex items-center gap-1.5 text-xs font-medium', delayed ? 'text-[var(--wait-fg)]' : 'text-muted')}><Clock4 className="size-4" />{t('tr.estimated')}</p>
              <p className={cx('mt-1 text-2xl font-bold tabular-nums', delayed && 'text-[var(--wait-fg)]')}>{live && q.estimatedTime ? fmtTime(q.estimatedTime, locale) : '—'}</p>
              <p className={cx('text-xs', delayed ? 'font-semibold text-[var(--wait-fg)]' : 'text-muted')}>{live && q.isToday ? (delayed ? t('tr.delayedBy', { n: q.delayMin }) : minsLeft != null ? `≈ ${minsLeft} ${t('common.min')}` : t('tr.onTime')) : ' '}</p></div>
          </section>

          <section className="surface divide-y divide-line/70 text-sm">
            <Row k={t('tr.doctor')} v={<span>{docName}<span className="block text-xs text-muted">{spec}</span></span>} />
            <Row k={t('tr.visit')} v={t(`visit.${a.visitType}`)} />
            {a.reason && <Row k={t('pt.notes')} v={<span dir="auto" className="whitespace-pre-wrap">{a.reason}</span>} />}
            {q.isToday && live && <Row k={t('tr.waitingTotal')} v={q.totalWaiting} />}
          </section>

          <Install brand={brand} />
          <Push token={token} pushKey={data.pushKey} />

          <section className="surface p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">{t('tr.clinic')}</p>
            <p className="font-bold">{clinicName}</p>
            {clinic.address && <p className="mt-1 flex items-start gap-2 text-sm text-muted"><MapPin className="mt-0.5 size-4 shrink-0" />{clinic.address}</p>}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {clinic.phone && <a href={`tel:${clinic.phone.replace(/[^\d+]/g, '')}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line text-sm font-semibold hover:bg-surface"><Phone className="size-4" />{t('tr.call')}</a>}
              {clinic.address && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clinic.name + ' ' + clinic.address)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold text-white" style={{ background: brand }}><MapPin className="size-4" />{t('tr.directions')}</a>}
            </div>
          </section>
          <p className="flex items-center justify-center gap-1.5 pt-2 text-center text-xs text-muted"><ShieldCheck className="size-3.5" />{t('tr.privacy')}</p>
        </> : tab === 'record' ? (
          <RecordTab data={data} brand={brand} onNavigate={(tk) => { window.location.href = `/t/${tk}`; }} />
        ) : (
          <section className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            {data.notifications.length === 0 && <p className="p-8 text-center text-muted">{t('tr.noNotifs')}</p>}
            {data.notifications.map((n: any) => { const x = notifText(n.kind, n.data, locale); return (
              <div key={n.id} className="flex items-start gap-3 p-4"><span className="grid size-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: ['delay', 'skipped', 'cancelled', 'no_show'].includes(n.kind) ? '#B7791F' : brand }}><Bell className="size-4" /></span>
                <div className="min-w-0 flex-1"><p className="font-semibold">{x.title}</p><p className="text-sm text-muted">{x.body}</p></div><span className="shrink-0 text-xs text-muted">{ago(n.created_at, locale)}</span></div>); })}
          </section>)}
      </main>
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex items-start justify-between gap-4 px-5 py-3.5"><span className="text-muted">{k}</span><span className="text-end font-semibold">{v}</span></div>;

function Install({ brand }: { brand: string }) {
  const { t } = usePrefs();
  const [ev, setEv] = useState<any>(null); const [ios, setIos] = useState(false); const [standalone, setStandalone] = useState(true); const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    setStandalone(window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !(window as any).MSStream);
    try { setDismissed(localStorage.getItem('sc_install_dismissed') === '1'); } catch {}
    const h = (e: Event) => { e.preventDefault(); setEv(e); }; window.addEventListener('beforeinstallprompt', h); return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  if (standalone || dismissed || (!ev && !ios)) return null;
  return (
    <section className="flex items-center gap-4 rounded-2xl border border-line bg-card p-4"><span className="grid size-12 shrink-0 place-items-center rounded-xl text-white" style={{ background: brand }}><Smartphone className="size-6" /></span>
      <div className="min-w-0 flex-1"><p className="font-bold">{t('tr.install')}</p><p className="text-xs text-muted">{ev ? t('tr.installSub') : <span className="inline-flex items-center gap-1">{t('tr.installIos')}<Share className="inline size-3.5" /></span>}</p></div>
      {ev ? <button onClick={async () => { ev.prompt(); await ev.userChoice; setEv(null); }} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-white" style={{ background: brand }}><Download className="size-4" />{t('tr.installBtn')}</button>
        : <button aria-label="Dismiss" onClick={() => { setDismissed(true); try { localStorage.setItem('sc_install_dismissed', '1'); } catch {} }} className="p-2 text-muted"><XCircle className="size-5" /></button>}</section>
  );
}

function Push({ token, pushKey }: { token: string; pushKey: string | null }) {
  const { t, toast } = usePrefs();
  const [perm, setPerm] = useState<string>('unsupported');
  useEffect(() => { if ('Notification' in window) setPerm(Notification.permission); }, []);
  const enable = useCallback(async () => {
    try {
      const p = await Notification.requestPermission(); setPerm(p); if (p !== 'granted') return;
      if (pushKey && 'serviceWorker' in navigator && 'PushManager' in window) {
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(pushKey) }));
        await api(`/api/track/${token}/push`, { body: sub.toJSON() });
      }
    } catch (e: any) { toast(e.message || 'Error', 'err'); }
  }, [token, pushKey, toast]);
  useEffect(() => { // re-register silently on revisit
    if (perm === 'granted' && pushKey && 'serviceWorker' in navigator) navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => s && api(`/api/track/${token}/push`, { body: s.toJSON() })).catch(() => {});
  }, [perm, pushKey, token]);
  if (perm === 'unsupported') return null;
  if (perm === 'granted') return <p className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--done-bg)] p-3 text-sm font-semibold text-[var(--done-fg)]"><BellRing className="size-4" />{t('tr.pushOn')}</p>;
  if (perm === 'denied') return <p className="rounded-2xl bg-surface p-3 text-center text-xs text-muted">{t('tr.pushBlocked')}</p>;
  return <button onClick={enable} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-card p-4 text-sm font-bold hover:bg-surface"><BellRing className="size-5" />{t('tr.enablePush')}</button>;
}
