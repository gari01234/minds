# Fristen prüfen: el asistente conoce los avisos del Abgleich (01.12.2026)

Gari (01.12.2026): «Samantha en el chat todavía no conoce estos avisos … esto hay que resolverlo también».

Cada mañana laborable, el Office compara los Fristen del Terminplan de las próximas tres semanas con el Projektwissen de cada proyecto (función `office-abgleich` del repo de la oficina). Cuando una página dice otra cosa, escribe un aviso con la cita literal. Lo ve todo el equipo del proyecto en Work → Wissen → «Fristen prüfen».

Hasta ahora el asistente no sabía nada de esos avisos.

## Cómo funciona
- **Contexto del chat** (`fristen_pruefen`, solo en el Office):
  - Qué contiene: los avisos abiertos de los proyectos activos de la persona, hasta 5, empezando por el Frist más cercano.
  - Datos de cada aviso: proyecto, Frist y fecha, lo que dice el Wissen (`befund`), la página y un trozo de la cita.
  - `neu` marca los avisos escritos en el último día.
  - Se lee con el cliente de la persona, así que la RLS deja solo los equipos de sus proyectos.
- **Mensaje de la mañana:** los avisos de los últimos 2 días, hasta 3. El servicio filtra él mismo por los equipos de la persona.
- **`frist_passt_so`** (solo Office, siempre con tarjeta):
  - Sirve para cuando la persona dice que el Frist está bien así; tras confirmar, el aviso desaparece para todo el equipo.
  - `bindFristPasst` solo encuentra avisos abiertos de los proyectos activos de la persona, por id o por el nombre del Frist (también con el proyecto).
  - Si hay un único aviso abierto, o una única coincidencia parcial, toma ese: la tarjeta enseña cuál es antes de cambiar nada.
  - Si no queda claro, vuelve al modelo con opciones.
- **Reglas (`OFFICE_TOOL_RULES`):**
  - Un aviso nuevo se nombra una vez, en una o dos frases y con sus palabras, al empezar o cuando se habla de ese proyecto. Después, solo si la persona pregunta o si vuelve el tema.
  - El asistente no decide cuál de los dos vale.
  - No cambia Terminpläne: un Frist se mueve en el Terminplan, donde lo propone su asistente y lo confirma la persona. El asistente dice dónde («Terminplan öffnen» en el aviso).
  - Si lo que hay que corregir es el Wissen, usa `share_to_wissen`.
  - El aviso se cierra solo cuando cambian el Frist o esa parte de la página.
- **App:** `turn-integrity.js` describe la tarjeta pendiente: «Vorschlag: Frist «…» (fecha) passt so · Bestätigung ausstehend.».

## En el Office
- **Tabla:** `office_abgleich_hinweise`, migración `office_abgleich_fristen_wissen` del repo de la oficina.
  - Solo la lee el equipo del proyecto (RLS).
  - «Passt so» pasa por la función `office_abgleich_hinweis_passt`, que vuelve a comprobar el equipo.
- **La tarjeta confirmada** la escribe la app del Office (`app/app.js`) con la sesión de la persona.

## En Window
Isabella no tiene estas herramientas ni este contexto: todo depende de `assistantProfile.multi_user` y del perfil `office`.
