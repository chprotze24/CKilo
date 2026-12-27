# Kilocoach fürs iPhone

Web-App für die Kalorienbilanz, portiert von der Android-App [Kilocoach](https://github.com/dgi-ct/kilocoach) (Magazin c't). Kein Build nötig: Der Ordner enthält fertige Dateien.

## Auf GitHub Pages stellen (einmalig, kostenlos)

1. Auf github.com ein neues, öffentliches Repository anlegen, zum Beispiel `kilocoach-web`.
2. „uploading an existing file“ wählen und den **Inhalt** dieses Ordners hineinziehen. `index.html` muss ganz oben liegen. „Commit changes“.
3. Settings → Pages → „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, „Save“.
4. Nach kurzer Zeit steht dort die Adresse, etwa `https://DEINNAME.github.io/kilocoach-web/`.

Öffentlich sind dabei nur die Programmdateien. Einträge und API-Key bleiben auf dem iPhone. Jeder andere Webspace mit HTTPS geht auch; ohne HTTPS gibt Safari die Kamera nicht frei.

## Aufs iPhone

1. Adresse in **Safari** öffnen, Teilen → „Zum Home-Bildschirm“.
2. Kilocoach **vom Home-Bildschirm** starten und erst dort das Profil anlegen. Daten aus dem Safari-Tab werden nicht übernommen.
3. Für die Foto-Schätzung: Mehr → Foto-Schätzung → eigenen API-Key eintragen (Google Gemini oder OpenRouter).
4. Ab und zu Mehr → Sicherung → „Sicherung erstellen“.

## Was gegenüber Android fehlt

- Schritte aus Health Connect und Garmin-Daten (Web-Apps haben keinen Zugriff auf Apple Health)
- Abend-Erinnerung (Ersatz: tägliche Erinnerung in der iPhone-App „Erinnerungen“)
- KI auf dem Gerät (Gemini Nano), CSV-Export, Import von Android-Sicherungen

## Produktsuche

Die Aufgabe `.github/workflows/produkte.yml` baut jeden Montag aus dem Export von Open Food Facts eine Liste deutscher Produkte und legt sie im Branch `produkte` ab. Die App lädt sie von dort und durchsucht sie auf dem iPhone. Von Hand starten: Actions → Produktliste → „Run workflow“. Heißt das Repository anders, die Adresse in `js/products.js` anpassen.

## Ändern

`js/domain.js` enthält die Formeln, `js/app.js` die Oberfläche. Nach jeder Änderung in `sw.js` die `VERSION` erhöhen, sonst zeigt das iPhone die alte Fassung. Danach die App ein- bis zweimal neu starten.

## Lizenzen

Code: MIT (`LICENSE`). Lebensmittel: Max Rubner-Institut (2025), Bundeslebensmittelschlüssel (BLS) 4.0, CC BY 4.0, DOI 10.25826/Data20251217-134202-0, nur Energiewerte. Barcode- und Produktdaten: Contains data from Open Food Facts, available under the Open Database License (auch die abgeleitete Liste im Branch `produkte`). Scanner: zxing-wasm, MIT (`lib/LICENSE-zxing-wasm`).
