# Office: el asistente habla de las tareas propias, no de las de todos (23.12.2026)

Pendiente desde el 24.11.2026. En el Office, las tareas de un proyecto las ve todo el equipo. El aviso «überfällige Aufgaben», la primera palabra del día, la voz y las rutinas iban por quién había creado la tarea: a quien se le asignaba una no le llegaba nada, y a quien la asignaba le llegaba el aviso. La agenda del chat llevaba las tareas de todos, y como mucho 160 sin orden: con más proyectos podían faltar justo las de hoy.

- **Regla** (la de «Heute», Gari, 23.11.2026): tuya es la tarea de la que eres responsable, y la que creaste y no tiene responsable.
- **Dónde está:** `supabase/functions/_shared/own-tasks.mjs`, `ownTasks()`. La usan `isabella-heartbeat`, `isabella-presence`, `live-context`, `isabella-routine-runner` y la agenda de `isabella-chat`.
- **Las de los demás** siguen a mano: `search_calendar` devuelve todas y dice cuáles son propias (`mine`), con sus responsables.
- **Window no cambia:** un solo dueño, las mismas consultas que antes.
- **Pruebas:** `tests/office-own-tasks.test.mjs`; contra una base real, en el CI del Office.
