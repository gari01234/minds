# Threads del Office: historia acotada como en el chat principal (01.12.2026)

Gari (01.12.2026): una colega probó un Thread en Work y nunca recibió respuesta.

## Qué pasaba
Un Thread de Work usa su propia conversación en el proveedor («scoped_work_thread»). Para abrirla, el motor reserva la fila de la conversación con `minds_lock_conversation`, que cambia `runtime_lease_token` y `runtime_lease_until`, y luego guarda en `metadata` el id de la conversación del proveedor.

El Office solo deja a sus miembros cambiar `title` y `updated_at` de una conversación. Por eso cada turno de un Thread terminaba en «conversation_lock: permission denied for table conversations», y la app mostraba «Die Antwort wurde nicht abgeschlossen».

## Qué cambia
- **Office:** con el perfil `multi_user`, un Thread usa la misma historia acotada que el chat principal («bounded_scoped»). Los mensajes recientes del Thread salen de la base, con el ámbito del Thread, y no hace falta reservar ni escribir nada en la conversación.
- **Window:** no cambia nada; sigue con su conversación por Thread.
- **Permisos del Office:** no se tocan.

## Segunda parte: progreso visible, conexión abierta y un reintento (01.12.2026, tarde)
Con el arreglo, el primer Thread real del Office respondió, pero tardó 2½ minutos. La asistente decidió pensar más a fondo (`think_deeper`: modelo profundo con esfuerzo alto, una sola ronda de 83 s) y la pantalla no mostró nada en todo ese tiempo. Un envío anterior terminó con `model_stream_failed`: el proveedor cortó el stream con un evento de error.

- **Conexión abierta:** `finalRoundResponse` envía una línea de comentario (`: ping`) después de 15 s sin datos. La app la ignora.
- **Progreso:** el turno emite `progress` con una fase (`work`, `deep`, `research`, `tools`, `retry`). La app lo muestra con sus propias palabras: el Office en alemán con el nombre de la asistente, Window en español. Nunca texto del modelo.
- **Un reintento por turno:** si el proveedor rompe una ronda (evento de error, stream cortado o 5xx antes de empezar) y nada de su texto llegó todavía a la persona, la misma ronda corre otra vez. Las herramientas solo se ejecutan después de una ronda completa, así que nada se ejecuta dos veces.
- **Diagnóstico:** el error del run lleva el código del proveedor (`model_stream_failed:server_error`). Los reintentos quedan en `provider_retries`.
- **App:** `officeChat` se declara antes del aviso de inicio de sesión; sin sesión daba un ReferenceError en vez del aviso.

Queda para Gari: si en el Office «pensar más a fondo» sigue con esfuerzo alto o pasa a medio (más rápido, algo menos profundo).
