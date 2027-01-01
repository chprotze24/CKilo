// Oberfläche von Kilocoach: Ansichten als HTML-Texte, Klicks über data-a, Formulare über data-f.
import * as D from './domain.js';
import * as S from './store.js';
import { estimate, prepareImage, PROVIDERS } from './ai.js';
import { startScan, scanFile, lookup } from './scan.js';
import { findProducts, findCode } from './products.js';

const { C } = D, $ = (q, el = document) => el.querySelector(q);
const view = $('#view'), tabsEl = $('#tabs'), sheetEl = $('#sheet'), toastEl = $('#toast');
let st = S.emptyState(), keys = { gemini: '', openrouter: '' };
let today = D.logicalDay(), day = today, tab = 'start', page = null, from = null, foodTab = 'manual', range = 28;
let draft = null, photo = null, allRecent = false, stopScan = null, foods = null, sheetCtx = null, extraDrinks = new Set();
const uid = () => crypto.randomUUID();

// ---------- Anzeige ----------
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const nf = (n, d = 0) => (Math.abs(n) < 0.5 / 10 ** d ? 0 : n).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
const kcal = (n) => `${nf(n)} kcal`;
const signed = (n) => n === 0 ? '±0' : (n > 0 ? '+' : '') + nf(n);
const liters = (ml) => (ml / 1000).toLocaleString('de-DE', { maximumFractionDigits: 3 });
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const dm = (d) => `${d.slice(8)}.${d.slice(5, 7)}.`, dmy = (d) => dm(d) + d.slice(0, 4);
const dayName = (d) => (d === today ? 'Heute, ' : d === D.addDays(today, -1) ? 'Gestern, ' : '') + `${DAYS[D.weekday(d)]} ${dm(d)}`;
const tone = (s) => s.status === 'INVALID' || s.balance < -500 ? 'mute' : s.balance < 0 ? 'good' : s.balance > 0 ? 'over' : '';
const toneVar = (s) => ({ mute: 'var(--mute)', good: 'var(--good)', over: 'var(--over)', '': 'var(--ink)' })[tone(s)];
const PATH = {
  start: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>', food: '<path d="M7 3v7a2 2 0 0 1-4 0V3M5 12v9M19 21V3c-3 1-4 4-4 8h4"/>', act: '<circle cx="14" cy="4.5" r="1.8"/><path d="m7 21 3-6-2-3 4-4 3 3h4M12 14l3 3v4"/>',
  weight: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9a6 6 0 0 1 8 0l-2 3h-4z"/>', more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  MANUAL: '<path d="M6 3h9l4 4v14H6zM9 12h6M9 16h6"/>', PHOTO: '<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.2"/>', BARCODE: '<path d="M4 6v12M8 6v12M11 6v12M15 6v12M17.500 6v12M20.500 6v12"/>', DRINK: '<path d="M6 4h12l-2 16H8zM7 10h10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', star: '<path d="m12 4 2.500 5.200 5.700.7-4.200 3.900 1.100 5.600L12 16.600l-5.100 2.800L8 13.800 3.800 9.900l5.700-.7z"/>', edit: '<path d="m5 19 1-4L16 5l3 3L9 18z"/>', trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
  lock: '<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/>', open: '<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 5.800-1"/>', search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>', left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>', undo: '<path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10"/>',
};
const ic = (n, fill) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"${fill ? ' style="fill:currentColor"' : ''}>${PATH[n]}</svg>`;
const btn = (a, label, cls = '', data = '') => `<button type="button" class="btn ${cls}" data-a="${a}" ${data}>${label}</button>`;
const ib = (a, icon, label, id = '', on = false) => `<button type="button" class="icon${on ? ' on' : ''}" data-a="${a}" data-id="${esc(id)}" aria-label="${esc(label)}">${ic(icon, on && icon === 'star')}</button>`;
const field = (label, name, value = '', attrs = '') => `<label>${label}<input name="${name}" value="${esc(value)}" autocomplete="off" ${attrs}></label>`;
const INT = 'inputmode="numeric"', DEC = 'inputmode="decimal"';
const back = () => `<button type="button" class="back" data-a="back">${ic('left')}Zurück</button>`;
const seg = (a, opts, cur) => `<div class="seg">${opts.map(([v, l]) => `<button type="button" data-a="${a}" data-id="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>`;
const dayNav = () => `<div class="day"><button type="button" class="icon" data-a="prev" aria-label="Voriger Tag" ${day <= st.settings.startDate ? 'disabled style="opacity:.3"' : ''}>${ic('left')}</button>
  <div class="date">${dayName(day)}<input class="pick" type="date" data-i="pickDay" aria-label="Tag wählen" value="${day}" min="${st.settings.startDate}" max="${today}"></div>
  <button type="button" class="icon" data-a="next" aria-label="Nächster Tag" ${day >= today ? 'disabled style="opacity:.3"' : ''}>${ic('right')}</button></div>`;

function toast(msg, undo) {
  clearTimeout(toast.t);
  toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button" data-a="undo">Rückgängig</button>' : ''}`;
  toast.undo = undo; toastEl.classList.add('on');
  toast.t = setTimeout(() => { toastEl.classList.remove('on'); toast.undo = null; }, undo ? 7000 : 3500);
}
/** Ändert den Zustand, speichert ihn und zeichnet neu. Mit undo merkt sich die Meldung den Stand davor. */
function change(fn, msg, undo = false) {
  const before = undo ? structuredClone(st) : null;
  if (toast.undo) { toastEl.classList.remove('on'); toast.undo = null; }
  fn(st); persist(); render();
  if (msg) toast(msg, before);
}
const persist = () => S.put('state', st).catch(() => toast('Speichern fehlgeschlagen. Ist der Speicher des iPhones voll?'));
function sheet(html, ctx = {}) { sheetCtx = ctx; sheetEl.innerHTML = `<button type="button" class="icon x" data-a="close" aria-label="Schließen">${ic('close')}</button>${html}`; if (!sheetEl.open) sheetEl.showModal(); sheetEl.scrollTop = 0; }
const closeSheet = () => { if (sheetEl.open) sheetEl.close(); };
sheetEl.addEventListener('close', () => { stopScan?.(); stopScan = null; sheetEl.innerHTML = ''; sheetCtx = null; });
sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });
const setErr = (f, t) => { $('.err', f).textContent = t || ''; return !t; };
function go(t, p = null) { from = { tab, page }; tab = t; page = p; render(); scrollTo(0, 0); }

// ---------- Rechnen über den Zustand ----------
const summaries = (a, b) => D.daySummaries(st, a, b, today);
const one = (d) => summaries(d, d)[0];
const period = () => D.periodAt(today, st.periods);
const foodOn = (d) => st.intake.filter((e) => e.date === d);
const sorted = (l) => [...l].sort((a, b) => a.name.localeCompare(b.name, 'de'));
const nameTaken = (list, name, id) => list.some((x) => x.id !== id && x.name.trim().toLowerCase() === name.toLowerCase());
function checkName(name, list, id) {
  const n = name.trim();
  if (!n) return 'Bitte einen Namen eingeben.';
  if (n.length > C.MAX_NAME) return `Der Name darf höchstens ${C.MAX_NAME} Zeichen haben.`;
  return list && nameTaken(list, n, id) ? 'Diesen Namen gibt es schon.' : '';
}
const checkKcal = (t) => { const n = D.parseInt10(t); return n >= 1 && n <= C.MAX_KCAL ? '' : 'Kalorien: ganze Zahl von 1 bis 5000.'; };
function setPeriod(patch) {
  const cur = period(), next = { ...cur, ...patch, validFrom: today };
  if (next.baseFactor === cur.baseFactor && next.targetDeficit === cur.targetDeficit) return;
  change((s) => { s.periods = [...s.periods.filter((p) => p.validFrom !== today), next]; });
}
function deficitMax() {
  const l = summaries(D.addDays(today, -13), today), cur = l.at(-1), c = l.filter((d) => d.status === 'CLOSED');
  return D.maxDeficit(c.length ? c.reduce((a, d) => a + d.tdee, 0) / c.length : null, cur.bmr, cur.baseFactor);
}
async function loadFoods() {
  if (foods) return foods;
  const t = await (await fetch('data/bls_4_0.tsv')).text();
  return foods = t.split('\n').slice(1).filter((l) => l.trim()).map((l) => { const [c, n, k] = l.split('\t'); return D.food(c, n, Number(k)); });
}

// ---------- Grafiken ----------
const pol = (cx, cy, r, a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
function ring(s) {
  const top = Math.max(s.tdee, s.intake, 1), base = s.bmr * s.baseFactor;
  const arc = (r, a, b, col) => b - a < 0.002 ? '' : `<circle cx="80" cy="80" r="${r}" pathLength="100" fill="none" stroke="${col}" stroke-width="12" stroke-dasharray="${((b - a) * 100).toFixed(2)} 100" stroke-dashoffset="${(-a * 100).toFixed(2)}" transform="rotate(-90 80 80)"/>`;
  return `<svg viewBox="0 0 160 160" role="img" aria-label="Bilanz ${signed(s.balance)} kcal, Verbrauch ${nf(s.tdee)}, Zufuhr ${nf(s.intake)}">
  ${[70, 55].map((r) => `<circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--fill)" stroke-width="12"/>`).join('')}
  ${arc(70, 0, base / top, 'var(--base)')}${arc(70, base / top, s.tdee / top, 'var(--act)')}${arc(55, 0, s.intake / top, 'var(--food)')}
  <text x="80" y="82" text-anchor="middle" font-size="24" font-weight="750" fill="${toneVar(s)}">${signed(s.balance)}</text>
  <text x="80" y="100" text-anchor="middle" font-size="13" fill="var(--mute)">von ${nf(s.tdee)}</text></svg>`;
}
function fan(days, mon) {
  const by = new Map(days.map((d) => [d.date, d])), cx = 100, cy = 104, r0 = 26, r1 = 80;
  const sector = (a, b, ri, ro) => `M${pol(cx, cy, ri, a)}L${pol(cx, cy, ro, a)}A${ro} ${ro} 0 0 1 ${pol(cx, cy, ro, b)}L${pol(cx, cy, ri, b)}A${ri} ${ri} 0 0 0 ${pol(cx, cy, ri, a)}Z`;
  let out = '';
  for (let i = 0; i < 7; i++) {
    const d = D.addDays(mon, i), s = by.get(d), a = Math.PI + i * Math.PI / 7 + 0.022, b = Math.PI + (i + 1) * Math.PI / 7 - 0.022, now = d === today;
    if (s && (s.status !== 'OPEN' || (now && s.hasIntake))) {
      const f = Math.min(1, Math.max(0.1, Math.abs(s.balance) / (2 * (s.targetDeficit || 300))));
      out += `<path d="${sector(a, b, r0, r0 + (r1 - r0) * f)}" fill="${toneVar(s)}"/>`;
    }
    out += `<path d="${sector(a, b, r0, r1)}" fill="none" stroke="${now ? 'var(--ink)' : 'var(--line)'}" stroke-width="${now ? 3 : 1.5}"/>`;
    const m = (a + b) / 2;
    out += `<text x="${(cx + 91 * Math.cos(m)).toFixed(1)}" y="${(cy + 91 * Math.sin(m) + 5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="${now ? 750 : 500}" fill="var(${now ? '--ink' : '--mute'})">${DAYS[i]}</text>`;
  }
  return `<svg viewBox="0 0 200 110" aria-hidden="true">${out}</svg>`;
}
function weightChart() {
  const a = range === 0 ? st.settings.startDate : D.addDays(today, -range), pts = st.weights.filter((w) => w.date >= a);
  if (!pts.length) return '<p class="mute">Keine Messung in diesem Zeitraum.</p>';
  const series = D.trendSeries(st.weights), first = pts.map((p) => p.date).sort()[0];
  const line = [...(series[0].date < a ? [{ date: a, kg: D.trendAt(a, series) }] : []), ...series.filter((p) => p.date >= a)];
  if (line.at(-1).date < today) line.push({ date: today, kg: line.at(-1).kg });
  const x0 = line[0].date < first ? line[0].date : first, span = Math.max(1, D.daysBetween(x0, today)), all = [...pts, ...line].map((p) => p.kg);
  const lo = Math.floor(Math.min(...all) - 0.3), hi = Math.ceil(Math.max(...all) + 0.3), X = (d) => 34 + 296 * D.daysBetween(x0, d) / span, Y = (k) => 12 + 150 * (hi - k) / (hi - lo);
  const step = Math.max(1, Math.ceil((hi - lo) / 5)); let grid = '';
  for (let k = lo; k <= hi; k += step) grid += `<path d="M34 ${Y(k)}H330" stroke="var(--line)"/><text x="28" y="${Y(k) + 4}" text-anchor="end" font-size="12" fill="var(--mute)">${k}</text>`;
  return `<svg viewBox="0 0 340 188" style="width:100%;display:block" role="img" aria-label="Gewichtsverlauf mit Trend">${grid}
  <polyline points="${line.map((p) => `${X(p.date).toFixed(1)},${Y(p.kg).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--base)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
  ${pts.map((p) => `<circle cx="${X(p.date).toFixed(1)}" cy="${Y(p.kg).toFixed(1)}" r="4" fill="var(--food)" stroke="var(--card)" stroke-width="1.500"/>`).join('')}
  <text x="34" y="184" font-size="12" fill="var(--mute)">${dm(x0)}</text><text x="330" y="184" text-anchor="end" font-size="12" fill="var(--mute)">${dm(today)}</text></svg>
  <div class="legend"><span><i style="background:var(--food)"></i>Messung</span><span><i style="background:var(--base)"></i>Trend</span></div>`;
}

// ---------- Ansichten ----------
const V = {};
V.onboarding = () => `<h1>Willkommen bei Kilocoach</h1>
  ${navigator.standalone === false && /iPhone|iPad/.test(navigator.userAgent) ? `<div class="hint"><div><b>Erst auf den Home-Bildschirm</b><br><small>Tippe in Safari auf Teilen und dann auf „Zum Home-Bildschirm“. Öffne Kilocoach danach von dort, denn die Daten aus Safari werden nicht übernommen.</small></div></div>` : ''}
  <form class="card" data-f="onboard"><p class="mute" style="margin-bottom:14px">Aus diesen Angaben berechnet die App deinen Grundumsatz. Sie bleiben auf deinem iPhone.</p>
  <div class="two">${field('Größe (cm)', 'height', '', INT)}${field('Geburtsjahr', 'year', '', INT)}</div>
  <label>Geschlecht<select name="sex"><option value="">Bitte wählen</option><option value="MALE">männlich</option><option value="FEMALE">weiblich</option></select></label>
  ${field('Gewicht (kg)', 'kg', '', DEC)}<p class="err" role="alert"></p><button class="btn main wide">Loslegen</button></form>
  <label class="btn wide" style="position:relative">Sicherung laden<input type="file" accept=".json,application/json" data-i="import"></label>
  <p><small>Kilocoach ersetzt keine ärztliche oder ernährungsfachliche Beratung.</small></p>`;

function leftCard(s) {
  const r = D.remaining(s), pct = Math.min(100, 100 * s.intake / r.budget);
  const [cap, num, sub] = r.state === 'LEFT' ? ['Heute noch übrig', r.left, s.targetDeficit ? `Dein Ziel von ${nf(s.targetDeficit)} kcal Defizit ist schon eingerechnet.` : 'Bis zu deinem Verbrauch, ohne Zieldefizit.']
    : r.state === 'GOAL_USED' ? ['Tagesbudget aufgebraucht', 0, r.toBalance > 0 ? `Bis zu deinem Verbrauch sind es noch ${kcal(r.toBalance)}.` : 'Zufuhr und Verbrauch sind genau gleich.']
    : ['Heute über deinem Verbrauch', -r.toBalance, 'Ein einzelner Tag macht wenig aus, der Wochenschnitt zählt.'];
  return `<button type="button" class="card left" data-a="check" data-id="${today}"><span class="cap">${cap}</span><span class="huge num">${nf(num)} <small>kcal</small></span>
    <span class="bar"><i style="width:${pct.toFixed(1)}%"></i></span><span class="row between num"><small>${nf(s.intake)} gegessen</small><small>Budget ${nf(r.budget)}</small></span><small>${sub}</small></button>`;
}
const STREAK_TEXT = { GOAL: 'Tagesziel gestern erreicht. Stark!', SLIGHT_DEFICIT: 'Gestern leicht im Minus. Weiter so.', BALANCED: 'Gestern genau ausgeglichen.', SMALL_SURPLUS: 'Gestern etwas mehr gegessen. Halb so wild.',
  SURPLUS: 'Gestern war es mehr. Heute geht es wieder auf Kurs.', VERY_LARGE_DEFICIT: 'Gestern war das Defizit sehr groß. Iss heute ausreichend.', INVALID: 'Gestern war die Zufuhr sehr niedrig, der Tag zählt nicht. Fehlt noch ein Eintrag?' };
V.start = () => {
  const start = st.settings.startDate, all = summaries(start, today), now = all.at(-1), mon = D.monday(today), week = all.filter((d) => d.date >= mon), ws = D.weekSummary(mon, all, start, today);
  const open = all.filter((d) => d.status === 'OPEN' && d.date < today && d.date >= D.addDays(today, -7));
  const last = st.weights.map((w) => w.date).sort().at(-1), since = D.daysBetween(last, today);
  const sk = D.streak(all, today, start), y = all.at(-2), next = D.nextMilestone(sk.days), prev = D.prevMilestone(sk.days);
  const line = sk.state === 'WAITING' ? 'Gestern fehlt noch. Trag nach, dann läuft die Serie weiter.' : sk.state === 'FRESH' ? 'Trag heute etwas ein und starte eine neue Serie.' : STREAK_TEXT[y && D.category(y)] || '';
  const by = new Map(week.map((d) => [d.date, d]));
  return `<h1>Woche ${D.weekSinceStart(start, today)}</h1>${leftCard(now)}
  ${open.length ? `<button type="button" class="hint" data-a="check" data-id="${open[0].date}"><span class="grow">${open.length === 1 ? '1 Vortag' : `${open.length} Vortage`} ohne Einträge</span>${ic('right')}</button>` : ''}
  ${since >= 2 ? `<button type="button" class="hint" data-a="addWeight"><span class="grow">Letzte Messung vor ${since} Tagen.<br><b>Gewicht eintragen</b></span>${ic('right')}</button>` : ''}
  <section class="card"><div class="duo">
    <button type="button" data-a="page" data-id="weeks"><span class="cap">Diese Woche</span>${fan(week, mon)}<div class="big num ${ws.enough ? '' : 'mute'}" style="margin-top:6px">${ws.enough ? `⌀ ${signed(ws.avg)}` : '⌀ –'}</div><small>KW ${D.isoWeek(today)}, ${ws.closed} von ${ws.days} Tagen${ws.enough ? '' : '<br>zu wenig Daten'}</small></button>
    <button type="button" data-a="check" data-id="${today}"><span class="cap">Heute</span>${ring(now)}<small style="display:block;margin-top:8px">Bilanz bisher</small></button></div>
    <div class="legend"><span><i style="background:var(--base)"></i>Grundverbrauch</span><span><i style="background:var(--act)"></i>Aktivität</span><span><i style="background:var(--food)"></i>Zufuhr</span></div></section>
  <section class="card"><div class="three">${btn('quick', 'Mahlzeit', 'main', 'data-id="food"')}${btn('quick', 'Getränk', '', 'data-id="drink"')}${btn('quick', 'Aktivität', '', 'data-id="act"')}</div>
    <div style="margin-top:8px">${btn('check', 'Tagescheck', 'wide', `data-id="${today}"`)}</div></section>
  ${sk.state === 'NONE' ? '' : `<section class="card"><div class="row between"><h2>Serie</h2><b class="num">${sk.days} ${sk.days === 1 ? 'Tag' : 'Tage'}</b></div>
    <div class="row" style="margin-top:10px"><small>${prev}</small><div class="bar"><i style="width:${100 * (sk.days - prev) / (next - prev)}%"></i></div><small>${next}</small></div>
    <div class="dots">${DAYS.map((n, i) => { const d = D.addDays(mon, i), s = by.get(d), done = s && s.status !== 'OPEN'; const dot = `<b style="${done ? `background:${toneVar(s)};border-color:${toneVar(s)}` : d === today ? 'border-color:var(--ink)' : s ? 'border-style:dashed;border-color:var(--mute)' : 'opacity:.5'}"></b>${n}`;
      return s && d < today ? `<button type="button" data-a="check" data-id="${d}" aria-label="${dayName(d)}, ${done ? signed(s.balance) + ' kcal' : 'ohne Einträge'}">${dot}</button>` : `<span>${dot}</span>`; }).join('')}</div>
    <p style="margin-top:8px"><small>${line}</small></p>${D.weekTended(all, mon, start, today) ? '<span class="chip">Woche gepflegt</span>' : ''}</section>`}`;
};
V.weeks = () => {
  const start = st.settings.startDate, all = summaries(start, today), c = D.cumulative(all); let out = '';
  for (let mon = D.monday(today); mon >= D.monday(start); mon = D.addDays(mon, -7)) {
    const w = D.weekSummary(mon, all, start, today), l = all.filter((d) => D.monday(d.date) === mon), by = new Map(l.map((d) => [d.date, d])), goals = l.filter(D.goalReached).length;
    out += `<section class="card"><h2>KW ${D.isoWeek(mon)} <small style="font-weight:400">${dm(mon)} bis ${dm(D.addDays(mon, 6))}</small></h2>
    <p class="num">${w.enough ? `⌀ ${signed(w.avg)} kcal am Tag, Summe ${signed(w.sum)} kcal` : 'Zu wenig Daten'}<br><small>${w.closed} von ${w.days} Tagen zählen</small></p>
    <div class="dots num">${DAYS.map((n, i) => { const d = D.addDays(mon, i), s = by.get(d); const v = !s || d >= today ? '' : s.status === 'OPEN' ? '·' : signed(s.balance) + (s.status === 'INVALID' ? '!' : '');
      return s && d < today ? `<button type="button" data-a="check" data-id="${d}" aria-label="${dayName(d)}">${n}<span style="min-height:0;font-weight:650;color:${s.status === 'OPEN' ? 'inherit' : toneVar(s)}">${v}</span></button>` : `<span>${n}</span>`; }).join('')}</div>
    ${D.weekTended(all, mon, start, today) ? '<span class="chip">Woche gepflegt</span>' : ''}${w.enough && w.avg < 0 && w.avg >= -500 ? '<span class="chip">Leicht im Minus</span>' : ''}${goals ? `<span class="chip">${goals}× Tagesziel</span>` : ''}</section>`;
  }
  return `${back()}<h1>Wochen</h1><section class="card"><h2>Seit Start</h2>${c.closed ? `<dl class="dl num"><dt>Plan</dt><dd>${signed(c.plan)} kcal</dd><dt>Tatsächlich</dt><dd>${signed(c.actual)} kcal</dd><dt>Unterschied</dt><dd>${signed(c.diff)} kcal</dd><dt>Schnitt am Tag</dt><dd>${signed(c.avg)} kcal</dd></dl>
    <p style="margin-top:8px"><small>${c.diff > 0 ? 'Weniger Defizit als geplant.' : c.diff < 0 ? 'Mehr Defizit als geplant.' : 'Genau nach Plan.'}</small></p>` : '<p class="mute">Noch keine abgeschlossenen Tage.</p>'}</section>${out}`;
};

const amount = (e) => e.grams ? `${nf(e.grams)} g` : e.meal?.total ? `${nf(e.meal.total)} g, mit Zutaten` : '';
function recentCard() {
  const l = D.recentFoods(st.intake, 21), n = allRecent ? 20 : 5;
  if (!l.length) return '';
  return `<section class="card"><h2>Zuletzt gegessen</h2><p style="margin:-6px 0 4px"><small>Antippen trägt es mit derselben Menge ein. Der Stift ändert sie vorher.</small></p><ul class="list">${l.slice(0, n).map((e) => `<li><button type="button" class="hit" data-a="quickAdd" data-id="${e.id}" aria-label="${esc(e.name)}, ${nf(e.kcal)} kcal, eintragen">${ic('plus')}<span class="t">${esc(e.name)}${amount(e) ? `<small class="num">${amount(e)}</small>` : ''}</span><b class="num">${nf(e.kcal)}</b></button>${ib('again', 'edit', `${e.name} mit anderer Menge eintragen`, e.id)}</li>`).join('')}</ul>${l.length > 5 ? btn('allRecent', allRecent ? 'Weniger zeigen' : 'Mehr zeigen', 'small wide') : ''}</section>`;
}
const entryRow = (e) => `<li><button type="button" class="hit" data-a="entry" data-id="${e.id}">${ic(e.source)}<span class="t">${esc(e.name)}${e.source === 'DRINK' ? `<small>${liters(e.liters * 1000)} l</small>` : amount(e) ? `<small class="num">${amount(e)}</small>` : ''}</span><b class="num">${nf(e.kcal)}</b></button>${e.source === 'DRINK' ? '<span style="width:44px"></span>' : ib('again', 'plus', `${e.name} noch einmal eintragen`, e.id)}</li>`;
const entryList = (l) => l.length ? `<ul class="list">${l.map(entryRow).join('')}</ul>` : '<p class="mute">Noch keine Einträge.</p>';
V.food = () => {
  const l = foodOn(day), head = `<h1>Mahlzeiten</h1>${dayNav()}${seg('foodTab', [['manual', 'Manuell'], ['list', 'Liste'], ['photo', 'Foto'], ['drinks', 'Getränke']], foodTab)}`;
  const sumCard = `<section class="card"><div class="row between"><h2>Tagessumme</h2><b class="num">${kcal(l.reduce((a, e) => a + e.kcal, 0))}</b></div><div style="margin-top:6px">${entryList(l)}</div></section>`;
  if (foodTab === 'manual') return `${head}<div style="margin-bottom:12px">${btn('search', ic('search') + 'Essen suchen', 'main wide')}</div>${recentCard()}<form class="card" data-f="manual"><h2>Selbst eintragen</h2>${field('Name', 'name', '', `maxlength="${C.MAX_NAME}"`)}${field('Kalorien (kcal)', 'kcal', '', INT)}<p class="err" role="alert"></p>
    <div class="stack"><button class="btn wide">Hinzufügen</button>${btn('ingredients', 'Mit Zutaten erfassen', 'wide')}</div></form>${sumCard}`;
  if (foodTab === 'list') {
    const fav = sorted(st.dishes.filter((d) => d.fav)), rest = sorted(st.dishes.filter((d) => !d.fav));
    const row = (d) => `<li><button type="button" class="hit" data-a="useDish" data-id="${d.id}">${ic(d.origin || 'MANUAL')}<span class="t">${esc(d.name)}<small class="num">${kcal(d.kcal)}${d.meal ? ', mit Zutaten' : ''}</small></span></button>${ib('favDish', 'star', d.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten', d.id, d.fav)}${ib('editDish', 'edit', `${d.name} bearbeiten`, d.id)}</li>`;
    return `${head}<section class="card"><div class="row between"><h2>Gerichte</h2>${btn('newDish', 'Neues Gericht', 'small')}</div>
    ${st.dishes.length ? `<p style="margin:6px 0"><small>Tippe auf ein Gericht, um es einzutragen. Favoriten stehen oben.</small></p><ul class="list">${[...fav, ...rest].map(row).join('')}</ul>` : '<p class="mute" style="margin-top:8px">Hier sammelst du Gerichte, die du öfter isst. Ein Tipp trägt sie dann ein.</p>'}</section>${sumCard}`;
  }
  if (foodTab === 'photo') return head + photoCard() + sumCard;
  return head + drinksCard();
};
function photoCard() {
  const p = st.settings.provider;
  if (!photo) return `<section class="card stack"><label class="btn main wide" style="position:relative;margin:0">${ic('PHOTO')}Foto aufnehmen<input type="file" accept="image/*" capture="environment" data-i="photo"></label>
    <label class="btn wide" style="position:relative;margin:0;color:inherit;font-size:17px">Aus Fotos wählen<input type="file" accept="image/*" data-i="photo"></label>
    ${btn('scan', ic('BARCODE') + 'Barcode scannen', 'wide')}${btn('search', ic('search') + 'Essen suchen', 'wide')}
    <small>Beim Foto schätzt eine KI Zutaten und Kalorien. Bei Barcode und Suche kommen die Werte von Open Food Facts.</small></section>`;
  const err = photo.error;
  return `<section class="card"><img class="photo" src="${photo.url}" alt="Dein Foto">
    ${photo.busy ? `<p role="status" style="margin-bottom:12px">Kalorien werden geschätzt …</p>${btn('cancelPhoto', 'Abbrechen', 'wide')}` : `
    ${err ? `<p class="err" role="alert">${esc(err.message)}</p>` : `<p style="margin-bottom:12px"><small>Das verkleinerte Foto wird zur Schätzung an ${PROVIDERS[p]} übertragen.</small></p>`}
    <div class="stack">${!keys[p] || err?.code === 'KEY' || err?.code === 'DOWN' ? btn('page', 'KI einrichten', keys[p] && !err ? 'wide' : 'main wide', 'data-id="ai"') : ''}
    ${keys[p] ? btn('estimate', err ? 'Noch einmal versuchen' : 'Kalorien schätzen', 'main wide') : '<small>Dafür brauchst du einen eigenen API-Key.</small>'}
    ${btn('clearPhoto', 'Anderes Foto', 'wide')}</div>`}</section>`;
}
function drinksCard() {
  const l = foodOn(day).filter((e) => e.source === 'DRINK'), by = new Map(l.map((e) => [e.drinkId, e]));
  const shown = sorted(st.drinkTypes.filter((t) => t.fav || by.has(t.id) || extraDrinks.has(t.id))), rest = st.drinkTypes.length > shown.length;
  return `<section class="card"><div class="row between"><h2>Getränke</h2><b class="num">${kcal(l.reduce((a, e) => a + e.kcal, 0))}</b></div>
  ${shown.map((t) => { const e = by.get(t.id); return `<div class="ing"><div class="row"><div class="grow"><b>${esc(t.name)}</b><br><small class="num">${e ? `${liters(e.liters * 1000)} l, ${kcal(e.kcal)}` : `${nf(t.perLiter)} kcal pro Liter`}</small></div>${e ? ib('zeroDrink', 'trash', `${t.name} für den Tag entfernen`, t.id) : ''}</div>
    <div class="row" style="flex-wrap:wrap;margin-top:8px">${t.ml.map((ml) => { const n = e?.taps?.[ml]; return btn('drink', `+ ${liters(ml)} l${n ? ` ×${n}` : ''}`, 'small num', `data-id="${t.id}" data-ml="${ml}"`); }).join('')}</div></div>`; }).join('') || '<p class="mute" style="margin:8px 0">Noch nichts getrunken eingetragen.</p>'}
  <div class="stack" style="margin-top:12px">${rest ? btn('pickDrink', 'Getränk hinzufügen', 'main wide') : ''}${btn('page', 'Getränke verwalten', 'wide', 'data-id="drinks"')}</div></section>`;
}
V.drinks = () => `${back()}<h1>Getränke</h1><section class="card">${btn('editDrink', 'Neues Getränk', 'main wide')}<ul class="list" style="margin-top:8px">${sorted(st.drinkTypes).map((t) => `<li><button type="button" class="hit" data-a="editDrink" data-id="${t.id}"><span class="t">${esc(t.name)}<small class="num">${nf(t.perLiter)} kcal pro Liter</small></span></button>${ib('favDrink', 'star', t.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten', t.id, t.fav)}</li>`).join('')}</ul></section>`;

const SRC = { BLS: 'BLS', AI: 'KI-Schätzung', USER: 'eigener Wert' };
V.meal = () => {
  const m = draft.meal, k = draft.manual ?? D.mealKcal(m), dish = draft.mode === 'dish', f = { SMALL: st.settings.small, MEDIUM: 1, LARGE: st.settings.large };
  return `${back()}<h1>${dish ? 'Gericht' : draft.mode === 'edit' ? 'Eintrag' : 'Mahlzeit'}</h1><section class="card">${field('Name', 'mealName', m.name, `data-i="mealName" maxlength="${C.MAX_NAME}"`)}
    ${dish ? `<div class="row between"><span class="mute">Kalorien</span><b class="big num" data-o="kcal">${kcal(k)}</b></div>` : field('Kalorien (kcal)', 'mealKcal', k, `${INT} data-i="mealKcal"`)}
    ${m.base.total || !m.editable ? `<div style="margin-top:4px"><small>Portion${m.portion === 'ADJUSTED' ? ' (angepasst)' : ''}</small>${seg('portion', [['SMALL', 'klein'], ['MEDIUM', 'mittel'], ['LARGE', 'groß']].map(([v, l]) => [v, `${l}<br><small class="num">${m.editable ? `${nf(m.base.total * f[v])} g` : `${nf(m.fallbackKcal * f[v])} kcal`}</small>`]), m.portion)}</div>` : ''}</section>
  ${m.editable ? `<section class="card"><h2>Zutaten</h2>
    ${m.components.length ? `<div class="row"><span class="grow">Gesamtgewicht</span><input class="gram" style="width:86px;margin:0;text-align:right" ${INT} data-i="total" aria-label="Gesamtgewicht in Gramm" value="${m.total}" ${D.totalEditable(m) ? '' : 'disabled'}><span>g</span>${ib('totalLock', m.totalOpen ? 'open' : 'lock', m.totalOpen ? 'Gesamtgewicht festhalten' : 'Gesamtgewicht freigeben')}</div>
      <p style="margin:6px 0 10px"><small>${m.totalOpen ? 'Änderst du eine Zutat, ändert sich das Gesamtgewicht mit.' : 'Das Gesamtgewicht bleibt gleich, freie Zutaten gleichen aus.'}</small></p>` : '<p class="mute" style="margin-bottom:10px">Noch keine Zutaten.</p>'}
    ${m.components.map((c) => `<div class="ing" data-c="${c.id}"><div class="row"><button type="button" class="grow" style="text-align:left;min-height:44px" data-a="pickFood" data-id="${c.id}">${esc(c.name)}<br><span class="tag num">${nf(c.kcal100)} kcal/100 g, ${SRC[c.source]}</span></button>
      <input class="gram" ${INT} data-i="grams" data-id="${c.id}" aria-label="${esc(c.name)} in Gramm" value="${c.grams}"><span>g</span></div>
      <div class="row between"><small class="num" data-o="ck">${kcal(D.componentKcal(c))}</small><span class="row" style="gap:0">${ib('lock', c.locked ? 'lock' : 'open', c.locked ? 'Gewicht freigeben' : 'Gewicht festhalten', c.id)}${m.components.length > 1 ? ib('delFood', 'trash', `${c.name} entfernen`, c.id) : ''}</span></div></div>`).join('')}
    <p class="err" role="alert" data-o="clamp"></p>
    <div class="row" style="margin-top:8px">${btn('addFood', 'Zutat hinzufügen', 'grow')}${m.base.components.length ? btn('resetMeal', 'Zurücksetzen') : ''}</div></section>` : '<p class="card mute">Die KI hat nur eine Gesamtzahl geliefert, keine Zutaten.</p>'}
  <p class="err" role="alert" id="mealErr"></p><div class="stack">${btn('saveMeal', 'Speichern', 'main wide')}
  ${dish ? (draft.id ? btn('delDish', 'Gericht löschen', 'wide danger', `data-id="${draft.id}"`) : '') : btn('mealToDish', 'Zur Gerichteliste', 'wide')}${draft.mode === 'edit' ? btn('delEntry', 'Eintrag löschen', 'wide danger', `data-id="${draft.id}"`) : ''}</div>`;
};
V.act = () => {
  const l = st.activities.filter((a) => a.date === day), s = one(day), type = new Map(st.activityTypes.map((t) => [t.id, t]));
  return `<h1>Aktivitäten</h1>${dayNav()}<section class="card"><div class="stack">${btn('activity', 'Aktivität hinzufügen', 'main wide')}${btn('page', 'Aktivitätsarten verwalten', 'wide', 'data-id="types"')}</div></section>
  <section class="card"><div class="row between"><h2>Summe</h2><b class="num">${kcal(s.activityKcal)}</b></div>${l.length ? `<ul class="list" style="margin-top:6px">${l.map((a) => { const t = type.get(a.typeId); return `<li><button type="button" class="hit" data-a="activity" data-id="${a.id}"><span class="t">${esc(t?.name || 'Aktivität')}<small>${a.durationMin} Minuten</small></span><b class="num">${nf(D.activityKcal(t?.met ?? 1, s.bmr, a.durationMin))}</b></button></li>`; }).join('')}</ul>` : '<p class="mute" style="margin-top:6px">Noch keine Einträge.</p>'}</section>
  <p><small>Gezählt wird nur, was du mehr verbrauchst als in Ruhe.</small></p>`;
};
V.types = () => `${back()}<h1>Aktivitätsarten</h1><section class="card">${btn('editType', 'Neue Art', 'main wide')}<ul class="list" style="margin-top:8px">${sorted(st.activityTypes).map((t) => `<li><button type="button" class="hit" data-a="editType" data-id="${t.id}"><span class="t">${esc(t.name)}<small>MET ${nf(t.met, 1)}</small></span>${ic('right')}</button></li>`).join('')}</ul></section>
  <p><small>Der MET-Wert sagt, wie anstrengend etwas ist: Sitzen hat 1, Joggen etwa 7,5. Werte für deine Sportart findest du im „Compendium of Physical Activities“.</small></p>`;
V.weight = () => {
  const s = D.trendSeries(st.weights), t = D.trendAt(today, s), w = D.weeklyChange(today, st.weights), goal = st.settings.targetWeight; let fc;
  if (goal == null) fc = `<p class="mute" style="margin-bottom:10px">Setz ein Zielgewicht, dann siehst du hier, wann du es erreichen könntest.</p>${btn('page', 'Zielgewicht setzen', 'wide', 'data-id="goal"')}`;
  else {
    const p = D.planForecast(t, goal, period().targetDeficit, today), a = D.actualForecast(summaries(D.addDays(today, -28), D.addDays(today, -1)), t, goal, today);
    fc = a.kind === 'REACHED' ? `<p>Dein Trend hat das Zielgewicht von ${nf(goal, 1)} kg erreicht.</p>` : `<dl class="dl"><dt>Zielgewicht</dt><dd class="num">${nf(goal, 1)} kg</dd><dt>Nach Plan</dt><dd class="num">${p?.date ? dmy(p.date) : 'kein Zieldefizit'}</dd><dt>Aktueller Verlauf</dt><dd class="num">${a.kind === 'RANGE' ? dmy(a.mid) : '–'}</dd></dl>
      <p style="margin-top:10px"><small>${a.kind === 'RANGE' ? (a.latest ? `Möglich zwischen ${dmy(a.earliest)} und ${dmy(a.latest)}.` : `Frühestens am ${dmy(a.earliest)}.`) : a.kind === 'TOO_LITTLE' ? 'Für den aktuellen Verlauf braucht es mindestens 7 abgeschlossene Tage.' : 'Beim aktuellen Verlauf wird das Zielgewicht nicht erreicht.'} Alles hier ist eine Schätzung.</small></p>`;
  }
  return `<h1>Gewicht</h1><section class="card"><div class="row between"><div><small>Trend</small><div class="big num">${nf(t, 1)} kg</div></div><div style="text-align:right"><small>pro Woche</small><div class="big num">${w == null ? '–' : (w > 0.005 ? '+' : '') + nf(w, 2) + ' kg'}</div></div></div>
    ${w == null ? '<p><small>Die Veränderung erscheint nach 14 Tagen.</small></p>' : ''}</section>
  ${btn('addWeight', 'Gewicht eintragen', 'main wide')}<div style="height:12px"></div>
  <section class="card">${seg('range', [[7, '1 W'], [14, '2 W'], [28, '4 W'], [91, '3 M'], [0, 'Alles']], range)}${weightChart()}</section>
  <section class="card"><h2>Prognose</h2>${fc}</section>
  <section class="card"><h2>Messungen</h2><ul class="list">${[...st.weights].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.ts - a.ts).map((x) => `<li><button type="button" class="hit" data-a="addWeight" data-id="${x.id}"><span class="t">${dayName(x.date)}${x.date === st.settings.startDate ? '<small>Startgewicht</small>' : ''}</span><b class="num">${nf(x.kg, 1)} kg</b></button></li>`).join('')}</ul></section>`;
};
V.check = () => {
  const s = one(day), l = foodOn(day), acts = st.activities.filter((a) => a.date === day), type = new Map(st.activityTypes.map((t) => [t.id, t]));
  const status = day === today ? 'Der Tag läuft noch und zählt ab 03:00 Uhr.' : s.status === 'CLOSED' ? 'Zählt in der Auswertung.' : s.status === 'OPEN' ? 'Ohne Einträge, zählt nicht.' :
    `Zählt nicht: Die Zufuhr von ${kcal(s.intake)} liegt unter der Mindestzufuhr von ${kcal(s.minIntake)}. Du kannst jederzeit etwas ergänzen.`;
  return `${back()}<h1>Tagescheck</h1>${dayNav()}<section class="card"><div class="row" style="gap:18px"><div style="width:46%">${ring(s)}</div><dl class="grow stack num"><div><dt><small>Zufuhr</small></dt><dd class="big" style="margin:0">${nf(s.intake)}</dd></div><div><dt><small>Verbrauch</small></dt><dd class="big" style="margin:0">${nf(s.tdee)}</dd></div></dl></div><p style="margin-top:12px"><small>${status}</small></p></section>
  <section class="card"><div class="row between"><h2>Mahlzeiten</h2></div>${entryList(l.filter((e) => e.source !== 'DRINK'))}<div style="margin-top:10px">${btn('quickDay', 'Mahlzeit ergänzen', 'wide', 'data-id="food"')}</div></section>
  <section class="card"><h2>Aktivitäten</h2>${acts.length ? `<ul class="list">${acts.map((a) => `<li><button type="button" class="hit" data-a="activity" data-id="${a.id}"><span class="t">${esc(type.get(a.typeId)?.name || 'Aktivität')}<small>${a.durationMin} Minuten</small></span><b class="num">${nf(D.activityKcal(type.get(a.typeId)?.met ?? 1, s.bmr, a.durationMin))}</b></button></li>`).join('')}</ul>` : '<p class="mute">Noch keine Einträge.</p>'}<div style="margin-top:10px">${btn('activity', 'Aktivität ergänzen', 'wide')}</div></section>${drinksCard()}`;
};
const nav = (id, t, sub) => `<li><button type="button" class="hit" data-a="page" data-id="${id}"><span class="t">${t}<small>${sub}</small></span>${ic('right')}</button></li>`;
V.more = () => `<h1>Mehr</h1><section class="card"><ul class="list">${nav('goal', 'Ziel', `${period().targetDeficit} kcal Defizit am Tag`)}${nav('profile', 'Profil', 'Größe, Alter, Grundumsatz')}${nav('settings', 'Alltag und Portionen', `Basisfaktor ${nf(period().baseFactor, 2)}`)}${nav('ai', 'Foto-Schätzung', keys[st.settings.provider] ? `${PROVIDERS[st.settings.provider]} eingerichtet` : 'API-Key fehlt noch')}${nav('data', 'Sicherung', 'Daten sichern und laden')}${nav('about', 'Quellen und Lizenzen', 'Woher die Werte kommen')}</ul></section>`;
V.goal = () => {
  const cur = period().targetDeficit, m = deficitMax(), min = D.minTargetWeight(st.profile.heightCm);
  return `${back()}<h1>Ziel</h1><section class="card"><h2>Zieldefizit am Tag</h2>${m.locked ? '<p>Dein Verbrauch lässt gerade keinen Spielraum für ein Defizit, ohne unter die Mindestzufuhr zu kommen. Mit mehr Bewegung wird der Regler wieder frei.</p>' : `<div class="big num" data-o="def">${kcal(cur)}</div><input type="range" data-i="deficit" aria-label="Zieldefizit" min="${C.DEFICIT_MIN}" max="${m.value}" step="${C.DEFICIT_STEP}" value="${Math.min(m.value, Math.max(C.DEFICIT_MIN, cur))}">
    <p><small data-o="loss">Geschätzt ${nf(D.sixMonthLoss(cur), 1)} kg weniger in 6 Monaten.</small></p>`}<p><small>Gilt ab heute. Frühere Tage behalten ihr Ziel.</small></p></section>
  <form class="card" data-f="goal"><h2>Zielgewicht</h2>${field('Zielgewicht (kg), leer lassen für keins', 'kg', st.settings.targetWeight == null ? '' : nf(st.settings.targetWeight, 1), DEC)}<p style="margin-bottom:10px"><small>Bei deiner Größe geht es ab ${nf(min, 1)} kg (BMI 18,5).</small></p><p class="err" role="alert"></p><button class="btn main wide">Speichern</button></form>`;
};
V.profile = () => {
  const p = st.profile, s = one(today), last = [...st.weights].sort((a, b) => a.date < b.date || (a.date === b.date && a.ts < b.ts) ? -1 : 1).at(-1);
  return `${back()}<h1>Profil</h1><section class="card"><dl class="dl num"><dt>Letztes Gewicht</dt><dd>${nf(last.kg, 1)} kg</dd><dt>BMI</dt><dd>${nf(D.bmi(last.kg, p.heightCm), 1)}</dd><dt>Trendgewicht</dt><dd>${nf(s.trendKg, 1)} kg</dd><dt>Grundumsatz</dt><dd>${kcal(s.bmr)}</dd><dt>Mindestzufuhr</dt><dd>${kcal(s.minIntake)}</dd><dt>Starttag</dt><dd>${dmy(st.settings.startDate)}</dd></dl></section>
  <form class="card" data-f="profile"><div class="two">${field('Größe (cm)', 'height', p.heightCm, INT)}${field('Geburtsjahr', 'year', p.birthYear, INT)}</div><label>Geschlecht<select name="sex"><option value="MALE" ${p.sex === 'MALE' ? 'selected' : ''}>männlich</option><option value="FEMALE" ${p.sex === 'FEMALE' ? 'selected' : ''}>weiblich</option></select></label><p class="err" role="alert"></p><button class="btn main wide">Speichern</button></form>`;
};
V.settings = () => `${back()}<h1>Alltag und Portionen</h1><section class="card"><h2>Basisfaktor</h2><div class="big num" data-o="bf">${nf(period().baseFactor, 2)}</div><input type="range" data-i="factor" aria-label="Basisfaktor" min="1" max="1.6" step="0.05" value="${period().baseFactor}">
  <p><small>So viel kommt für deinen Alltag ohne Sport auf den Grundumsatz. 1,20 passt für viel Sitzen. Gilt ab heute.</small></p></section>
  <section class="card"><h2>Portionsgrößen</h2><p style="margin-bottom:8px"><small>So groß sind „klein“ und „groß“ im Verhältnis zu „mittel“.</small></p>${['small', 'large'].map((k) => `<label>${k === 'small' ? 'klein' : 'groß'}: <b class="num" data-o="${k}">${nf(st.settings[k] * 100)} %</b><input type="range" data-i="portionSize" data-id="${k}" min="${k === 'small' ? 50 : 105}" max="${k === 'small' ? 95 : 200}" step="5" value="${Math.round(st.settings[k] * 100)}"></label>`).join('')}</section>`;
V.ai = () => { const p = st.settings.provider; return `${back()}<h1>Foto-Schätzung</h1>${seg('provider', Object.entries(PROVIDERS), p)}
  <form class="card" data-f="ai" autocomplete="off">${field('API-Key', 'key', keys[p], 'type="password" autocapitalize="off" spellcheck="false"')}${field('Modell', 'model', st.settings.models[p], 'autocapitalize="off" spellcheck="false"')}<p class="err" role="alert"></p><button class="btn main wide">Speichern</button></form>
  <p><small>${p === 'gemini' ? 'Den Key erstellst du mit einem Google-Konto auf aistudio.google.com unter „API key“.' : 'Den Key erstellst du auf openrouter.ai unter „Keys“.'} Er bleibt unverschlüsselt im Speicher dieser App auf dem iPhone, geht nur an ${PROVIDERS[p]} und steht nie in der Sicherung. Nimm am besten einen eigenen Key nur für Kilocoach.</small></p>`; };
V.data = () => `${back()}<h1>Sicherung</h1><section class="card stack"><p>Deine Daten liegen nur auf diesem iPhone. Löschst du die App vom Home-Bildschirm, sind sie weg. Sichere sie deshalb ab und zu, zum Beispiel in iCloud Drive.</p>${btn('export', 'Sicherung erstellen', 'main wide')}
  <label class="btn wide" style="position:relative;margin:0;color:inherit;font-size:17px">Sicherung laden<input type="file" accept=".json,application/json" data-i="import"></label></section>`;
V.about = () => `${back()}<h1>Quellen und Lizenzen</h1><section class="card stack"><p>Diese Web-App ist eine Portierung der Android-App Kilocoach, die als Beispielprojekt des Magazins c’t entstanden ist (MIT-Lizenz, © 2026 dgi-ct).</p>
  <p><b>Lebensmittel:</b> Max Rubner-Institut (2025), Bundeslebensmittelschlüssel (BLS) 4.0, CC BY 4.0, DOI 10.25826/Data20251217-134202-0. Übernommen sind nur die Energiewerte.</p><p><b>Barcodes und Produktsuche:</b> Contains data from Open Food Facts, available under the Open Database License. Die Produktliste ist ein Auszug mit deutschen Produkten und steht ebenfalls unter der ODbL.</p><p><b>MET-Werte:</b> Compendium of Physical Activities.</p><p><b>Scanner:</b> zxing-wasm, MIT-Lizenz.</p><p class="mute">Alle Ergebnisse sind Schätzungen und ersetzen keine ärztliche oder ernährungsfachliche Beratung.</p></section>`;

const TABS = [['start', 'Start'], ['food', 'Mahlzeiten'], ['act', 'Aktivitäten'], ['weight', 'Gewicht'], ['more', 'Mehr']];
function render() {
  const ready = !!st.profile; tabsEl.hidden = !ready;
  view.innerHTML = V[ready ? page || tab : 'onboarding']();
  tabsEl.innerHTML = TABS.map(([k, l]) => `<button type="button" data-a="tab" data-id="${k}" ${k === tab ? 'aria-current="page"' : ''}>${ic(k)}${l}</button>`).join('');
}

// ---------- Dialoge ----------
const entryForm = (title, f, name, k, extra = '', label = 'Speichern') => `<h2>${title}</h2><form data-f="${f}">${field('Name', 'name', name, `maxlength="${C.MAX_NAME}"`)}${field('Kalorien (kcal)', 'kcal', k, INT)}<p class="err" role="alert"></p><div class="stack"><button class="btn main wide">${label}</button>${extra}${btn('close', 'Abbrechen', 'wide')}</div></form>`;
function openMeal(meal, opt) { closeSheet(); draft = { meal: structuredClone(meal), manual: null, ...opt }; from = { tab, page }; page = 'meal'; render(); scrollTo(0, 0); }
const newMeal = (name = '') => D.mealFrom(name, []);
const toDish = (name, k, origin, meal) => {
  const err = checkName(name, st.dishes);
  if (err) { toast(nameTaken(st.dishes, name.trim()) ? 'Gibt es schon in der Gerichteliste.' : err); return; }
  st.dishes.push({ id: uid(), name: name.trim(), kcal: k, origin, fav: false, meal: meal?.editable ? D.rebased(meal) : null }); persist(); toast('Zur Gerichteliste hinzugefügt');
};
function searchSheet(q = '') {
  sheet(`<h2>Essen suchen</h2><form data-f="search" class="row" style="align-items:end"><div class="grow">${field('Gericht oder Produkt', 'q', q, 'type="search" enterkeyhint="search"')}</div><button class="btn main" style="margin-bottom:12px">Suchen</button></form>
    <p class="err" role="alert"></p><div data-o="found" aria-live="polite"><small>Beim ersten Mal lädt Kilocoach die Produktliste herunter, danach geht die Suche offline.</small></div>`, { back: q });
  if (q) runSearch(q); else $('input', sheetEl).focus();
}
async function runSearch(q) {
  const ctx = sheetCtx, box = $('[data-o=found]', sheetEl), run = ctx.run = (ctx.run || 0) + 1, alive = () => sheetCtx === ctx && ctx.run === run;
  ctx.q = q; ctx.products = []; box.innerHTML = '<p role="status">Wird gesucht …</p>'; setErr(sheetEl, '');
  let l = [], msg = '', base = [];
  const status = $('[role=status]', box);
  try { l = await findProducts(q, (mb) => { if (alive()) status.textContent = `Produktliste wird geladen … ${nf(mb, 1)} MB`; }); } catch (e) { msg = e.message; }
  try { await loadFoods(); base = D.searchFoods(q, foods, 41); } catch { /* dann nur Produkte */ }
  if (!alive()) return;
  if (!msg && !l.length && !base.length) msg = 'Nichts gefunden. Versuch es mit weniger Wörtern.';
  ctx.products = l; setErr(sheetEl, msg);
  const row = (a, id, name, sub, k) => `<li><button type="button" class="hit" data-a="${a}" data-id="${id}"><span class="t">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="num mute" style="text-align:right">${k == null ? 'ohne kcal' : nf(k)}</span></button></li>`;
  const baseHtml = (n) => base.length ? `<div data-o="base"><h2 class="sub">Gerichte und Grundzutaten</h2><ul class="list">${base.slice(0, n).map((f) => row('takeBase', f.code, f.name, '', f.kcal)).join('')}</ul>${base.length > n && n < 40 ? btn('moreBase', 'Mehr davon zeigen', 'wide small') : ''}</div>` : '';
  box.innerHTML = (l.length || base.length ? '<p><small>Zahlen: kcal pro 100 g</small></p>' : '') + baseHtml(5) + (l.length ? `<h2 class="sub">Produkte</h2><ul class="list">${l.map((p, i) => row('takeProduct', i, p.name, [p.brand, p.qty].filter(Boolean).join(', '), p.kcal100)).join('')}</ul>` : '');
  ctx.moreBase = () => { $('[data-o=base]', box).outerHTML = baseHtml(40); };
}
function productSheet(code, p, opt = {}) {
  sheet(`<h2>${opt.edit ? 'Eintrag bearbeiten' : opt.source === 'MANUAL' || opt.grams ? 'Menge eintragen' : p.name ? 'Produkt' : 'Produkt ohne Namen'}</h2><form data-f="product">${field('Name', 'name', p.name.slice(0, C.MAX_NAME), `maxlength="${C.MAX_NAME}"`)}<div class="two">${field('kcal pro 100 g', 'k100', p.kcal100 == null ? '' : String(Math.round(p.kcal100 * 10) / 10).replace('.', ','), `${DEC} data-i="product"`)}${field('Menge in g', 'grams', opt.grams || 100, `${INT} data-i="product"`)}</div>
    ${opt.dish ? `<div class="three" style="margin-bottom:6px">${[['Klein', 200], ['Mittel', 350], ['Groß', 500]].map(([n, g]) => btn('serving', `${n}<br>${g} g`, 'small num', `data-g="${g}"`)).join('')}</div><p style="margin-bottom:10px"><small>Grobe Richtwerte für einen Teller. Genauer wird es mit der Küchenwaage.</small></p>` : ''}${p.serving ? `<p style="margin-bottom:10px">${btn('serving', `Eine Portion: ${p.serving} g`, 'small', `data-g="${p.serving}"`)}</p>` : ''}${p.kcal100 == null ? '<p style="margin-bottom:10px"><small>Für dieses Produkt fehlen die Kalorien. Sie stehen auf der Verpackung.</small></p>' : ''}
    <p class="big num" data-o="pk" style="margin-bottom:12px"></p><p class="err" role="alert"></p><div class="stack"><button class="btn main wide">${opt.edit ? 'Speichern' : 'Eintragen'}</button>${btn('productDish', 'Zur Gerichteliste', 'wide')}${opt.edit ? btn('delEntry', 'Löschen', 'wide danger', `data-id="${opt.edit}"`) : opt.grams ? '' : opt.q ? btn('searchAgain', 'Zurück zur Suche', 'wide') : btn('scan', 'Neu scannen', 'wide')}</div></form>`, { code, source: opt.source || 'BARCODE', q: opt.q, edit: opt.edit });
  productKcal();
}
function productVals() {
  const f = $('form', sheetEl), k = D.parseNum(f.k100.value), g = D.parseInt10(f.grams.value);
  return { f, name: f.name.value, k, g, kcal: k != null && g ? Math.round(k * g / 100) : null };
}
const productKcal = () => { const v = productVals(); $('[data-o=pk]', sheetEl).textContent = v.kcal == null ? '' : `= ${kcal(v.kcal)}`; };
function productOk() {
  const v = productVals();
  const err = checkName(v.name) || (v.k == null || v.k > C.MAX_KCAL100 ? 'kcal pro 100 g: Zahl von 0 bis 900.' : !v.g || v.g > C.MAX_GRAMS ? 'Menge: 1 bis 2000 g.' : checkKcal(v.kcal));
  return setErr(v.f, err) ? v : null;
}
async function handleCode(code) {
  stopScan?.(); stopScan = null;
  sheet('<h2>Barcode</h2><p role="status">Produkt wird gesucht …</p>'); const ctx = sheetCtx;
  let p, msg;
  try { try { p = await lookup(code); } catch (e) { p = await findCode(code); if (!p) throw e; } if (!p) msg = `Zum Barcode ${code} gibt es kein Produkt bei Open Food Facts.`; } catch (e) { msg = e.message; }
  if (sheetCtx !== ctx) return;
  if (p) productSheet(code, p);
  else sheet(`<h2>Barcode</h2><p class="err" role="alert">${esc(msg)}</p><div class="stack">${btn('scan', 'Neu scannen', 'main wide')}${btn('manualInstead', 'Manuell eintragen', 'wide')}</div>`);
}
function foodSheet(id) {
  const c = id && draft.meal.components.find((x) => x.id === id);
  sheet(`<h2>${c ? 'Lebensmittel wählen' : 'Zutat hinzufügen'}</h2>${field('Suche im Bundeslebensmittelschlüssel', 'q', '', 'type="search" data-i="foodQ"')}<div data-o="hits"></div>
    <form data-f="ownFood" style="border-top:1px solid var(--line);padding-top:14px;margin-top:8px"><p style="margin-bottom:8px"><b>Oder eigener Wert</b></p>${field('Name', 'name', c ? c.name : '', `maxlength="${C.MAX_NAME}"`)}<div class="two">${field('kcal pro 100 g', 'k100', c ? String(c.kcal100).replace('.', ',') : '', DEC)}${c ? '' : field('Menge in g', 'grams', 100, INT)}</div><p class="err" role="alert"></p><button class="btn wide">Übernehmen</button></form>`, { id: id || null });
}
async function foodHits(q, box, action) {
  try { await loadFoods(); } catch { box.innerHTML = '<p class="err">Lebensmittel konnten nicht geladen werden.</p>'; return; }
  const input = $('input[type=search]', sheetEl); if (input?.value !== q) return;
  const r = D.rank(q, D.candidates(q, foods, 200));
  const l = action === 'takeDrink' ? [...r.filter((f) => /^[NP]/.test(f.code)), ...r.filter((f) => !/^[NP]/.test(f.code))] : r; // Getränke zuerst, dann der Rest: Säfte und Milch stehen im BLS in anderen Gruppen
  box.innerHTML = q.trim() ? (l.length ? `<ul class="list">${l.slice(0, 40).map((f) => `<li><button type="button" class="hit" data-a="${action}" data-id="${f.code}"><span class="t">${esc(f.name)}</span><span class="num mute">${nf(f.kcal)}</span></button></li>`).join('')}</ul>${l.length > 40 ? '<p><small>Es gibt weitere Treffer. Gib mehr vom Namen ein.</small></p>' : ''}` : '<p class="mute">Nichts gefunden.</p>') : '';
}
function drinkSheet(t) {
  sheet(`<h2>${t ? 'Getränk bearbeiten' : 'Neues Getränk'}</h2>${field('Im Katalog suchen', 'q', '', 'type="search" data-i="drinkQ"')}<div data-o="hits"></div><form data-f="drink">${field('Name', 'name', t?.name, `maxlength="${C.MAX_NAME}"`)}${field('kcal pro Liter', 'per', t?.perLiter, INT)}
    <p><small>Mengen (Liter)</small></p><div class="row" style="flex-wrap:wrap;margin:6px 0 14px">${C.DRINK_ML.map((ml) => { const on = (t?.ml || [200, 330, 500]).includes(ml); return `<button type="button" class="btn small ${on ? 'main' : ''} num" data-a="ml" data-ml="${ml}" aria-pressed="${on}">${liters(ml)}</button>`; }).join('')}</div>
    <p class="err" role="alert"></p><div class="stack"><button class="btn main wide">Speichern</button>${t ? btn('delDrinkType', 'Löschen', 'wide danger', `data-id="${t.id}"`) : ''}</div></form>`, { id: t?.id });
}
function activitySheet(a) {
  const last = (id) => st.activities.filter((x) => x.typeId === id).at(-1)?.durationMin || 30, types = sorted(st.activityTypes);
  if (!types.length) { toast('Leg zuerst eine Aktivitätsart an.'); go('act', 'types'); return; }
  const cur = a?.typeId || st.activities.at(-1)?.typeId, sel = types.some((t) => t.id === cur) ? cur : types[0].id;
  sheet(`<h2>${a ? 'Aktivität bearbeiten' : 'Aktivität hinzufügen'}</h2><form data-f="activity"><label>Art<select name="type" data-i="actType" ${a ? 'disabled' : ''}>${types.map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>${field('Dauer (Minuten)', 'min', a?.durationMin || last(sel), `${INT} data-i="act"`)}
    <p class="big num" data-o="ak" style="margin-bottom:12px"></p><p class="err" role="alert"></p><div class="stack"><button class="btn main wide">${a ? 'Speichern' : 'Hinzufügen'}</button>${a ? btn('delActivity', 'Löschen', 'wide danger', `data-id="${a.id}"`) : ''}</div></form>`, { id: a?.id, last });
  actKcal();
}
const actKcal = () => { const f = $('form', sheetEl), m = D.parseInt10(f.min.value), t = st.activityTypes.find((x) => x.id === f.type.value); $('[data-o=ak]', sheetEl).textContent = m ? `≈ ${kcal(D.activityKcal(t.met, one(day).bmr, m))}` : ''; };

// ---------- Aktionen ----------
const upd = (list, id, patch) => { const i = list.findIndex((x) => x.id === id); if (i >= 0) list[i] = { ...list[i], ...patch }; };
const add = (e) => st.intake.push({ id: uid(), ts: Date.now(), date: day, meal: null, ...e });
function mealChange(m) { draft.meal = m; draft.manual = null; render(); }
const A = {
  tab: (id) => { if (id !== 'food') photoReset(); day = today; tab = id; page = null; extraDrinks.clear(); render(); scrollTo(0, 0); },
  page: (id) => go(tab, id),
  back: () => { if (page === 'meal') draft = null; const f = from; from = null; if (f && !(f.tab === tab && f.page === page) && f.page !== 'meal') { tab = f.tab; page = f.page; } else page = null; render(); scrollTo(0, 0); },
  check: (id) => { day = id; go('start', 'check'); },
  quick: (id) => { day = today; A.quickDay(id); },
  quickDay: (id) => { if (id === 'act') return go('act'); foodTab = id === 'drink' ? 'drinks' : foodTab === 'drinks' ? 'manual' : foodTab; go('food'); },
  prev: () => { if (day > st.settings.startDate) { day = D.addDays(day, -1); extraDrinks.clear(); render(); } },
  next: () => { if (day < today) { day = D.addDays(day, 1); extraDrinks.clear(); render(); } },
  close: closeSheet,
  undo: () => { if (toast.undo) { st = toast.undo; toast.undo = null; toastEl.classList.remove('on'); persist(); render(); } },
  foodTab: (id) => { foodTab = id; render(); },
  // Einträge
  entry: (id) => {
    const e = st.intake.find((x) => x.id === id);
    if (e.meal) return openMeal(e.meal, { mode: 'edit', id, source: e.source, manual: e.kcal === D.mealKcal(e.meal) ? null : e.kcal });
    if (e.grams) return productSheet('', { name: e.name, kcal100: e.k100 }, { grams: e.grams, source: e.source, edit: id });
    sheet(entryForm('Eintrag bearbeiten', 'entry', e.name, e.kcal, `${e.source === 'DRINK' ? '' : btn('entryDish', 'Zur Gerichteliste', 'wide')}${btn('delEntry', 'Löschen', 'wide danger', `data-id="${id}"`)}`), { id });
  },
  quickAdd: (id) => { const e = st.intake.find((x) => x.id === id); change(() => add({ name: e.name, kcal: e.kcal, source: e.source, meal: structuredClone(e.meal), ...(e.grams ? { grams: e.grams, k100: e.k100 } : {}) }), `${e.name} hinzugefügt`, true); },
  allRecent: () => { allRecent = !allRecent; render(); },
  again: (id) => { const e = st.intake.find((x) => x.id === id); if (e.meal) return openMeal(e.meal, { mode: 'new', source: e.source, manual: e.kcal === D.mealKcal(e.meal) ? null : e.kcal }); if (e.grams) return productSheet('', { name: e.name, kcal100: e.k100 }, { grams: e.grams, source: e.source }); sheet(entryForm('Noch einmal', 'again', e.name, e.kcal, '', 'Hinzufügen'), { source: e.source }); },
  delEntry: (id) => { closeSheet(); if (page === 'meal') { draft = null; page = from?.page === 'meal' ? null : from?.page ?? null; } change((s) => { s.intake = s.intake.filter((x) => x.id !== id); }, 'Eintrag gelöscht', true); },
  entryDish: () => { const f = $('form', sheetEl), e = st.intake.find((x) => x.id === sheetCtx.id); if (setErr(f, checkName(f.name.value) || checkKcal(f.kcal.value))) toDish(f.name.value, D.parseInt10(f.kcal.value), e.source); },
  ingredients: () => openMeal(newMeal($('[data-f=manual]', view)?.name.value.trim()), { mode: 'new', source: 'MANUAL' }),
  // Gerichte
  newDish: () => sheet(entryForm('Neues Gericht', 'dish', '', '', btn('dishIngredients', 'Mit Zutaten', 'wide'))),
  dishIngredients: () => openMeal(newMeal($('form', sheetEl).name.value.trim()), { mode: 'dish' }),
  editDish: (id) => { const d = st.dishes.find((x) => x.id === id); if (d.meal) openMeal(d.meal, { mode: 'dish', id }); else sheet(entryForm('Gericht bearbeiten', 'dish', d.name, d.kcal, btn('delDish', 'Löschen', 'wide danger', `data-id="${id}"`)), { id }); },
  delDish: (id) => { closeSheet(); if (page === 'meal') { draft = null; page = null; } change((s) => { s.dishes = s.dishes.filter((x) => x.id !== id); }, 'Gericht gelöscht', true); },
  favDish: (id) => change((s) => upd(s.dishes, id, { fav: !s.dishes.find((x) => x.id === id).fav })),
  useDish: (id) => { const d = st.dishes.find((x) => x.id === id); change(() => add({ name: d.name, kcal: d.kcal, source: d.origin || 'MANUAL', meal: structuredClone(d.meal) }), `${d.name} hinzugefügt`, true); },
  // Zutaten
  portion: (id) => mealChange(D.applyPortion(draft.meal, id, { SMALL: st.settings.small, MEDIUM: 1, LARGE: st.settings.large }[id])),
  totalLock: () => { draft.meal = { ...draft.meal, totalOpen: !draft.meal.totalOpen }; render(); },
  lock: (id) => { draft.meal = D.toggleLock(draft.meal, id); render(); },
  delFood: (id) => mealChange(D.removeComponent(draft.meal, id)),
  resetMeal: () => mealChange(D.resetMeal(draft.meal)),
  addFood: () => foodSheet(), pickFood: (id) => foodSheet(id),
  takeFood: (code) => {
    const f = foods.find((x) => x.code === code), id = sheetCtx.id;
    if (id) { closeSheet(); return mealChange(D.setFood(draft.meal, id, { name: f.name, kcal100: f.kcal, source: 'BLS', code })); }
    sheet(`<h2>${esc(f.name)}</h2><form data-f="grams">${field(`Menge in g (${nf(f.kcal)} kcal pro 100 g)`, 'grams', 100, INT)}<p class="err" role="alert"></p><button class="btn main wide">Hinzufügen</button></form>`, { food: f });
    $('input', sheetEl).select();
  },
  saveMeal: () => {
    const m = draft.meal, k = draft.manual ?? D.mealKcal(m), err = checkName(m.name, draft.mode === 'dish' ? st.dishes : null, draft.id) || (k == null || Number.isNaN(k) ? checkKcal('') : m.editable && !m.components.length ? 'Füge mindestens eine Zutat hinzu.' : checkKcal(k));
    if (err) { $('#mealErr').textContent = err; return; }
    const { mode, id, source } = draft, name = m.name.trim(), meal = m.editable ? { ...m, name } : null; draft = null;
    page = from?.page === 'meal' ? null : from?.page ?? null; if (from) tab = from.tab; from = null; if (source === 'PHOTO' && mode === 'new') photoReset();
    change((s) => {
      if (mode === 'dish') { const d = { name, kcal: k, meal: D.rebased(meal) }; if (id) upd(s.dishes, id, d); else s.dishes.push({ id: uid(), fav: false, origin: 'MANUAL', ...d }); }
      else if (mode === 'edit') upd(s.intake, id, { name, kcal: k, meal }); else add({ name, kcal: k, source, meal });
    }, 'Gespeichert'); scrollTo(0, 0);
  },
  mealToDish: () => { const m = draft.meal, k = draft.manual ?? D.mealKcal(m), e = checkKcal(k); if (e) $('#mealErr').textContent = e; else toDish(m.name, m.editable ? D.mealKcal(m) || k : k, draft.source, { ...m, name: m.name.trim() }); },
  // Foto und Barcode
  clearPhoto: () => { photoReset(); render(); },
  cancelPhoto: () => { photo.abort?.abort(); photo.busy = false; render(); },
  estimate: async () => {
    const p = photo, pr = st.settings.provider; p.abort = new AbortController(); p.busy = true; p.error = null; render(); let late = false;
    const timer = setTimeout(() => { late = true; p.abort.abort(); }, 60000);
    try {
      const r = await estimate(p.url, pr, st.settings.models[pr], keys[pr], p.abort.signal), name = r.name.slice(0, C.MAX_NAME);
      let comps = r.components;
      if (comps.length) { try { await loadFoods(); comps = comps.map((c) => { const f = D.bestMatch(c.name, foods); return f ? { ...c, kcal100: f.kcal, source: 'BLS', code: f.code } : c; }); } catch { /* dann gelten die KI-Werte */ } }
      if (photo !== p) return;
      p.busy = false; openMeal(D.mealFrom(name, comps, comps.length ? null : r.kcal), { mode: 'new', source: 'PHOTO' });
    } catch (e) { p.busy = false; if (e.name !== 'AbortError') p.error = e; else if (late) p.error = new Error('Die Schätzung hat zu lange gedauert. Versuch es noch einmal.'); if (photo === p && tab === 'food' && !page) render(); }
    finally { clearTimeout(timer); }
  },
  scan: async () => {
    stopScan?.(); stopScan = null;
    sheet(`<h2>Barcode scannen</h2><video playsinline muted></video><p class="err" role="alert" style="margin-top:10px"></p><p style="margin:10px 0"><small>Halte den Strichcode quer ins Bild. Die Nummer wird an Open Food Facts gesendet.</small></p>
      <form data-f="code" class="row" style="align-items:end"><div class="grow">${field('Oder Nummer eintippen', 'code', '', INT)}</div><button class="btn" style="margin-bottom:12px">Suchen</button></form><label class="btn wide" style="position:relative;color:inherit;font-size:17px">Barcode aus Foto lesen<input type="file" accept="image/*" data-i="scanFile"></label>`);
    const ctx = sheetCtx;
    try { const stop = await startScan($('video', sheetEl), handleCode); if (sheetCtx === ctx) stopScan = stop; else stop(); }
    catch (e) { if (sheetCtx === ctx) { $('video', sheetEl).hidden = true; $('.err', sheetEl).textContent = e.name === 'NotAllowedError' ? 'Kilocoach darf die Kamera nicht nutzen. Erlaube es in den iPhone-Einstellungen unter Safari oder tippe die Nummer ein.' : 'Die Kamera lässt sich nicht starten. Tippe die Nummer ein oder nimm ein Foto.'; } }
  },
  search: () => searchSheet(), searchAgain: () => searchSheet(sheetCtx.q),
  moreBase: () => sheetCtx.moreBase(),
  takeProduct: (i) => { const p = sheetCtx.products[i], b = p.brand && !D.normalize(p.name).includes(D.normalize(p.brand)) ? `${p.brand} ` : ''; productSheet(p.code, { ...p, name: b + p.name }, { q: sheetCtx.q }); },
  takeBase: (code) => { const f = foods.find((x) => x.code === code); productSheet(code, { name: f.name, kcal100: f.kcal, serving: null }, { q: sheetCtx.q, source: 'MANUAL', dish: D.isDish(f) }); },
  serving: (_, el) => { $('form', sheetEl).grams.value = el.dataset.g; productKcal(); },
  productDish: () => { const v = productOk(); if (v) toDish(v.name, v.kcal, sheetCtx.source, D.mealFrom(v.name.trim(), [{ name: v.name.trim(), grams: v.g, kcal100: v.k, source: 'USER' }])); },
  manualInstead: () => { closeSheet(); foodTab = 'manual'; render(); },
  // Getränke
  drink: (id, el) => {
    const t = st.drinkTypes.find((x) => x.id === id), ml = Number(el.dataset.ml), e = foodOn(day).find((x) => x.drinkId === id), l = D.addMl(e?.liters || 0, ml);
    if (l === e?.liters) return toast('Mehr als 10 Liter am Tag gehen nicht.');
    const patch = { name: t.name, liters: l, kcal: D.drinkKcal(l, t.perLiter), taps: { ...e?.taps, [ml]: (e?.taps?.[ml] || 0) + 1 } };
    change((s) => { if (e) upd(s.intake, e.id, patch); else add({ source: 'DRINK', drinkId: id, ...patch }); }, `${t.name}: ${liters(ml)} l`, true);
  },
  zeroDrink: (id) => { extraDrinks.delete(id); change((s) => { s.intake = s.intake.filter((e) => !(e.date === day && e.drinkId === id)); }, 'Getränk entfernt', true); },
  pickDrink: () => { const has = new Set(foodOn(day).map((e) => e.drinkId)); sheet(`<h2>Getränk hinzufügen</h2><ul class="list">${sorted(st.drinkTypes.filter((t) => !t.fav && !has.has(t.id) && !extraDrinks.has(t.id))).map((t) => `<li><button type="button" class="hit" data-a="showDrink" data-id="${t.id}"><span class="t">${esc(t.name)}<small class="num">${nf(t.perLiter)} kcal pro Liter</small></span></button></li>`).join('')}</ul>${btn('editDrink', 'Neues Getränk', 'wide')}`); },
  showDrink: (id) => { extraDrinks.add(id); closeSheet(); render(); },
  favDrink: (id) => change((s) => upd(s.drinkTypes, id, { fav: !s.drinkTypes.find((x) => x.id === id).fav })),
  editDrink: (id) => drinkSheet(st.drinkTypes.find((x) => x.id === id)),
  takeDrink: (code) => { const f = foods.find((x) => x.code === code), form = $('form', sheetEl); form.name.value = f.name.slice(0, C.MAX_NAME); form.per.value = Math.max(1, Math.round(f.kcal * 10)); $('[data-o=hits]', sheetEl).innerHTML = ''; $('input[type=search]', sheetEl).value = ''; },
  ml: (_, el) => { const on = el.getAttribute('aria-pressed') !== 'true'; el.setAttribute('aria-pressed', on); el.classList.toggle('main', on); },
  delDrinkType: (id) => { closeSheet(); change((s) => { s.drinkTypes = s.drinkTypes.filter((x) => x.id !== id); }, 'Getränk gelöscht', true); },
  // Aktivitäten
  activity: (id) => activitySheet(st.activities.find((x) => x.id === id)),
  delActivity: (id) => { closeSheet(); change((s) => { s.activities = s.activities.filter((x) => x.id !== id); }, 'Aktivität gelöscht', true); },
  editType: (id) => { const t = st.activityTypes.find((x) => x.id === id); sheet(`<h2>${t ? 'Art bearbeiten' : 'Neue Art'}</h2><form data-f="type">${field('Name', 'name', t?.name, `maxlength="${C.MAX_NAME}"`)}${field('MET (1 bis 23)', 'met', t ? String(t.met).replace('.', ',') : '', DEC)}<p class="err" role="alert"></p><div class="stack"><button class="btn main wide">Speichern</button>${t ? btn('delType', 'Löschen', 'wide danger', `data-id="${id}"`) : ''}</div></form>`, { id }); },
  delType: (id) => { if (st.activities.some((a) => a.typeId === id)) return setErr(sheetEl, 'Diese Art wird noch von Einträgen verwendet und kann nicht gelöscht werden.'); closeSheet(); change((s) => { s.activityTypes = s.activityTypes.filter((x) => x.id !== id); }, 'Art gelöscht', true); },
  // Gewicht
  range: (id) => { range = Number(id); render(); },
  addWeight: (id) => { const w = st.weights.find((x) => x.id === id); sheet(`<h2>${w ? 'Messung ändern' : 'Gewicht eintragen'}</h2><form data-f="weight">${w ? `<p style="margin-bottom:12px">${dayName(w.date)}</p>` : field('Datum', 'date', today, `type="date" min="${st.settings.startDate}" max="${today}"`)}${field('Gewicht (kg)', 'kg', w ? nf(w.kg, 1) : '', DEC)}<p class="err" role="alert"></p><div class="stack"><button class="btn main wide">Speichern</button>${w && w.date !== st.settings.startDate ? btn('delWeight', 'Löschen', 'wide danger', `data-id="${id}"`) : ''}</div></form>`, { id: w?.id }); },
  delWeight: (id) => { closeSheet(); change((s) => { s.weights = s.weights.filter((x) => x.id !== id); }, 'Messung gelöscht', true); },
  // Einstellungen
  provider: (id) => change((s) => { s.settings.provider = id; }),
  export: async () => {
    const name = `kilocoach-sicherung-${today}.json`, file = new File([JSON.stringify(st)], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
  doImport: () => { st = sheetCtx.data; closeSheet(); tab = 'start'; page = null; day = today; persist(); render(); toast('Sicherung geladen'); },
};
function photoReset() { photo?.abort?.abort(); photo = null; }

// ---------- Formulare ----------
function profileInput(f) {
  const h = D.parseInt10(f.height.value), y = D.parseInt10(f.year.value), age = y == null ? -1 : D.ageAt(y, today);
  const err = !(h >= 120 && h <= 230) ? 'Größe: 120 bis 230 cm.' : age < 14 || age > 100 ? 'Bitte ein gültiges Geburtsjahr eingeben (Alter 14 bis 100).' : !f.sex.value ? 'Bitte das Geschlecht wählen.' : '';
  return { err, v: { heightCm: h, birthYear: y, sex: f.sex.value } };
}
const kgOf = (t) => { const n = D.parseNum(t); return n == null ? null : D.round1(n); };
const F = {
  onboard: (f) => {
    const { err, v } = profileInput(f), kg = kgOf(f.kg.value);
    if (!setErr(f, err || (kg >= 30 && kg <= 300 ? '' : 'Gewicht: 30 bis 300 kg.'))) return;
    const m = D.maxDeficit(null, D.bmr(v.sex, kg, v.heightCm, D.ageAt(v.birthYear, today)), C.BASE_DEFAULT);
    navigator.storage?.persist?.();
    change((s) => { s.profile = { ...v, created: today }; s.settings.startDate = today; s.weights = [{ id: uid(), date: today, ts: Date.now(), kg }]; s.periods = [{ validFrom: today, baseFactor: C.BASE_DEFAULT, targetDeficit: m.locked ? 0 : Math.min(C.DEFAULT_DEFICIT, m.value) }]; }); scrollTo(0, 0);
  },
  profile: (f) => { const { err, v } = profileInput(f); if (setErr(f, err)) change((s) => { Object.assign(s.profile, v); }, 'Gespeichert'); },
  goal: (f) => {
    const t = f.kg.value.trim(), kg = t ? kgOf(t) : null, min = D.minTargetWeight(st.profile.heightCm);
    if (setErr(f, t && !(kg >= min && kg <= 300) ? `Zielgewicht: ${nf(min, 1)} bis 300 kg.` : '')) change((s) => { s.settings.targetWeight = kg; }, 'Gespeichert');
  },
  ai: (f) => {
    const p = st.settings.provider, m = f.model.value.trim();
    if (!setErr(f, m ? '' : 'Bitte ein Modell eingeben.')) return;
    keys = { ...keys, [p]: f.key.value.trim() }; S.put('keys', keys).catch(() => toast('Der Key konnte nicht gespeichert werden.')); change((s) => { s.settings.models[p] = m; }, 'Gespeichert');
  },
  manual: (f) => { const n = f.name.value.trim(), k = f.kcal.value; if (setErr(f, checkName(n) || checkKcal(k))) { document.activeElement?.blur(); change(() => add({ name: n, kcal: D.parseInt10(k), source: 'MANUAL' }), `${n} hinzugefügt`, true); } },
  entry: (f) => { const id = sheetCtx.id; if (setErr(f, checkName(f.name.value) || checkKcal(f.kcal.value))) { const p = { name: f.name.value.trim(), kcal: D.parseInt10(f.kcal.value) }; closeSheet(); change((s) => upd(s.intake, id, p), 'Gespeichert'); } },
  again: (f) => { const source = sheetCtx.source; if (setErr(f, checkName(f.name.value) || checkKcal(f.kcal.value))) { const p = { name: f.name.value.trim(), kcal: D.parseInt10(f.kcal.value), source }; closeSheet(); change(() => add(p), 'Hinzugefügt', true); } },
  dish: (f) => { const id = sheetCtx.id; if (setErr(f, checkName(f.name.value, st.dishes, id) || checkKcal(f.kcal.value))) { const p = { name: f.name.value.trim(), kcal: D.parseInt10(f.kcal.value) }; closeSheet(); change((s) => { if (id) upd(s.dishes, id, p); else s.dishes.push({ id: uid(), fav: false, origin: 'MANUAL', meal: null, ...p }); }, 'Gespeichert'); } },
  grams: (f) => { const g = D.parseInt10(f.grams.value), x = sheetCtx.food; if (setErr(f, g >= 1 && g <= C.MAX_GRAMS ? '' : 'Menge: 1 bis 2000 g.')) { closeSheet(); mealChange(D.addComponent(draft.meal, { name: x.name, grams: g, kcal100: x.kcal, source: 'BLS', code: x.code })); } },
  ownFood: (f) => {
    const id = sheetCtx.id, k = D.parseNum(f.k100.value), g = id ? 1 : D.parseInt10(f.grams.value);
    if (!setErr(f, checkName(f.name.value) || (k == null || k > C.MAX_KCAL100 ? 'kcal pro 100 g: Zahl von 0 bis 900.' : g >= 1 && g <= C.MAX_GRAMS ? '' : 'Menge: 1 bis 2000 g.'))) return;
    const p = { name: f.name.value.trim(), kcal100: k, source: 'USER', code: null }; closeSheet();
    mealChange(id ? D.setFood(draft.meal, id, p) : D.addComponent(draft.meal, { ...p, grams: g }));
  },
  code: (f) => { const c = f.code.value.trim(); if (setErr(sheetEl, /^\d{8,14}$/.test(c) ? '' : 'Ein Barcode hat 8 bis 14 Ziffern.')) handleCode(c); },
  search: (f) => { const q = f.q.value.trim(); if (setErr(sheetEl, q.length < 2 ? 'Bitte mindestens zwei Zeichen eingeben.' : '')) { f.q.blur(); runSearch(q); } },
  product: () => { const v = productOk(); if (!v) return; const name = v.name.trim(), { source, edit } = sheetCtx, e = { name, kcal: v.kcal, grams: v.g, k100: v.k }; closeSheet(); if (edit) change((s) => upd(s.intake, edit, e), 'Gespeichert'); else change(() => add({ source, ...e }), `${name} hinzugefügt`, true); },
  drink: (f) => {
    const id = sheetCtx.id, per = D.parseInt10(f.per.value), ml = [...f.querySelectorAll('[data-a=ml][aria-pressed=true]')].map((b) => Number(b.dataset.ml));
    if (!setErr(f, checkName(f.name.value, st.drinkTypes, id) || (per >= 1 && per <= 9000 ? '' : 'kcal pro Liter: ganze Zahl von 1 bis 9000.') || (ml.length ? '' : 'Wähl mindestens eine Menge.'))) return;
    const p = { name: f.name.value.trim(), perLiter: per, ml }, nid = id || uid(); closeSheet(); if (!id) extraDrinks.add(nid);
    change((s) => { if (id) upd(s.drinkTypes, id, p); else s.drinkTypes.push({ id: nid, fav: false, ...p }); }, 'Gespeichert');
  },
  activity: (f) => { const id = sheetCtx.id, m = D.parseInt10(f.min.value), t = f.type.value; if (setErr(f, m >= 1 && m <= 600 ? '' : 'Dauer: 1 bis 600 Minuten.')) { closeSheet(); change((s) => { if (id) upd(s.activities, id, { durationMin: m }); else s.activities.push({ id: uid(), date: day, typeId: t, durationMin: m }); }, id ? 'Gespeichert' : 'Aktivität hinzugefügt', !id); } },
  type: (f) => { const id = sheetCtx.id, met = D.parseNum(f.met.value); if (setErr(f, checkName(f.name.value, st.activityTypes, id) || (met >= 1 && met <= 23 ? '' : 'MET: Zahl von 1 bis 23.'))) { const p = { name: f.name.value.trim(), met }; closeSheet(); change((s) => { if (id) upd(s.activityTypes, id, p); else s.activityTypes.push({ id: uid(), ...p }); }, 'Gespeichert'); } },
  weight: (f) => {
    const id = sheetCtx.id, kg = kgOf(f.kg.value), date = f.date?.value, start = st.settings.startDate;
    if (!setErr(f, !(kg >= 30 && kg <= 300) ? 'Gewicht: 30 bis 300 kg.' : !id && !(date >= start && date <= today) ? `Datum: ${dmy(start)} bis heute.` : '')) return;
    closeSheet(); change((s) => { const old = id || (date === start && s.weights.find((w) => w.date === start)?.id); if (old) upd(s.weights, old, { kg }); else s.weights.push({ id: uid(), date, ts: Date.now(), kg }); }, 'Gewicht gespeichert');
  },
};

// ---------- Eingaben während des Tippens ----------
function patchMeal(skip) {
  const m = draft.meal;
  for (const c of m.components) { const row = $(`[data-c="${c.id}"]`, view), i = $('input', row); if (i !== skip) i.value = c.grams; $('[data-o=ck]', row).textContent = kcal(D.componentKcal(c)); }
  const t = $('[data-i=total]', view); if (t && t !== skip) t.value = m.total;
  const k = $('[data-i=mealKcal]', view), o = $('[data-o=kcal]', view); if (k) k.value = D.mealKcal(m); if (o) o.textContent = kcal(D.mealKcal(m));
}
let gramBase = null; // Stand beim Antippen des Feldes: Zwischenstände beim Tippen verfälschen so die Verteilung nicht.
const I = {
  pickDay: (el) => { if (el.value >= st.settings.startDate && el.value <= today) { day = el.value; extraDrinks.clear(); render(); } },
  mealName: (el) => { draft.meal.name = el.value; }, mealKcal: (el) => { draft.manual = D.parseInt10(el.value) ?? NaN; },
  grams: (el) => { const g = D.parseInt10(el.value); if (g == null) return; const r = D.setGrams(gramBase || draft.meal, el.dataset.id, Math.min(g, C.MAX_GRAMS)); draft.meal = { ...r.meal, name: draft.meal.name }; draft.manual = null; $('[data-o=clamp]', view).textContent = r.clamped == null ? '' : `Höchstens ${r.clamped} g, solange das Gesamtgewicht fest ist.`; patchMeal(el); },
  total: (el) => { const g = D.parseInt10(el.value); if (g == null) return; draft.meal = { ...D.setTotal(gramBase || draft.meal, Math.min(g, 30000)), name: draft.meal.name }; draft.manual = null; patchMeal(el); },
  foodQ: (el) => foodHits(el.value, $('[data-o=hits]', sheetEl), 'takeFood'), drinkQ: (el) => foodHits(el.value, $('[data-o=hits]', sheetEl), 'takeDrink'),
  product: productKcal, act: actKcal, actType: (el) => { $('form', sheetEl).min.value = sheetCtx.last(el.value); actKcal(); },
  deficit: (el) => { $('[data-o=def]').textContent = kcal(+el.value); $('[data-o=loss]').textContent = `Geschätzt ${nf(D.sixMonthLoss(+el.value), 1)} kg weniger in 6 Monaten.`; },
  factor: (el) => { $('[data-o=bf]').textContent = nf(+el.value, 2); }, portionSize: (el) => { $(`[data-o=${el.dataset.id}]`).textContent = `${el.value} %`; },
};
const N = { // nach Abschluss der Eingabe
  deficit: (el) => setPeriod({ targetDeficit: +el.value }), factor: (el) => setPeriod({ baseFactor: D.snapFactor(+el.value) }), portionSize: (el) => change((s) => { s.settings[el.dataset.id] = +el.value / 100; }),
  photo: async (el) => { const f = el.files[0]; if (!f) return; try { photo = { url: await prepareImage(f) }; render(); } catch { toast('Das Foto lässt sich nicht lesen. Nimm bitte ein anderes.'); } },
  scanFile: async (el) => { const f = el.files[0], ctx = sheetCtx; if (!f) return; let c = null; try { c = await scanFile(f); } catch { /* kein Code */ } if (sheetCtx === ctx) c ? handleCode(c) : setErr(sheetEl, 'Im Foto ist kein Barcode zu erkennen.'); },
  import: async (el) => {
    const f = el.files[0]; if (!f) return; el.value = '';
    try { const data = S.checkBackup(JSON.parse(await f.text())); sheet(`<h2>Sicherung laden?</h2><p style="margin-bottom:14px">Die Sicherung enthält ${data.intake.length} Einträge und ${data.weights.length} Messungen seit ${dmy(data.settings.startDate)}.${st.profile ? ' Sie ersetzt alles, was jetzt in der App ist.' : ''}</p><div class="stack">${btn('doImport', st.profile ? 'Alles ersetzen' : 'Laden', 'main wide')}${btn('close', 'Abbrechen', 'wide')}</div>`, { data }); }
    catch { toast('Das ist keine gültige Kilocoach-Sicherung.'); }
  },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.id, b); });
document.addEventListener('submit', (e) => { e.preventDefault(); F[e.target.dataset.f]?.(e.target); });
document.addEventListener('input', (e) => I[e.target.dataset.i]?.(e.target));
document.addEventListener('change', (e) => N[e.target.dataset.i]?.(e.target));
document.addEventListener('focusin', (e) => { if (['grams', 'total'].includes(e.target.dataset.i)) { gramBase = draft.meal; e.target.select(); } });
document.addEventListener('focusout', (e) => {
  if (!['grams', 'total'].includes(e.target.dataset.i)) return;
  const changed = gramBase !== draft?.meal; gramBase = null;
  if (!draft || page !== 'meal') return;
  patchMeal(null);
  if (changed) setTimeout(() => { if (page === 'meal' && !view.contains(document.activeElement)) { const y = scrollY; render(); scrollTo(0, y); } }, 250); // Schlösser neu zeichnen
});
function tick() { const n = D.logicalDay(); if (n !== today) { if (day === today) day = n; today = n; if (!sheetEl.open && page !== 'meal') render(); } }
document.addEventListener('visibilitychange', () => { if (document.hidden) closeScanOnHide(); else tick(); });
const closeScanOnHide = () => { if (stopScan) closeSheet(); };
setInterval(tick, 30000);

// ---------- Start ----------
(async () => {
  try {
    st = await S.get('state') || st; keys = { ...keys, ...await S.get('keys') };
    render();
  } catch (e) { view.innerHTML = `<h1>Kilocoach</h1><p>Der Speicher lässt sich nicht öffnen. Ist der private Modus von Safari an? Dann öffne die App in einem normalen Tab.</p>`; console.error(e); return; }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline-Betrieb nicht verfügbar', e));
})();
