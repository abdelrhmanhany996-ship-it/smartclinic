import webpush from 'web-push';
import { q } from './db';

let ready: boolean | null = null;

/** Only genuine browser push services may be contacted (blocks SSRF via attacker-chosen subscription endpoints). */
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com', 'push.apple.com', 'notify.windows.com'];
export function isAllowedPushEndpoint(raw: string): boolean {
  let u: URL; try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || raw.length > 600) return false;
  const h = u.hostname.toLowerCase();
  return PUSH_HOSTS.some((d) => h === d || h.endsWith('.' + d));
}
function init() {
  if (ready !== null) return ready;
  const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, VAPID_SUBJECT: sub } = process.env;
  if (pub && priv) { webpush.setVapidDetails(sub || 'mailto:admin@smartclinic.app', pub, priv); ready = true; } else ready = false;
  return ready;
}
export async function pushToAppointment(appointmentId: string, payload: { title: string; body: string; url: string; tag?: string }) {
  if (!init()) return;
  const subs = await q('select * from push_subscriptions where appointment_id=$1', [appointmentId]);
  await Promise.all(subs.map(async (s) => {
    if (!isAllowedPushEndpoint(s.endpoint)) { await q('delete from push_subscriptions where id=$1', [s.id]); return; }
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { timeout: 5000, TTL: 3600 }); }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await q('delete from push_subscriptions where id=$1', [s.id]); }
  }));
}
