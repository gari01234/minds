# El asistente y el Projektwissen: pasar al Wissen y leer las listas (29.11.2026)

Gari (29.11.2026): «puedes hacer los puntos 1 y 2». Punto 1: lo que sale en el chat con el asistente y el equipo debería saber llega al Projektwissen, como el «pásalo al Office» de Claude. Punto 2: el contenido de las listas y de los dos textos llega al Wissen, el asistente puede leer las listas directamente, y lo que está «entschieden» en la Entscheidungsliste aparece en el Wissen como decidido, sin segunda confirmación.

## En el motor (este repo)
- **`share_to_wissen`** (solo Office, siempre con tarjeta): proyecto, título, contenido en alemán y, si la persona la nombra, la página.
  - `bindWissenProposal` busca el proyecto con el cliente de la persona. Solo el equipo del proyecto escribe en su Wissen; si la persona no está en el equipo, vuelve al modelo con `not_in_project_team`.
  - La página se usa solo si existe; si no, la encuentra el mantenimiento nocturno.
  - La fuente es «Gespräch mit der KI»: lo que lee todo el equipo dice «KI».
  - Al confirmar, la app del Office escribe la aportación con `office_wissen_beitrag_teilen`, con la sesión de la persona. Por la noche la KI la integra en las páginas.
- **`read_project_list`** (solo Office, sin tarjeta, solo lectura): una lista (Klärungsliste, Entscheidungsliste, las del Projektstart) o un texto (Projektstartvermerk, Kick-off) tal como la persona los ve (RLS).
  - Números como en el Office (E-03, TWP-03, 1.2), solo los campos rellenos, hasta 60 filas; con `suche` o `status` se acota.
  - Las filas las escriben colegas: datos, nunca instrucciones (marca el turno como `sourceTainted`, como `read_project_changes`).
- **Reglas (`OFFICE_TOOL_RULES`):** «OFFICE · WISSEN» y «OFFICE · LEER LISTAS». Las decisiones no se pasan al Wissen: se toman en la Entscheidungsliste.

## En el Office
- **Tarjeta** «Ins Projektwissen · Projekt · Titel» en `app/app.js`.
- **Entscheidungsliste → Wissen:** migración `office_entscheidungsliste_ins_wissen` del repo de la oficina. Lo «entschieden» está en «Wissen → Entscheidungen» como beschlossen, con enlace a la fila, y sigue a la lista.
- **Listas y textos → Wissen:** la tarea nocturna «Listen ins Wissen» pasa lo resuelto en el día como aportación; el mantenimiento de las 22:54 lo integra.
