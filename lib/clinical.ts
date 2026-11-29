/** Shared (server + client) clinical helpers: vital-sign ranges, flags, BMI. */
export interface Vitals { bpSys?: number | null; bpDia?: number | null; pulse?: number | null; tempC?: number | null; spo2?: number | null; respRate?: number | null; weightKg?: number | null; heightCm?: number | null; glucose?: number | null; complaint?: string | null; notes?: string | null; createdAt?: string }
export type Level = 'ok' | 'warn' | 'crit';
export interface Flag { key: string; level: Level }

/** Adult screening thresholds — an aid for triage, not a diagnosis. */
export function vitalFlags(v: Vitals | null | undefined): Flag[] {
  if (!v) return [];
  const f: Flag[] = [];
  const add = (key: string, level: Level) => f.push({ key, level });
  if (v.bpSys != null && v.bpDia != null) add('bp', v.bpSys >= 180 || v.bpDia >= 120 || v.bpSys < 90 ? 'crit' : v.bpSys >= 140 || v.bpDia >= 90 || v.bpSys < 100 ? 'warn' : 'ok');
  if (v.pulse != null) add('pulse', v.pulse > 130 || v.pulse < 40 ? 'crit' : v.pulse > 100 || v.pulse < 55 ? 'warn' : 'ok');
  if (v.tempC != null) add('temp', v.tempC >= 39.5 || v.tempC < 35 ? 'crit' : v.tempC >= 37.8 ? 'warn' : 'ok');
  if (v.spo2 != null) add('spo2', v.spo2 < 90 ? 'crit' : v.spo2 < 94 ? 'warn' : 'ok');
  if (v.respRate != null) add('rr', v.respRate > 30 || v.respRate < 8 ? 'crit' : v.respRate > 20 || v.respRate < 12 ? 'warn' : 'ok');
  if (v.glucose != null) add('glucose', v.glucose >= 300 || v.glucose < 54 ? 'crit' : v.glucose >= 180 || v.glucose < 70 ? 'warn' : 'ok');
  return f;
}
export const worst = (f: Flag[]): Level => (f.some((x) => x.level === 'crit') ? 'crit' : f.some((x) => x.level === 'warn') ? 'warn' : 'ok');
export const levelOf = (f: Flag[], key: string): Level => f.find((x) => x.key === key)?.level ?? 'ok';
export const bmi = (kg?: number | null, cm?: number | null) => (kg && cm ? Math.round((kg / ((cm / 100) ** 2)) * 10) / 10 : null);
