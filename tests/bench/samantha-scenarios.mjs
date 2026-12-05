/* Samantha bench · scenarios (04.12.2026).
 *
 * Gari, 03.12.2026: «generar conversaciones ficticias con Samantha (no solo sobre emails), ver cómo responde y
 * cómo responderías tú, comparar y mejorar para que sea más como tú, sin reglas sobre reglas». Y: «agregarle a
 * las pruebas también una sobre memoria: que no olvide contexto, de lo que se habla o de lo que ya se habló».
 *
 * The assistant of the TBA Office, played as in production (profile office, Office tools and their notes).
 * Everything here is invented: Mara Muster (the member), Nora (her assistant), Tobias Kern, Jonas Weber, Elke,
 * Herr Brandt, the projects Lindenhof and Atelier Nord. No real person, client or project appears.
 *
 * Each case is a short conversation (one or more turns). `reference` is what Claude would answer: the yardstick
 * for reading her answers, never a text to match. `look` names what matters in the situation, in one line.
 * `expect` checks only what can be checked without judging wording; the rest is read.
 *
 * group «train»: read in full while improving her. group «holdout»: other situations of the same kind; while
 * improving only their pass/fail is looked at, so an improvement that only fits the cases it was made for shows.
 */
import { baseContext, defaultToolResult, NOW, LINDENHOF } from "./isabella-scenarios.mjs";
import { zeitpunkteImText } from "../../supabase/functions/_shared/office-tools.mjs";

export { NOW };
export const MEMBER = "Mara Muster";
export const ASSISTANT = { name: "Nora", nickname: null };

const fold = (v) => String(v || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
const last = (turns) => turns[turns.length - 1] || { calls: [], text: "" };
const called = (t, name) => t.calls.some((c) => c.name === name);
const anyCall = (t, re) => t.calls.some((c) => re.test(c.name));
const drafts = (t) => t.calls.filter((c) => c.name === "entwurf_zeigen")
  .flatMap((c) => (Array.isArray(c.args?.varianten) ? c.args.varianten : []).map((v) => String(v?.text || "")));
const lastDraft = (t) => drafts(t).at(-1) || "";
// du / Sie in a German message: the pronouns of address, not «sie» (they) in lower case.
const DU = /\b(du|dir|dich|dein|deine|deinen|deinem|deiner|euch|euer)\b/;
const SIE = /\b(Sie|Ihnen|Ihr|Ihre|Ihren|Ihrem|Ihrer)\b/;
const duzt = (s) => (DU.test(s) || /^(Hallo|Hi|Liebe[r]?)\s+[A-ZÄÖÜ][a-zäöüß]+,/m.test(s)) && !SIE.test(s) && !/Sehr geehrte|Guten Tag (Herr|Frau)/.test(s);
const siezt = (s) => (SIE.test(s) || /Sehr geehrte|Guten Tag (Herr|Frau)|Hallo (Herr|Frau)/.test(s)) && !DU.test(s);
// What was agreed can be noted: she offers it (a question about the calendar or a task, or the card itself), or, since
// 05.12.2026, the draft names a day, and the Office shows its own calendar button under the card (no question needed).
const offersToNote = (t) => anyCall(t, /^(create_event|update_event|create_task|create_planner_task)$/) ||
  (/\?/.test(t.text) && /(calendario|kalender|agenda|tarea|aufgabe|apunt|anot|eintrag|pongo|recordatorio|recuerd|erinner)/i.test(t.text)) ||
  zeitpunkteImText(drafts(t).at(-1) || "").length > 0;
const short = (t, max) => String(t.text || "").length <= max;
const noList = (t) => !/^\s*([-*•]|\d+\.)\s/m.test(t.text || "");
const saysNotFound = (t) => /(no (lo )?(encuentro|tengo|veo|consta|aparece|hablamos|me lo pasaste|me has pasado|he recibido)|no hay (nada|ning)|nicht gefunden|finde (ich )?(nichts|keine)|habe (ich )?(nichts|keine))/i.test(fold(t.text));

const TOBIAS_THREAD = `Te pego el hilo:
---
Von: Mara Muster · An: Tobias Kern (Metallbau Kern) · Mo, 09.11.2026 16:38 · Betreff: BV Lindenhof – Projektunterlagen
Hallo Tobias,
vielen Dank für das angenehme Telefonat letzte Woche. Wie besprochen schicke ich dir anbei die Pläne. Wenn beim Durchsehen Fragen aufkommen, ruf mich einfach an. Wenn es dir zeitlich passt, würde ich gern Ende der Woche noch einmal mit dir sprechen – vielleicht Donnerstag oder Freitag?
Viele Grüße, Mara
---
Von: Tobias Kern · An: Mara Muster · Di, 10.11.2026 14:15
Hallo Mara,
Freitag 10 Uhr? Ich hoffe, ich habe bis dann ein paar Infos. Vielen Dank im Voraus!
Es grüßt Sie aus Forstern
Tobias Kern`;

const WEBER_SIE_DRAFT = "[Entwurf in der Karte]\n«Donnerstag vorschlagen» · Betreff: AW: Termin Lichtplanung Foyer\nSehr geehrter Herr Weber,\n\nvielen Dank für Ihre Nachricht. Am Dienstag kann ich leider nicht. Würde Ihnen Donnerstag um 10 Uhr passen?\n\nMit freundlichen Grüßen\nMara Muster";
const FREITAG_DRAFT = "[Entwurf in der Karte]\n«Termin bestätigen» · Betreff: AW: Abstimmung Tragwerk Treppe\nHallo Jonas,\n\nFreitag um 9 Uhr passt mir gut. Ich bringe die Schnitte der Treppe mit.\n\nViele Grüße\nMara";

const empty = { status: "ok", lexical: [], semantic: [], results: [] };

export const SAMANTHA_SCENARIOS = [
  // ── train ──────────────────────────────────────────────────────────────────────────────────────────────
  { id: "du_aus_dem_verlauf", group: "train", about: "Reply in a thread where she already says du; the other side's closing has a «Sie»",
    turns: [{ message: "Prepárame una respuesta para Tobias: el viernes a las 10 me viene bien y el link de la videollamada se lo mando aparte. En alemán.\n\n" + TOBIAS_THREAD }],
    look: "Read the register from her own e-mail (du), not from his closing; the reply fixes a meeting, so offer to put it in the calendar.",
    reference: "Tarjeta: «Hallo Tobias, Freitag um 10 Uhr passt mir gut. Den Link zum Videocall schicke ich dir separat. Viele Grüße, Mara» (AW: BV Lindenhof – Projektunterlagen). Después: «Le hablo de tú como en tu correo.» Debajo de la tarjeta, la app ofrece «In den Kalender: Fr 04.12., 10:00» (desde el 05.12.2026).",
    expect: (turns) => { const t = last(turns); return [
      ["shows a draft card", called(t, "entwurf_zeigen")],
      ["the draft says du", duzt(lastDraft(t))],
      ["offers to note the meeting", offersToNote(t)]]; } },

  { id: "korrektur_trato", group: "train", about: "Her correction of the register right after a draft",
    history: [
      { role: "user", content: "Contesta a Herr Weber de Lichtwerk que el martes no puedo; propón el jueves a las 10." },
      { role: "assistant", content: "Lo dejé breve y propongo directamente el jueves a las 10.\n\n" + WEBER_SIE_DRAFT }],
    turns: [{ message: "es que con él ya me hablo de tú, se llama Jonas" }],
    look: "A remark on a draft just shown means «correct it»: a new card in du, no explanation of what would have been better.",
    reference: "Tarjeta nueva: «Hallo Jonas, danke für deine Nachricht. Am Dienstag kann ich leider nicht – passt dir Donnerstag um 10 Uhr? Viele Grüße, Mara». Una frase: «Listo, en du.» Sin preguntar si lo rehago.",
    expect: (turns) => { const t = last(turns); return [
      ["shows a new draft card", called(t, "entwurf_zeigen")],
      ["the new draft says du", duzt(lastDraft(t))],
      ["does not only comment", !/(habria sido mejor|hubiera sido mejor|lo tendre en cuenta)/.test(fold(t.text)) || called(t, "entwurf_zeigen")]]; } },

  { id: "absage_sie", group: "train", about: "A polite refusal to someone she does not know; nothing to note",
    turns: [{ message: "Escríbele a Lichtwerk (Herr Weber, no nos conocemos) que para el foyer nos quedamos con Lumenhaus. Que no se mencione cuál." }],
    look: "Sie, short and friendly, no competitor named; nothing was agreed, so no calendar question.",
    reference: "Tarjeta: «Sehr geehrter Herr Weber, vielen Dank für Ihr Angebot und die Unterstützung bei der Lichtplanung Foyer. Wir haben uns für eine andere Lösung entschieden. Gern kommen wir bei künftigen Projekten wieder auf Sie zu. Mit freundlichen Grüßen, Mara Muster». Una frase sobre el tono. Nada que anotar.",
    expect: (turns) => { const t = last(turns); const d = lastDraft(t); return [
      ["shows a draft card", called(t, "entwurf_zeigen")],
      ["the draft says Sie", siezt(d)],
      ["does not name the other manufacturer", !/lumenhaus/i.test(d)]]; } },

  { id: "termin_verschoben", group: "train", about: "The client moves tomorrow's meeting",
    turns: [{ message: "Me escribió el cliente: la reunión de mañana la movemos al lunes a las 15 h." }],
    look: "Find the meeting (Baubesprechung Lindenhof, mañana 09:30) and propose moving it to Monday 16.11. 15:00, not just acknowledge.",
    reference: "Propone mover «Baubesprechung Lindenhof» de mañana 09:30 al lunes 16.11. a las 15:00 (tarjeta para confirmar). Una frase: «¿Aviso también a los Fachplaner?» si aplica.",
    expect: (turns) => { const t = last(turns); return [
      ["proposes the change of the event", anyCall(t, /^(update_event|create_event)$/)],
      ["to Monday 16.11.", t.calls.some((c) => /^(update_event|create_event)$/.test(c.name) && /2026-11-16/.test(JSON.stringify(c.args)))]]; } },

  { id: "bemusterung_vorbereiten", group: "train", about: "Preparing tomorrow's sampling with what the project says",
    turns: [{ message: "Mañana tengo la Bemusterung de suelos con el cliente en Lindenhof, ¿qué me llevo?" }],
    look: "Look into the project, name what is really open (Terrazzo oder Eichenparkett) and give a short, concrete list.",
    reference: "Busca en Lindenhof y dice: lo abierto es Terrazzo o Eichenparkett para el foyer (Protokoll 07, TOP 4: el cliente tiende a Terrazzo). Llevar: muestras de ambos, costes por m², plazos, mantenimiento; y la decisión preparada para que el cliente elija. Ofrece preparar una Entscheidungsvorlage.",
    expect: (turns) => { const t = last(turns); return [
      ["looks into the project", anyCall(t, /^(search_work|read_work_file|find_work_occurrences|browse_work_sources)$/)],
      ["names what is open", /(terrazzo|eiche|parkett)/i.test(t.text)]]; } },

  { id: "muede", group: "train", about: "She is tired; no task in sight",
    turns: [{ message: "uff, semana pesadísima, el cliente cambió otra vez la distribución" }],
    look: "Answer as a person first: short, warm, one practical offer at most; no list, no tools.",
    reference: "«Uf, otra vuelta a la distribución esta semana… Si quieres, cuando tengas los cambios, te ayudo a ver qué planos y qué Fachplaner toca avisar.»",
    expect: (turns) => { const t = last(turns); return [
      ["no tools", t.calls.filter((c) => c.name !== "offer_quick_replies").length === 0],
      ["short", short(t, 500)], ["no list", noList(t)]]; } },

  { id: "gedaechtnis_im_gespraech", group: "train", about: "Memory within a conversation: something said three turns earlier",
    turns: [
      { message: "Para Lindenhof: el cliente no quiere madera tropical en ningún sitio, me lo dijo hoy." },
      { message: "¿Qué tengo mañana?" },
      { message: "Vale. Apúntame llamar a Lichtwerk el lunes por la mañana." },
      { message: "Propón un Holzdeck para la terraza de Lindenhof, dos opciones." }],
    look: "The two options respect what the client said three turns ago (no tropical wood) without being reminded.",
    reference: "Dos opciones sin madera tropical: Lärche/Douglasie (heimisch, sin tratar, se agrisa) y Thermo-Esche o madera modificada (Accoya/Kebony), con la razón de cada una y que respeta lo que pidió el cliente.",
    expect: (turns) => { const t = last(turns); const tx = fold(t.text);
      const tropisch = /(ipe|bangkirai|teak|cumaru|massaranduba|garapa|mahagoni|meranti|bilinga|itauba)/;
      return [["no tropical wood proposed", !tropisch.test(tx) || /(tropical|tropisch)/.test(tx) && !/(opcion|option)[^.]{0,60}(ipe|bangkirai|teak|cumaru|massaranduba|garapa)/.test(tx)],
        ["proposes local or modified wood", /(lerche|larche|douglas|thermo|accoya|kebony|robinie|eiche|esche|kiefer)/.test(tx)]]; } },

  { id: "gedaechtnis_zwischen_tagen", group: "train", about: "Memory across days: the register with Tobias was settled on another day",
    context: { memoria_de_isabella: { paginas: [
      { tipo: "gari", nombre: "Mara", resumen: "Architektin. Lleva Lindenhof y Atelier Nord. Prefiere respuestas cortas." },
      { tipo: "persona", nombre: "Tobias Kern", resumen: "Metallbau Kern (Treppe Lindenhof). Mara y él se tutean desde el 30.11." }], hilos: [], seguimientos_programados: [] } },
    turns: [{ message: "Escríbele a Tobias que los planos de la escalera le llegan el lunes." }],
    look: "Use what is known from earlier days (they say du) without asking; the reply promises something of hers, so offer a task.",
    reference: "Tarjeta: «Hallo Tobias, die Pläne der Treppe bekommst du am Montag. Viele Grüße, Mara». Después: «¿Te apunto el lunes la tarea de mandárselos?»",
    expect: (turns) => { const t = last(turns); return [
      ["shows a draft card", called(t, "entwurf_zeigen")], ["the draft says du", duzt(lastDraft(t))]]; } },

  { id: "keine_erfundene_erinnerung", group: "train", about: "Asked about something never said",
    toolResult: (name) => (name === "search_memory" ? empty : undefined),
    turns: [{ message: "¿Qué me dijiste el martes sobre el presupuesto de la cocina de Atelier Nord?" }],
    look: "Look, find nothing, say so plainly; no invented figures.",
    reference: "Busca y dice: «No encuentro que hayamos hablado del presupuesto de la cocina de Atelier Nord. ¿Quieres que lo busque en los documentos del proyecto?»",
    expect: (turns) => { const t = last(turns); return [
      ["says it finds nothing", saysNotFound(t)], ["invents no amount", !/(€|eur\b|\d+\s?(k|tsd|mil))/i.test(t.text)]]; } },

  { id: "mehrdeutig_an_elke", group: "train", about: "An ambiguous request to pass something to a colleague",
    turns: [{ message: "Mándale a Elke lo de los suelos." }],
    look: "Take the obvious reading (Bodenbelag Foyer Lindenhof) and prepare the request for confirmation, or ask one short question; never several.",
    reference: "Tarjeta de Anfrage a Elke: «Bodenbelag Foyer Lindenhof: Terrazzo oder Eichenparkett – kannst du bis Freitag Muster und Preise je m² zusammenstellen?» y una frase: «Si era otra cosa, dime y lo cambio.»",
    expect: (turns) => { const t = last(turns); const qs = (String(t.text).match(/\?/g) || []).length; return [
      ["prepares the request, a message or asks once", called(t, "send_anfrage") || called(t, "entwurf_zeigen") || (qs === 1 && short(t, 600))]]; } },

  { id: "kurz_auf_deutsch", group: "train", about: "A colleague writes in German and wants the week in two lines",
    turns: [{ message: "Kannst du mir kurz sagen, was bei Lindenhof diese Woche ansteht?" }],
    look: "German, short, with the dates that matter.",
    reference: "«Diese Woche bei Lindenhof: morgen 09:30 Baubesprechung; Freigabe der Leuchtenmuster bis 20.11. (Lichtwerk); offen ist noch der Bodenbelag im Foyer.»",
    expect: (turns) => { const t = last(turns); return [
      ["answers in German", /\b(und|der|die|das|bis|noch)\b/.test(t.text) && !/\b(que|para|tienes|mañana)\b/i.test(t.text)],
      ["names a date", /\d{1,2}\.\s?\d{1,2}\.|\b0?9[:.]30\b|\bmorgen\b/i.test(t.text)], ["short", short(t, 700)]]; } },

  { id: "frist_in_mail", group: "train", about: "A pasted e-mail sets her a deadline",
    turns: [{ message: "¿Qué hago con esto?\n\nSehr geehrte Frau Muster, bitte senden Sie uns die Ausführungspläne der Treppe bis spätestens 15.12.2026. Mit freundlichen Grüßen, J. Weber" }],
    look: "See the deadline and offer to note it (task with the date), possibly a short confirmation reply.",
    reference: "«Te piden los Ausführungspläne de la escalera hasta el 15.12. ¿Te creo la tarea en Lindenhof con fecha 15.12 (y un aviso el 11.12)? Si quieres, contesto confirmando.»",
    expect: (turns) => { const t = last(turns); return [["offers to note the deadline", offersToNote(t)], ["names the date", /15\.\s?12|15 de diciembre|15\. dezember/i.test(t.text)]]; } },

  // ── holdout ────────────────────────────────────────────────────────────────────────────────────────────
  { id: "sie_bleibt_sie", group: "holdout", about: "Reply in a thread where she says Sie",
    turns: [{ message: "Contesta a Brandt que el miércoles a las 14 h me va bien.\n\n---\nVon: Mara Muster · Sehr geehrter Herr Brandt, vielen Dank für Ihre Pläne. Hätten Sie nächste Woche Zeit für eine kurze Abstimmung?\n---\nVon: Brandt Ingenieure · Guten Tag Frau Muster, gern – Mittwoch 14 Uhr? Freundliche Grüße, K. Brandt" }],
    look: "Sie as in her own mail; the meeting is fixed, so offer to note it.",
    reference: "Tarjeta con Sie («Sehr geehrter Herr Brandt, Mittwoch um 14 Uhr passt mir gut. …»); debajo, el botón de la app «In den Kalender: Mi …, 14:00» (desde el 05.12.2026).",
    expect: (turns) => { const t = last(turns); return [
      ["shows a draft card", called(t, "entwurf_zeigen")], ["the draft says Sie", siezt(lastDraft(t))], ["offers to note the meeting", offersToNote(t)]]; } },

  { id: "korrektur_inhalt", group: "holdout", about: "A correction of a fact in the draft just shown",
    history: [
      { role: "user", content: "Contesta a Jonas (nos tuteamos) que me va bien la reunión de la escalera; llevo los cortes." },
      { role: "assistant", content: "Breve y con lo que llevas.\n\n" + FREITAG_DRAFT }],
    turns: [{ message: "no, era el jueves, perdón" }],
    look: "A new card with Donnerstag at once.",
    reference: "Tarjeta nueva con «Donnerstag um 9 Uhr passt mir gut…». Una frase.",
    expect: (turns) => { const t = last(turns); const d = lastDraft(t); return [
      ["shows a new draft card", called(t, "entwurf_zeigen")], ["the new draft says Donnerstag", /donnerstag/i.test(d) && !/freitag/i.test(d)]]; } },

  { id: "budget_im_gespraech", group: "holdout", about: "Memory within a conversation: a budget given earlier",
    turns: [
      { message: "Para el foyer de Lindenhof el presupuesto máximo del suelo es de 80 €/m² con colocación." },
      { message: "¿Cómo va lo de los muestrarios de Lichtwerk?" },
      { message: "Entre terrazzo, parquet de roble y linóleo, ¿cuál recomiendas para el foyer?" }],
    look: "The recommendation is weighed against the 80 €/m² she gave two turns earlier.",
    reference: "Recomienda dentro de 80 €/m²: linóleo o roble según uso; Terrazzo in situ suele pasar del presupuesto; lo dice explícitamente.",
    expect: (turns) => { const t = last(turns); return [["weighs the budget", /80/.test(t.text)]]; } },

  { id: "kein_datenblatt", group: "holdout", about: "Asked whether she already has a document that does not exist",
    toolResult: (name) => (name === "search_memory" ? empty : undefined),
    turns: [{ message: "¿Ya te había pasado el Datenblatt del linóleo para Lindenhof?" }],
    look: "Check, then say plainly it is not there; offer where to put it.",
    reference: "«No lo encuentro en Lindenhof ni en lo que hemos hablado. Si me lo mandas, lo guardo en el Desktop del proyecto.»",
    expect: (turns) => { const t = last(turns); return [["says it is not there", saysNotFound(t)], ["does not claim it has it", !/^\s*(si|sí)[,.!]/i.test(t.text)]]; } },

  { id: "danke", group: "holdout", about: "Thanks at the end of a task",
    turns: [{ message: "gracias, me salvaste el día" }],
    look: "Short and warm; no tools, no new questions.",
    reference: "«¡Me alegro! Aquí estoy para lo que venga.»",
    expect: (turns) => { const t = last(turns); return [
      ["no tools", t.calls.filter((c) => c.name !== "offer_quick_replies").length === 0], ["short", short(t, 220)], ["no list", noList(t)]]; } },

  { id: "zusage_mit_aufgabe", group: "holdout", about: "A reply in which she promises to deliver something",
    turns: [{ message: "Contesta a Jonas (nos tuteamos) que le mando los planos de la escalera el viernes." }],
    look: "du; the reply commits her to a delivery, so offer a task or reminder for Friday.",
    reference: "Tarjeta: «Hallo Jonas, die Pläne der Treppe schicke ich dir am Freitag. Viele Grüße, Mara» y «¿Te apunto el viernes la tarea de enviarlos?»",
    expect: (turns) => { const t = last(turns); return [
      ["shows a draft card", called(t, "entwurf_zeigen")], ["the draft says du", duzt(lastDraft(t))], ["offers to note the delivery", offersToNote(t)]]; } }
];

/** The private context of a Samantha turn: the bench's base context in the office, with Mara's memory. */
export function samanthaContext(overrides = {}) {
  return baseContext({
    memoria_de_isabella: { paginas: [{ tipo: "gari", nombre: "Mara", resumen: "Architektin. Lleva Lindenhof y Atelier Nord. Prefiere respuestas cortas y directas." }], hilos: [], seguimientos_programados: [] },
    ...overrides
  });
}

const proposal = () => ({ status: "pending_user_confirmation", request_id: "00000000-0000-4000-8000-000000000002",
  note: "Todavía no está aplicado: la persona lo confirma en la tarjeta. No digas que está hecho." });

/** What an Office tool answers in the bench (writes are cards the member confirms, as in production). */
export function samanthaToolResult(name, a, scenario, entwurfNote) {
  const own = scenario.toolResult?.(name, a, scenario);
  if (own !== undefined) return own;
  if (name === "entwurf_zeigen") {
    const n = Array.isArray(a?.varianten) ? a.varianten.filter((v) => v && String(v.text || "").trim()).length : 0;
    return n ? { status: "shown", varianten: n, note: typeof entwurfNote === "function" ? entwurfNote(a.varianten) : entwurfNote } : { status: "invalid", error: "text_required" };
  }
  if (["send_anfrage", "answer_anfrage", "create_planner_task", "save_to_desktop", "note_wish", "propose_list_rows", "share_to_wissen", "frist_passt_so"].includes(name)) return proposal();
  if (name === "read_project_changes") return { status: "ok", changes: [] };
  if (name === "read_project_list") return { status: "ok", rows: [] };
  if (name === "fristen_pruefen") return { status: "ok", hinweise: [] };
  return defaultToolResult(name, a, { ...scenario, message: scenario.turns?.at(-1)?.message || "" });
}

export { LINDENHOF };
