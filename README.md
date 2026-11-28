# Dürüst Istanbul

Web-App für Touristen in Istanbul: Orte mit fairen Preisen finden, Sterne vergeben, im öffentlichen Chat schreiben und Empfehlungen als Bild teilen. Anbieter können ihr Geschäft anmelden und verbindliche Preise veröffentlichen.

## Funktionen
- **Entdecken:** Kategorien (u. a. Bars & Rooftops, Shisha), Filter nach Viertel, „Gemerkt“ und „Nur geprüfte“
- **Recherchierte Orte:** bekannte Bars und Shisha-Cafés aus Reiseführern 2026 (`data.js`), markiert als „Von uns recherchiert“, bis Touristen sie bewerten
- **Preis-Check:** „Ist das fair?“ für Getränke, Essen, Shisha, Taxi und Nahverkehr
- **Hilfe:** Notrufnummern, Verhalten bei Abzocke, türkische Sätze mit Aussprache, bekannte Maschen
- **Merkliste** und **App weiterempfehlen**
- **Orte:** Tourist-Tipps und angemeldete Anbieter, sortiert nach Vertrauen (ab 3 Bewertungen und mindestens 4 Sternen im Schnitt „vertrauenswürdig“, bei „Mehr verlangt“ verliert ein Anbieter den Status)
- **Bewertungen:** 1–5 Sterne, Text, Foto, bei Anbietern „Preis eingehalten“ oder „Mehr verlangt“
- **Öffentliche Aufrufe** pro Eintrag
- **Als Bild teilen:** erzeugt ein Empfehlungsbild (1080×1350) für WhatsApp und Instagram, mit Link direkt zum Eintrag
- **Touristen-Chat** mit Fotos, live
- **Richtpreise:** Taxi-Rechner, Nahverkehr, Streetfood, Eintritt, bekannte Maschen
- **Auf dem Handy installierbar** (Zum Home-Bildschirm)

## Betriebsarten
- **Demo-Modus** (Standard): `config.js` ist leer. Alle Daten bleiben im Browser des jeweiligen Geräts.
- **Live-Modus:** `config.js` enthält Supabase-URL und Publishable/Anon-Key. Dann teilen sich alle Nutzer dieselben Daten.

## Live schalten (später)
1. Supabase-Projekt wählen (eigenes oder ein bestehendes; alle Tabellen tragen das Präfix `ist_`).
2. `supabase/schema.sql` und danach `supabase/seed.sql` im SQL-Editor ausführen.
3. Unter *Authentication → URL Configuration* die GitHub-Pages-Adresse als Site URL bzw. Redirect URL eintragen.
4. URL und Publishable-Key in `config.js` eintragen, committen.

Hinweis: Der eingebaute E-Mail-Versand von Supabase schafft nur wenige Anmelde-Mails pro Stunde. Für echten Betrieb einen eigenen SMTP-Dienst eintragen.

## Veröffentlichen mit GitHub Pages
Repository → *Settings → Pages* → Source: *Deploy from a branch*, Branch `main`, Ordner `/ (root)`.

## Dateien
- `index.html` – Oberfläche und Gestaltung
- `app.js` – App-Logik (Supabase- und Demo-Speicher)
- `config.js` – Zugangsdaten (leer = Demo)
- `data.js` – recherchierte Orte, Preis-Spannen, Sätze, Quellen
- `supabase/seed.sql` – recherchierte Orte für die Datenbank (aus `data.js` erzeugt)
- `supabase/schema.sql` – Datenbank, Rechte (RLS), Foto-Speicher
- `manifest.webmanifest`, `icon.svg` – Installation aufs Handy
