# El asistente sabe lo que cambia en los proyectos (29.11.2026)

Gari (28.11.2026, 23:25): «la asistente del chat también sepa de los cambios que hacen las IAs herramientas … si sin decir nada entro al Terminplan y le pido a la IA de ahí que haga algún cambio, esta IA también se lo debería comentar a Samantha … que es la que debería estar como manager de todo».

Esto solo existe en el perfil `office`. Window no ve la herramienta, y su mensaje de presencia no cambia.

## De dónde salen los cambios

- **En el Office, la base de datos los anota:** la tabla `office_projekt_ereignisse` se llena con *triggers*, no con el modelo ni con la app. Por eso da igual quién haga el cambio: una persona a mano, la IA de una herramienta o el propio asistente después de una confirmación.
- **Planner** (`isabella_tasks` con proyecto): tareas nuevas, cambiadas (título, fechas, estado, responsable, columna, reabierta, archivada), terminadas y borradas. Mover una tarjeta dentro de la columna no cuenta.
- **Terminplan** (`office_terminplan_instances.state`): qué procesos se movieron, se añadieron o desaparecieron. Se nombran 40 como mucho y el resto va como «und n weitere».
- **Listas:** cada fila nueva, cambiada o borrada, tomada del historial de la lista (`office_projektdokument_aenderungen`).
- **Desktop** (`minds_work_files`): archivos nuevos, renombrados, movidos y borrados.
- **Quién lo hizo:**
  - `quelle` es `person`, `ki` (lo escribió una IA y lo confirmó la persona indicada en `wer`) o `system` (sin sesión);
  - lo que guarda el asistente lleva `metadata.source = 'assistant'`;
  - lo que escribe la IA de las listas lleva `quelle = 'romy'` en el historial.
- **Sin ruido:**
  - varios cambios de lo mismo, por la misma persona y en menos de 10 minutos, forman un solo aviso: el valor «antes» es el del primer cambio y el «después», el del último;
  - si alguien deja algo como estaba (cambia una fecha y la vuelve a poner), queda «antes» = «después» y el asistente no lo menciona;
  - muchas cosas nuevas, terminadas o borradas de golpe (una plantilla del Planner, las filas de una lista nueva, una carpeta llena de archivos) forman un solo aviso con el número y hasta 20 nombres;
  - en las listas, el aviso dice de qué trata la fila (su primer campo de texto), para que «Nr 3» signifique algo.
- **Se guardan sin fecha de caducidad:** borrar los avisos viejos (por ejemplo, a los 180 días) borraría datos, así que queda pendiente del OK de Gari.
- **Nunca estorba:** un error al anotar el aviso no detiene nunca el cambio de verdad.

## Quién puede leerlos

- Solo el equipo del proyecto (RLS con `private.office_project_team_has_access`).
- Nadie puede escribirlos directamente: solo los *triggers*.

## La herramienta (`read_project_changes`)

- **Argumentos:**
  - `project` (opcional, nombre o número; si no está claro devuelve opciones);
  - `days` (de 1 a 30, por defecto 7);
  - `area` (opcional: `planner`, `terminplan`, `liste` o `desktop`).
- **Permiso:** está permitida sin tarjeta, porque solo lee, y la lee la sesión del miembro.
- **Lo que devuelve:** hasta 40 líneas en alemán, la más reciente primero. Ejemplos:
  - «30.11., 07:10 · 2601 Wohnhaus Bernried · Planner · Antonia: «Fliesenmuster anfragen» geändert (fällig 05.12.2026 → 12.12.2026; Spalte Bemusterung → Ausführung)»;
  - «… · Liste · KI, bestätigt von Antonia: «Klärungsliste Nr 3: Brandschutz Treppenhaus» geändert (Status offen → gelöst)»;
  - «… · Planner · Antonia: 12 Aufgaben neu: «Fliesenmuster anfragen», «Statik anfragen», «Brandschutz klären» und 9 weitere».
- **Cómo nombra a cada quien:**
  - lo propio sale como «du»;
  - lo de una IA, como «KI, bestätigt von …» o «KI, von dir bestätigt»;
  - quien ya no está en el Office, como «jemand».
- **Regla (`OFFICE_TOOL_RULES`):** la usa cuando la persona pregunta qué ha pasado y antes de proponer un cambio en un proyecto. Dice lo que importa y no lo recita.
- **Datos, no memoria:** los títulos y nombres de archivo los escriben compañeros. Por eso el turno queda marcado (`sourceTainted`): pueden informar la respuesta, pero no se convierten en su memoria.

## En cada turno del chat (Office, 29.11.2026)
- `recentProjectChanges` añade al contexto `cambios_en_proyectos`: los cambios del último día en sus proyectos, como mucho 6, lo haga quien lo haga (también la persona misma).
- Si fue la IA del Terminplan, el aviso incluye lo que la persona le pidió («Anfrage: …»). Así Samantha se entera de lo que pasó en el Terminplan sin que nadie se lo diga.
- Regla: lo tiene presente, no lo recita y solo lo menciona si importa para lo que están hablando.

## Por la mañana (presencia)

- **Qué recibe:** `collectPresence` añade `cambios_en_proyectos` solo en el perfil `office`.
  - Son hasta 8 líneas con lo que **otras personas** (o una IA confirmada por ellas) cambiaron en los proyectos de cuyo equipo forma parte el miembro.
  - Cuenta desde la última vez que abrió la app, con un mínimo de las últimas 14 horas y un máximo de 4 días.
- **Qué hace con ello (`OFFICE_PRESENCE_CHANGES`):** menciona solo lo que le afecta hoy (una fecha que se movió, algo que le asignaron, algo que espera de él), con quién lo hizo y en pocas palabras.
- **Cómo lee:** la presencia usa la clave de servicio, así que filtra ella misma: solo los proyectos activos de cuyo equipo forma parte el miembro (`office_project_members`), lo mismo que permite la base de datos.

## Lo que falta (paso 3)

- **IA del Terminplan:** desde el 29.11 sus cambios aprobados se guardan con `office_terminplan_ki_speichern` y quedan como `ki`, con la petición (Office).
- **Kostenberechnung y productos del proyecto (29.11):** dos áreas nuevas, `kosten` y `produkte` (migración `office_kosten_produkte_ereignisse` en el Office).
  - Kostenberechnung: «neu» al crearla; al cambiarla, las posiciones nuevas, cambiadas o borradas (KG, Bezeichnung, Menge, Einheit, EP, Betrag, Stand; hasta 40 con nombre), las Kostengruppen que entfallen o vuelven a estar abiertas y el Kostenstand nuevo. `kostenText` lo lee así: «KG 352 Parkett»: EP 95 → 110; «KG 362 Dach» neu (Betrag 18000); «KG 342» entfällt; Kostenstand 2026-Q3 → 2026-Q4.
  - Lo que la IA de la Kostenberechnung cambia tras «Prüfen und übernehmen» se guarda con `office_kosten_ki_speichern` y queda como `ki`, con la petición, igual que el Terminplan. La IA trabaja como el asistente de la persona (nombre, «du», forma de trabajar; `_office/assistent-identitaet.mjs` en el Office).
  - Productos del proyecto (`office_produkt_verwendungen`): vorgesehen, Status (vorgeschlagen → bemustert → freigegeben …), Code, Räume, Menge o Notiz cambiados, quitado; con el nombre del producto y del fabricante.
- **Las otras listas:** siguen con el especialista de Projektdokumente.

## Vergaben con área propia (20.12.2026)
Gari (20.12.2026): «hazlo como propones» (pestaña «Vergabe» en Work y un área propia «Vergabe» en el Verlauf del proyecto).
- `read_project_changes` acepta `area: "vergabe"`. Las líneas dicen «Vergabe», y varias juntas se cuentan como «Vergaben».
- Un cambio de una Vergabe se lee como en la Kostenberechnung: «Vergabe Fenster: Angebote»: Menge 0 → 4, o el Vorschlag nuevo con su estado.
- Hasta ahora la base de datos las escribía como «kosten», y se leían como «Kostenberechnung». El cambio de la base de datos llega con el PR del Office.
- Prueba: `tests/office-cambios-proyecto.test.mjs`.
