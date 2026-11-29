// Su forma de trabajar (Gari, 28.11.2026: «también debería de poder hacer cambios si le digo que quiero que cambie algo
// de la estructura de los mensajes que me enviará a las 07:45 y cosas así»; el 07:45 era solo un ejemplo).
// Lo que la persona le confirmó a su asistente sobre cómo trabajar («a partir de ahora …») vale en todas partes: chat,
// mensaje de la mañana, Live y rutinas, en cualquier aparato. Las reglas viven en isabella_preferences
// ('assistant', value.behaviorRules). En el Office se cambian solo con office_assistent_regeln_setzen (con historial y
// deshacer); en Window las sincroniza la app.
export const RULES_MAX = 20;
export const RULE_MAX = 300;

/** The same cleaning as the database (private.office_assistent_regeln_pruefen): strings only, whitespace collapsed,
 * empty and duplicate (ignoring case) rules dropped, order kept; too long rules are cut here, never stored. Pure. */
export function cleanRules(value) {
  const out = [], seen = new Set();
  for (const raw of Array.isArray(value) ? value : []) {
    if (typeof raw !== "string") continue;
    const text = raw.replace(/\s+/gu, " ").trim();
    const key = text.toLocaleLowerCase("de-DE");
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text.slice(0, RULE_MAX));
    if (out.length >= RULES_MAX) break;
  }
  return out;
}

/** The rules in a stored preference value, or null when the server never got any (then the app's list still counts). */
export function rulesFromValue(value) {
  return value && typeof value === "object" && !Array.isArray(value) && Array.isArray(value.behaviorRules) ? cleanRules(value.behaviorRules) : null;
}

/** Reads the member's confirmed way of working with the given client (RLS: only their own row). @param {any} sb */
export async function loadBehaviorRules(sb, userId) {
  if (!sb || !userId) return null;
  try {
    const { data, error } = await sb.from("isabella_preferences").select("value")
      .eq("user_id", userId).eq("preference_key", "assistant").maybeSingle();
    return error ? null : rulesFromValue(data?.value);
  } catch {
    return null;
  }
}

/** The block for instructions that are not the chat (the chat reads preferences.assistant_behavior_rules). */
export function rulesInstruction(rules) {
  const list = cleanRules(rules);
  if (!list.length) return "";
  return "FORMA DE TRABAJAR que la persona te confirmó. Son sus preferencias: síguelas en lo que toque a esta tarea, "
    + "salvo que choquen con las reglas de privacidad, confirmación, silencio o seguridad de arriba.\n"
    + list.map(r => "- " + r).join("\n");
}
