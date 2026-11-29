'use client';
import { ReactNode, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ClipboardPlus, Bell, BarChart3, Building2, CalendarDays, CalendarPlus, CreditCard, LayoutGrid, LogOut, Menu, Settings, Stethoscope, Timer, Users, UsersRound, X, UserCog } from 'lucide-react';
import { Logo, PrefsToggles, cx } from './ui';
import { InstallButton } from './install-button';
import { ChangePasswordButton } from './change-password';
import { usePrefs } from './providers';
import { api, useLive } from '@/lib/client';

type Item = { href: string; key: string; icon: ReactNode };
const NAV: Record<string, Item[]> = {
  receptionist: [
    { href: '/app/overview', key: 'nav.overview', icon: <LayoutGrid /> },
    { href: '/app/calendar', key: 'nav.calendar', icon: <CalendarDays /> },
    { href: '/app/new', key: 'nav.new', icon: <CalendarPlus /> },
    { href: '/app/queue', key: 'nav.queue', icon: <Timer /> },
    { href: '/app/patients', key: 'nav.patients', icon: <Users /> },
    { href: '/app/notifications', key: 'nav.notifications', icon: <Bell /> },
    { href: '/app/reports', key: 'nav.reports', icon: <BarChart3 /> },
    { href: '/app/settings', key: 'nav.settings', icon: <Settings /> },
  ],
  doctor: [
    { href: '/doctor', key: 'nav.today', icon: <Stethoscope /> },
    { href: '/doctor/patients', key: 'nav.patients', icon: <Users /> },
    { href: '/doctor/stats', key: 'nav.stats', icon: <BarChart3 /> },
    { href: '/doctor/schedule', key: 'nav.schedule', icon: <Settings /> },
  ],
  nurse: [
    { href: '/nurse', key: 'nav.triage', icon: <ClipboardPlus /> },
    { href: '/nurse/calendar', key: 'nav.calendar', icon: <CalendarDays /> },
    { href: '/nurse/patients', key: 'nav.patients', icon: <Users /> },
    { href: '/nurse/settings', key: 'nav.message', icon: <Settings /> },
  ],
  super_admin: [
    { href: '/admin', key: 'nav.platform', icon: <LayoutGrid /> },
    { href: '/admin/clinics', key: 'nav.clinics', icon: <Building2 /> },
    { href: '/admin/accounts', key: 'nav.accounts', icon: <UserCog /> },
    { href: '/admin/subscriptions', key: 'nav.subscriptions', icon: <CreditCard /> },
  ],
};

export function Shell({ role, children }: { role: 'receptionist' | 'doctor' | 'nurse' | 'super_admin'; children: ReactNode }) {
  const { t, locale } = usePrefs();
  const path = usePathname(); const router = useRouter();
  const [open, setOpen] = useState(false);
  const me = useLive<{ user: { name: string }; clinic: { name: string; nameAr?: string; brandColor: string } | null }>('/api/auth/me', null);
  const staffNotes = role === 'receptionist' || role === 'doctor';
  const notes = useLive<{ unread: number }>(staffNotes ? '/api/notifications' : null, staffNotes ? '/api/events' : null);
  useEffect(() => setOpen(false), [path]);
  const items = NAV[role];
  const active = (h: string) => (h === '/doctor' || h === '/admin' || h === '/nurse' ? path === h : path.startsWith(h));
  const out = async () => { try { await api('/api/auth/logout', { method: 'POST', body: {} }); } finally { window.location.href = '/login'; } }; // full reload: drops all client state

  const nav = (
    <>
      <div className="flex h-[68px] items-center justify-between px-5"><Logo light /><button className="text-sidebar-fg lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X /></button></div>
      {me.data?.clinic && <div className="mx-4 mb-5 flex items-center gap-3 rounded-lg bg-white/[.05] px-3 py-2.5"><span className="grid size-9 shrink-0 place-items-center rounded-md text-sm font-extrabold text-white" style={{ background: me.data.clinic.brandColor }}>{(locale === 'ar' && me.data.clinic.nameAr ? me.data.clinic.nameAr : me.data.clinic.name)[0]}</span>
        <div className="min-w-0"><p className="truncate text-[13px] font-bold text-white">{locale === 'ar' && me.data.clinic.nameAr ? me.data.clinic.nameAr : me.data.clinic.name}</p><p className="text-[11px] text-sidebar-fg">{t(`role.${role}`)}</p></div></div>}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Main">
        {items.map((i) => { const on = active(i.href); return (
          <Link key={i.href} href={i.href} aria-current={on ? 'page' : undefined}
            className={cx('group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-semibold transition [&>span>svg]:size-[18px]', on ? 'bg-sidebar-active text-white' : 'text-sidebar-fg hover:bg-white/[.05] hover:text-white')}>
            {on && <span aria-hidden className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-mint" />}
            <span className={cx('grid place-items-center transition', on ? 'text-mint' : 'text-sidebar-fg group-hover:text-white')}>{i.icon}</span>
            <span className="flex-1">{t(i.key)}</span>
            {i.key === 'nav.notifications' && !!notes.data?.unread && <span className="grid min-w-5 place-items-center rounded-md bg-[#F59E0B] px-1.5 text-[11px] font-extrabold text-[#2B1A00]">{notes.data.unread}</span>}
          </Link>); })}
      </nav>
      <div className="m-3 rounded-lg border border-white/10 p-3">
        <div className="mb-2 flex items-center gap-3"><div className="grid size-9 place-items-center rounded-full bg-white/10 text-sm font-extrabold text-white">{me.data?.user.name?.[0] ?? '·'}</div>
          <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-bold text-white">{me.data?.user.name ?? '…'}</p></div></div>
        <InstallButton className="mb-0.5" />
        <ChangePasswordButton className="mb-0.5" />
        <button onClick={out} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-[13px] text-sidebar-fg hover:bg-white/10 hover:text-white"><LogOut className="size-4 rtl:-scale-x-100" />{t('common.signout')}</button>
      </div>
    </>
  );
  const bottom = items.slice(0, 5);
  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[260px] flex-col border-e border-white/5 bg-sidebar lg:flex">{nav}</aside>
      {open && <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={cx('fixed inset-y-0 start-0 z-50 flex w-[290px] flex-col bg-sidebar transition-transform duration-300 lg:hidden', open ? 'translate-x-0' : 'ltr:-translate-x-full rtl:translate-x-full')}>{nav}</aside>
      <div className="lg:ps-[260px]">
        <header className="glass sticky top-0 z-20 flex h-14 items-center justify-between gap-3 px-4 lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Menu" className="grid size-10 place-items-center rounded-xl hover:bg-surface"><Menu /></button><Logo size={30} /><PrefsToggles />
        </header>
        <div className="hidden items-center justify-between px-8 pt-5 lg:flex"><p className="text-sm font-medium text-muted">{new Date().toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p><PrefsToggles /></div>
        <main className="mx-auto max-w-[1400px] px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-16">{children}</main>
      </div>
      <nav aria-label="Quick" className="glass fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-2xl p-1 shadow-[var(--shadow-pop)] lg:hidden" style={{ paddingBottom: 'max(6px, env(safe-area-inset-bottom))' }}>
        {bottom.map((i) => { const on = active(i.href); return (
          <Link key={i.href} href={i.href} aria-current={on ? 'page' : undefined} className={cx('relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-bold transition [&>svg]:size-5', on ? 'bg-primary-soft text-primary' : 'text-muted')}>
            {i.icon}<span className="max-w-full truncate">{t(i.key)}</span>
            {i.key === 'nav.notifications' && !!notes.data?.unread && <span className="absolute end-3 top-1 size-2 rounded-full bg-[#F5C451]" />}
          </Link>); })}
      </nav>
    </div>
  );
}

export function PageHeader({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return <div className="rise mb-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-[24px] font-extrabold tracking-tight sm:text-[28px]">{title}</h1>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div><div className="flex flex-wrap items-center gap-2">{right}</div></div>;
}
