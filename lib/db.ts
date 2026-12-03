/**
 * Data store: Google Cloud Firestore (Firebase), accessed only from the server with the Admin SDK.
 * Browsers never talk to Firestore directly — firestore.rules denies all client access.
 *
 * Collections mirror the old SQL tables and keep the same snake_case field names:
 *   clinics, subscriptions(id = clinic id), users, doctors, patients, appointments, notifications, push_subscriptions,
 *   audit_logs, prescriptions, vitals, rate_limits, revoked_sessions, ticket_counters, live (realtime pings).
 * Dates are 'YYYY-MM-DD' strings, times 'HH:MM', timestamps ISO-8601 strings (sortable).
 */
import crypto from 'crypto';
import { initializeApp, getApps, cert, applicationDefault, App } from 'firebase-admin/app';
import { getFirestore, Firestore, Query, DocumentData, Transaction, FieldPath } from 'firebase-admin/firestore';

function app(): App {
  const existing = getApps()[0]; if (existing) return existing;
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'smartclinic-local';
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT; // base64 / raw JSON key — only needed outside Google Cloud (e.g. Vercel)
  if (sa) {
    const json = JSON.parse(sa.trim().startsWith('{') ? sa : Buffer.from(sa, 'base64').toString('utf8'));
    return initializeApp({ credential: cert(json), projectId: json.project_id ?? projectId });
  }
  if (process.env.FIRESTORE_EMULATOR_HOST) return initializeApp({ projectId });
  return initializeApp({ credential: applicationDefault(), projectId }); // Firebase App Hosting / Cloud Run: built-in service account
}
const g = globalThis as unknown as { __db?: Firestore };
export const db: Firestore = g.__db ?? (() => { const f = getFirestore(app()); f.settings({ ignoreUndefinedProperties: true }); return (g.__db = f); })();

export type Row = DocumentData & { id: string };
export const col = (name: string) => db.collection(name);
export const newId = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();
export const isoIn = (sec: number) => new Date(Date.now() + sec * 1000).toISOString();
export const hashKey = (s: string) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 40);
/** Ids come from URLs: anything that is not a plain id is simply "not found" (no path tricks). */
export const safeId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);

const rowOf = (s: FirebaseFirestore.DocumentSnapshot): Row | null => (s.exists ? ({ ...(s.data() as DocumentData), id: s.id }) : null);

export async function get<T = any>(c: string, id: unknown, t?: Transaction): Promise<(T & Row) | null> {
  if (!safeId(id)) return null;
  const ref = col(c).doc(id);
  return rowOf(t ? await t.get(ref) : await ref.get()) as any;
}
export async function getMany<T = any>(c: string, ids: string[]): Promise<Map<string, T & Row>> {
  const u = [...new Set(ids.filter(safeId))]; const out = new Map<string, any>();
  for (let i = 0; i < u.length; i += 300) {
    const snaps = await db.getAll(...u.slice(i, i + 300).map((id) => col(c).doc(id)));
    snaps.forEach((s) => { const r = rowOf(s); if (r) out.set(r.id, r); });
  }
  return out;
}

type Where = Record<string, unknown>;
export interface FindOpts { order?: [string, 'asc' | 'desc']; limit?: number; offset?: number; range?: [string, string | null, string | null]; contains?: [string, string]; t?: Transaction }
/** Equality filters (+ optional range / array-contains / order / limit). Undefined filter values are ignored. */
export async function find<T = any>(c: string, where: Where = {}, o: FindOpts = {}): Promise<(T & Row)[]> {
  let qy: Query = col(c);
  for (const [k, v] of Object.entries(where)) if (v !== undefined) qy = qy.where(k, '==', v);
  if (o.contains) qy = qy.where(o.contains[0], 'array-contains', o.contains[1]);
  if (o.range) { const [f, lo, hi] = o.range; if (lo != null) qy = qy.where(f, '>=', lo); if (hi != null) qy = qy.where(f, '<=', hi); }
  if (o.order) qy = qy.orderBy(o.order[0], o.order[1]);
  if (o.offset) qy = qy.offset(o.offset);
  if (o.limit) qy = qy.limit(o.limit);
  const s = o.t ? await o.t.get(qy) : await qy.get();
  return s.docs.map((d) => ({ ...(d.data() as DocumentData), id: d.id })) as any;
}
export const findOne = async <T = any>(c: string, where: Where, o: FindOpts = {}) => (await find<T>(c, where, { ...o, limit: 1 }))[0] ?? null;
export async function count(c: string, where: Where = {}, range?: FindOpts['range'], contains?: [string, string]): Promise<number> {
  let qy: Query = col(c);
  for (const [k, v] of Object.entries(where)) if (v !== undefined) qy = qy.where(k, '==', v);
  if (contains) qy = qy.where(contains[0], 'array-contains', contains[1]);
  if (range) { const [f, lo, hi] = range; if (lo != null) qy = qy.where(f, '>=', lo); if (hi != null) qy = qy.where(f, '<=', hi); }
  return (await qy.count().get()).data().count;
}
/** `field in values` for any number of values (Firestore allows 30 per query). */
export async function findIn<T = any>(c: string, field: string, values: string[], where: Where = {}): Promise<(T & Row)[]> {
  const u = [...new Set(values)]; const out: any[] = [];
  for (let i = 0; i < u.length; i += 30) {
    let qy: Query = col(c).where(field === 'id' ? FieldPath.documentId() : field, 'in', u.slice(i, i + 30));
    for (const [k, v] of Object.entries(where)) if (v !== undefined) qy = qy.where(k, '==', v);
    (await qy.get()).docs.forEach((d) => out.push({ ...d.data(), id: d.id }));
  }
  return out;
}
export async function insert(c: string, data: DocumentData, id = newId(), t?: Transaction) {
  const ref = col(c).doc(id); const row = { created_at: nowIso(), ...data };
  if (t) t.create(ref, row); else await ref.create(row);
  return id;
}
export async function update(c: string, id: string, data: DocumentData, t?: Transaction) {
  const ref = col(c).doc(id); if (t) t.update(ref, data); else await ref.update(data);
}
export async function set(c: string, id: string, data: DocumentData, merge = true) { await col(c).doc(id).set(data, { merge }); }
export async function remove(c: string, id: string) { if (safeId(id) || /^[a-f0-9]{40}$/.test(id)) await col(c).doc(id).delete(); }
/** Delete every document matching the filters (batched). */
export async function removeWhere(c: string, where: Where) {
  for (;;) {
    let qy: Query = col(c);
    for (const [k, v] of Object.entries(where)) qy = qy.where(k, '==', v);
    const s = await qy.limit(400).get(); if (s.empty) return;
    const b = db.batch(); s.docs.forEach((d) => b.delete(d.ref)); await b.commit();
    if (s.size < 400) return;
  }
}
export async function updateWhere(c: string, where: Where, data: DocumentData) {
  let qy: Query = col(c);
  for (const [k, v] of Object.entries(where)) qy = qy.where(k, '==', v);
  const s = await qy.get();
  for (let i = 0; i < s.docs.length; i += 400) { const b = db.batch(); s.docs.slice(i, i + 400).forEach((d) => b.update(d.ref, data)); await b.commit(); }
  return s.size;
}
export const tx = <T>(fn: (t: Transaction) => Promise<T>) => db.runTransaction(fn);

/* Arabic/English search tokens: word prefixes of the name + digit runs of the phone (local and international form). */
export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[ً-ٰٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[̀-ͯ]/g, '').trim();
export function searchTokens(name: string, phone: string, cc = '20'): string[] {
  const t = new Set<string>();
  for (const w of norm(name).split(/\s+/).filter(Boolean)) for (let i = 1; i <= Math.min(w.length, 15); i++) t.add(w.slice(0, i));
  const digits = [phone, phone.startsWith(cc) ? '0' + phone.slice(cc.length) : ''].filter(Boolean);
  for (const d of digits) for (let i = 0; i < d.length; i++) for (let j = i + 3; j <= d.length; j++) t.add(d.slice(i, j));
  return [...t];
}
export function searchKey(q: string) {
  const s = norm(q); if (/^[\d+\s-]+$/.test(s)) return s.replace(/\D/g, '');
  return (s.split(/\s+/)[0] ?? '').slice(0, 15);
}

/** One page of a server-side filtered query (Firestore does the filtering, ordering and counting — never the browser). */
export const PAGE_SIZE = 10;
export async function page<T = any>(c: string, where: Where, o: { order: [string, 'asc' | 'desc']; contains?: [string, string]; range?: FindOpts['range']; page?: number; size?: number }) {
  const size = Math.min(50, Math.max(1, o.size ?? PAGE_SIZE));
  const total = await count(c, where, o.range, o.contains);
  const pages = Math.max(1, Math.ceil(total / size));
  const n = Math.min(Math.max(1, Math.floor(o.page ?? 1)), pages);
  const items = total ? await find<T>(c, where, { order: o.order, contains: o.contains, range: o.range, offset: (n - 1) * size, limit: size }) : [];
  return { items, total, page: n, pages, size };
}
