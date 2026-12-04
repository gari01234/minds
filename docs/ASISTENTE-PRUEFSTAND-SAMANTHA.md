# Banco de conversaciones de Samantha (04.12.2026)

Pedido de Gari (03.12.2026): conversaciones ficticias con Samantha, de todo tipo y no solo correos, para ver cómo responde, compararlo con lo que respondería Claude y mejorar su comprensión «sin reglas sobre reglas», que acabarían en una lista infinita. Y también memoria: que no olvide lo que se dijo en la conversación ni lo que se habló otro día, y que no invente recuerdos.

## Qué hay
- `tests/bench/samantha-scenarios.mjs`: 18 conversaciones inventadas (Mara Muster, su asistente Nora, Lindenhof y Atelier Nord; ninguna persona ni proyecto real).
  - Cada caso tiene la referencia (lo que respondería Claude), una línea con lo que importa y unas pocas comprobaciones que no juzgan la redacción.
  - **train** (12): se leen enteras mientras se mejora.
  - **holdout** (6): situaciones del mismo tipo que solo se miran por el resultado mientras se mejora. Si una mejora solo arregla los casos que se vieron, este grupo lo delata.
  - Hay correos (du y Sie, correcciones, rechazos, plazos), agenda, preparar una Bemusterung, cansancio, gracias, un encargo ambiguo a una colega, alemán, y memoria (dentro de la conversación, entre días y no inventar).
- `tests/bench/samantha-variants.mjs`: lo que se compara, sin tocar producción. `produktion` se importa tal cual corre hoy; cada otra variante cambia una cosa.
  - `verstehen`: el párrafo de borradores explica para qué es un borrador y con qué voz se escribe, en vez de enumerar casos. La descripción de la herramienta y la nota tras la tarjeta solo dicen lo que pasa: ya no le dicen cuántas frases escribir.
  - `verstehen_tief`: lo mismo, y la respuesta a un borrador recién mostrado va al modelo profundo (el 03.12 la corrección «ya le hablo de tú» la contestó solo el modelo rápido).
- `scripts/bench-samantha.mjs`: juega cada conversación como el turno del Office en producción (perfil office, herramientas y notas del Office, el borrador reescrito por el modelo profundo, el borrador anterior en el historial) y guarda todo lo que hizo y dijo en cada turno.
- `.github/workflows/samantha-bench.yml`: manual. Usa la clave de pruebas del entorno «supabase». Deja el informe como artefacto.

## Hallazgo antes de jugar
Lo que la frena después de un borrador no es una regla, son tres: el párrafo de borradores, la descripción de `entwurf_zeigen` («write one or two sentences … why … one tip») y la nota que recibe tras la tarjeta («Schreib jetzt nur ein, zwei Sätze …»). La nota ahora vive en `office-tools.mjs` (`ENTWURF_GEZEIGT`) para que el motor y el banco digan lo mismo.

## Cómo se usa
1. Jugar: Actions → «Samantha bench» (variantes y repeticiones).
2. Leer las respuestas de **train** al lado de la referencia; del **holdout**, solo el resultado.
3. Mejorar comprensión o ruta en una variante nueva, nunca con un caso concreto en el texto.
4. Al final, leer el holdout entero. Lo que gana en los dos grupos pasa a producción.

## Costo
Cada conversación es de uno a cuatro turnos. El modelo rápido sale por céntimos y el profundo (borradores) por pocos céntimos. Una ronda de 18 casos por variante cuesta del orden de 1 a 3 $ con la clave de pruebas.
