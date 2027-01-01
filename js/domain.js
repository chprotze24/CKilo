// Rechenkern von Kilocoach, übertragen aus core-domain (Kotlin). Reine Funktionen, keine Oberfläche, kein Speicher.
// Datumswerte sind "JJJJ-MM-TT"-Texte und meinen immer den logischen Tag (03:00 bis 03:00 Ortszeit).

export const C = {
  KCAL_PER_KG: 7700, DEFICIT_MIN: 100, DEFICIT_MAX: 500, DEFICIT_STEP: 25, DEFAULT_DEFICIT: 300,
  BASE_MIN: 1, BASE_MAX: 1.6, BASE_DEFAULT: 1.2, DAY_START_HOUR: 3,
  MAX_KCAL: 5000, MAX_NAME: 60, MAX_GRAMS: 2000, MAX_KCAL100: 900,
  DRINK_ML: [20, 100, 200, 330, 400, 500, 700, 750, 1000], MAX_DRINK_ML: 10000,
};

// ---------- Zeit ----------
const p2 = (n) => String(n).padStart(2, '0');
const utc = (d) => { const [y, m, t] = d.split('-').map(Number); return Date.UTC(y, m - 1, t); };
const iso = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`; };
export const addDays = (d, n) => iso(utc(d) + n * 864e5);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export function logicalDay(now = new Date()) {
  const cal = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;
  return now.getHours() < C.DAY_START_HOUR ? addDays(cal, -1) : cal;
}
export const weekday = (d) => (new Date(utc(d)).getUTCDay() + 6) % 7; // 0 = Montag
export const monday = (d) => addDays(d, -weekday(d));
export function isoWeek(d) {
  const thu = addDays(monday(d), 3);
  return 1 + Math.floor(daysBetween(`${thu.slice(0, 4)}-01-01`, thu) / 7);
}
export const weekSinceStart = (start, d) => Math.max(1, daysBetween(monday(start), monday(d)) / 7 + 1);

// ---------- Energie ----------
export const bmr = (sex, kg, cm, age) => 10 * kg + 6.25 * cm - 5 * age + (sex === 'MALE' ? 5 : -161);
export const ageAt = (birthYear, d) => Number(d.slice(0, 4)) - birthYear;
export const bmi = (kg, cm) => kg / (cm / 100) ** 2;
export const tdee = (b, factor, act) => Math.round(b * factor + act);
export const minIntake = (b) => Math.round(b - 200);
export const sixMonthLoss = (deficit) => deficit * 182 / C.KCAL_PER_KG;
export const minTargetWeight = (cm) => Math.ceil(18.5 * (cm / 100) ** 2 * 10 - 1e-9) / 10;
export const activityKcal = (met, b, min) => (met - 1) * b / 24 * min / 60;
export const snapFactor = (x) => (100 + Math.min(12, Math.max(0, Math.round((x - 1) / 0.05))) * 5) / 100;
export function maxDeficit(avgTdee, b, factor) {
  const diff = (avgTdee ?? b * factor) - minIntake(b);
  const value = Math.max(0, Math.min(C.DEFICIT_MAX, Math.floor(diff / C.DEFICIT_STEP) * C.DEFICIT_STEP));
  return { value, locked: value < C.DEFICIT_MIN };
}

// ---------- Gewichtstrend ----------
export function trendSeries(weights) {
  const byDay = new Map();
  for (const w of weights) byDay.set(w.date, [...(byDay.get(w.date) || []), w.kg]);
  const out = [];
  for (const date of [...byDay.keys()].sort()) {
    const v = byDay.get(date), mean = v.reduce((a, b) => a + b, 0) / v.length, prev = out.at(-1);
    const kg = prev ? prev.kg + (1 - 0.9 ** daysBetween(prev.date, date)) * (mean - prev.kg) : mean;
    out.push({ date, kg });
  }
  return out;
}
export function trendAt(d, series) {
  if (!series.length) return null;
  let hit = series[0];
  for (const p of series) if (p.date <= d) hit = p; else break;
  return hit.kg;
}
export function weeklyChange(today, weights) {
  const s = trendSeries(weights), from = addDays(today, -14);
  if (!s.length || s[0].date > from) return null;
  return (trendAt(today, s) - trendAt(from, s)) / 2;
}

// ---------- Tage und Wochen ----------
export function periodAt(d, periods) {
  const sorted = [...periods].sort((a, b) => a.validFrom < b.validFrom ? -1 : 1);
  return sorted.filter((p) => p.validFrom <= d).at(-1) || sorted[0] || null;
}
export const dayStatus = (isPast, hasIntake, kcal, min) => !isPast || !hasIntake ? 'OPEN' : kcal < min ? 'INVALID' : 'CLOSED';
const groupByDate = (list) => { const m = new Map(); for (const e of list) (m.get(e.date) || m.set(e.date, []).get(e.date)).push(e); return m; };

export function daySummaries(s, from, to, today) {
  const start = s.settings.startDate;
  if (!s.profile || !start || !s.periods.length || !s.weights.length) return [];
  const series = trendSeries(s.weights), met = new Map(s.activityTypes.map((t) => [t.id, t.met]));
  const food = groupByDate(s.intake), acts = groupByDate(s.activities), out = [];
  for (let d = from > start ? from : start; d <= to; d = addDays(d, 1)) {
    const trendKg = trendAt(d, series), b = bmr(s.profile.sex, trendKg, s.profile.heightCm, ageAt(s.profile.birthYear, d));
    const per = periodAt(d, s.periods);
    const act = (acts.get(d) || []).reduce((a, e) => a + activityKcal(met.get(e.typeId) ?? 1, b, e.durationMin), 0);
    const list = food.get(d) || [], intake = list.reduce((a, e) => a + e.kcal, 0);
    const total = tdee(b, per.baseFactor, act), min = minIntake(b);
    out.push({
      date: d, trendKg, bmr: b, baseFactor: per.baseFactor, targetDeficit: per.targetDeficit, activityKcal: act,
      tdee: total, intake, minIntake: min, balance: intake - total, hasIntake: list.length > 0,
      status: dayStatus(d < today, list.length > 0, intake, min),
    });
  }
  return out;
}
/** Tagesbudget: Verbrauch minus Zieldefizit, nie unter der Mindestzufuhr. */
export function remaining(d) {
  const budget = Math.max(d.tdee - d.targetDeficit, d.minIntake), left = budget - d.intake;
  return { budget, left, state: left > 0 ? 'LEFT' : d.intake <= d.tdee ? 'GOAL_USED' : 'OVER', toBalance: d.tdee - d.intake };
}
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
export function cumulative(days) {
  const c = days.filter((d) => d.status === 'CLOSED');
  if (!c.length) return { closed: 0, plan: 0, actual: 0, diff: 0, avg: null };
  const plan = -sum(c, (d) => d.targetDeficit), actual = sum(c, (d) => d.balance);
  return { closed: c.length, plan, actual, diff: actual - plan, avg: Math.round(actual / c.length) };
}
export function weekSummary(mon, days, start, today) {
  let n = 0;
  for (let i = 0; i < 7; i++) { const d = addDays(mon, i); if (d >= start && d <= today) n++; }
  const c = days.filter((d) => d.status === 'CLOSED' && d.date >= start && d.date <= today && monday(d.date) === mon);
  const enough = c.length >= 3, total = sum(c, (d) => d.balance);
  return { monday: mon, days: n, closed: c.length, enough, avg: enough ? Math.round(total / c.length) : null, sum: enough ? total : null };
}

// ---------- Serie und Tagesziel ----------
export const goalReached = (d) => d.status === 'CLOSED' && d.balance >= -500 && 100 * d.balance <= -80 * d.targetDeficit;
export function category(d) {
  if (d.status === 'OPEN') return null;
  if (d.status === 'INVALID') return 'INVALID';
  if (d.balance < -500) return 'VERY_LARGE_DEFICIT';
  if (goalReached(d)) return 'GOAL';
  if (d.balance < 0) return 'SLIGHT_DEFICIT';
  if (d.balance === 0) return 'BALANCED';
  return d.balance <= 200 ? 'SMALL_SURPLUS' : 'SURPLUS';
}
export function streak(days, today, start) {
  if (today <= start) return { state: 'NONE', days: 0 };
  const inn = new Set(days.filter((d) => d.status !== 'OPEN').map((d) => d.date));
  const run = (d) => { let n = 0; while (d >= start && inn.has(d)) { n++; d = addDays(d, -1); } return n; };
  const y = addDays(today, -1), yy = addDays(today, -2);
  if (inn.has(y)) return { state: 'RUNNING', days: run(y) };
  if (yy >= start && inn.has(yy)) return { state: 'WAITING', days: run(yy) };
  return { state: 'FRESH', days: 0 };
}
const MILES = [3, 7, 14, 30, 50, 100];
export const nextMilestone = (n) => MILES.find((m) => m > n) ?? (Math.floor(n / 100) + 1) * 100;
export const prevMilestone = (n) => n >= 100 ? Math.floor(n / 100) * 100 : MILES.filter((m) => m <= n).at(-1) || 0;
export function weekTended(days, mon, start, today) {
  const size = [0, 1, 2, 3, 4, 5, 6].filter((i) => addDays(mon, i) >= start).length;
  if (!size) return false;
  return days.filter((d) => monday(d.date) === mon && d.date < today && d.status !== 'OPEN').length >= Math.min(5, size);
}

// ---------- Prognose ----------
const daysFor = (kg, rate) => Math.ceil(kg * C.KCAL_PER_KG / rate - 1e-9);
export function planForecast(trend, target, deficit, today) {
  if (deficit <= 0) return null;
  if (trend <= target) return { reached: true };
  const n = daysFor(trend - target, deficit);
  return { date: addDays(today, n), days: n };
}
export function actualForecast(days, trend, target, today) {
  if (trend <= target) return { kind: 'REACHED' };
  const from = addDays(today, -28), b = days.filter((d) => d.status === 'CLOSED' && d.date >= from && d.date < today).map((d) => d.balance);
  if (b.length < 7) return { kind: 'TOO_LITTLE' };
  const mean = sum(b, (x) => x) / b.length;
  if (mean >= 0) return { kind: 'NOT_REACHABLE' };
  const se = Math.sqrt(sum(b, (x) => (x - mean) ** 2) / (b.length - 1)) / Math.sqrt(b.length), diff = trend - target;
  const at = (r) => addDays(today, daysFor(diff, r));
  return { kind: 'RANGE', mid: at(-mean), earliest: at(-mean + se), latest: mean + se >= 0 ? null : at(-mean - se) };
}

// ---------- Mahlzeit aus Zutaten ----------
// comp = { name, components:[{id,name,grams,kcal100,locked,source,code}], total, portion, factor, totalOpen, base:{components,total}, editable, fallbackKcal, nextId }
export function largestRemainder(total, weights) {
  if (!weights.length) return [];
  const s = sum(weights, (x) => x);
  if (!s) return weights.map((_, i) => Math.floor(total / weights.length) + (i < total % weights.length ? 1 : 0));
  const fl = weights.map((w) => Math.floor(total * w / s)), rest = weights.map((w) => total * w % s);
  const left = total - sum(fl, (x) => x);
  weights.map((_, i) => i).sort((a, b) => rest[b] - rest[a] || a - b).slice(0, left).forEach((i) => fl[i]++);
  return fl;
}
export const componentKcal = (c) => Math.round(c.grams * c.kcal100 / 100);
export const mealKcal = (m) => m.editable ? Math.round(sum(m.components, (c) => c.grams * c.kcal100 / 100)) : Math.round(m.factor * (m.fallbackKcal || 0));
export function mealFrom(name, comps, fallbackKcal = null) {
  const components = comps.map((c, i) => ({ id: `c${i}`, locked: false, source: 'AI', code: null, ...c }));
  const total = sum(components, (c) => c.grams);
  return { name, components, total, portion: 'MEDIUM', factor: 1, totalOpen: false, base: { components, total },
    editable: fallbackKcal == null, fallbackKcal, nextId: components.length };
}
const lockedSum = (m) => sum(m.components.filter((c) => c.locked), (c) => c.grams);
function distribute(m, total) {
  const free = m.components.filter((c) => !c.locked);
  if (!free.length) return m;
  const share = largestRemainder(total - lockedSum(m), free.map((c) => c.grams));
  const by = new Map(free.map((c, i) => [c.id, share[i]]));
  return { ...m, components: m.components.map((c) => by.has(c.id) ? { ...c, grams: by.get(c.id) } : c) };
}
const withTotal = (m, g) => { const t = Math.max(g, lockedSum(m)); return distribute({ ...m, total: t }, t); };
export const totalEditable = (m) => m.editable && m.components.some((c) => !c.locked);
export function maxGramsFor(m, id) {
  if (m.totalOpen || !m.components.some((c) => c.id !== id && !c.locked)) return Infinity;
  return m.total - sum(m.components.filter((c) => c.id !== id && c.locked), (c) => c.grams);
}
export function setGrams(m, id, grams) {
  if (!m.editable || !m.components.some((c) => c.id === id)) return { meal: m, clamped: null };
  const max = maxGramsFor(m, id), g = Math.min(Math.max(0, grams), max);
  const edited = { ...m, components: m.components.map((c) => c.id === id ? { ...c, grams: g, locked: true } : c) };
  if (m.totalOpen) return { meal: { ...edited, total: sum(edited.components, (c) => c.grams), portion: 'ADJUSTED' }, clamped: null };
  const free = m.components.some((c) => c.id !== id && !c.locked);
  const total = free ? m.total : sum(edited.components, (c) => c.grams);
  return { meal: free ? distribute({ ...edited, total }, total) : { ...edited, total }, clamped: g < grams ? g : null };
}
export const setTotal = (m, g) => totalEditable(m) ? { ...withTotal(m, g), portion: 'ADJUSTED' } : m;
export const toggleLock = (m, id) => ({ ...m, components: m.components.map((c) => c.id === id ? { ...c, locked: !c.locked } : c) });
export function addComponent(m, c) {
  let n = m.nextId;
  while (m.components.some((x) => x.id === `c${n}`)) n++;
  return { ...m, components: [...m.components, { code: null, ...c, id: `c${n}`, locked: true }], total: m.total + c.grams, nextId: n + 1 };
}
export function removeComponent(m, id) {
  const c = m.components.find((x) => x.id === id);
  return !c || m.components.length <= 1 ? m : { ...m, components: m.components.filter((x) => x !== c), total: m.total - c.grams };
}
export const setFood = (m, id, patch) => ({ ...m, components: m.components.map((c) => c.id === id ? { ...c, ...patch } : c) });
export function applyPortion(m, portion, factor) {
  if (!m.editable) return { ...m, portion, factor };
  return { ...withTotal(m, Math.round(factor * m.base.total)), portion, factor };
}
export const resetMeal = (m) => ({ ...m, components: m.base.components.map((c) => ({ ...c, locked: false })), total: m.base.total,
  portion: 'MEDIUM', factor: 1, totalOpen: false, nextId: m.base.components.length });
export function rebased(m) {
  if (!m.editable) return m;
  const components = m.components.map((c) => ({ ...c, locked: false }));
  return { ...m, components, base: { components, total: m.total }, portion: 'MEDIUM', factor: 1, totalOpen: false };
}

// ---------- Eingaben ----------
export function parseNum(t) {
  const s = String(t ?? '').trim().replace(',', '.');
  return /^\d{1,9}(\.\d{1,6})?$/.test(s) ? Number(s) : null;
}
export const parseInt10 = (t) => /^\d{1,9}$/.test(String(t ?? '').trim()) ? Number(t) : null;
export const round1 = (x) => Math.round((x + 1e-9) * 10) / 10;
export const drinkKcal = (liters, perLiter) => Math.round(liters * perLiter);
export const addMl = (liters, ml) => Math.min(Math.round(liters * 1000) + ml, C.MAX_DRINK_ML) / 1000;

// ---------- Lebensmittelsuche ----------
export const normalize = (t) => t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^\p{L}\p{Nd}]+/gu, ' ').trim();
export const words = (t) => normalize(t).split(' ').filter(Boolean);
const PREPARED = ['gekocht', 'gegart', 'gebraten', 'zubereitet'], CONNECT = new Set(['mit', 'in', 'auf', 'und']);
const content = (w) => w.length > 2 && !/^\d+$/.test(w);
export const food = (code, name, kcal) => { const norm = normalize(name); return { code, name, kcal, norm, words: norm.split(' ') }; };
function plain(q, f) {
  const con = f.words.findIndex((w) => CONNECT.has(w));
  if (con >= 0 && q.every((x) => f.words.findIndex((w) => w.startsWith(x)) > con)) return false;
  if (q.some((x) => !f.words.some((w) => w === x || (w.startsWith(x) && w.length - x.length < 6)))) return false;
  for (const tok of f.name.split(/[\s,;()/]+/)) {
    if (!tok.includes('-')) continue;
    const hits = words(tok).map((part) => q.some((x) => part.startsWith(x)));
    if (hits.some(Boolean) && !hits.every(Boolean)) return false;
  }
  return true;
}
export function rank(query, foods, strict = false) {
  const q = words(query);
  if (!q.length) return [];
  const key = (f) => [-q.filter((x) => f.words.includes(x)).length, f.words.findIndex((w) => q.some((x) => w.startsWith(x))),
    Math.max(0, f.words.filter(content).length - q.length), f.words.some((w) => PREPARED.some((p) => w.startsWith(p))) ? 0 : 1, f.norm.length];
  return foods.filter((f) => q.every((x) => f.words.some((w) => w.startsWith(x))) && (!strict || plain(q, f)))
    .map((f) => ({ f, k: key(f) }))
    .sort((a, b) => { for (let i = 0; i < 5; i++) if (a.k[i] !== b.k[i]) return a.k[i] - b.k[i]; return a.f.code < b.f.code ? -1 : 1; })
    .map((x) => x.f);
}
/** Kandidaten wie die Volltextsuche des Originals: alle Wörter als Wortanfang, kurze Namen zuerst, begrenzt. */
export function candidates(query, foods, limit) {
  const q = words(query);
  if (!q.length) return [];
  return foods.filter((f) => q.every((x) => f.words.some((w) => w.startsWith(x))))
    .sort((a, b) => a.norm.length - b.norm.length || (a.code < b.code ? -1 : 1)).slice(0, limit);
}
// Übliche Namen, die im BLS anders heißen.
const ALIAS = [[/kaiserschmarrn/g, 'kaiserschmarren'], [/spag?h?etti|nudeln|pasta/g, 'teigwaren'], [/bolognese/g, 'bologneser'], [/kaesespaetzle/g, 'kaese spaetzle'], [/pommes(?! frites)/g, 'pommes frites']];
export const isDish = (f) => /^[XY]/.test(f.code);
/** Freie Suche in der eingebauten Liste; findet sie wenig, auch mit den BLS-Namen und in zusammengesetzten Wörtern (Eierteigwaren). */
export function searchFoods(query, foods, limit) {
  const first = rank(query, candidates(query, foods, 200)), alt = words(ALIAS.reduce((q, [a, b]) => q.replace(a, b), normalize(query)));
  if (first.length >= 3 || !alt.length) return first.slice(0, limit);
  const more = foods.filter((f) => !first.includes(f) && alt.every((w) => f.norm.includes(w))).sort((a, b) => a.norm.length - b.norm.length || (a.code < b.code ? -1 : 1));
  return [...first, ...more].slice(0, limit);
}
export const bestMatch = (name, foods) => rank(name, candidates(name, foods, 50), true)[0] || null;

// ---------- KI-Antwort ----------
function braceEnd(t, start) {
  let depth = 0, str = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (esc) esc = false;
    else if (str) { if (c === '\\') esc = true; else if (c === '"') str = false; }
    else if (c === '"') str = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}
const looseNum = (v) => typeof v === 'number' ? v : typeof v === 'string' ? Number((v.match(/-?\d+(?:[.,]\d+)?/) || ['NaN'])[0].replace(',', '.')) : NaN;
/** Liefert { name, components } oder { name, kcal }, sonst null. */
export function parseEstimate(text) {
  let obj = null;
  for (let i = text.indexOf('{'); i >= 0 && !obj; i = text.indexOf('{', i + 1)) {
    const e = braceEnd(text, i);
    if (e > 0) try { obj = JSON.parse(text.slice(i, e + 1)); } catch { /* nächste Klammer */ }
  }
  const name = typeof obj?.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;
  const components = (Array.isArray(obj.components) ? obj.components : []).flatMap((c) => {
    const n = typeof c?.name === 'string' ? c.name.trim() : '', g = Math.round(looseNum(c?.grams)), k = looseNum(c?.kcalPer100g);
    return n && n.length <= C.MAX_NAME && g >= 1 && g <= C.MAX_GRAMS && k >= 0 && k <= C.MAX_KCAL100 ? [{ name: n, grams: g, kcal100: k }] : [];
  }).slice(0, 15);
  if (components.length) {
    const kcal = Math.round(sum(components, (c) => c.grams * c.kcal100 / 100));
    return sum(components, (c) => c.grams) <= 3000 && kcal >= 1 && kcal <= C.MAX_KCAL ? { name, components } : null;
  }
  const kcal = Math.round(looseNum(obj.kcal));
  return kcal >= 1 && kcal <= C.MAX_KCAL ? { name, components: [], kcal } : null;
}
/** Zuletzt Gegessenes ohne Getränke: jeder Name einmal, mit der zuletzt eingetragenen Menge, neueste zuerst. */
export function recentFoods(intake, limit) {
  const seen = new Set();
  return intake.map((e, i) => [e, i]).filter(([e]) => e.source !== 'DRINK').sort((a, b) => (b[0].ts || 0) - (a[0].ts || 0) || b[1] - a[1])
    .map(([e]) => e).filter((e) => { const k = normalize(e.name); return !seen.has(k) && seen.add(k); }).slice(0, limit);
}

// ---------- Produktliste ----------
const fold = (t) => t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{Nd}\n\t]+/gu, ' ');
/** Liest die Produktliste; wirft, wenn sie unvollständig ist. */
export function parseProducts(text) {
  const nl = text.indexOf('\n'), [magic, version, date, count] = text.slice(0, nl).split('\t');
  const body = text.slice(nl + 1).replace(/\n$/, ''), lines = body.split('\n');
  if (magic !== 'kilocoach-produkte' || version !== '1' || lines.length !== Number(count)) throw new Error('Die Produktliste ist unvollständig. Versuch es noch einmal.');
  const item = (i) => { const [name, brand, qty, kcal, serving, code] = lines[i].split('\t'); return { name, brand, qty, kcal100: Number(kcal), serving: Number(serving) || null, code }; };
  return { date, lines, hay: fold(body).split('\n'), item };
}
/** Alle Suchwörter müssen in Name oder Marke stehen. Ganze Wörter vor Wortanfängen vor Wortteilen, danach nach Beliebtheit. */
export function searchList(l, query, limit = 60) {
  const q = fold(query).replace(/[\n\t]/g, ' ').split(' ').filter(Boolean), hits = [];
  if (!q.length) return [];
  for (let i = 0; i < l.hay.length; i++) {
    const line = l.hay[i]; let ok = true;
    for (const w of q) if (!line.includes(w)) { ok = false; break; }
    if (!ok) continue;
    const t = ` ${line.split('\t', 2).join(' ')} `; let score = 0;
    for (const w of q) { const s = t.includes(` ${w} `) ? 0 : t.includes(` ${w}`) ? 1 : t.includes(w) ? 3 : -1; if (s < 0) { ok = false; break; } score += s; }
    if (ok) hits.push([score, i]);
  }
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map((h) => l.item(h[1]));
}
/** Open-Food-Facts-Antwort: { name, kcal100|null, serving } oder null (nicht gefunden). */
export function parseProduct(r) {
  if (String(r?.status) === '0' || !r?.product) return null;
  const p = r.product, n = p.nutriments || {}, txt = (v) => typeof v === 'string' && v.trim() ? v.trim() : null;
  const num = (v) => { const x = typeof v === 'number' ? v : typeof v === 'string' ? Number((v.match(/^\s*(\d+(?:[.,]\d+)?)/) || [])[1]?.replace(',', '.') ?? NaN) : NaN; return x >= 0 && Number.isFinite(x) ? x : null; };
  const kj = num(n['energy_100g']), serving = Math.round(num(p.serving_quantity) || 0);
  return { name: txt(p.product_name_de) || txt(p.product_name) || '', kcal100: num(n['energy-kcal_100g']) ?? (kj == null ? null : kj / 4.184), serving: serving || null };
}
