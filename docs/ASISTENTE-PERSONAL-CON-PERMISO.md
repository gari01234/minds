# Office: lo personal del asistente, solo con el sí de cada persona (23.12.2026)

Decidido por Gari el 23.12.2026: el repaso nocturno venía activo para todos; ahora cada colega lo enciende por sí mismo.

- **Qué cubre:** el repaso nocturno de las conversaciones (`isabella-dream`), y con él todo lo que sale de ahí: las páginas sobre la persona, «cómo dijo que estaba» (`isabella_estado`), «ayer» (`isabella_ayer`) y los hilos para preguntar después.
- **Dónde se enciende:** Office → «Mein Assistent» → «… darf sich Persönliches merken» (`office-personal.js`, `setPersonal`). Empieza apagado.
- **Qué se guarda:** `personalEnabled` y `personalSince` en la preferencia `assistant` de la persona. El repaso lee solo lo dicho después de ese momento, aunque haya una marca anterior.
- **Sin sí, sin lectura:** si falta la preferencia, tiene otro valor o la base no contesta, el motor no lee la conversación (`profilePersonalSince` en `assistant-profile.mjs`; el informe dice `personal_off`).
- **Lo que no cambia:** Window (un solo dueño, que lo pidió), los mensajes por iniciativa propia y sus horarios (interruptor aparte), lo que la persona pide recordar en el chat, y lo ya guardado: se ve y se olvida en el mismo panel.
- **Pruebas:** `tests/office-persoenliches-mit-ja.test.mjs`.
