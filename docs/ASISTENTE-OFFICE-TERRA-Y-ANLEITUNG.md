# Office · el asistente en Terra «alto» y con las guías del Office (07.12.2026)

Gari (07.12.2026): «Súbelos de OpenAI Terra medio a alto» y «si le pregunto a Agnes qué significa la codificación que está en el Planner, me lo pueda decir, o cualquier cosa que esté dentro del Office; si le pido "ayúdame con este punto de LPH3", que lo haga, que sea tan buena como tú».

## 1. Terra con razonamiento alto (solo perfil `office`)
- `chat-model-routing.mjs`: en el perfil `office`, todo turno que no sea un saludo a secas ni trabajo de fondo va a Terra (`office_turn`). Window no cambia.
- `isabella-chat`: en esos turnos el razonamiento es `high` (antes `medium`). El saludo a secas sigue rápido (Luna, `low`).
- Interruptor sin deploy: secret `OFFICE_CHAT_TERRA=off` devuelve el reparto anterior (Luna para lo cotidiano). `OPENAI_DEEP_MODEL` sigue mandando sobre qué Terra se usa.
- Desde el 29.12.2026 el Terra del Office es `gpt-6.1-terra` (`OFFICE_DEEP_MODEL`), a mitad de precio; Window sigue con el suyo. Vuelta atrás sin deploy: `OPENAI_DEEP_MODEL=gpt-5.6-terra`.
- Desde el 29.12.2026 nadie espera al resumen de la conversación antigua: el turno lee el que ya hay y el siguiente se escribe al lado (antes, 10–20 s antes de empezar a contestar). Queda en `minds_agent_runs` (`memory_checkpoint`), también si falla.

## 2. `office_anleitung`: las guías del propio Office
- Herramienta solo del Office, de lectura, sin tarjeta. Lee bajo demanda las páginas públicas del Office (GitHub Pages del repo de la oficina):
  - la guía del Planner LPH 3 (cada tarjeta y cada código de Prüfpunkt, p. ej. `L3.PSV.1-02`, y «Codes lesen»);
  - la Aufgabenbibliothek LPH 3, Terminplan, Kostenberechnung, Nachrichten, Projektwissen, la semana de tareas, el Musterabgleich y el Muster-Terminplan LPH 3.
- Divide cada guía en secciones (títulos; en HTML también cada tarjeta y cada código) y devuelve las 5 mejores, cada una con su enlace.
- Búsqueda:
  - un código exacto gana, y le sigue su tarjeta;
  - «Codierung», «codificación» o «código» llevan a «Codes lesen»;
  - las palabras raras cuentan más que las frecuentes.
- Caché de 10 minutos por instancia. Si una guía no carga, sigue con las otras y lo dice.
- Las guías las escribe la oficina, no colegas: no marcan el turno como contaminado.
- Regla (`OFFICE_TOOL_RULES`, «OFFICE · ANLEITUNG»):
  - leer antes de explicar el Office y citar la sección con su enlace; no explicar de memoria;
  - para un punto de LPH 3, leer su tarjeta y sus Prüfpunkte y trabajar el contenido como una colega: proponer, redactar, calcular.

## Pruebas
- `tests/office-anleitung.test.mjs`: herramienta, secciones, búsqueda, caché y fallos, con páginas sintéticas y sin red.
- `tests/window-chat-model-routing.test.mjs`: el reparto del Office, con su interruptor.
- Ajustados conscientemente:
  - `isabella-own-turn`: presupuesto del Office;
  - `office-entwurf`: permisos;
  - `office-planner-vorschlag`: lista de herramientas.

## En el Office
Se copia con `scripts/sync-window.mjs` del repo de la oficina y se publica `isabella-chat`.

## 3. Todas las guías, con la lista del propio Office (20.12.2026)
Gari (20.12.2026): «Agnes debería (¡) poder leer todos los Anleitungen que hay … debe de saber mejor que nadie cómo funciona todo el sistema de Office».
- La lista de guías la lleva el Office: `anleitungen.json` en la raíz de su web. Una guía nueva del Office se lee sin tocar el motor.
- `officeAnleitungen()` la lee con caché de 10 minutos. Cada entrada se comprueba (`anleitungenAusListe`):
  - id de 2 a 40 letras minúsculas, cifras o guiones, sin repetir;
  - título obligatorio, hasta 120 caracteres;
  - ruta relativa en la web del Office, `.html` o `.md`, sin `..`, sin archivos ocultos;
  - como mucho 80 entradas.
- Si la lista no se puede leer (red, 404, JSON roto o nada válido), vale la lista fija del motor (`OFFICE_ANLEITUNGEN`, hoy 24 guías). Se intenta de nuevo al minuto.
- `seite` ya no es un enum: cualquier id de la lista. Un id desconocido devuelve los ids de la lista.
- Nueva en la lista: «So arbeitet das Office» (`seite: system`). Explica cómo se conectan las herramientas, qué corre solo y qué no hace todavía el Office. La regla «OFFICE · ANLEITUNG» manda leerla antes de proponer algo que toca varias herramientas.
- Los códigos de todas las bibliotecas cuentan como código exacto: `L5.GRL.1-02`, `L5.A5.AUS-02`, `L6.VTP.1-03`.
- Pruebas: `tests/office-anleitung.test.mjs`. Comprueban la lista (entradas buenas y malas), la lectura con la lista del Office, la lista fija y su reintento, y los códigos de LPH 5 y LPH 6–7.
