# Office: borradores que reaccionan mejor (03.12.2026)

Gari probó la tarjeta de borradores con una respuesta a un correo (la imagen del hilo en el chat). Le faltaron tres cosas que habría hecho Claude:

1. **El trato.** En el hilo, el propio correo de Gari ya decía «Hallo <Vorname> … dir»; la despedida del otro («Es grüßt Sie») llevaba un «Sie». La regla decía «Sie, salvo que el hilo ya use du», y la asistente tomó el «Sie» de la despedida.
2. **La corrección.** A «fíjate, ya le hablo de tú» contestó lo que habría sido mejor, en vez de rehacer el borrador. Solo al pedirlo otra vez lo rehízo.
3. **El paso siguiente.** El correo aceptaba una cita (viernes, 10:00, videollamada) y no preguntó si la ponía en el calendario. La causa era la propia regla: «después de la tarjeta escribe *solo* una o dos frases: por qué y un consejo», que pesaba más que «termina con una pregunta cuando hay un paso siguiente» del núcleo.

En el mismo chat, el seguimiento después de una cita con un fabricante preguntó por un tema del proyecto que no tenía que ver con esa reunión.

## Qué cambia en el motor
- **`OFFICE · ENTWÜRFE` (`office-tools.mjs`):**
  - el trato es el que la propia persona ya usa con el destinatario en el hilo o la imagen; una fórmula de cortesía del otro no lo cambia; sin indicios, «Sie»;
  - si la persona corrige o comenta un borrador recién mostrado, se vuelve a llamar a `entwurf_zeigen` en el mismo turno con la versión corregida (por la herramienta, el turno pasa al modelo profundo);
  - después de la tarjeta: por qué lo escribió así y, si el mensaje acepta o fija una cita, un plazo o un encargo, una sola pregunta concreta para anotarlo (calendario con día, hora y título, o una tarea).
- **Presencia, `reunion_terminada` (`isabella-presence.mjs`):** solo los puntos abiertos que encajan con el tema de la reunión según su título; si el título no lo dice, no adivina el tema y pregunta solo qué se decidió o quedó pendiente.

## Pruebas
`tests/office-entwurf.test.mjs` (trato, corrección, pregunta final, sin «solo una o dos frases») y `tests/presencia-como-sam.test.mjs` (tema de la reunión).

## Idioma del comentario (05.12.2026)
El banco de Samantha mostró que, tras la tarjeta, a veces comentaba en alemán aunque la persona le escribía en español: «in der Sprache der Person» se leía como el idioma del destinatario. La nota tras la tarjeta, la descripción de `entwurf_zeigen` y el párrafo `OFFICE · ENTWÜRFE` dicen ahora «el idioma en que la persona te escribe (no el del destinatario)». Gari, 05.12.: «Sí».


## 05.12.2026 · Kalender-Knopf statt Frage

Im Prüfstand bot Samantha nach einem Entwurf mit Termin mal an, ihn einzutragen, mal nicht, egal wie die Regel formuliert war. Gari hat am 05.12. den Knopf freigegeben («Botón sí»): Das Office erkennt den Tag (und die Uhrzeit) im Entwurf selbst und zeigt unter der Karte «In den Kalender: Fr 11.12., 10:00», bei «bis …» «Als Aufgabe: bis …». Ein Tippen trägt ein, «Rückgängig» nimmt es zurück. Deshalb steht in `OFFICE_TOOL_RULES` statt der Frage nur noch, dass die App den Knopf zeigt («no hace falta que lo preguntes»). Der Prüfstand zählt einen Entwurf mit erkennbarem Tag als «kann eingetragen werden» (`zeitpunkteImText`). Code des Knopfs: Office `app/termin-erkennen.js`, `app/entwurf-karte.js`.
