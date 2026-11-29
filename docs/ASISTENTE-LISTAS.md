# Listas a través del especialista de Projektdokumente (29.11.2026)

Gari (28.11.2026, paso 3): las IAs de las herramientas pasan a ser especialistas de su asistente; todo lo que se escribe en un proyecto, «siempre como propuesta».

## Cómo funciona
- **`propose_list_rows`** (solo Office, siempre con tarjeta) recibe el proyecto, la lista (`Klärungsliste` o `Entscheidungsliste`) y el material de la conversación: quién lo dijo o lo escribió, y cuándo.
- **Busca la lista:** `bindListProposal` localiza la lista del proyecto tal como la ve la persona (RLS).
- **Llama al especialista:** con `callOfficeFunction`, a `office-dokumente-ai` (acción `vorschlaege`), con la sesión de la propia persona y un tiempo límite de 90 s.
- **Qué hace el especialista:**
  - conoce las columnas;
  - lee las filas que ya existen y no las repite;
  - da a cada propuesta su origen;
  - nunca propone una decisión (la base de datos tampoco la admite).
- **La tarjeta:** muestra las filas propuestas. Al confirmarlas, la app las escribe en `office_projektdokument_vorschlaege`, y ahí esperan, visibles para el equipo, hasta que alguien las acepte o las descarte en la lista.
- **Cuando falta algo, vuelve al modelo y no a la tarjeta:**
  - otra lista: `list_not_supported`, y ofrece `note_wish`;
  - poco material: `material_required`;
  - el proyecto no está claro: se devuelven opciones;
  - la lista no existe todavía: `list_not_found`;
  - el especialista no responde: `specialist_unavailable`;
  - no hay nada nuevo: `no_rows`, con los avisos del especialista.

## Pruebas
`tests/office-listen-vorschlag.test.mjs`: herramienta y reglas, paso al especialista, todos los casos que vuelven al modelo, la llamada a la función (URL, cabeceras, tiempo límite) y la línea de la app.
