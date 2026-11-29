'use client';
import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useEffect, useId } from 'react';
import clsx from 'clsx';
import { Languages, Loader2, Moon, Sun, X } from 'lucide-react';
import { usePrefs } from './providers';
import { fmtTime } from '@/lib/i18n';

export const cx = clsx;

export function Logo({ size = 36, text = true, light = false }: { size?: number; text?: boolean; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#12B3B8" /><stop offset="1" stopColor="#087E83" /></linearGradient></defs><rect width="48" height="48" rx="14" fill="url(#lg)" /><path d="M20 11h8v9h9v8h-9v9h-8v-9h-9v-8h9z" fill="#fff" /><circle cx="37" cy="11" r="3" fill="#65DACA" /></svg>
      {text && <span className={cx('text-[19px] font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>Smart<span className={light ? 'text-[#65DACA]' : 'text-primary'}>Clinic</span></span>}
    </span>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: ReactNode };
export function Button({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...p }: BtnProps) {
  const v = {
    primary: 'btn-primary text-primary-fg',
    secondary: 'border border-line bg-card text-ink shadow-sm hover:-translate-y-px hover:bg-surface hover:shadow',
    ghost: 'text-ink hover:bg-surface',
    soft: 'bg-primary-soft text-primary hover:brightness-95',
    danger: 'bg-[#B42318] text-white hover:brightness-110',
  }[variant];
  const s = { sm: 'h-8 px-2.5 text-xs gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-base gap-2' }[size];
  return (
    <button {...p} disabled={disabled || loading} className={cx('inline-flex shrink-0 items-center justify-center rounded-xl font-semibold transition duration-150 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none active:scale-[.97]', v, s, className)}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}{children}
    </button>
  );
}

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cx('surface', className)}>{children}</div>;
}
export function CardHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-5 py-4">
      <div><h2 className="text-[15px] font-bold">{title}</h2>{sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}</div>{right}
    </div>
  );
}

export function StatusChip({ status, label }: { status: string; label?: string }) {
  const { t } = usePrefs();
  const k = status === 'checked_in' ? 'waiting' : status;
  return <span className={`chip chip-${status === 'checked_in' ? 'waiting' : k}`}>{status === 'in_consultation' && <span className="size-1.5 rounded-full bg-current pulse" />}{label ?? t(`status.${status}`)}</span>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children(id)}
      {error ? <p className="text-xs text-danger" role="alert">{error}</p> : hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}
const inputCls = 'h-11 w-full rounded-xl border border-line bg-raised px-3.5 text-sm text-ink placeholder:text-muted/70 transition shadow-[inset_0_1px_0_rgba(0,0,0,.02)] hover:border-primary/40 focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15 disabled:opacity-60';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, 'pe-8', p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(inputCls, 'h-auto min-h-20 py-2', p.className)} />;

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const { t } = usePrefs();
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h); document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#071D2D]/55 p-0 backdrop-blur-md sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('pop max-h-[92dvh] w-full overflow-auto rounded-t-3xl border border-line bg-card shadow-[var(--shadow-pop)] sm:rounded-3xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="flex items-center justify-between border-b border-line px-5 py-4"><h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} aria-label={t('common.close')} className="rounded-lg p-1.5 text-muted hover:bg-surface"><X className="size-5" /></button></div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cx('skeleton', className)} />;
export function Empty({ icon, title, sub, action }: { icon?: ReactNode; title: string; sub?: string; action?: ReactNode }) {
  return <div className="flex flex-col items-center gap-2 px-6 py-12 text-center"><div className="text-muted/60">{icon}</div><p className="font-semibold">{title}</p>{sub && <p className="max-w-sm text-sm text-muted">{sub}</p>}{action}</div>;
}

export function StatTile({ icon, label, value, tone = 'teal' }: { icon: ReactNode; label: string; value: ReactNode; tone?: 'teal' | 'amber' | 'blue' | 'green' | 'red' }) {
  const t = { teal: ['var(--teal-bg)', 'var(--teal-fg)'], amber: ['var(--wait-bg)', 'var(--wait-fg)'], blue: ['var(--consult-bg)', 'var(--consult-fg)'], green: ['var(--done-bg)', 'var(--done-fg)'], red: ['var(--bad-bg)', 'var(--bad-fg)'] }[tone];
  return (
    <div className="surface group relative overflow-hidden p-4 transition duration-200 hover:-translate-y-0.5">
      <div aria-hidden className="absolute -end-6 -top-6 size-24 rounded-full opacity-60 blur-2xl transition group-hover:opacity-90" style={{ background: t[0] }} />
      <div className="relative flex items-center gap-4">
        <div className="grid size-12 shrink-0 place-items-center rounded-2xl [&>svg]:size-6" style={{ background: t[0], color: t[1] }}>{icon}</div>
        <div className="min-w-0"><p className="truncate text-xs font-medium text-muted">{label}</p><p className="tnum text-[28px] font-extrabold leading-tight tracking-tight">{value}</p></div>
      </div>
    </div>
  );
}

export function PrefsToggles({ className, inverted }: { className?: string; inverted?: boolean }) {
  const { locale, setLocale, theme, setTheme, t } = usePrefs();
  const b = cx('grid size-9 place-items-center rounded-xl transition', inverted ? 'text-sidebar-fg hover:bg-white/10' : 'text-muted hover:bg-surface hover:text-ink');
  return (
    <div className={cx('flex items-center gap-1', className)}>
      <button className={cx(b, 'w-auto gap-1.5 px-2 text-xs font-semibold')} onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')} aria-label={t('common.language')}><Languages className="size-4" />{locale === 'ar' ? 'EN' : 'عربي'}</button>
      <button className={b} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('common.theme')}>{theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}</button>
    </div>
  );
}

export const Time = ({ v }: { v?: string | null }) => { const { locale } = usePrefs(); return <>{fmtTime(v, locale)}</>; };
export function LiveDot({ ok }: { ok: boolean }) {
  const { t } = usePrefs();
  return <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold', ok ? 'chip-completed' : 'chip-waiting')}><span className={cx('size-2 rounded-full bg-current', ok && 'pulse')} />{ok ? t('common.live') : t('common.offline')}</span>;
}

/** Circular progress (0–1). Children render in the centre. */
export function Ring({ value, size = 120, stroke = 10, children, className }: { value: number; size?: number; stroke?: number; children?: ReactNode; className?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.min(1, Math.max(0, value));
  return (
    <div className={cx('relative inline-grid place-items-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** Segmented radio group (gender, contact method…). */
export function Segmented<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: ReactNode }[]; label: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex w-full rounded-xl border border-line bg-surface p-1', className)}>
      {options.map((o) => { const on = o.value === value; return (
        <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
          className={cx('flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition [&>svg]:size-4', on ? 'bg-card text-primary shadow-sm ring-1 ring-primary/30' : 'text-muted hover:text-ink')}>{o.icon}{o.label}</button>); })}
    </div>
  );
}
export function FormSection({ icon, title, children, className }: { icon: ReactNode; title: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={cx('rounded-2xl border border-line bg-surface/50 p-4 sm:col-span-2 sm:p-5', className)}>
      <legend className="flex items-center gap-2 px-2 text-xs font-extrabold uppercase tracking-wider text-primary [&>svg]:size-4">{icon}{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
