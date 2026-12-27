// Barcode-Scanner: Kamerabild an die mitgelieferte zxing-Bibliothek, Produktdaten von Open Food Facts.
import { parseProduct, parseSearch } from './domain.js';
let lib;
const load = () => lib ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'lib/zxing-reader.js';
  s.onload = () => { const Z = globalThis.ZXingWASM; Z.prepareZXingModule({ overrides: { locateFile: () => new URL('lib/zxing_reader.wasm', document.baseURI).href } }); ok(Z); };
  s.onerror = () => { lib = null; s.remove(); no(new Error('Scanner konnte nicht geladen werden.')); };
  document.head.append(s);
});
const OPT = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 };
async function decode(img) {
  const r = (await (await load()).readBarcodes(img, OPT)).find((x) => x.isValid !== false && /^\d{8,14}$/.test(x.text));
  return r?.text || null;
}
/** Startet die Kamera im <video>; ruft onCode einmal auf. Liefert eine Stopp-Funktion. */
export async function startScan(video, onCode) {
  let live = true, stream;
  const stop = () => { live = false; stream?.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    video.srcObject = stream; await video.play(); await load();
  } catch (e) { stop(); throw e; }
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  (async () => {
    while (live) {
      if (video.videoWidth) {
        const w = video.videoWidth, h = video.videoHeight, f = Math.min(1, 1280 / Math.max(w, h));
        c.width = Math.round(w * f); c.height = Math.round(h * f); g.drawImage(video, 0, 0, c.width, c.height);
        try { const code = await decode(g.getImageData(0, 0, c.width, c.height)); if (code && live) { stop(); onCode(code); return; } } catch { /* nächstes Bild */ }
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  })();
  return stop;
}
export const scanFile = (file) => decode(file);
const cache = new Map();
/** Textsuche nach Produkten. Erlaubt sind 10 Anfragen pro Minute, daher nur auf Knopfdruck. Zeitweise verlangt der Server ein Konto; das wird gemeldet und nicht wiederholt. */
export async function searchProducts(q, alive = () => true) {
  const key = q.trim().toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const url = `https://world.openfoodfacts.org/cgi/search.pl?${new URLSearchParams({ search_terms: q.trim(), search_simple: 1, action: 'process', json: 1, page_size: 50, sort_by: 'unique_scans_n',
    tagtype_0: 'countries', tag_contains_0: 'contains', tag_0: 'germany', fields: 'code,product_name,product_name_de,brands,quantity,nutriments,serving_quantity' })}`;
  let net = false;
  for (let i = 0; i < 2 && alive(); i++) {
    if (i) await new Promise((r) => setTimeout(r, 2000));
    if (!alive()) return [];
    try {
      const r = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(15000) }); net = false;
      if (r.status === 429) break;
      if (r.status === 401 || r.status === 403 || (r.status === 503 && /account|sign in/i.test(await r.clone().text()))) throw new Error('GATE');
      if (r.ok) { const l = parseSearch(await r.json()); if (l) { cache.set(key, l); return l; } }
    } catch (e) { if (e.message === 'GATE') throw new Error('Open Food Facts lässt die Textsuche gerade nur mit Konto zu. Scanne den Barcode oder nimm ein allgemeines Lebensmittel.'); net = e instanceof TypeError; }
  }
  throw new Error(net ? 'Keine Verbindung zu Open Food Facts.' : 'Die Produktsuche ist gerade überlastet. Versuch es in einer Minute noch einmal oder scanne den Barcode.');
}
/** Produkt oder null (nicht gefunden); wirft bei Netz- oder Serverfehlern. */
export async function lookup(code) {
  let r;
  try { r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=product_name,product_name_de,nutriments,serving_quantity,product_quantity`, { credentials: 'omit', signal: AbortSignal.timeout(15000) }); }
  catch { throw new Error('Keine Verbindung zu Open Food Facts.'); }
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Open Food Facts ist gerade nicht erreichbar.');
  return parseProduct(await r.json());
}
