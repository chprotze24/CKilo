// Foto verkleinern, an den gewählten Anbieter senden und die Antwort auswerten. Der Key steht nur im Anfrage-Header.
import { parseEstimate } from './domain.js';
const PROMPT = `Du siehst ein Foto einer Mahlzeit oder eines Getränks. Bestimme die Mahlzeit und zerlege sie in ihre Bestandteile. Schätze für jeden Bestandteil das Gewicht in Gramm und den Brennwert in kcal pro 100 g.
Regeln:
- Verwende einfache deutsche Bezeichnungen wie in einer Nährwerttabelle, mit Zubereitungszustand, z. B. "Spaghetti, gekocht" oder "Hähnchenbrust, gebraten".
- Nutze nach Möglichkeit die Bezeichnungen des Bundeslebensmittelschlüssels, z. B. "Teigwaren gekocht" (statt Spaghetti/Nudeln), "Hafer Flocken", "Speisequark Magerstufe", "Joghurt mild 3,5 % Fett", "Roggenvollkornbrot", "Tomatensoße".
- Führe versteckte Fette und Soßen als eigene Bestandteile auf, wenn sie wahrscheinlich enthalten sind, z. B. Öl, Butter, Dressing, Mayonnaise.
- Schätze die Menge anhand von Teller, Besteck, Glas oder Verpackung im Bild.
- Bei Getränken ist das Gewicht die Menge in ml (1 ml = 1 g).
- Nenne höchstens 15 Bestandteile.
- Ist keine Mahlzeit zu erkennen, gib "components" als leere Liste zurück.
Antworte ausschließlich mit JSON, ohne Erklärung und ohne Markdown, genau in dieser Form:
{"name": "Spaghetti Bolognese", "components": [{"name": "Spaghetti, gekocht", "grams": 250, "kcalPer100g": 150}]}`;
export const PROVIDERS = { gemini: 'Google Gemini', openrouter: 'OpenRouter' };
export const ERR = {
  KEY: 'Der API-Key fehlt oder wird vom Anbieter abgelehnt.', LIMIT: 'Das Modell ist gerade ausgelastet oder dein Kontingent ist aufgebraucht. Versuch es später noch einmal.',
  NET: 'Keine Verbindung zum Anbieter. Prüf dein Netz und versuch es noch einmal.', DOWN: 'Das Modell antwortet nicht. Prüf in den Einstellungen den Modellnamen oder wähl ein anderes.',
  BAD: 'Im Foto wurde keine Mahlzeit erkannt. Versuch es noch einmal oder nimm ein anderes Foto.',
};
const fail = (code) => Object.assign(new Error(ERR[code]), { code });

/** Verkleinert auf höchstens 1024 px und kodiert neu als JPEG; dadurch fallen Ort und andere Metadaten weg. */
export async function prepareImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const f = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(url); }
}
export async function estimate(dataUrl, provider, model, key, signal) {
  if (!key) throw fail('KEY');
  const gem = provider === 'gemini';
  const url = gem ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent` : 'https://openrouter.ai/api/v1/chat/completions';
  const body = gem
    ? { contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: dataUrl.split(',')[1] } }] }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }
    : { model, temperature: 0.2, messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: dataUrl } }] }] };
  let res, text;
  try {
    res = await fetch(url, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...(gem ? { 'x-goog-api-key': key } : { Authorization: `Bearer ${key}` }) }, body: JSON.stringify(body) });
    text = await res.text();
  } catch (e) { if (e.name === 'AbortError') throw e; throw fail('NET'); }
  if (res.status === 401 || res.status === 403 || (res.status === 400 && text.includes('API_KEY_INVALID'))) throw fail('KEY');
  if (res.status === 429) throw fail('LIMIT');
  if (!res.ok) throw fail('DOWN');
  let out = null;
  try {
    const j = JSON.parse(text);
    out = parseEstimate(gem ? (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('') : j.choices?.[0]?.message?.content || '');
  } catch { /* unbrauchbar */ }
  if (!out) throw fail('BAD');
  return out;
}
