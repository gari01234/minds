# El asistente responde con sus palabras cuando guarda al momento (30.11.2026)

Gari (30.11.2026), sobre un Termin que pidió apuntar con una explicación: «lo que me irritó un poco es que le di una explicación y solo me respondió con "Eingetragen"». Después: «sí corrígelo para todos».

## Qué pasaba
- En una creación directa, la que la app guarda al momento con «Deshacer», el motor escondía sus palabras.
  - Con una sola entrada, la respuesta guardada era la línea fija «Creación autorizada, pendiente de comprobante».
  - Con varias, la respuesta eran sus palabras. Pero la app solo enseñaba en vivo las que no dicen «ya está» (paso 7 de la fase 1, pensado para cambios que esperan confirmación).
- El Office, además, cambiaba toda respuesta ya guardada por «Eingetragen.».
- Lo que ella había entendido (la decisión que se toma en esa reunión, el Vorschlag que Gari le pasará) no llegaba a la pantalla.

## Qué cambia
- **Motor.** En una creación directa, la respuesta son sus palabras, tanto con una entrada como con varias. La línea fija solo queda si no escribió nada.
  - Viajan a la app como `direct_prose`.
  - En el Office, la fila del chat lleva además `direct_create: true`.
- **App (Window y Office).** Sus palabras se muestran después de guardar, encima de la línea de la app, y solo si se guardó todo. Si algo falló, solo aparecen las palabras que no dicen que está hecho.
  - El Office enseña sus palabras en vez de «Eingetragen.».
  - Una creación directa que no llegó al calendario se muestra con «Anlage freigegeben, Bestätigung steht noch aus.», nunca con su «ya está».
- **Línea de la app.** Un Termin se confirma con sus horas tal como quedaron en el calendario. Varios del mismo día van en orden: «3 eventos añadidos para el lunes 7 de diciembre: Ida (12:30–14:00), Reunión (14:00–16:00) y Vuelta (16:00–17:30).».
- **Núcleo v7 (`isabella-core.mjs`).**
  - Responde a todo lo que dijo, no solo a lo que pidió hacer, y lo une a lo que sabe.
  - En una creación directa no copia la línea de la app. Nombra lo que calculó o dedujo, y lo que añadió por su cuenta (una nota, el tema de la reunión).
  - No cuenta sus precauciones internas («no lo duplico», «no lo doy por terminado»).

## Despliegue
- Window: `isabella-chat`, `isabella-live-session` e `isabella-routine-runner` (las tres llevan el núcleo).
- Office: el motor se sincroniza con el manifiesto y se despliegan las funciones que lo llevan.
