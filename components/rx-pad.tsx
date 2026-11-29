'use client';
import { useEffect, useState } from 'react';
import { CalendarClock, FlaskConical, Lightbulb, ScanLine, X, Mic, Plus, Printer, Send, Square, Trash2 } from 'lucide-react';
import { Button, Field, Input, Select, Textarea, cx } from './ui';
import { Dictate, useSpeech } from './dictate';
import { usePrefs } from './providers';
import { api } from '@/lib/client';
import { VOICE_TIPS, joinText, parseMedicine, vlang } from '@/lib/voice';

export interface Med { name: string; dose: string; frequency: string; duration: string; notes: string }
export interface Order { kind: 'lab' | 'imaging'; name: string }
export const emptyMed = (): Med => ({ name: '', dose: '', frequency: '', duration: '', notes: '' });

const CHIPS = {
  en: { dose: ['1 tablet', '2 tablets', '1 capsule', '5 ml', '10 ml', '1 puff'], freq: ['Once daily', 'Twice daily', '3 times daily', 'Every 8 hours', 'Every 12 hours', 'At bedtime', 'As needed'], dur: ['3 days', '5 days', '7 days', '10 days', '14 days', '1 month'], notes: ['After meals', 'Before meals', 'With food', 'On an empty stomach'] },
  ar: { dose: ['قرص', 'قرصين', 'كبسولة', '5 مل', '10 مل', 'بخة'], freq: ['مرة يوميًا', 'مرتين يوميًا', '3 مرات يوميًا', 'كل 8 ساعات', 'كل 12 ساعة', 'قبل النوم', 'عند اللزوم'], dur: ['3 أيام', '5 أيام', '7 أيام', '10 أيام', '14 يوم', 'شهر'], notes: ['بعد الأكل', 'قبل الأكل', 'مع الأكل', 'على الريق'] },
};

const TESTS = {
  en: { lab: ['CBC', 'Blood glucose (fasting)', 'HbA1c', 'Lipid profile', 'Liver function (ALT/AST)', 'Kidney function (urea/creatinine)', 'Thyroid (TSH)', 'CRP', 'ESR', 'Urine analysis', 'Stool analysis', 'Vitamin D', 'Ferritin / Iron', 'COVID-19 PCR'], imaging: ['Chest X-ray', 'Abdominal ultrasound', 'Pelvic ultrasound', 'ECG', 'Echocardiogram', 'CT scan', 'MRI', 'X-ray (limb)', 'Doppler ultrasound'] },
  ar: { lab: ['صورة دم كاملة CBC', 'سكر صائم', 'سكر تراكمي HbA1c', 'دهون الدم', 'وظائف كبد', 'وظائف كلى', 'غدة درقية TSH', 'CRP', 'ESR', 'تحليل بول', 'تحليل براز', 'فيتامين د', 'فيريتين / حديد', 'مسحة كورونا PCR'], imaging: ['أشعة صدر', 'سونار بطن', 'سونار حوض', 'رسم قلب ECG', 'إيكو على القلب', 'أشعة مقطعية CT', 'رنين مغناطيسي MRI', 'أشعة عادية (طرف)', 'دوبلر'] },
};

/** Lab tests / imaging requested with the prescription: tap a common test, type one, or dictate it. */
function OrdersEditor({ orders, setOrders, lang, dictLang }: { orders: Order[]; setOrders: (f: (x: Order[]) => Order[]) => void; lang: 'en' | 'ar'; dictLang: string }) {
  const { t } = usePrefs();
  const kinds = [['lab', t('rx.labTests'), FlaskConical], ['imaging', t('rx.imaging'), ScanLine]] as const;
  const [draft, setDraft] = useState<Record<string, string>>({ lab: '', imaging: '' });
  const has = (kind: string, name: string) => orders.some((o) => o.kind === kind && o.name.toLowerCase() === name.toLowerCase());
  const toggle = (kind: Order['kind'], name: string) => setOrders((x) => (has(kind, name) ? x.filter((o) => !(o.kind === kind && o.name.toLowerCase() === name.toLowerCase())) : [...x, { kind, name }]));
  const add = (kind: Order['kind'], raw: string) => { const names = raw.split(/[,،\n]+/).map((n) => n.trim()).filter(Boolean); if (!names.length) return; setOrders((x) => [...x, ...names.filter((n) => !x.some((o) => o.kind === kind && o.name.toLowerCase() === n.toLowerCase())).map((name) => ({ kind, name: name.slice(0, 120) }))]); setDraft((d) => ({ ...d, [kind]: '' })); };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {kinds.map(([kind, label, Icon]) => { const mine = orders.filter((o) => o.kind === kind); return (
        <div key={kind} className="space-y-3 rounded-2xl border border-line bg-surface/60 p-4">
          <h3 className="flex items-center gap-2 text-sm font-extrabold"><Icon className="size-4 text-primary" />{label}{mine.length > 0 && <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-fg">{mine.length}</span>}</h3>
          {mine.length > 0 && <ul className="flex flex-wrap gap-1.5">{mine.map((o) => <li key={o.name} dir="auto" className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-fg">{o.name}<button type="button" onClick={() => toggle(kind, o.name)} aria-label={t('rx.remove')} className="grid size-4 place-items-center rounded-full hover:bg-white/25"><X className="size-3" /></button></li>)}</ul>}
          <div className="flex flex-wrap gap-1.5">{TESTS[lang][kind].filter((n) => !has(kind, n)).map((n) => <button key={n} type="button" onClick={() => toggle(kind, n)} className="rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:border-primary/50 hover:text-ink">+ {n}</button>)}</div>
          <div className="flex items-center gap-2"><Input dir="auto" value={draft[kind]} placeholder={t('rx.orderHint')} aria-label={label} onChange={(e) => setDraft((d) => ({ ...d, [kind]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(kind, draft[kind]); } }} />
            <Button type="button" variant="soft" size="sm" icon={<Plus className="size-4" />} onClick={() => add(kind, draft[kind])}>{t('common.add')}</Button></div>
          <Dictate compact lang={dictLang} onText={(x) => add(kind, x)} />
        </div>); })}
    </div>
  );
}

function Chips({ options, value, onPick }: { options: string[]; value: string; onPick: (v: string) => void }) {
  return <div className="flex flex-wrap gap-1.5">{options.map((o) => <button key={o} type="button" aria-pressed={value === o} onClick={() => onPick(value === o ? '' : o)}
    className={cx('rounded-full border px-2.5 py-1 text-[11px] font-semibold transition', value === o ? 'border-primary bg-primary text-primary-fg' : 'border-line text-muted hover:border-primary/50 hover:text-ink')}>{o}</button>)}</div>;
}

/** One-shot voice entry of a whole medicine ("Augmentin 1 gram twice daily for 7 days") → structured fields. */
function MedVoice({ lang, onParsed, label, compact }: { lang: string; onParsed: (m: Med) => void; label?: string; compact?: boolean }) {
  const { t, toast } = usePrefs();
  const s = useSpeech(lang, (txt) => {
    const m = parseMedicine(txt, vlang(lang));
    if (!m.name && !m.dose && !m.frequency) { toast(t('rx.medFail'), 'err'); return; }
    onParsed(m); toast(t('rx.medAdded', { name: [m.name, m.dose, m.frequency].filter(Boolean).join(' · ') })); s.stop();
  });
  if (!s.supported) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={s.on ? s.stop : s.start} aria-pressed={s.on} title={label ?? t('rx.dictMed')}
        className={cx('inline-flex items-center gap-2 rounded-full font-bold transition', compact ? 'size-9 justify-center' : 'h-10 px-4 text-sm', s.on ? 'bg-[#B42318] text-white pulse' : 'btn-primary text-primary-fg')}>
        {s.on ? <Square className="size-4 fill-current" /> : <Mic className="size-4" />}{!compact && (s.on ? t('rx.listening') : label ?? t('rx.dictMed'))}
      </button>
      {s.on && <p aria-live="polite" dir="auto" className="min-w-0 flex-1 truncate rounded-full bg-surface px-3 py-1.5 text-xs text-muted"><span className="me-1 font-bold text-primary">{t('rx.heard')}</span>{s.interim || '…'}</p>}
    </div>
  );
}

function MedCard({ m, i, set, merge, remove, lang, dictLang }: { m: Med; i: number; set: (k: keyof Med, v: string) => void; merge: (p: Partial<Med>) => void; remove: () => void; lang: 'en' | 'ar'; dictLang: string }) {
  const { t } = usePrefs(); const c = CHIPS[lang];
  return (
    <div className="rounded-2xl border border-line bg-surface/60 p-4">
      <div className="mb-3 flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded-full bg-primary text-sm font-extrabold text-primary-fg">{i + 1}</span>
        <Input list="rx-meds" dir="auto" placeholder={t('rx.med')} aria-label={t('rx.med')} value={m.name} onChange={(e) => set('name', e.target.value)} className="!h-11 flex-1 !text-[15px] !font-bold" />
        <MedVoice compact lang={dictLang} onParsed={(p) => merge(Object.fromEntries(Object.entries(p).filter(([, v]) => v)) as Partial<Med>)} />
        <button type="button" onClick={remove} aria-label={t('rx.remove')} title={t('rx.remove')} className="grid size-9 place-items-center rounded-full text-muted transition hover:bg-[var(--bad-bg)] hover:text-danger"><Trash2 className="size-4" /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><label className="text-xs font-bold text-muted">{t('rx.dose')}</label><Input dir="auto" value={m.dose} onChange={(e) => set('dose', e.target.value)} /><Chips options={c.dose} value={m.dose} onPick={(v) => set('dose', v)} /></div>
        <div className="space-y-2"><label className="text-xs font-bold text-muted">{t('rx.freq')}</label><Input dir="auto" value={m.frequency} onChange={(e) => set('frequency', e.target.value)} /><Chips options={c.freq} value={m.frequency} onPick={(v) => set('frequency', v)} /></div>
        <div className="space-y-2"><label className="text-xs font-bold text-muted">{t('rx.duration')}</label><Input dir="auto" value={m.duration} onChange={(e) => set('duration', e.target.value)} /><Chips options={c.dur} value={m.duration} onPick={(v) => set('duration', v)} /></div>
        <div className="space-y-2"><label className="text-xs font-bold text-muted">{t('rx.medNotes')}</label><Input dir="auto" value={m.notes} onChange={(e) => set('notes', e.target.value)} /><Chips options={c.notes} value={m.notes} onPick={(v) => set('notes', v)} /></div>
      </div>
    </div>
  );
}

export function RxPad({ patientName, age, doctorName, dx, setDx, items, setItems, orders, setOrders, advice, setAdvice, follow, setFollow, dictLang, setDictLang, onSave, saving, linked }: {
  patientName: string; age: number | null; doctorName?: string; dx: string; setDx: (v: string) => void; items: Med[]; setItems: (f: (x: Med[]) => Med[]) => void; orders: Order[]; setOrders: (f: (x: Order[]) => Order[]) => void; advice: string; setAdvice: (v: string) => void;
  follow: string; setFollow: (v: string) => void; dictLang: string; setDictLang: (v: string) => void; onSave: (print: boolean) => void; saving: null | 'print' | 'send'; linked: boolean;
}) {
  const { t, locale } = usePrefs(); const ui: 'en' | 'ar' = locale === 'ar' ? 'ar' : 'en';
  const [sugg, setSugg] = useState<string[]>([]); const [tips, setTips] = useState(false);
  useEffect(() => { api<string[]>('/api/meds').then(setSugg).catch(() => {}); }, []);
  const setField = (i: number, k: keyof Med, v: string) => setItems((x) => x.map((m, j) => (j === i ? { ...m, [k]: v } : m)));
  const mergeRow = (i: number, p: Partial<Med>) => setItems((x) => x.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const addParsed = (p: Med) => setItems((x) => { const k = x.findIndex((m) => !m.name.trim() && !m.dose && !m.frequency); return k >= 0 ? x.map((m, j) => (j === k ? p : m)) : [...x, p]; });
  const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const today = new Date().toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const filled = items.filter((m) => m.name.trim()).length;

  return (
    <section className="surface relative overflow-hidden border-s-4 !border-s-primary" aria-label={t('rx.pad')}>
      <span aria-hidden className="pointer-events-none absolute -end-2 -top-6 select-none text-[160px] font-extrabold leading-none text-primary/[.06]">℞</span>
      {/* header: looks like the top of a prescription pad */}
      <header className="relative flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-5 py-4 sm:px-6">
        <div><p className="text-[11px] font-extrabold uppercase tracking-widest text-primary">{t('rx.pad')}</p>
          <h2 className="text-lg font-extrabold"><bdi>{patientName}</bdi>{age != null && <bdi className="ms-2 text-sm font-semibold text-muted">{age} {t('pt.years')}</bdi>}</h2>
          <p className="text-xs text-muted">{today}{doctorName ? ` · ${doctorName}` : ''}{linked ? ` · ${t('rx.linked')}` : ''}</p></div>
        <div className="flex items-center gap-2">
          <Select value={dictLang} onChange={(e) => setDictLang(e.target.value)} className="!h-9 !w-auto !text-xs" aria-label={t('rx.dictLang')}><option value="ar-EG">🎙 العربية</option><option value="en-US">🎙 English</option></Select>
          <button type="button" onClick={() => setTips((x) => !x)} aria-expanded={tips} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-semibold text-muted hover:text-ink"><Lightbulb className="size-3.5" />{t('rx.voiceTips')}</button>
        </div>
      </header>
      {tips && <ul className="relative mx-5 mt-4 space-y-1 rounded-2xl bg-primary-soft p-4 text-sm sm:mx-6" dir="auto">{VOICE_TIPS[vlang(dictLang)].map((x) => <li key={x}>{x}</li>)}</ul>}
      <datalist id="rx-meds">{sugg.map((n) => <option key={n} value={n} />)}</datalist>

      <div className="relative space-y-6 p-5 sm:p-6">
        <Field label={t('rx.diagnosis')}>{(id) => <div className="space-y-2"><Textarea id={id} dir="auto" rows={2} value={dx} onChange={(e) => setDx(e.target.value)} /><Dictate lang={dictLang} onText={(x) => setDx(joinText(dx, x))} /></div>}</Field>

        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm font-extrabold">{t('rx.meds')}{filled > 0 && <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-fg">{filled}</span>}</h3>
            <MedVoice lang={dictLang} onParsed={addParsed} />
          </div>
          <div className="space-y-3">
            {items.map((m, i) => <MedCard key={i} m={m} i={i} lang={ui} dictLang={dictLang} set={(k, v) => setField(i, k, v)} merge={(p) => mergeRow(i, p)} remove={() => setItems((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [emptyMed()]))} />)}
          </div>
          <Button type="button" variant="soft" size="sm" className="mt-3" icon={<Plus className="size-4" />} onClick={() => setItems((x) => [...x, emptyMed()])}>{t('rx.addMed')}</Button>
        </div>

        <div><h3 className="mb-3 text-sm font-extrabold">{t('rx.orders')}</h3><OrdersEditor orders={orders} setOrders={setOrders} lang={ui} dictLang={dictLang} /></div>

        <Field label={t('rx.advice')}>{(id) => <div className="space-y-2"><Textarea id={id} dir="auto" rows={4} value={advice} onChange={(e) => setAdvice(e.target.value)} /><Dictate lang={dictLang} onText={(x) => setAdvice(joinText(advice, x))} /></div>}</Field>

        <div className="space-y-2"><p className="flex items-center gap-2 text-sm font-medium"><CalendarClock className="size-4 text-primary" />{t('rx.followUp')}</p>
          <div className="flex flex-wrap items-center gap-2"><Input type="date" min={inDays(0)} value={follow} onChange={(e) => setFollow(e.target.value)} className="!w-auto" aria-label={t('rx.followUp')} />
            {[[3, t('rx.d3')], [7, t('rx.w1')], [14, t('rx.w2')], [30, t('rx.m1')]].map(([n, l]) => <button key={String(n)} type="button" onClick={() => setFollow(inDays(Number(n)))} aria-pressed={follow === inDays(Number(n))}
              className={cx('rounded-full border px-3 py-1.5 text-xs font-semibold transition', follow === inDays(Number(n)) ? 'border-primary bg-primary text-primary-fg' : 'border-line text-muted hover:text-ink')}>{l}</button>)}
            {follow && <button type="button" onClick={() => setFollow('')} className="text-xs text-muted underline">{t('common.cancel')}</button>}</div></div>
      </div>

      <footer className="sticky bottom-0 z-10 flex bg-card/95 backdrop-blur flex-wrap items-center justify-end gap-3 border-t border-line/70 px-5 py-4 sm:px-6">
        <Button size="lg" variant="secondary" icon={<Send className="size-5" />} loading={saving === 'send'} disabled={!!saving} onClick={() => onSave(false)}>{t('rx.saveSend')}</Button>
        <Button size="lg" icon={<Printer className="size-5" />} loading={saving === 'print'} disabled={!!saving} onClick={() => onSave(true)}>{t('rx.saveSendPrint')}</Button>
      </footer>
    </section>
  );
}
