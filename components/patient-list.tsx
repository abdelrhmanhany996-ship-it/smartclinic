'use client';
import { useEffect, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { Input, Select, cx } from './ui';
import { usePrefs } from './providers';
import { useLive } from '@/lib/client';

export interface PageRes<T> { items: T[]; total: number; page: number; pages: number; size: number }

/** Patient directory state: search + filters are sent to the server (Firestore indexed query), 10 per page. */
export function usePatientPage() {
  const [q, setQ] = useState(''); const [dq, setDq] = useState('');
  const [gender, setGender] = useState(''); const [allergies, setAllergies] = useState(false); const [page, setPage] = useState(1);
  useEffect(() => { const h = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(h); }, [q]); // debounce typing → fewer reads
  useEffect(() => setPage(1), [dq, gender, allergies]);
  const url = `/api/patients?page=${page}&q=${encodeURIComponent(dq)}${gender ? `&gender=${gender}` : ''}${allergies ? '&allergies=1' : ''}`;
  const { data, reload } = useLive<PageRes<any>>(url, null);
  return { q, setQ, gender, setGender, allergies, setAllergies, page, setPage, data, reload };
}

export function PatientFilterBar({ s, medical = true }: { s: ReturnType<typeof usePatientPage>; medical?: boolean }) {
  const { t } = usePrefs();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative"><Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted" /><Input value={s.q} onChange={(e) => s.setQ(e.target.value)} placeholder={t('pg.search')} className="!w-64 ps-9" aria-label={t('pg.search')} /></div>
      <Select value={s.gender} onChange={(e) => s.setGender(e.target.value)} className="!w-auto" aria-label={t('pt.gender')}>
        <option value="">{t('pg.allGenders')}</option><option value="male">{t('pt.male')}</option><option value="female">{t('pt.female')}</option></Select>
      {medical && <button type="button" aria-pressed={s.allergies} onClick={() => s.setAllergies(!s.allergies)}
        className={cx('inline-flex h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition', s.allergies ? 'border-[var(--bad-fg)] bg-[var(--bad-bg)] text-[var(--bad-fg)]' : 'border-line text-muted hover:text-ink')}>
        <AlertTriangle className="size-4" />{t('pg.allergies')}</button>}
    </div>
  );
}
export const rangeLabel = (t: (k: string, v?: any) => string, d?: PageRes<any> | null) =>
  d && d.total ? t('pg.range', { from: (d.page - 1) * d.size + 1, to: Math.min(d.page * d.size, d.total), total: d.total }) : '';
