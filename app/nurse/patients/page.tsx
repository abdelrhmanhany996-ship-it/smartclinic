'use client';
import { useState } from 'react';
import { AlertTriangle, MessageCircle, Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/shell';
import { Button, Card, Empty, Input, Modal, Skeleton, StatusChip } from '@/components/ui';
import { VitalsGrid } from '@/components/vitals';
import { AddPatientModal } from '@/components/patient-form';
import { usePrefs } from '@/components/providers';
import { useLive } from '@/lib/client';
import { useClinic } from '@/components/useClinic';
import { ageOf } from '@/components/rx-print';

export default function NursePatients() {
  const { t } = usePrefs();
  const clinic = useClinic();
  const [q, setQ] = useState(''); const [open, setOpen] = useState<string | null>(null); const [add, setAdd] = useState(false);
  const { data, reload } = useLive<any[]>(`/api/patients?q=${encodeURIComponent(q)}`, null);
  const det = useLive<any>(open ? `/api/patients/${open}` : null, null);
  return (
    <>
      <PageHeader title={t('nu.patients')} right={<><div className="relative"><Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted" /><Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('dr.searchPatients')} className="!w-72 ps-9" /></div>
        <Button icon={<Plus className="size-4" />} onClick={() => setAdd(true)}>{t('pt.addPatient')}</Button></>} />
      <Card className="divide-y divide-line/70">
        {!data ? <div className="p-5"><Skeleton className="h-32" /></div> : data.length === 0 ? <Empty title={t('dr.noPatients')} /> : data.map((p) => (
          <button key={p.id} onClick={() => setOpen(p.id)} className="flex w-full flex-wrap items-center gap-x-5 gap-y-1 px-5 py-3.5 text-start transition hover:bg-surface">
            <span className="grid size-10 place-items-center rounded-full bg-primary-soft font-bold text-primary">{p.fullName[0]}</span>
            <div className="min-w-44 flex-1"><p className="font-semibold">{p.fullName}</p><p dir="ltr" className="text-start text-xs text-muted">{p.phone}{ageOf(p.birthDate) != null && ` · ${ageOf(p.birthDate)} ${t('pt.years')}`}</p></div>
            {p.allergies && <span className="chip chip-cancelled"><AlertTriangle className="size-3" />{p.allergies}</span>}
            <span className="w-28 text-end text-sm text-muted tabular-nums">{p.lastVisit ?? '—'}</span></button>))}
      </Card>
      <Modal open={!!open} onClose={() => setOpen(null)} title={det.data?.patient.fullName ?? '…'} wide>
        {det.data && <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3"><p dir="ltr" className="text-sm text-muted">{det.data.patient.phone}</p>
            <a href={`https://wa.me/${String(det.data.patient.phone).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#25D366] px-3 text-sm font-semibold text-[#06361b] hover:brightness-105"><MessageCircle className="size-4" />{t('act.whatsapp')}</a></div>
          <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-[var(--bad-bg)] p-3 text-sm"><p className="text-xs font-semibold text-[var(--bad-fg)]">{t('pt.allergies')}</p><p dir="auto" className="font-bold">{det.data.patient.allergies || '—'}</p></div>
            <div className="rounded-xl bg-surface p-3 text-sm"><p className="text-xs font-semibold text-muted">{t('pt.chronic')}</p><p dir="auto" className="font-bold">{det.data.patient.chronic || '—'}</p></div></div>
          <div><p className="mb-2 text-sm font-bold">{t('nu.history')}</p>
            {det.data.vitals.length === 0 ? <p className="text-sm text-muted">{t('nu.noHistory')}</p> : <div className="max-h-96 space-y-3 overflow-auto scroll-thin">{det.data.vitals.map((v: any) => (
              <div key={v.id} className="rounded-xl border border-line p-3"><p className="mb-2 flex justify-between text-xs font-semibold text-muted"><span>{v.date}</span><span>{t('vt.by')} {v.by ?? '—'}</span></p><VitalsGrid v={v} /></div>))}</div>}</div>
          <div><p className="mb-2 text-sm font-bold">{t('dr.visitHistory')}</p><div className="max-h-48 divide-y divide-line overflow-auto rounded-xl border border-line">{det.data.visits.map((v: any) => <div key={v.id} className="flex items-center gap-3 px-3 py-2 text-sm"><span className="w-24 tabular-nums">{v.date}</span><span className="flex-1 truncate text-muted">{v.doctor}</span><StatusChip status={v.status} /></div>)}</div></div>
        </div>}
      </Modal>
      <AddPatientModal medical open={add} onClose={() => setAdd(false)} doctors={clinic.data?.doctors ?? []} today={clinic.data?.today ?? new Date().toISOString().slice(0, 10)} onCreated={() => reload()} />
    </>
  );
}
