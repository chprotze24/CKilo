// Produktliste auf dem Gerät: einmal laden, dann offline durchsuchen, höchstens wöchentlich auffrischen.
import * as S from './store.js';
import { parseProducts, searchList } from './domain.js';
const URL_LIST = 'https://raw.githubusercontent.com/chprotze24/CKilo/produkte/produkte.tsv', WEEK = 7 * 864e5;
let list = null, pending = null, checked = false;

async function download(onProgress) {
  let r;
  try { r = await fetch(URL_LIST, { credentials: 'omit' }); } catch { throw new Error('Für das erste Laden der Produktliste brauchst du Internet.'); }
  if (!r.ok) throw new Error('Die Produktliste ist noch nicht verfügbar. Versuch es später noch einmal.');
  let text = '', n = 0; const reader = r.body.getReader(), dec = new TextDecoder();
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; text += dec.decode(value, { stream: true }); onProgress?.(n / 1e6); } }
  catch { throw new Error('Das Laden der Produktliste wurde unterbrochen. Versuch es noch einmal.'); }
  text += dec.decode();
  const parsed = parseProducts(text); // wirft bei unvollständiger Datei
  await S.put('products', { text, loaded: Date.now() }).catch(() => {}); // ohne Platz gilt die Liste nur bis zum Schließen
  return parsed;
}
export async function loadProducts(onProgress) {
  if (!list) {
    pending ||= (async () => {
      const saved = await S.get('products').catch(() => null);
      if (saved) try { list = parseProducts(saved.text); list.loaded = saved.loaded; } catch { /* neu laden */ }
      if (!list) { list = await download(onProgress); list.loaded = Date.now(); }
    })().finally(() => { pending = null; });
    await pending;
  }
  if (!checked && Date.now() - list.loaded > WEEK && navigator.onLine) { checked = true; download().then((l) => { list = l; list.loaded = Date.now(); }).catch(() => {}); }
  return list;
}
export const findProducts = async (q, onProgress) => searchList(await loadProducts(onProgress), q);
/** Barcode in der gespeicherten Liste, ohne sie eigens herunterzuladen. */
export async function findCode(code) {
  if (!list && !(await S.get('products').catch(() => null))) return null;
  const l = await loadProducts(), i = l.lines.findIndex((x) => x.endsWith(`\t${code}`));
  return i < 0 ? null : l.item(i);
}
