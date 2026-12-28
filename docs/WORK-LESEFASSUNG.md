# Pläne, Bilder, Modelle und große Dateien lesen (05.12.2026)

Gari: «que la IA lea planos, imágenes, modelos y archivos grandes del Desktop … resuélvelo todo».

## Was jetzt gelesen wird

| Datei | Wie | Wo |
|---|---|---|
| PDF und Bilder (png, jpg, webp, gif) bis 48 MB, ohne Docling | Das Lesemodell (GPT-6.1 Terra, `LESEFASSUNG_MODEL`) liest die Datei einmal: aller Text wörtlich, Seite für Seite («## Seite N»), Zeichnungen, Pläne und Fotos sachlich beschrieben (Plankopf, Maßstab, Räume und Flächen, Maße, Materialien, Hinweise; bei Fotos Bauteil, Zustand, Mängel). | `supabase/functions/_shared/work-lesefassung.mjs` |
| bis 20 MB | Die Datei geht inline an das Modell (wie bisher bei den Claims). | |
| 20–48 MB | Das Modell holt die Datei über eine signierte URL (15 min); die Funktion hält kein großes Base64. | |
| HEIC/HEIF (iPhone) | Der Browser wandelt beim Hochladen in JPEG um (Safari kann das; Chrome/Edge unter Windows nicht – dann bleibt das Original und ein Hinweis erscheint). | `apps/isabella/datei-vorbereitung.js` |
| IFC (jede Größe) | Der Browser liest das Modell beim Hochladen und legt einen **Modellauszug** in `metadata.ifc_auszug` (Projekt, Geschosse mit Höhen, Räume mit Flächen aus den Mengen, Bauteile pro Geschoss, Fenster- und Türtypen, Materialien; höchstens 40 000 Zeichen). Die Engine liest nur den Auszug, nie das Modell. Geometrie wird nicht ausgewertet. | `datei-vorbereitung.js`, `work-ingest-core.ts` |
| DWG, PLN, RVT, SKP, 3DM, DXF | Kein Leser. Beim Hochladen erscheint der Hinweis, die Pläne zusätzlich als PDF oder das Modell als IFC abzulegen. | `datei-vorbereitung.js` |
| Text aus dem Browser (23.12.2026) | Hat der Browser eines Teammitglieds den Text schon aus der Datei genommen (Extractor `browser-…`, `gespeicherterText`), wird sie weder geladen noch noch einmal gelesen, egal wie groß; es folgen nur die Claims. Im Office füllt das `app/datei-lesen.js`; in Window gibt es noch keinen solchen Leser. | `work-lesefassung.mjs`, `work-ingest-core.ts` |
| PDF über 48 MB | Ohne Text aus dem Browser weiterhin `needs_larger_worker`. | |

## Wie die Lesefassung gespeichert wird

- Als Quelltext in `minds_work_source_segments`: `locator_class: unverified_page`, `coverage: partial_text`, Seiten als `page_text` mit `{page, verified:false, reading:"model"}`, ein Bild als `unpaged_text`. Extractor `openai-lesefassung:<modell>` bzw. `ifc-auszug-v1`.
- Die Claims werden aus dem gelesenen Text gezogen (wie bei Docling), nicht ein zweites Mal aus der Datei.
- Einmal lesen: Hat eine Version schon Quelltext, wird er bei einem neuen Versuch wiederverwendet; es wird nicht noch einmal bezahlt.
- Kosten in `minds_ai_usage` mit `feature: "work_source_reading"`. Eine Datei wird einmal gelesen; der Prompt-Cache ist dafür aus (`prompt_cache_options.mode: "explicit"`), weil OpenAI das Schreiben seit GPT-5.6 mit dem 1,25-Fachen berechnet. `metadata.cache_write_tokens` hält fest, dass nichts geschrieben wurde.
- Schlägt das Lesen fehl, bleibt eine Datei bis 20 MB beim bisherigen Weg (Claims direkt aus der Datei); eine größere wartet (`lesefassung_failed`).

## Schalter

- `WORK_LESEFASSUNG=off` schaltet das Lesen ab (dann wie vorher).
- `WORK_LESEFASSUNG_MODEL` setzt ein anderes Modell; sonst `LESEFASSUNG_MODEL` (seit 28.12.2026 GPT-6.1 Terra, unabhängig vom Modell des Chats).
- Ist Docling konfiguriert, liest weiterhin Docling.

## Grenzen

- Seitenangaben der Lesefassung sind ungeprüft (das Modell hat die Seite gelesen, niemand hat sie extrahiert); deshalb nie `complete_text`.
- Maße und Flächen in Plänen gibt das Modell nur wieder, wenn sie lesbar beschriftet sind; es rechnet und schätzt nicht.
- Der IFC-Auszug kennt nur, was das Modell als Attribute und Mengen mitliefert.

- Ist der Text schon da und scheitern nur die Claims, bleibt die Datei lesbar (`indexed`), nicht «failed».

Tests: `tests/work-lesefassung.test.mjs`, `tests/datei-vorbereitung.test.mjs`.
