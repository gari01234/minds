# Su forma de trabajar, en el servidor (29.11.2026)

Gari (28.11.2026): «también debería de poder hacer cambios si le digo que quiero que cambie algo de la estructura de los mensajes que me enviará a las 07:45 y cosas así». El mensaje de las 07:45 era solo un ejemplo: se trata de todo lo que la persona le confirma sobre cómo trabajar.

## El problema que había
- **Office:** las reglas confirmadas («a partir de ahora …», `update_assistant_behavior`) se guardaban solo en el navegador de cada aparato. Por eso el mensaje de la mañana, Live, las rutinas y los otros aparatos no las conocían.
- **Window:** el mensaje de la mañana y Live tampoco las leían.

## Cómo queda
- **Dónde viven las reglas:** en `isabella_preferences` (`assistant`, `value.behaviorRules`), igual que en el motor. Como mucho 20 reglas de 300 caracteres cada una, sin duplicados (`_shared/arbeitsweise.mjs` limpia las reglas igual que la base de datos).
- **Chat (Office):** la lista del servidor manda, también en las rutinas y en cualquier aparato. La lista del navegador solo cuenta mientras el servidor todavía no tiene ninguna. Window sigue enviando la lista de su app.
- **Mensaje de la mañana y Live (ambos perfiles):** reciben el bloque «FORMA DE TRABAJAR». Va al final de las instrucciones y después de adaptar los nombres, así que las palabras de la persona nunca se reescriben (Gari no pasa a ser Edgar).
- **Cambiar (Office), solo con `office_assistent_regeln_setzen`:**
  - comprueba que el aparato vio el estado actual (`p_basis`); si otro aparato cambió algo antes, no cambia nada;
  - guarda historial;
  - `office_assistent_regeln_rueckgaengig` deshace el último cambio, y si se repite lo restaura.
- **Paso único desde el navegador:** las reglas que un navegador tenía guardadas en local pasan al servidor una sola vez (`uebernahme`), y solo si el servidor no tenía ninguna.
- **Panel «Mein Assistent → Arbeitsweise»:** ver, editar, añadir y quitar reglas, el historial y «Letzte Änderung rückgängig».
- **Tarjeta del chat:** lo que la persona confirma ahí se aplica sobre la lista del servidor, no sobre una copia antigua.

## Deseos que necesitan código
- **Cómo se notan:** `note_wish` (solo Office) siempre propone con tarjeta: el deseo en alemán, en una o dos frases.
- **Dónde se guardan:** la app lo escribe en `office_assistent_wuensche`.
- **Quién lo ve:** la persona ve sus deseos en «Mein Assistent». La administración ve todos y les pone estado y respuesta.
- **Reglas para el asistente (`OFFICE_TOOL_RULES`):**
  - cuando algo necesita código nuevo, lo dice claro y ofrece apuntarlo;
  - nunca apunta contraseñas ni datos personales;
  - no cambia código, permisos, las reglas de la oficina ni lo de otras personas.

## Pruebas
- `tests/office-arbeitsweise.test.mjs`: limpieza, lectura, chat, deseos, mañana y Live, y el panel en un entorno aislado (tarjeta, paso único, deshacer, deseos).
- La base de datos se prueba en el Office: `tests/sql/office-assistent-arbeitsweise-acceptance.sql`.
