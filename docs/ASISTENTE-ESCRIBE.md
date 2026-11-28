# El asistente escribe en el Office, siempre como propuesta (28.11.2026)

Gari (28.11.2026, 23:25): «Que pueda escribir: guardar en el Desktop, añadir filas a las listas y crear tareas del Planner, siempre como propuesta». Esto solo existe en el perfil `office`; Window no ve ninguna de estas herramientas.

## Cómo funciona

- **Herramientas:** `_shared/office-tools.mjs`. `isabella-chat` las añade solo en el perfil `office` y nunca en turnos de fondo. Si el proveedor devolviera una de ellas en Window, el motor la rechaza (`capability_unavailable_for_profile`).
- **Siempre una tarjeta:** las tres van en modo `confirm` y nunca se crean «directamente con deshacer», porque escriben en algo que ve el equipo.
- **Nombres:** proyecto, bucket y persona se resuelven con el cliente del miembro (RLS: solo lo que puede leer).
  - Mayúsculas, diéresis, acentos y signos no cuentan: «Höhenweg» = «Hoehenweg».
  - Un nombre exacto, o una palabra entera o el comienzo de un nombre, decide. Una coincidencia dentro de una palabra («haus» en «Wohnhaus») solo se ofrece como opción.
  - Si algo no está claro, la herramienta devuelve opciones (`project_ambiguous`, `bucket_not_found`, `assignee_not_in_team`…) y ella pregunta en lugar de adivinar.
- **Quién escribe:** la app del Office, con la sesión del miembro, después de que confirme. Así deciden las reglas de la base de datos, no el modelo.

## Planner (`create_planner_task`)

- **Datos:** proyecto (nombre o número), título; opcionales: bucket, responsable (solo del equipo del proyecto), inicio, vencimiento (YYYY-MM-DD; el vencimiento no puede ser antes del inicio), notas y checklist.
- **Propuesta:** `{kind:"planner_task", action:"create", project_id, project, bucket_id, bucket, assignee_id, assignee, start_date, due_date, notes, checklist}`.
- **Línea de la app (`turn-integrity.js`, solo Office):** «Vorschlag: Planner-Aufgabe «…» in … , fällig … · Bestätigung ausstehend.»
- `create_task` sigue siendo para las tareas propias.

Siguen el Desktop y las listas (el mismo patrón).
