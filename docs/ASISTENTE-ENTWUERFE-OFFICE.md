# Office: borradores de correo como tarjeta (01.12.2026)

Gari comparó un correo que escribió la asistente del Office con el de Claude para el mismo encargo: el de Claude era mucho mejor. El turno había corrido en el modelo rápido (Luna, una sola ronda) sin pautas de escritura.

Decisiones de Gari (01.12.2026):
- **Textos para terceros con el modelo profundo:** «concuerdo totalmente, puedes hacerlo».
- **Firma:** «solo con la información que actualmente tiene cada persona».
- **Tarjeta de correo:** como la de Claude, con una o varias propuestas y, después de la tarjeta, una explicación de por qué lo hizo así.

## Qué hace el motor
- **Herramienta `entwurf_zeigen`** (solo en el perfil del Office, `office-tools.mjs`, política `allow`): `art` (email, chat, sms, brief), `an` (solo una dirección que aparezca en el material), `varianten` (1 a 3, cada una con `titel`, `betreff` y `text`). `entwurfAusArgs` comprueba y recorta.
- **Regla `OFFICE · ENTWÜRFE`:**
  - antes piensa qué quiere conseguir la persona;
  - un borrador si el camino es claro; dos o tres solo si llevan a resultados distintos;
  - en el idioma del destinatario, natural y breve;
  - en un correo, siempre Betreff («AW: » al contestar);
  - nada de lo que la persona pide no contar;
  - después, una o dos frases en el idioma de la persona, sin repetir el borrador.
- **Firma (`entwurfFirmaRegel`):** el nombre de la persona tal como figura en el Office (`office_members.display_name`), sin cargo, teléfono ni dirección inventados.
- **Modelo:** si el modelo rápido llama a `entwurf_zeigen`, la misma ronda vuelve a correr en el modelo profundo con esfuerzo medio (`model_route.reason = "writing"`, fase de progreso `writing`). Un turno que ya va en el modelo profundo (Thread, `think_deeper`) escribe el borrador directamente.
- **Tarjeta:** va en la respuesta (`message_draft`) y en la fila guardada (`metadata.message_draft`), por los dos caminos de guardado.
- **Historia:** el historial de los turnos siguientes lleva el borrador como texto (`entwurfAlsText`), así «hazlo más corto» funciona.

## La app
La tarjeta la dibuja el Office (`app/entwurf-karte.js`): pestañas por variante, Betreff, texto, «Kopieren» e «In Mail öffnen» (mailto). Window no tiene la herramienta.
