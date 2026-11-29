'use client';
import { FormEvent, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CalendarCheck2, Smartphone, MessageCircle } from 'lucide-react';
import { Button, Field, Input, Logo, PrefsToggles } from '@/components/ui';
import { usePrefs } from '@/components/providers';
import { api } from '@/lib/client';

const DEMOS = [
  { label: 'Receptionist', email: 'reception@nilecare.demo', pw: 'Demo@123' },
  { label: 'Doctor', email: 'sara@nilecare.demo', pw: 'Demo@123' },
  { label: 'Nurse', email: 'nurse@nilecare.demo', pw: 'Demo@123' },
];

function Form() {
  const { t } = usePrefs();
  const next = useSearchParams().get('next');
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api<{ home: string }>('/api/auth/login', { body: { email, password: pw } }); window.location.href = next && next.startsWith('/') ? next : r.home; }
    catch (x: any) { setErr(x.message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={t('common.email')}>{(id) => <Input id={id} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@clinic.com" dir="ltr" />}</Field>
      <Field label={t('common.password')}>{(id) => <Input id={id} type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} dir="ltr" />}</Field>
      {err && <p role="alert" className="rounded-lg bg-[var(--bad-bg)] px-3 py-2 text-sm text-[var(--bad-fg)]">{err}</p>}
      <Button type="submit" size="lg" loading={busy} className="w-full">{t('login.cta')}</Button>
      {process.env.NEXT_PUBLIC_DEMO_LOGINS === '1' && <div className="pt-4"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{t('login.demo')}</p>
        <div className="flex flex-wrap gap-2">{DEMOS.map((d) => <button type="button" key={d.email} onClick={() => { setEmail(d.email); setPw(d.pw); }} className="rounded-full border border-line px-3 py-1.5 text-xs font-medium hover:bg-surface">{d.label}</button>)}</div></div>}
    </form>
  );
}

/** Animated preview of the patient app: the "patients ahead" counter ticks down, like in real use. */
function PhoneDemo() {
  const { t, locale } = usePrefs();
  const [n, setN] = useState(4);
  useEffect(() => { const x = setInterval(() => setN((v) => (v <= 1 ? 4 : v - 1)), 2600); return () => clearInterval(x); }, []);
  const soon = n <= 1;
  return (
    <div className="float relative mx-auto w-[270px]" aria-hidden>
      <div className="absolute -inset-10 rounded-full bg-[#65DACA]/20 blur-3xl" />
      <div className="relative rounded-[38px] border border-white/20 bg-[#0B2438] p-2.5 shadow-[0_40px_80px_-20px_rgba(0,0,0,.7)]">
        <div className="overflow-hidden rounded-[30px] bg-[#F4F8FA] text-[#102A43]">
          <div className="bg-gradient-to-br from-[#0A9AA0] to-[#087E83] px-4 pb-8 pt-5 text-white"><p className="text-[11px] opacity-80">Nile Care Clinic</p><p className="text-sm font-bold">{locale === 'ar' ? 'دورك المباشر' : 'Your live queue'}</p></div>
          <div className="-mt-5 space-y-2.5 px-3 pb-4">
            <div className="rounded-2xl bg-white p-3.5 shadow-lg">
              <p className="text-[10px] font-medium text-[#5B7083]">{t('tr.yourQueue')}</p>
              <div className="flex items-end justify-between"><span className="text-3xl font-extrabold text-[#087E83]">A-105</span>
                <span key={n} className="text-right" style={{ animation: 'pop .4s ease-out' }}><span className="block text-4xl font-extrabold leading-none">{n}</span><span className="text-[10px] font-semibold text-[#5B7083]">{t('tr.ahead')}</span></span></div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E8EEF3]"><div className="h-full rounded-full bg-gradient-to-r from-[#0A9AA0] to-[#65DACA] transition-all duration-700" style={{ width: `${((5 - n) / 4) * 100}%` }} /></div>
            </div>
            <div className={`rounded-2xl p-3 text-xs font-bold transition-colors duration-500 ${soon ? 'bg-[#0B6AA8] text-white' : 'bg-[#FEF3D7] text-[#8A5A00]'}`}>{soon ? t('tr.upcoming') : `${t('tr.estimated')}: ${(8 + n * 0.25).toFixed(2).replace('.25', ':15').replace('.50', ':30').replace('.75', ':45').replace('.00', ':00')} PM`}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  const { t } = usePrefs();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex" style={{ background: 'var(--sidebar-grad)' }}>
        <div className="blob absolute -end-24 -top-24 size-[28rem] rounded-full bg-[#087E83]/50 blur-3xl" /><div className="blob absolute -bottom-32 -start-24 size-[26rem] rounded-full bg-[#65DACA]/15 blur-3xl [animation-delay:-6s]" />
        <div className="dot-grid absolute inset-0 opacity-30 [mask-image:radial-gradient(circle_at_center,black,transparent_75%)]" />
        <div className="relative"><Logo size={44} light /></div>
        <div className="relative grid items-center gap-10 xl:grid-cols-[minmax(0,1fr)_auto]">
          <div className="space-y-8">
            <h1 className="stagger max-w-lg text-[34px] font-extrabold leading-[1.2] xl:text-[38px]"><span className="block">{t('login.hero')}</span></h1>
            <ul className="stagger space-y-3.5 text-[17px] text-sidebar-fg">
              {[[Smartphone, 'login.f1'], [CalendarCheck2, 'login.f2'], [MessageCircle, 'login.f3']].map(([I, k]: any) => <li key={k} className="flex items-center gap-3.5"><span className="grid size-11 place-items-center rounded-2xl border border-white/10 bg-white/[.08] backdrop-blur"><I className="size-5 text-[#65DACA]" /></span>{t(k)}</li>)}
            </ul>
          </div>
          <PhoneDemo />
        </div>
        <p className="relative text-sm font-medium tracking-wide text-sidebar-fg">{t('brand.tagline')}</p>
      </div>
      <div className="flex flex-col px-6 py-6 sm:px-12">
        <div className="flex items-center justify-between"><span className="lg:hidden"><Logo /></span><span className="ms-auto"><PrefsToggles /></span></div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <div className="surface rise p-8 sm:p-10">
            <h2 className="text-[30px] font-extrabold tracking-tight">{t('login.title')}</h2><p className="mb-8 mt-2 text-muted">{t('login.sub')}</p>
            <Suspense><Form /></Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}
