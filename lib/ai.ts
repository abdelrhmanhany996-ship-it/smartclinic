import Anthropic from '@anthropic-ai/sdk';
import { q, q1 } from './db';
import { getClinic, reports, HttpError } from './service';
import { clinicNow } from './time';
import { hit } from './ratelimit';

/** Monthly analysis of a clinic's last 30 days. Only aggregate numbers are sent (no patient names, phones or medical data). */
export async function monthlyAnalysis(clinicId: string, lang: 'ar' | 'en', force = false) {
  const clinic = await getClinic(clinicId);
  const today = clinicNow(clinic.timezone).date;
  if (!force) {
    const c = await q1<any>(`select text, source, period, created_at "createdAt" from ai_reports where clinic_id=$1 and day=$2 and lang=$3`, [clinicId, today, lang]);
    if (c) return c as { text: string; source: string; createdAt: string; period: string };
  }
  if (!(await hit(`ai:${clinicId}`, 8, 86400))) throw new HttpError(429, 'Daily analysis limit reached. Try again tomorrow.');
  const r = await reports(clinicId, 30);
  const DAYS = lang === 'ar' ? ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const byWeekday = DAYS.map((d, i) => { const ds = r.daily.filter((x: any) => new Date(x.date + 'T12:00:00Z').getUTCDay() === i); return { day: d, days: ds.length, visits: ds.reduce((s: number, x: any) => s + x.total, 0), noShows: ds.reduce((s: number, x: any) => s + x.no_show, 0) }; });
  const facts = { clinic: lang === 'ar' && clinic.name_ar ? clinic.name_ar : clinic.name, period: `${r.from} → ${r.to}`, totals: r.totals, byDoctor: r.byDoctor, byHour: r.byHour, byVisitType: r.byType, byWeekday };
  const out = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? await withClaude(facts, lang) : { text: ruleBased(facts, lang), source: 'rules' };
  const doc = { ...out, createdAt: new Date().toISOString(), period: facts.period };
  await q(`insert into ai_reports(clinic_id,day,lang,text,source,period,created_at) values($1,$2,$3,$4,$5,$6,$7)
    on conflict (clinic_id,day,lang) do update set text=excluded.text, source=excluded.source, period=excluded.period, created_at=excluded.created_at`,
    [clinicId, today, lang, doc.text, doc.source, doc.period, doc.createdAt]);
  return doc;
}

async function withClaude(facts: any, lang: 'ar' | 'en') {
  const client = new Anthropic();
  const system = lang === 'ar'
    ? 'أنت مستشار تشغيل لعيادات طبية في مصر. هتاخد أرقام مجمّعة لآخر 30 يوم من نظام حجز وطابور. اكتب تحليل عملي بالعربي المصري البسيط لصاحب العيادة: ملخص في سطرين، وبعدها "أهم الملاحظات" (3 إلى 5 نقاط مبنية على الأرقام فقط، اذكر الرقم في كل نقطة)، وبعدها "توصيات للشهر الجاي" (3 إلى 5 خطوات محددة وقابلة للتنفيذ: مواعيد، مدة الكشف، تذكير المرضى، توزيع الدكاترة). ما تخترعش أرقام مش موجودة، وما تقدمش نصايح طبية. استخدم عناوين قصيرة ونقاط تبدأ بـ "-".'
    : 'You are an operations advisor for medical clinics. You get aggregated numbers for the last 30 days from a booking and queue system. Write a practical analysis for the clinic owner: a two-line summary, then "Key findings" (3-5 bullets grounded only in the numbers, quote the number in each), then "Recommendations for next month" (3-5 specific, actionable steps: schedule, visit length, patient reminders, doctor allocation). Never invent numbers and give no medical advice. Use short headings and bullets starting with "-".';
  try {
    const res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // a declined request is re-run on a fallback model inside the same call
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      system,
      messages: [{ role: 'user', content: JSON.stringify(facts) }],
    });
    if (res.stop_reason === 'refusal') return { text: ruleBased(facts, lang), source: 'rules' };
    const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();
    return { text: text || ruleBased(facts, lang), source: text ? 'claude' : 'rules' };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'AI service is busy. Try again in a minute.');
    if (e instanceof Anthropic.AuthenticationError) console.error('AI analysis: invalid Anthropic credentials');
    else if (e instanceof Anthropic.APIError) console.error(`AI analysis: API error ${e.status}`);
    else console.error('AI analysis failed', e);
    return { text: ruleBased(facts, lang), source: 'rules' };
  }
}

/** Deterministic fallback when no AI key is configured: the same structure, computed from the numbers. */
function ruleBased(f: any, lang: 'ar' | 'en') {
  const T = f.totals; const ar = lang === 'ar';
  const busyDay = [...f.byWeekday].filter((d: any) => d.days).sort((a: any, b: any) => b.visits / b.days - a.visits / a.days)[0];
  const quietDay = [...f.byWeekday].filter((d: any) => d.days).sort((a: any, b: any) => a.visits / a.days - b.visits / b.days)[0];
  const peak = [...f.byHour].sort((a: any, b: any) => b.n - a.n)[0];
  const slowDoc = [...f.byDoctor].sort((a: any, b: any) => b.avg_wait - a.avg_wait)[0];
  const L: string[] = [];
  if (ar) {
    L.push(`ملخص (${f.period}): ${T.total} حجز، اتكشف منهم ${T.completed}، ونسبة عدم الحضور ${T.noShowRate}%. متوسط الانتظار ${T.avg_wait} دقيقة ومتوسط الكشف ${T.avg_consult} دقيقة.`, '', 'أهم الملاحظات');
    if (busyDay) L.push(`- أكتر يوم زحمة: ${busyDay.day} (${Math.round(busyDay.visits / busyDay.days)} زيارة في المتوسط)، وأهدى يوم: ${quietDay.day}.`);
    if (peak) L.push(`- ساعة الذروة: ${String(peak.hour).padStart(2, '0')}:00 بـ ${peak.n} حجز.`);
    if (slowDoc) L.push(`- أطول انتظار عند ${slowDoc.name}: ${slowDoc.avg_wait} دقيقة في المتوسط.`);
    L.push(`- عدم الحضور ${T.no_show} مرة، والإلغاء ${T.cancelled} مرة.`, '', 'توصيات للشهر الجاي');
    if (T.noShowRate >= 8) L.push('- ابعت تذكير على الواتساب قبل الميعاد بيوم، وأكّد الحضور يوم الكشف.');
    if (T.avg_wait > 15) L.push('- الانتظار عالي: زوّد مدة الكشف المسجلة للدكتور أو قلّل عدد الحجوزات في ساعة الذروة.');
    if (busyDay) L.push(`- زوّد مواعيد يوم ${busyDay.day} أو أضف دكتور تاني فيه، وقلّل يوم ${quietDay.day}.`);
    L.push('- راجع مدة الكشف الفعلية لكل دكتور في الإعدادات علشان التقديرات تبقى أدق.');
  } else {
    L.push(`Summary (${f.period}): ${T.total} bookings, ${T.completed} completed, no-show rate ${T.noShowRate}%. Average wait ${T.avg_wait} min, average visit ${T.avg_consult} min.`, '', 'Key findings');
    if (busyDay) L.push(`- Busiest day: ${busyDay.day} (~${Math.round(busyDay.visits / busyDay.days)} visits), quietest: ${quietDay.day}.`);
    if (peak) L.push(`- Peak hour: ${String(peak.hour).padStart(2, '0')}:00 with ${peak.n} bookings.`);
    if (slowDoc) L.push(`- Longest wait: ${slowDoc.name}, ${slowDoc.avg_wait} min on average.`);
    L.push(`- ${T.no_show} no-shows and ${T.cancelled} cancellations.`, '', 'Recommendations for next month');
    if (T.noShowRate >= 8) L.push('- Send a WhatsApp reminder the day before and confirm attendance on the day.');
    if (T.avg_wait > 15) L.push('- Waits are high: raise the doctor’s visit length in Settings or book fewer patients at the peak hour.');
    if (busyDay) L.push(`- Add capacity on ${busyDay.day} and trim ${quietDay.day}.`);
    L.push('- Review each doctor’s real visit length in Settings so estimates stay accurate.');
  }
  return L.join('\n');
}
