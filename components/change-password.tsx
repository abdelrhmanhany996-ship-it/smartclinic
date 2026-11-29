'use client';
import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Button, Field, Input, Modal } from './ui';
import { usePrefs } from './providers';
import { api } from '@/lib/client';

export function ChangePasswordButton({ className = '' }: { className?: string }) {
  const { t, toast } = usePrefs();
  const [open, setOpen] = useState(false); const [f, setF] = useState({ current: '', next: '', again: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const ok = f.current.length > 0 && f.next.length >= 10 && f.next === f.again;
  const save = async () => {
    setBusy(true); setErr('');
    try { await api('/api/auth/password', { body: { current: f.current, next: f.next } }); toast(t('pw.done')); setOpen(false); setF({ current: '', next: '', again: '' }); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <button onClick={() => setOpen(true)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-sidebar-fg hover:bg-white/10 hover:text-white ${className}`}><KeyRound className="size-4" />{t('pw.change')}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('pw.change')}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) save(); }}>
          <Field label={t('pw.current')}>{(id) => <Input id={id} type="password" autoComplete="current-password" dir="ltr" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />}</Field>
          <Field label={t('pw.new')} hint={t('pw.rule')}>{(id) => <Input id={id} type="password" autoComplete="new-password" dir="ltr" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />}</Field>
          <Field label={t('pw.again')} error={f.again && f.next !== f.again ? t('pw.mismatch') : undefined}>{(id) => <Input id={id} type="password" autoComplete="new-password" dir="ltr" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} />}</Field>
          {err && <p role="alert" className="rounded-lg bg-[var(--bad-bg)] px-3 py-2 text-sm text-[var(--bad-fg)]">{err}</p>}
          <p className="text-xs text-muted">{t('pw.note')}</p>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>{t('common.cancel')}</Button><Button type="submit" loading={busy} disabled={!ok}>{t('common.save')}</Button></div>
        </form>
      </Modal>
    </>
  );
}
