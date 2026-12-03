'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(path, { method: opts.method ?? (opts.body ? 'POST' : 'GET'), headers: opts.body ? { 'Content-Type': 'application/json' } : undefined, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && typeof window !== 'undefined' && !path.startsWith('/api/auth') && !path.startsWith('/api/track')) window.location.href = '/login';
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j as T;
}

/** Loads data and refreshes it whenever the realtime stream pings (plus a slow safety poll). */
export function useLive<T>(path: string | null, sse: string | null, opts: { poll?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [tick, setTick] = useState(0);
  const pathRef = useRef(path); pathRef.current = path;
  const seq = useRef(0); const last = useRef(''); const prevBase = useRef<string | null>(null);

  const load = useCallback(async () => {
    const p = pathRef.current; if (!p) return;
    const n = ++seq.current;
    try {
      const d = await api<T>(p);
      if (n !== seq.current) return;
      const j = JSON.stringify(d);
      if (j !== last.current) { last.current = j; setData(d); } // unchanged poll result → no re-render (no jank every few seconds)
      setError(null);
    } catch (e: any) { if (n === seq.current) setError(e.message); }
  }, []);
  useEffect(() => {
    const base = path ? path.split('?')[0] : null;
    if (base !== prevBase.current) { last.current = ''; setData(null); } // new screen → skeleton; same list with another page/filter → keep showing the current rows until the next ones arrive
    prevBase.current = base; load();
  }, [path, load]);
  useEffect(() => {
    if (!sse) return;
    let es: EventSource | null = null, closed = false;
    let pollMs = opts.poll ?? 30000; let poll: ReturnType<typeof setInterval>;
    const startPoll = () => { clearInterval(poll); poll = setInterval(load, pollMs); };
    const open = () => {
      es = new EventSource(sse);
      es.addEventListener('ready', () => { setConnected(true); load(); });
      es.addEventListener('refresh', () => { load(); setTick((x) => x + 1); });
      es.onerror = () => {
        if (es && es.readyState === EventSource.CLOSED && !closed) { setConnected(true); pollMs = 12000; startPoll(); } // no realtime stream on this host → poll every 12s (keeps Firestore reads inside the free quota)
        else setConnected(false);
      };
    };
    open(); startPoll();
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { closed = true; es?.close(); clearInterval(poll); document.removeEventListener('visibilitychange', vis); };
  }, [sse, load, opts.poll]);
  return { data, error, connected, reload: load, tick, setData };
}

/** Opens a blank tab inside a click handler (so it is not popup-blocked) with the opener link severed — the destination page can never reach back into this app. */
export function openBlank(): Window | null {
  const w = window.open('about:blank', '_blank');
  if (w) { try { w.opener = null; } catch {} }
  return w;
}
