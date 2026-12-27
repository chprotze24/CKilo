"""Liest den CSV-Export von Open Food Facts (Tab-getrennt, von stdin) und schreibt die deutsche Produktliste.
Zeile: Name, Marke, Packung, kcal je 100 g, Portion in g, Barcode. Häufig gescannte Produkte stehen oben."""
import re, sys, datetime

out = sys.argv[1]
minimum = int(sys.argv[2]) if len(sys.argv) > 2 else 20000
src = sys.stdin.buffer
col = {n: i for i, n in enumerate(src.readline().decode('utf-8').rstrip('\r\n').split('\t'))}
need = ['code', 'product_name', 'quantity', 'brands', 'countries_tags', 'energy-kcal_100g', 'energy_100g', 'serving_quantity', 'unique_scans_n']
missing = [n for n in need if n not in col]
if missing: sys.exit(f'Spalten fehlen im Export: {missing}')
I = [col[n] for n in need]
clean = lambda t, n: re.sub(r'\s+', ' ', t).strip()[:n].strip()
def num(t):
    try: v = float(t)
    except ValueError: return None
    return v if 0 <= v < 1e6 else None

rows = {}
for raw in src:
    if b'en:germany' not in raw: continue
    f = raw.decode('utf-8', 'replace').rstrip('\r\n').split('\t')
    if len(f) != len(col): continue
    code, name, qty, brands, countries, kcal, kj, serving, scans = (f[i] for i in I)
    if 'en:germany' not in countries.split(','): continue
    name, brand = clean(name, 80), clean(brands.split(',')[0], 40)
    k = num(kcal)
    if k is None:
        j = num(kj); k = None if j is None else j / 4.184
    if not re.fullmatch(r'\d{8,14}', code) or len(name) < 2 or k is None or k > 900: continue
    s = num(serving) or 0
    key = (name.lower(), brand.lower(), round(k))
    n = num(scans) or 0
    if key not in rows or n > rows[key][0]:
        rows[key] = (n, name, brand, clean(qty, 20), f'{k:.1f}'.removesuffix('.0'), str(round(s)) if 0 < s <= 2000 else '', code)
if len(rows) < minimum: sys.exit(f'Nur {len(rows)} Produkte gefunden, der Export wirkt unvollständig.')
with open(out, 'w', encoding='utf-8', newline='\n') as o:
    o.write(f'kilocoach-produkte\t1\t{datetime.date.today()}\t{len(rows)}\n')
    for r in sorted(rows.values(), key=lambda r: (-r[0], r[1].lower(), r[6])): o.write('\t'.join(r[1:]) + '\n')
print(f'{len(rows)} Produkte')
