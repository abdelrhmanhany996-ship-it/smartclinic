import { FieldValue } from 'firebase-admin/firestore';
import { col } from './db';

/**
 * Realtime hub. Every change bumps `live/{clinicId}`; open SSE streams watch that one document (Firestore onSnapshot),
 * so all server instances see every change. Serverless hosts without streaming (Vercel) fall back to client polling.
 * The version number also lets the server cache a day's queue until something changes (saves Firestore reads).
 */
export interface LiveEvent { clinicId: string; doctorId?: string | null; date?: string; appointmentIds?: string[]; type: string }
export const realtimeEnabled = !process.env.VERCEL && process.env.REALTIME !== 'off';

const g = globalThis as unknown as { __liveSeq?: Map<string, number> };
const localSeq = (g.__liveSeq ??= new Map());

export async function emit(e: LiveEvent) {
  localSeq.set(e.clinicId, (localSeq.get(e.clinicId) ?? 0) + 1);
  await col('live').doc(e.clinicId).set({ seq: FieldValue.increment(1), type: e.type, doctor_id: e.doctorId ?? null, at: Date.now() }, { merge: true });
}
/** Current change counter of a clinic (1 document read). */
export async function liveSeq(clinicId: string): Promise<number> {
  const s = await col('live').doc(clinicId).get();
  return (s.get('seq') as number | undefined) ?? 0;
}

/** SSE response: a content-free `refresh` ping whenever the clinic's data changes (optionally only for one doctor). */
export function sseResponse(req: Request, clinicId: string, doctorId?: string | null) {
  if (!realtimeEnabled) return new Response(null, { status: 204 }); // EventSource stops; the client switches to polling
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch {} };
      send('retry: 2000\nevent: ready\ndata: {}\n\n');
      let first = true;
      const unsub = col('live').doc(clinicId).onSnapshot((s) => {
        if (first) { first = false; return; } // initial state is not a change
        const d = s.data() ?? {};
        if (doctorId && d.doctor_id && d.doctor_id !== doctorId) return;
        send(`event: refresh\ndata: ${JSON.stringify({ type: d.type ?? 'change' })}\n\n`);
      }, () => send('event: refresh\ndata: {}\n\n'));
      const hb = setInterval(() => send(': hb\n\n'), 20000);
      cleanup = () => { unsub(); clearInterval(hb); };
      req.signal.addEventListener('abort', () => { cleanup(); try { ctrl.close(); } catch {} });
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' } });
}
