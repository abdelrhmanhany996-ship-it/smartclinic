'use client';
import { ComponentProps, ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useEffect, useId } from 'react';
import clsx from 'clsx';
import { Languages, Loader2, Moon, Sun, X } from 'lucide-react';
import { usePrefs } from './providers';
import { fmtTime } from '@/lib/i18n';

export const cx = clsx;

export function Logo({ size = 36, text = true, light = false }: { size?: number; text?: boolean; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden><rect width="48" height="48" rx="12" fill="#087E83" /><path d="M7 27h8l4-9 6 17 5-12 3 4h8" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      {text && <span className={cx('text-[18px] font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>SmartClinic</span>}
    </span>
  );
}

/** Heartbeat line — the brand's signature motif. `animated` draws a travelling pulse over a faint base line. */
export function PulseLine({ className, animated = true, stroke = 'currentColor' }: { className?: string; animated?: boolean; stroke?: string }) {
  const d = 'M0 40 H90 l12-24 l16 56 l16-72 l14 40 H260 l10-14 l12 28 l8-14 H400';
  return (
    <svg viewBox="0 0 400 80" preserveAspectRatio="none" className={className} aria-hidden fill="none" stroke={stroke} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} strokeWidth="1.5" opacity=".25" />
      {animated && <path d={d} strokeWidth="2.5" className="ecg-line" />}
    </svg>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: ReactNode };
export function Button({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...p }: BtnProps) {
  const v = {
    primary: 'btn-primary text-primary-fg',
    secondary: 'border border-line bg-card text-ink hover:bg-surface hover:border-[color-mix(in_srgb,var(--text)_22%,var(--border))]',
    ghost: 'text-ink hover:bg-surface',
    soft: 'bg-primary-soft text-primary hover:brightness-95',
    danger: 'bg-[#B42318] text-white hover:brightness-110',
  }[variant];
  const s = { sm: 'h-8 px-3 text-xs gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-11 px-5 text-sm gap-2' }[size];
  return (
    <button {...p} disabled={disabled || loading} className={cx('inline-flex shrink-0 items-center justify-center rounded-lg font-semibold transition duration-150 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none active:scale-[.98]', v, s, className)}>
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
  return <span className={`chip chip-${status === 'checked_in' ? 'waiting' : k}`}>{label ?? t(`status.${status}`)}</span>;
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
const inputCls = 'h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm text-ink placeholder:text-muted/70 transition hover:border-[color-mix(in_srgb,var(--text)_22%,var(--border))] focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-primary/20 disabled:opacity-60';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, 'pe-8', p.className)} />;
export const Textarea = (p: ComponentProps<'textarea'>) => <textarea {...p} className={cx(inputCls, 'h-auto min-h-20 py-2', p.className)} />;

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
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('pop max-h-[92dvh] w-full overflow-auto rounded-t-2xl border border-line bg-card shadow-[var(--shadow-pop)] sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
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
  const c = { teal: 'var(--primary)', amber: 'var(--wait-fg)', blue: 'var(--consult-fg)', green: 'var(--done-fg)', red: 'var(--bad-fg)' }[tone];
  return (
    <div className="surface relative flex items-center gap-4 overflow-hidden px-5 py-4">
      <span aria-hidden className="absolute inset-y-0 start-0 w-1" style={{ background: c }} />
      <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-bold uppercase tracking-wider text-muted">{label}</p><p className="tnum mt-1 text-[30px] font-extrabold leading-none tracking-tight">{value}</p></div>
      <div className="grid size-10 shrink-0 place-items-center rounded-lg [&>svg]:size-5" style={{ background: `color-mix(in srgb, ${c} 12%, transparent)`, color: c }}>{icon}</div>
    </div>
  );
}

export function PrefsToggles({ className, inverted }: { className?: string; inverted?: boolean }) {
  const { locale, setLocale, theme, setTheme, t } = usePrefs();
  const b = cx('grid size-9 place-items-center rounded-lg transition', inverted ? 'text-sidebar-fg hover:bg-white/10' : 'text-muted hover:bg-surface hover:text-ink');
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
export function Ring({ value, size = 120, stroke = 10, children, className, color }: { value: number; size?: number; stroke?: number; children?: ReactNode; className?: string; color?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.min(1, Math.max(0, value));
  return (
    <div className={cx('relative inline-grid place-items-center', className)} style={{ width: size, height: size, color }}>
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

/** Page numbers (1 2 3 … n) + previous/next. Used by every server-paginated list (10 per page). */
export function Pagination({ page, pages, total, onPage, label }: { page: number; pages: number; total?: number; onPage: (p: number) => void; label?: string }) {
  if (pages <= 1) return total != null && label ? <p className="px-4 py-3 text-xs text-muted">{label}</p> : null;
  const nums: (number | '…')[] = [];
  for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…');
  const btn = 'grid h-9 min-w-9 place-items-center rounded-lg border px-2 text-sm font-semibold tabular-nums transition disabled:opacity-40';
  return (
    <nav aria-label="pagination" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      {label ? <p className="text-xs text-muted">{label}</p> : <span />}
      <div className="flex items-center gap-1.5">
        <button type="button" className={cx(btn, 'border-line hover:bg-surface')} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="previous"><span className="rtl:rotate-180">‹</span></button>
        {nums.map((n, i) => n === '…' ? <span key={'e' + i} className="px-1 text-muted">…</span> :
          <button key={n} type="button" aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)} className={cx(btn, n === page ? 'border-primary bg-primary text-primary-fg' : 'border-line hover:bg-surface')}>{n}</button>)}
        <button type="button" className={cx(btn, 'border-line hover:bg-surface')} disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="next"><span className="rtl:rotate-180">›</span></button>
      </div>
    </nav>
  );
}
