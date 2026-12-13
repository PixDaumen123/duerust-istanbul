# Dürüst

Web-App für Touristen in Istanbul: Orte mit fairen Preisen finden, Sterne vergeben, im öffentlichen Chat schreiben und Empfehlungen als Bild teilen. Anbieter können ihr Geschäft anmelden und verbindliche Preise veröffentlichen.

## Funktionen
- **Entdecken:** schlanke Liste ohne Preisschilder, Kategorien (u. a. Bars, Shisha), Filter nach Viertel, „Gemerkt“ und „Nur geprüfte“
- **Recherchierte Orte:** bekannte Bars und Shisha-Cafés aus Reiseführern 2026 (`data.js`), markiert als „Von uns recherchiert“, bis Touristen sie bewerten
- **Preis-Check:** „Ist das fair?“ für Getränke, Essen, Shisha, Taxi und Nahverkehr
- **Stars:** vom Admin ausgewählte Empfehlungen in einem eigenen Bereich
- **Merkliste** und **App weiterempfehlen**
- **Preis-Leistung:** in jeder Karte links das Preisniveau (₺ bis ₺₺₺₺), rechts die Sterne; Sortierung nach Empfohlen, Preis-Leistung, Bewertung oder Preis
- **Orte:** Tourist-Tipps, angemeldete Anbieter und recherchierte Orte; Stars und geprüfte Orte stehen oben
- **Ohne Anmeldung:** jedes Handy hat automatisch ein Gerätekonto
- **Bewertungen:** 1–5 Sterne, Text, Foto, bei Anbietern „Preis eingehalten“ oder „Mehr verlangt“. „Mehr verlangt“ sieht nur der Admin (Positivliste statt Pranger).
- **Öffentliche Aufrufe** pro Eintrag
- **Als Bild teilen:** erzeugt ein Empfehlungsbild (1080×1350) für WhatsApp und Instagram, mit Link direkt zum Eintrag
- **Touristen-Chat** mit Fotos, live
- **Richtpreise:** Taxi-Rechner, Nahverkehr, Streetfood, Eintritt, bekannte Maschen
- **Auf dem Handy installierbar** (Zum Home-Bildschirm)

## Sprachen
Deutsch, English, Русский, Türkçe, فارسی (von rechts nach links), Български. Auswahl oben rechts, sonst nach Browsersprache. Texte in `i18n.js`, Inhalte je Sprache in `data.js`. Die Übersetzungen sollten vor dem Start von Muttersprachlern gegengelesen werden.

## Vertrauen und Stars (nur Admin)
- Ob ein Ort **geprüft** oder mit **Vorsicht** markiert ist und ob er ein **Star** ist, entscheidet allein der Admin. Sterne von Touristen ändern daran nichts.
- Im Demo-Modus ist jeder Nutzer Admin, damit man es ausprobieren kann.
- Live: Admin per SQL eintragen: `insert into duerust.admins (user_id) values ('<UUID>');` (UUID unter *Authentication → Users*). Danach erscheint beim Admin in jedem Ort der Admin-Kasten. Admins können auch Einträge und Chat-Nachrichten löschen.

## Betriebsarten
- **Live-Modus:** Supabase „Projekt A“. Alle Nutzer teilen dieselben Daten.
- **Demo-Modus:** Wenn `config.js` leer ist oder die Datenbank nicht antwortet, startet die App automatisch im Demo-Modus. Alle Daten bleiben dann im Browser des jeweiligen Geräts.

## Ohne Anmeldung
- Beim ersten Öffnen erzeugt die App einen zufälligen Geräteschlüssel (localStorage). Die Datenbank speichert nur dessen SHA-256-Hash.
- Bewerten, Tipps eintragen und Chatten gehen sofort, ohne E-Mail und ohne Passwort.
- Admin: Profil → Admin → Admin-Code eingeben. Code neu setzen siehe Kopf von `supabase/schema.sql`.

## Datenbank (Projekt A, Schema `duerust`)
- Tabellen: `geraete`, `einstellungen`, `places`, `ratings`, `views`, `messages`.
- Die App spricht nur über die Funktionen `public.duerust_*` mit der Datenbank. Deshalb muss das Schema nicht unter *Data API* freigegeben werden.
- Fotos im öffentlichen Bucket `duerust-photos` (Gäste laden in `g/` hoch, max. 2 MB JPEG). Chat live über Realtime.
- Eingetragen in `verwaltung.apps`.
- Neu aufsetzen: `supabase/schema.sql`, danach `supabase/seed.sql` im SQL-Editor ausführen.

## Handy
- Alle Eingabefelder mindestens 16 px (kein automatisches Hineinzoomen auf dem iPhone), große Tipp-Flächen, kein Doppeltipp-Zoom, sichere Ränder für Notch und Home-Leiste.
- Schriften (`fonts/`) und Supabase-Bibliothek (`vendor/`) liegen lokal: schneller und keine Verbindung zu Google.
- Getestet mit Playwright auf iPhone-Größe (390 × 844): Start, Bewerten, Tipp eintragen, Chat mit Foto, Preis-Check, Profil, Admin-Code, Sprachwechsel, zweites Gerät.

## Impressum
`impressum.html` enthält noch Platzhalter (Max Mustermann). Vor der Bewerbung echte Angaben eintragen.

Hinweis: Der eingebaute E-Mail-Versand von Supabase schafft nur wenige Anmelde-Mails pro Stunde. Für echten Betrieb einen eigenen SMTP-Dienst eintragen.

## Veröffentlichen mit GitHub Pages
Repository → *Settings → Pages* → Source: *Deploy from a branch*, Branch `main`, Ordner `/ (root)`.

## Dateien
- `index.html` – Oberfläche und Gestaltung
- `app.js` – App-Logik (Supabase- und Demo-Speicher)
- `config.js` – Zugangsdaten (leer = Demo)
- `impressum.html` – Impressum und Datenschutz
- `fonts/`, `vendor/` – lokale Schriften und Supabase-Bibliothek
- `i18n.js` – Oberflächentexte in 6 Sprachen
- `data.js` – Kategorien, recherchierte Orte, Preis-Spannen, Quellen (mehrsprachig)
- `supabase/seed.sql` – recherchierte Orte für die Datenbank (aus `data.js` erzeugt)
- `supabase/schema.sql` – Datenbank, Rechte (RLS), Foto-Speicher
- `manifest.webmanifest`, `icon.svg` – Installation aufs Handy
