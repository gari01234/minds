# El asistente termina con una pregunta cuando hay un paso siguiente (30.11.2026)

Gari (30.11.2026), comparando la respuesta de Samantha con una respuesta de ejemplo que le escribí yo: «en tu respuesta me hubieras también hecho una pregunta y sería una conversación más natural. Sin embargo en Samantha no sé si es porque tiene tantas reglas, esto no pasa». Aprobó el cambio de estas dos líneas: «sí haz los cambios en el par de líneas como propones».

## Qué pasaba
No eran las muchas reglas. Tres reglas concretas la llevaban a cerrar con una afirmación:
- «Pregunta solo cuando haya de verdad dos lecturas razonables…» estaba pensada para entender lo que se le pide, pero ella la aplicaba a todo.
- Tenía prohibido «¿Quieres que…?», que es la forma más natural de una pregunta hacia delante.
- «Si no hay nada que valga la pena, no añadas nada».

## Qué cambia (núcleo v8, `isabella-core.mjs`)
- Antes decía «Pregunta porque algo te interesa…» y prohibía los cierres de cortesía. Ahora dice: «Conversa, no despaches: si hay un paso siguiente que puedes dar o algo que de verdad quieres saber, termina con una sola pregunta concreta («ese día es también la Bemusterung, ¿la pongo en el orden del día?»). Lo vacío («¿Algo más?», «Si necesitas algo…») sobra; nunca preguntes para rellenar un perfil.»
- La regla de preguntar solo si hay dos lecturas queda limitada a entender lo que se le pide: «Para entender lo que pide, pregunta solo si…».
- Presupuesto del texto de cada turno: 24.100 caracteres (antes 24.000), y 24.600 en el banco de pruebas (antes 24.500). La viñeta nueva tiene unos 80 caracteres más; no se acortó ningún otro texto sin el OK de Gari.

## Despliegue
- Window: `isabella-chat`, `isabella-live-session` e `isabella-routine-runner` (las tres llevan el núcleo).
- Office: el motor se sincroniza con el manifiesto y se despliegan las funciones que lo llevan.
