/** Pure helpers for voice dictation: spoken punctuation, text joining, and turning a spoken medicine order into structured fields. */
export type VLang = 'ar' | 'en';
export const vlang = (bcp47: string): VLang => (bcp47.startsWith('ar') ? 'ar' : 'en');

const B0 = '(?<![\\p{L}\\p{N}])', B1 = '(?![\\p{L}\\p{N}])';
/** Regex with Unicode-aware word boundaries: write << for the start of a word and >> for its end. */
const R = (src: string, flags = '') => new RegExp(src.replace(/<</g, B0).replace(/>>/g, B1), flags + 'u');

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const toAscii = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const norm = (s: string) => toAscii(s).replace(/[ً-ٰٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase();

/** Spoken punctuation → symbols ("comma", "فاصلة", "سطر جديد"…). */
export function applyVoiceCommands(text: string, arabic?: boolean): string {
  const ar = arabic ?? /[\u0600-\u06FF]/.test(text); // Arabic punctuation marks for Arabic text, Latin ones otherwise
  return text
    .replace(/[ \t]*(?:سطر جديد|new line|newline)[ \t]*/gi, '\n')
    .replace(/[ \t]*(?:علامه استفهام|علامة استفهام|question mark)[ \t]*/gi, ar ? '؟ ' : '? ')
    .replace(/[ \t]*(?:فاصله منقوطه|فاصلة منقوطة|semicolon)[ \t]*/gi, ar ? '؛ ' : '; ')
    .replace(/[ \t]*(?:فاصله|فاصلة|comma)[ \t]*/gi, ar ? '، ' : ', ')
    .replace(/[ \t]*(?:نقطه|نقطة|full stop|period)[ \t]*/gi, '. ')
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
}
/** Append `add` to `prev` with sensible spacing (no space before punctuation, newline respected). */
export function joinText(prev: string, add: string): string {
  const a = applyVoiceCommands(add, /[\u0600-\u06FF]/.test(prev + add)); if (!a) return prev;
  if (!prev) return a;
  if (/^[.,،؛؟?!:;]/.test(a) || a.startsWith('\n') || prev.endsWith('\n')) return prev.replace(/[ \t]+$/, '') + a;
  return prev.replace(/\s+$/, '') + ' ' + a;
}

const NUM_WORDS: [string, number][] = [
  ['خمسه عشر|خمستاشر|fifteen', 15], ['اثنا عشر|اتناشر|twelve', 12], ['احداشر|احد عشر|eleven', 11], ['ثلاثين|تلاتين|thirty', 30], ['عشرين|twenty', 20],
  ['واحد|واحده|one', 1], ['اتنين|اثنين|اثنتين|ثنتين|two', 2], ['ثلاثه|ثلاث|تلاته|تلات|three', 3], ['اربعه|اربع|four', 4], ['خمسه|خمس|five', 5], ['سته|ست|six', 6],
  ['سبعه|سبع|seven', 7], ['ثمانيه|ثمان|تمانيه|تمان|eight', 8], ['تسعه|تسع|nine', 9], ['عشره|عشر|ten', 10],
];
function wordsToDigits(s: string): string {
  let t = s
    .replace(R('<<(?:ثلاثه ارباع|three quarters)>>', 'g'), '0.75').replace(R('<<(?:نصف|نص|half)>>', 'g'), '0.5').replace(R('<<(?:ربع|quarter)>>', 'g'), '0.25')
    .replace(R('<<(?:الفين|two thousand)>>', 'g'), '2000').replace(R('<<(?:الف|a thousand|one thousand)>>', 'g'), '1000')
    .replace(R('<<(?:خمسميه|خمسمائه|five hundred)>>', 'g'), '500').replace(R('<<(?:ميتين|مئتين|two hundred)>>', 'g'), '200').replace(R('<<(?:ثلاثميه|ثلاثمائه|three hundred)>>', 'g'), '300')
    .replace(R('<<(?:اربعميه|اربعمائه|four hundred)>>', 'g'), '400').replace(R('<<(?:سبعميه|seven hundred)>>', 'g'), '700').replace(R('<<(?:ميه|مائه|مئه|hundred|one hundred)>>', 'g'), '100');
  for (const [src, n] of NUM_WORDS) t = t.replace(R(`<<(?:${src})>>`, 'g'), String(n));
  return t;
}

const UNIT: Record<string, [string, string]> = { // spoken → [en, ar]
  mg: ['mg', 'مجم'], ملجم: ['mg', 'مجم'], مجم: ['mg', 'مجم'], ملغ: ['mg', 'مجم'], ملليجرام: ['mg', 'مجم'], milligram: ['mg', 'مجم'], milligrams: ['mg', 'مجم'], mcg: ['mcg', 'مكجم'], ميكروجرام: ['mcg', 'مكجم'],
  g: ['g', 'جم'], gram: ['g', 'جم'], grams: ['g', 'جم'], جم: ['g', 'جم'], جرام: ['g', 'جم'], غرام: ['g', 'جم'],
  ml: ['ml', 'مل'], مل: ['ml', 'مل'], ملي: ['ml', 'مل'], mls: ['ml', 'مل'], iu: ['IU', 'وحدة'], وحده: ['IU', 'وحدة'],
  tablet: ['tablet', 'قرص'], tablets: ['tablets', 'أقراص'], tab: ['tablet', 'قرص'], pill: ['tablet', 'قرص'], pills: ['tablets', 'أقراص'], قرص: ['tablet', 'قرص'], اقراص: ['tablets', 'أقراص'], حبه: ['tablet', 'قرص'], حبوب: ['tablets', 'أقراص'],
  capsule: ['capsule', 'كبسولة'], capsules: ['capsules', 'كبسولات'], كبسوله: ['capsule', 'كبسولة'], كبسولات: ['capsules', 'كبسولات'],
  puff: ['puff', 'بخة'], puffs: ['puffs', 'بخات'], بخه: ['puff', 'بخة'], بخات: ['puffs', 'بخات'], drop: ['drop', 'نقطة'], drops: ['drops', 'نقط'], نقطه: ['drop', 'نقطة'], نقط: ['drops', 'نقط'],
  spoon: ['spoon', 'ملعقة'], spoons: ['spoons', 'ملاعق'], teaspoon: ['teaspoon', 'ملعقة صغيرة'], ملعقه: ['spoon', 'ملعقة'], ملاعق: ['spoons', 'ملاعق'], sachet: ['sachet', 'كيس'], كيس: ['sachet', 'كيس'], ampoule: ['ampoule', 'أمبول'], امبول: ['ampoule', 'أمبول'],
};
const UNIT_KEYS = Object.keys(UNIT).sort((a, b) => b.length - a.length).join('|');

const DUR_UNIT: Record<string, [string, string, string, string]> = { // → [en sing, en plural, ar sing, ar plural]
  day: ['day', 'days', 'يوم', 'أيام'], days: ['day', 'days', 'يوم', 'أيام'], يوم: ['day', 'days', 'يوم', 'أيام'], ايام: ['day', 'days', 'يوم', 'أيام'], يومين: ['day', 'days', 'يوم', 'أيام'],
  week: ['week', 'weeks', 'أسبوع', 'أسابيع'], weeks: ['week', 'weeks', 'أسبوع', 'أسابيع'], اسبوع: ['week', 'weeks', 'أسبوع', 'أسابيع'], اسابيع: ['week', 'weeks', 'أسبوع', 'أسابيع'], اسبوعين: ['week', 'weeks', 'أسبوع', 'أسابيع'],
  month: ['month', 'months', 'شهر', 'أشهر'], months: ['month', 'months', 'شهر', 'أشهر'], شهر: ['month', 'months', 'شهر', 'أشهر'], شهور: ['month', 'months', 'شهر', 'أشهر'], اشهر: ['month', 'months', 'شهر', 'أشهر'], شهرين: ['month', 'months', 'شهر', 'أشهر'],
};
const durText = (n: number, unit: string, lang: VLang) => { const u = DUR_UNIT[unit]; if (!u) return ''; const plural = n !== 1; return lang === 'ar' ? (n === 2 ? `${u[2] === 'يوم' ? 'يومين' : u[2] === 'أسبوع' ? 'أسبوعين' : 'شهرين'}` : (n === 1 ? u[2] : `${n} ${plural ? u[3] : u[2]}`)) : `${n} ${plural ? u[1] : u[0]}`; };

const NOTE_PHRASES: [RegExp, string, string][] = [
  [/(?:بعد|عقب)\s*(?:ال)?(?:اكل|وجبات|وجبه|الطعام|اكله)/, 'After meals', 'بعد الأكل'], [/قبل\s*(?:ال)?(?:اكل|وجبات|وجبه|الطعام)/, 'Before meals', 'قبل الأكل'], [/مع\s*(?:ال)?(?:اكل|وجبات|الطعام)/, 'With food', 'مع الأكل'],
  [/على\s*الريق|علي\s*الريق|empty stomach|fasting/, 'On an empty stomach', 'على الريق'], [/after\s*(?:meals?|food|eating)/, 'After meals', 'بعد الأكل'], [/before\s*(?:meals?|food|eating)/, 'Before meals', 'قبل الأكل'], [/with\s*(?:meals?|food)/, 'With food', 'مع الأكل'],
  [/قبل\s*النوم|at bedtime|before bed(?:time)?/, 'At bedtime', 'قبل النوم'], [/(?:عند|لو)\s*(?:اللزوم|الحاجه|الالم)|as needed|when needed|prn/, 'As needed', 'عند اللزوم'], [/(?:مع|بكتير)\s*(?:ماء|مياه|الماء)|with water/, 'With water', 'مع الماء'],
];

export interface SpokenMed { name: string; dose: string; frequency: string; duration: string; notes: string }

/** "Augmentin 1 gram twice daily for 7 days after meals" / "أوجمنتين ألف مجم مرتين يومياً لمدة سبعة أيام بعد الأكل" → fields */
export function parseMedicine(raw: string, lang: VLang): SpokenMed {
  const out: SpokenMed = { name: '', dose: '', frequency: '', duration: '', notes: '' };
  let t = ' ' + wordsToDigits(norm(raw)).replace(/[.,،؛]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => { const m = t.match(re); if (m) { fn(m); t = t.replace(m[0], ' '); } };

  // instructions (may be several)
  const notes: string[] = [];
  for (const [re, en, ar] of NOTE_PHRASES) take(R(`<<(?:${re.source})>>`), () => notes.push(lang === 'ar' ? ar : en));
  out.notes = [...new Set(notes)].join(lang === 'ar' ? '، ' : ', ');

  // duration: "for 7 days", "لمدة 7 ايام", "اسبوعين"
  take(R('(?:<<(?:لمده|مده|for)>>)?\\s*(\\d+)\\s*(days?|weeks?|months?|ايام|يوم|اسابيع|اسبوع|شهور|شهر|اشهر)>>'), (m) => { out.duration = durText(Number(m[1]), m[2], lang); });
  if (!out.duration) take(R('(?:<<(?:لمده|مده)>>\\s*)?<<(يومين|اسبوعين|شهرين|اسبوع|شهر)>>'), (m) => { out.duration = durText(m[1].endsWith('ين') ? 2 : 1, m[1], lang); });

  // frequency
  const dayWord = '(?:\\s*(?:في\\s*)?(?:ال)?(?:يوميا|باليوم|يوم)|\\s*(?:a day|per day|daily|each day))?';
  const times = (n: number) => (lang === 'ar' ? (n === 1 ? 'مرة يوميًا' : n === 2 ? 'مرتين يوميًا' : `${n} مرات يوميًا`) : n === 1 ? 'Once daily' : n === 2 ? 'Twice daily' : `${n} times daily`);
  take(R('<<(?:كل\\s*(\\d+)\\s*ساعات?|every\\s*(\\d+)\\s*hours?)>>'), (m) => { const h = m[1] ?? m[2]; out.frequency = lang === 'ar' ? `كل ${h} ساعات` : `Every ${h} hours`; });
  if (!out.frequency) take(R(`<<(\\d+)\\s*(?:مرات|مره|times|x)>>${dayWord}`), (m) => { out.frequency = times(Number(m[1])); });
  if (!out.frequency) take(R(`<<(?:مرتين|twice)>>${dayWord}`), () => { out.frequency = times(2); });
  if (!out.frequency) take(R(`<<(?:مره|مرة|once|one time)>>${dayWord}`), () => { out.frequency = times(1); });
  if (!out.frequency) take(R('<<(?:يوميا|daily|every day|كل يوم)>>'), () => { out.frequency = times(1); });

  // dose: number + unit, or "حبتين / قرصين"
  take(R(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT_KEYS})>>`), (m) => { const u = UNIT[m[2]]; const n = Number(m[1]); const qty = n === 0.5 ? (lang === 'ar' ? 'نصف' : '½') : n === 0.25 ? (lang === 'ar' ? 'ربع' : '¼') : String(n); const unit = lang === 'ar' ? u[1] : (['tablet', 'capsule', 'puff', 'drop', 'spoon', 'sachet', 'ampoule'].includes(u[0]) && n > 1 ? u[0] + 's' : u[0]); out.dose = `${qty} ${unit}`.trim(); });
  if (!out.dose) take(R('<<(حبتين|قرصين|كبسولتين|حبه|قرص|كبسوله)>>'), (m) => { const two = /ين$/.test(m[1]); const kind = /كبس/.test(m[1]) ? ['capsule', 'كبسولة', 'كبسولتين'] : ['tablet', 'قرص', 'قرصين']; out.dose = lang === 'ar' ? (two ? kind[2] : `1 ${kind[1]}`) : two ? `2 ${kind[0]}s` : `1 ${kind[0]}`; });

  if (!out.dose) take(R('<<(بخه|نقطه|ملعقه|كيس|امبول|puff|drop|spoon|sachet)>>'), (m) => { const u = UNIT[m[1]]; out.dose = lang === 'ar' ? `1 ${u[1]}` : `1 ${u[0]}`; });

  // name = what is left (spelling taken from the original words, not the normalised copy)
  const leftover = t.replace(R('<<(?:جرعه|الجرعه|دواء|الدواء|دوا|علاج|اكتب|اضف|اضافه|prescribe|add|medicine|medication|drug|dose|of|the|take|يؤخذ|ياخد|خذ|تناول)>>', 'g'), ' ').replace(/\s+/g, ' ').trim();
  const want = leftover.split(' ').filter(Boolean); const picked: string[] = [];
  for (const tok of raw.trim().split(/\s+/)) { const nt = wordsToDigits(norm(tok.replace(/[.,،؛]/g, ''))); if (want.length && want[0] === nt) { picked.push(tok.replace(/[.,،؛]+$/, '')); want.shift(); } }
  out.name = want.length === 0 && picked.length ? picked.join(' ') : leftover;
  if (lang === 'en') out.name = out.name.replace(/\b\w/g, (c) => c.toUpperCase());
  return out;
}

export const VOICE_TIPS = {
  ar: ['«أوجمنتين ألف مجم مرتين يومياً لمدة سبعة أيام بعد الأكل»', '«بانادول حبتين ثلاث مرات يومياً لمدة خمسة أيام»', 'للترقيم قل: «فاصلة» «نقطة» «سطر جديد»'],
  en: ['“Augmentin 1 gram twice daily for 7 days after meals”', '“Panadol two tablets three times daily for 5 days”', 'For punctuation say: “comma”, “period”, “new line”'],
};
