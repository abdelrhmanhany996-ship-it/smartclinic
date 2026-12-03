'use client';
import { useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { Button, Card, CardHeader, Skeleton } from './ui';
import { usePrefs } from './providers';
import { api } from '@/lib/client';

/** Monthly AI analysis of the last 30 days (aggregates only). Cached per day on the server. */
export function AiAnalysis() {
  const { t, locale, toast } = usePrefs();
  const [d, setD] = useState<any>(null); const [busy, setBusy] = useState(false);
  const run = async (refresh = false) => {
    setBusy(true);
    try { setD(await api(`/api/reports/ai?lang=${locale === 'ar' ? 'ar' : 'en'}`, refresh ? { method: 'POST', body: {} } : {})); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  return (
    <Card className="mb-6 overflow-hidden">
      <CardHeader title={<span className="inline-flex items-center gap-2"><Sparkles className="size-5 text-primary" />{t('ai.title')}</span>} sub={d ? `${d.period} · ${d.source === 'claude' ? 'Claude' : t('ai.rules')}` : t('ai.sub')}
        right={d ? <Button size="sm" variant="secondary" loading={busy} icon={<RefreshCw className="size-4" />} onClick={() => run(true)}>{t('ai.refresh')}</Button> : <Button size="sm" loading={busy} icon={<Sparkles className="size-4" />} onClick={() => run()}>{t('ai.run')}</Button>} />
      {busy && !d && <div className="p-5"><Skeleton className="h-32" /></div>}
      {d && <div dir="auto" className="space-y-1.5 p-5 text-sm leading-relaxed">
        {String(d.text).split('\n').map((l: string, i: number) => {
          const s = l.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim();
          if (!s) return <div key={i} className="h-2" />;
          if (/^[-•*]\s/.test(s)) return <p key={i} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" /><span>{s.replace(/^[-•*]\s*/, '')}</span></p>;
          return <p key={i} className={i === 0 ? 'rounded-xl bg-primary-soft p-3 font-medium' : 'pt-2 font-extrabold'}>{s}</p>;
        })}
      </div>}
    </Card>
  );
}
