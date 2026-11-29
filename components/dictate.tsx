'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { usePrefs } from './providers';
import { cx } from './ui';

/** Browser speech recognition with live preview, auto-restart, duplicate suppression and clear error messages. */
export function useSpeech(lang: string, onFinal: (text: string) => void) {
  const { t, toast } = usePrefs();
  const [on, setOn] = useState(false); const [interim, setInterim] = useState(''); const [supported, setSupported] = useState(true);
  const rec = useRef<any>(null); const want = useRef(false); const cb = useRef(onFinal); cb.current = onFinal;
  const handled = useRef<Set<number>>(new Set()); const last = useRef({ text: '', at: 0 });
  useEffect(() => { setSupported(!!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)); return () => { want.current = false; try { rec.current?.abort?.(); } catch {} }; }, []);

  const stop = useCallback(() => { want.current = false; try { rec.current?.stop(); } catch {} setOn(false); setInterim(''); }, []);
  const start = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast(t('rx.unsupported'), 'err'); return; }
    try { rec.current?.abort?.(); } catch {}
    const r = new SR(); r.lang = lang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onstart = () => { handled.current = new Set(); };
    r.onresult = (e: any) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i], txt = String(res[0]?.transcript ?? '').trim();
        if (res.isFinal) {
          if (handled.current.has(i) || !txt) continue; handled.current.add(i);
          const now = Date.now(); if (txt === last.current.text && now - last.current.at < 1500) continue; // some Android builds repeat a final result
          last.current = { text: txt, at: now }; cb.current(txt);
        } else live += txt + ' ';
      }
      setInterim(live.trim());
    };
    r.onerror = (e: any) => {
      const code = e?.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') { toast(t('rx.micBlocked'), 'err'); stop(); }
      else if (code === 'audio-capture') { toast(t('rx.noMic'), 'err'); stop(); }
      else if (code === 'network') { toast(t('rx.voiceNetwork'), 'err'); stop(); }
      else if (code === 'language-not-supported') { toast(t('rx.langUnsupported'), 'err'); stop(); }
    };
    r.onend = () => { setInterim(''); if (want.current) { try { r.start(); } catch { setOn(false); } } else setOn(false); }; // keep listening until the user stops
    rec.current = r; want.current = true; try { r.start(); setOn(true); } catch { want.current = false; }
  }, [lang, stop, t, toast]);
  // switching language while listening restarts the recognizer with the new language
  useEffect(() => { if (want.current) { stop(); setTimeout(start, 250); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [lang]);
  return { on, interim, supported, start, stop };
}

/** Mic button that appends recognised speech (with spoken punctuation) through onText. */
export function Dictate({ onText, lang, className, compact }: { onText: (t: string) => void; lang: string; className?: string; compact?: boolean }) {
  const { t } = usePrefs();
  const s = useSpeech(lang, onText);
  if (!s.supported) return null;
  return (
    <div className={cx('flex flex-wrap items-center gap-2', className)}>
      <button type="button" onClick={s.on ? s.stop : s.start} aria-pressed={s.on} title={s.on ? t('rx.listening') : t('rx.dictate')}
        className={cx('inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-xs font-bold transition', s.on ? 'bg-[#B42318] text-white pulse' : 'bg-primary-soft text-primary hover:brightness-95')}>
        {s.on ? <Square className="size-3.5 fill-current" /> : <Mic className="size-4" />}{!compact && (s.on ? t('rx.listening') : t('rx.dictate'))}
      </button>
      {s.on && <p aria-live="polite" dir="auto" className="min-w-0 flex-1 truncate rounded-full bg-surface px-3 py-1.5 text-xs text-muted"><span className="me-1 font-bold text-primary">{t('rx.heard')}</span>{s.interim || '…'}</p>}
    </div>
  );
}
