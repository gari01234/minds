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

## Desktop (`save_to_desktop`)

- **Dos fuentes, nunca las dos a la vez:**
  - un archivo que ella generó (`artifact_id`, de `minds_artifacts`; solo los suyos, por RLS);
  - un texto de la conversación (`title` + `text`), que se guarda como documento Markdown, hasta 60 000 caracteres.
- **Dónde:** el proyecto (nombre o número) y, si se nombra, una carpeta de su Desktop. Sin carpeta va arriba del todo.
- **Nombre del archivo:** legible, sin barras ni caracteres de control, con la extensión que corresponde al tipo, hasta 120 caracteres.
- **Propuesta:** `{kind:"desktop_file", action:"create", project_id, project, folder_id, folder, file_name, source:"artifact"|"text", artifact_id?, artifact_path?, mime_type, text?}`.
- **Quién escribe:** la app copia el archivo (o el texto) al almacenamiento del Desktop con la sesión del miembro y lo registra en `minds_work_files`. Después el Desktop lo indexa como cualquier subida.

## Listas

Van con el especialista de Projektdokumente (paso 3), que conoce las columnas de cada lista y las valida. Así no se duplica esa lógica en el motor.
