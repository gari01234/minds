/* Samantha bench · variants (04.12.2026).
 *
 * What is compared, without touching production: the same conversations, played with different texts and
 * routing. «produktion» is exactly what runs today (imported, not copied). The others change one thing each,
 * so a difference in the results can be traced to it.
 *
 * verstehen       Gari, 03.12.2026: «que Samantha no funcione solo con reglas … terminaría en una lista infinita».
 *                 The draft paragraph explains what a draft is for and whose voice it is, instead of listing cases
 *                 (no «Es grüßt Sie», no «Hallo Max», no «solo una o dos frases»). The tool description and the
 *                 note after the card only say what happens; they no longer tell her how many sentences to write.
 * verstehen_tief  The same, and a turn that answers a draft just shown runs on the deeper model, as the first draft
 *                 does. On 03.12 the correction «ya le hablo de tú» was answered by the quick model alone.
 * produktion_tief  what runs today, but every turn on the deeper model: how much of the gap is the model's capacity
 *                 rather than what it is told (Gari, 03.12.: separate what fails because of the model from the rest).
 * verstehen_kontext  verstehen, and the note after the card says which dates and times the draft names (context, not a
 *                 rule: on 04.12 neither the rule nor the principle made her offer the calendar after a confirmed meeting).
 */
import { OFFICE_TOOLS, OFFICE_TOOL_RULES, ENTWURF_GEZEIGT, zeitpunkteImText } from "../../supabase/functions/_shared/office-tools.mjs";

const ENTWURF_ABSATZ = /OFFICE · ENTWÜRFE: [^]*?Nunca repitas el borrador en tu texto\./;

export const ENTWUERFE_VERSTEHEN = "OFFICE · ENTWÜRFE: un mensaje que la persona enviará ella misma (correo, respuesta a un correo, carta, mensaje de Teams o de chat, SMS) va en entwurf_zeigen; la app lo muestra como tarjeta con «Kopieren» e «In Mail öffnen» y lo envía ella. Por eso se escribe con su voz: lo que ella quiere conseguir con esa persona, en el idioma del destinatario, breve y natural, con una propuesta concreta, y con la cercanía que ella ya tiene con él: la ves en cómo le escribe ella misma en el hilo o en la imagen, o en lo que sabes de esa persona; si no hay nada, «Sie». Lo que pide no contar (otros fabricantes u ofertas, cifras internas, con quién se reúne) no aparece. Correo con Betreff, y «AW: » con el asunto original si contestas. Un borrador si el camino es claro; dos o tres solo si llevan a resultados distintos, nunca variantes de tono. La tarjeta es un trabajo en curso entre las dos: lo que comente de ella (el trato, un dato, el tono, la longitud) es lo que quiere cambiado, así que la siguiente respuesta es la tarjeta corregida. Y piensa en lo que viene después de enviarlo: si el mensaje deja algo acordado para ella (una cita, un plazo, algo que entregar), ofrécele dejarlo anotado. Nunca repitas el borrador en tu texto.";

const ENTWURF_TOOL_VERSTEHEN = "Show the draft of a message the member will send herself (e-mail, reply, letter, Teams or chat message, SMS) as a card with «Kopieren» and «In Mail öffnen». One draft when the way is clear; two or three only when they lead to different outcomes, never mere variants of tone. Never repeat the draft in your text.";
const ENTWURF_GEZEIGT_VERSTEHEN = "Die App zeigt die Karte. Wiederhole den Entwurf nicht.";

/** The note after the card with what the draft names, as context for what may follow. */
export function notizMitZeitpunkten(varianten) {
  const z = zeitpunkteImText((Array.isArray(varianten) ? varianten : []).map((v) => String(v?.text || "")).join("\n"));
  return ENTWURF_GEZEIGT_VERSTEHEN + (z.length ? " Im Entwurf genannt: " + z.join("; ") + "." : "");
}

function mitEntwurfTool(description) {
  return OFFICE_TOOLS.map((t) => (t.name === "entwurf_zeigen" ? { ...t, description } : t));
}

export const VARIANTS = {
  produktion: { about: "what runs today", rules: OFFICE_TOOL_RULES, tools: OFFICE_TOOLS, entwurfNote: ENTWURF_GEZEIGT, deepAfterDraft: false },
  produktion_tief: { about: "what runs today, every turn on the deeper model", rules: OFFICE_TOOL_RULES, tools: OFFICE_TOOLS,
    entwurfNote: ENTWURF_GEZEIGT, deepAfterDraft: false, deepAlways: true },
  verstehen: { about: "the draft paragraph as understanding, tool texts that only say what happens",
    rules: OFFICE_TOOL_RULES.replace(ENTWURF_ABSATZ, ENTWUERFE_VERSTEHEN), tools: mitEntwurfTool(ENTWURF_TOOL_VERSTEHEN),
    entwurfNote: ENTWURF_GEZEIGT_VERSTEHEN, deepAfterDraft: false },
  verstehen_tief: { about: "verstehen, and an answer to a draft just shown runs on the deeper model",
    rules: OFFICE_TOOL_RULES.replace(ENTWURF_ABSATZ, ENTWUERFE_VERSTEHEN), tools: mitEntwurfTool(ENTWURF_TOOL_VERSTEHEN),
    entwurfNote: ENTWURF_GEZEIGT_VERSTEHEN, deepAfterDraft: true },
  verstehen_kontext: { about: "verstehen, and the note after the card names the dates and times in the draft",
    rules: OFFICE_TOOL_RULES.replace(ENTWURF_ABSATZ, ENTWUERFE_VERSTEHEN), tools: mitEntwurfTool(ENTWURF_TOOL_VERSTEHEN),
    entwurfNote: notizMitZeitpunkten, deepAfterDraft: false }
};

/** A variant that did not replace its paragraph would compare nothing: fail loudly instead. */
export function checkVariants() {
  const problems = [];
  if (!ENTWURF_ABSATZ.test(OFFICE_TOOL_RULES)) problems.push("the draft paragraph of OFFICE_TOOL_RULES was not found");
  for (const [name, v] of Object.entries(VARIANTS)) {
    if (!/^produktion/.test(name) && v.rules === OFFICE_TOOL_RULES) problems.push(name + " changes nothing in the rules");
    if (!v.tools.some((t) => t.name === "entwurf_zeigen")) problems.push(name + " has no draft tool");
  }
  return problems;
}
