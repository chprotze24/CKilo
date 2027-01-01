// Speicher: der gesamte Zustand liegt als ein Objekt in IndexedDB auf dem Gerät. API-Keys liegen getrennt und nie im Backup.
const DB = 'kilocoach', STORE = 'kv';
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
export async function get(key) {
  const db = await open();
  return new Promise((ok, no) => { const r = db.transaction(STORE).objectStore(STORE).get(key); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
export async function put(key, value) {
  const db = await open();
  return new Promise((ok, no) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(value, key); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
}
export const emptyState = () => ({
  format: 'kilocoach-web', version: 1, profile: null,
  settings: { startDate: null, targetWeight: null, small: 0.75, large: 1.25, provider: 'gemini', models: { gemini: 'gemini-3.5-flash-lite', openrouter: 'google/gemma-4-31b-it:free' } },
  periods: [], weights: [], intake: [], dishes: [], activities: [],
  drinkTypes: [
    { id: 'cola', name: 'Cola', perLiter: 420, ml: [330, 500, 1000], fav: false },
    { id: 'saft', name: 'Saft', perLiter: 450, ml: [200, 330], fav: false },
    { id: 'bier', name: 'Bier', perLiter: 430, ml: [330, 500], fav: false }],
  activityTypes: [{ id: 'gehen', name: 'Gehen', met: 3.8 }, { id: 'joggen', name: 'Joggen', met: 7.5 }, { id: 'rad', name: 'Radfahren 20 km/h', met: 8 }],
});
/** Prüft eine Backup-Datei; wirft bei unbrauchbarem Inhalt. */
export function checkBackup(o) {
  const D = /^\d{4}-\d{2}-\d{2}$/, num = (x, lo, hi) => typeof x === 'number' && x >= lo && x <= hi, str = (x) => typeof x === 'string';
  const ID = /^[\w-]{1,64}$/, idName = (e) => ID.test(e.id) && str(e.name);
  const meal = (m) => m == null || (Array.isArray(m.components) && num(m.total, 0, 1e6) && Array.isArray(m.base?.components) && num(m.base.total, 0, 1e6) &&
    [...m.components, ...m.base.components].every((c) => /^c\d+$/.test(c.id) && str(c.name) && num(c.grams, 0, 1e5) && num(c.kcal100, 0, 900) && ['BLS', 'AI', 'USER'].includes(c.source)));
  const ok = o?.format === 'kilocoach-web' && o.version === 1 && o.settings && D.test(o.settings.startDate) &&
    o.profile && ['MALE', 'FEMALE'].includes(o.profile.sex) && num(o.profile.heightCm, 120, 230) && num(o.profile.birthYear, 1900, 2100) && D.test(o.profile.created) &&
    ['gemini', 'openrouter'].includes(o.settings.provider) && str(o.settings.models?.gemini) && str(o.settings.models?.openrouter) &&
    num(o.settings.small, .5, .95) && num(o.settings.large, 1.05, 2) && (o.settings.targetWeight === null || num(o.settings.targetWeight, 30, 300)) &&
    ['periods', 'weights', 'intake', 'dishes', 'activities', 'drinkTypes', 'activityTypes'].every((k) => Array.isArray(o[k])) &&
    o.periods.length && o.weights.length &&
    o.periods.every((p) => D.test(p.validFrom) && num(p.baseFactor, 1, 1.6) && num(p.targetDeficit, 0, 500)) &&
    o.weights.every((w) => ID.test(w.id) && D.test(w.date) && num(w.kg, 30, 300)) &&
    o.intake.every((e) => idName(e) && D.test(e.date) && num(e.kcal, 0, 1e5) && (e.grams == null || (num(e.grams, 1, 2000) && num(e.k100, 0, 900))) && ['MANUAL', 'PHOTO', 'BARCODE', 'DRINK'].includes(e.source) && meal(e.meal) &&
      (e.source !== 'DRINK' || (num(e.liters, 0, 10) && ID.test(e.drinkId)))) &&
    o.dishes.every((e) => idName(e) && num(e.kcal, 0, 5000) && meal(e.meal)) &&
    o.activities.every((e) => ID.test(e.id) && D.test(e.date) && ID.test(e.typeId) && num(e.durationMin, 1, 600)) &&
    o.activityTypes.every((e) => idName(e) && num(e.met, 1, 23)) &&
    o.drinkTypes.every((e) => idName(e) && num(e.perLiter, 1, 9000) && Array.isArray(e.ml) && e.ml.every((n) => num(n, 1, 1000)));
  if (!ok) throw new Error('Keine gültige Kilocoach-Sicherung.');
  return o;
}
