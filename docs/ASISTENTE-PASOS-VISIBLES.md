# Pasos visibles mientras el asistente trabaja (08.12.2026)

Gari, 08.12.2026: «puedes porfa agregar textos, así como contigo, que en el tiempo de espera uno va viendo lo que la IA hace … Dots también lo hace igual, inclusive con emojis».

## Qué cambia en el motor (`isabella-chat`)

- `progress("reading")` en cuanto el servidor tiene el mensaje: la app puede mostrar «Gelesen».
- `progress("thinking")` antes de cada ronda del modelo.
- `progress("tool:<nombre>")` antes de cada herramienta (`tool:search_calendar`, `tool:office_anleitung` …).
- Las fases son nombres, nunca texto del modelo. Las de antes (`work`, `research`, `tools`, `deep`, `retry`, `writing`) siguen igual.

## Qué cambia en el cliente (`apps/isabella/ai.js`, compartido con el Office)

- Cada fase tiene dos textos: lo que hace ahora (`label`) y lo que hizo (`done`, para la lista de pasos hechos).
- Office: en alemán y con emoji («💭 Agnes denkt nach …», «📅 Agnes schaut in den Kalender …»).
- Window: en español, sin emoji («Isabella está mirando el calendario…»).
- Una fase o herramienta desconocida no muestra nada.

Cómo lo muestra cada app lo decide su propio `app.js` (el del Office no es compartido).
