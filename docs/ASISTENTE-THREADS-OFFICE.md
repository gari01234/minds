# Threads del Office: historia acotada como en el chat principal (01.12.2026)

Gari (01.12.2026): una colega probó un Thread en Work y nunca recibió respuesta.

## Qué pasaba
Un Thread de Work usa su propia conversación en el proveedor («scoped_work_thread»). Para abrirla, el motor reserva la fila de la conversación con `minds_lock_conversation`, que cambia `runtime_lease_token` y `runtime_lease_until`, y luego guarda en `metadata` el id de la conversación del proveedor.

El Office solo deja a sus miembros cambiar `title` y `updated_at` de una conversación. Por eso cada turno de un Thread terminaba en «conversation_lock: permission denied for table conversations», y la app mostraba «Die Antwort wurde nicht abgeschlossen».

## Qué cambia
- **Office:** con el perfil `multi_user`, un Thread usa la misma historia acotada que el chat principal («bounded_scoped»). Los mensajes recientes del Thread salen de la base, con el ámbito del Thread, y no hace falta reservar ni escribir nada en la conversación.
- **Window:** no cambia nada; sigue con su conversación por Thread.
- **Permisos del Office:** no se tocan.
