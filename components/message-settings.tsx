'use client';
import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button, Card, CardHeader, Skeleton, Textarea, Segmented } from './ui';
import { usePrefs } from './providers';
import { api } from '@/lib/client';

const VARS = ['patient', 'clinic', 'doctor', 'date', 'time', 'ticket', 'link'];
const SAMPLE_AR: Record<string, string> = { patient: 'أحمد علي', clinic: 'عيادة النيل', doctor: 'د. سارة محمود', date: 'الأحد ٢٩ نوفمبر', time: '٦:١٥ م', ticket: 'A-102', link: 'https://…/t/xxxx' };
const SAMPLE_EN: Record<string, string> = { patient: 'Ahmed Ali', clinic: 'Nile Care', doctor: 'Dr. Sara', date: 'Sun 29 Nov', time: '6:15 PM', ticket: 'A-102', link: 'https://…/t/xxxx' };

/** Editable WhatsApp / Telegram confirmation message (per language). Used by reception and nurses. */
export function MessageSettings() {
  const { t, toast, locale } = usePrefs();
  const [d, setD] = useState<any>(null); const [lang, setLang] = useState<'ar' | 'en'>(locale === 'ar' ? 'ar' : 'en');
  const [v, setV] = useState<{ ar: string; en: string }>({ ar: '', en: '' }); const [busy, setBusy] = useState(false); const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { api('/api/clinic/message').then((r) => { setD(r); setV({ ar: r.ar ?? r.defaults.ar, en: r.en ?? r.defaults.en }); }).catch((e) => toast(e.message, 'err')); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const insert = (k: string) => { const el = ta.current; const tok = `{${k}}`; if (!el) return setV({ ...v, [lang]: v[lang] + tok }); const a = el.selectionStart, b = el.selectionEnd; const nv = v[lang].slice(0, a) + tok + v[lang].slice(b); setV({ ...v, [lang]: nv }); requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + tok.length, a + tok.length); }); };
  const save = async () => { setBusy(true); try { await api('/api/clinic/message', { method: 'PATCH', body: { ar: v.ar === d.defaults.ar ? null : v.ar, en: v.en === d.defaults.en ? null : v.en } }); toast(t('msg.saved')); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); } };
  const sample = lang === 'ar' ? SAMPLE_AR : SAMPLE_EN;
  const preview = (v[lang] || '').replace(/\{(\w+)\}/g, (x, k) => sample[k] ?? x);
  return (
    <Card>
      <CardHeader title={t('msg.title')} sub={t('msg.sub')} right={<Segmented label={t('msg.title')} value={lang} onChange={(l) => setLang(l as any)} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />} />
      {!d ? <div className="p-5"><Skeleton className="h-40" /></div> : (
        <div className="grid gap-5 p-5 lg:grid-cols-2">
          <div className="space-y-3">
            <Textarea ref={ta} aria-label={t(lang === 'ar' ? 'msg.ar' : 'msg.en')} dir={lang === 'ar' ? 'rtl' : 'ltr'} rows={12} maxLength={1200} value={v[lang]} onChange={(e) => setV({ ...v, [lang]: e.target.value })} />
            <div><p className="mb-1.5 text-xs text-muted">{t('msg.vars')}</p><div className="flex flex-wrap gap-1.5">{VARS.map((k) => <button key={k} type="button" onClick={() => insert(k)} className="rounded-lg border border-line bg-card px-2.5 py-1 text-xs font-bold tabular-nums hover:border-primary hover:bg-primary-soft" dir="ltr">{`{${k}}`}</button>)}</div></div>
            <div className="flex gap-2"><Button loading={busy} onClick={save}>{t('common.save')}</Button><Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => setV({ ...v, [lang]: d.defaults[lang] })}>{t('msg.reset')}</Button></div>
          </div>
          <div><p className="mb-1.5 text-xs font-semibold text-muted">{t('msg.preview')}</p><pre dir={lang === 'ar' ? 'rtl' : 'ltr'} className="max-h-[22rem] overflow-auto whitespace-pre-wrap rounded-2xl bg-[#DCF8C6]/15 p-4 font-sans text-sm leading-relaxed">{preview}</pre></div>
        </div>)}
    </Card>
  );
}
