/* Samantha bench · conversaciones de prueba del Office (04.12.2026).
 *
 * Gari, 03.12.2026: conversaciones ficticias con Samantha, ver cómo responde y cómo respondería Claude, comparar
 * y mejorar su comprensión, sin reglas sobre reglas; también memoria. Este script juega las conversaciones de
 * tests/bench/samantha-scenarios.mjs como el turno del Office en producción (perfil office, herramientas y notas
 * del Office, borrador reescrito por el modelo profundo) y guarda todo lo que hizo y dijo, para leerlo al lado de
 * la referencia. Las variantes (tests/bench/samantha-variants.mjs) cambian un texto o una ruta cada una.
 *
 * Nunca llama a producción: sin base de datos; las herramientas responden con datos inventados y las tarjetas
 * se quedan en el aire. Usa la clave de pruebas propia (MINDS_PARITY_OPENAI_API_KEY en el entorno «supabase»).
 *
 *   node scripts/bench-samantha.mjs --dry-run
 *   OPENAI_API_KEY=… node scripts/bench-samantha.mjs --variant produktion --variant verstehen --repeat 2
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { SAMANTHA_SCENARIOS, MEMBER, ASSISTANT, NOW, samanthaContext, samanthaToolResult } from "../tests/bench/samantha-scenarios.mjs";
import { VARIANTS, checkVariants } from "../tests/bench/samantha-variants.mjs";
import { interactiveTools } from "../supabase/functions/_shared/isabella-tools.mjs";
import { FOLLOWUP_TOOLS } from "../supabase/functions/_shared/isabella-followups.mjs";
import { turnInstructions, conversationContext, bareGreeting, DIALOGUE_WINDOW } from "../supabase/functions/_shared/isabella-turn.mjs";
import { relationshipPolicy } from "../supabase/functions/_shared/relationship-policy.ts";
import { dialogueTurnInput } from "../supabase/functions/_shared/turn-capability-contract.mjs";
import { profileTools, profileInstructions } from "../supabase/functions/_shared/assistant-profile.mjs";
import { OFFICE_DEEP_MODEL } from "../supabase/functions/_shared/chat-model-routing.mjs";
import { OFFICE_TOOL_NAMES, entwurfAusArgs, entwurfAlsText, entwurfFirmaRegel } from "../supabase/functions/_shared/office-tools.mjs";

const argv = process.argv.slice(2);
const flag = (name, fallback = null) => { const i = argv.indexOf("--" + name); return i >= 0 ? argv[i + 1] : fallback; };
const flags = (name) => argv.reduce((a, v, i) => (v === "--" + name ? [...a, argv[i + 1]] : a), []);
const dry = argv.includes("--dry-run");
const variants = flags("variant").length ? flags("variant") : Object.keys(VARIANTS);
const repeat = Math.max(1, Number(flag("repeat", 1)) || 1);
const only = flags("case");
const output = flag("out", null);
const FAST = process.env.BENCH_MODEL || "gpt-5.6-luna";
const DEEP = process.env.BENCH_DEEP_MODEL || OFFICE_DEEP_MODEL;
const DEEP_EFFORT = process.env.BENCH_DEEP_EFFORT || "high";   // as in production since 07.12.2026
const MAX_ROUNDS = 6;

for (const v of variants) if (!VARIANTS[v]) throw new Error("unknown variant: " + v);
const cases = SAMANTHA_SCENARIOS.filter((s) => !only.length || only.includes(s.id));

/** Tools and instructions of an Office turn in her own conversation, assembled as isabella-chat does. */
function assemble(scenario, variantName) {
  const v = VARIANTS[variantName];
  const context = samanthaContext(scenario.context || {});
  let tools = interactiveTools({ clarification: true, followUps: FOLLOWUP_TOOLS, deeper: true });
  tools = profileTools(tools, "office", MEMBER, ASSISTANT.name);
  tools.push(...v.tools);
  const instructions = profileInstructions(
    turnInstructions({ relationship: relationshipPolicy("conversation"), tools, skills: [], thread: false, details: "short", context }),
    "office", MEMBER, ASSISTANT)
    + (tools.some((t) => OFFICE_TOOL_NAMES.has(String(t?.name || ""))) ? "\n\n" + v.rules + (entwurfFirmaRegel(MEMBER) ? "\n" + entwurfFirmaRegel(MEMBER) : "") : "");
  return { tools, instructions, context: conversationContext(context), variant: v };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(body, key) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return res.json();
    if (![429, 500, 502, 503, 504, 520, 522, 524].includes(res.status)) {
      const error = new Error("provider_" + res.status + ": " + (await res.text()).slice(0, 300));
      if ([401, 403].includes(res.status)) error.fatal = true;
      throw error;
    }
    await sleep(1500 * (attempt + 1) ** 2);
  }
  throw new Error("provider_unavailable");
}

/** One turn of the conversation, with the history so far (her drafts included, as production stores them). */
async function playTurn(scenario, a, history, message, key, afterDraft) {
  const calls = [];
  const stamped = history.map((m) => ({ ...m, created_at: NOW.date + "T09:00:00Z" }));
  let input = [
    { role: "user", content: [{ type: "input_text", text: "CONTEXTO PRIVADO\n" + JSON.stringify(a.context) }] },
    ...dialogueTurnInput(stamped, message, { ...DIALOGUE_WINDOW, timeZone: "Europe/Berlin", profile: "office", ownerName: "Mara" })
  ];
  const deepStart = !!a.variant.deepAlways || (a.variant.deepAfterDraft && afterDraft);
  let model = deepStart ? DEEP : FAST, effort = bareGreeting(message) ? "low" : deepStart ? DEEP_EFFORT : "medium";
  const rounds_ms = [];
  let deep = deepStart, rewritten = false, live = a.tools, text = "", draft = null, rounds = 0;
  const usage = { input: 0, output: 0 };
  for (let round = 0; round < MAX_ROUNDS; round++) {
    rounds++;
    const at = performance.now();
    const data = await call({ model, instructions: a.instructions, input, tools: live, reasoning: { effort },
      max_output_tokens: deep ? 8000 : 4800, store: false }, key);
    rounds_ms.push(Math.round(performance.now() - at));
    usage.input += data.usage?.input_tokens || 0; usage.output += data.usage?.output_tokens || 0;
    const out = data.output || [];
    const fns = out.filter((x) => x.type === "function_call");
    // As in production: when the quick model reaches for the draft card, the same round runs again on the
    // deeper model and nothing of the quick round is kept.
    if (!deep && fns.some((f) => f.name === "entwurf_zeigen")) { deep = true; rewritten = true; model = DEEP; effort = "medium"; round--; continue; }
    text = out.filter((x) => x.type === "message").flatMap((x) => x.content || [])
      .filter((c) => c.type === "output_text").map((c) => c.text).join("\n") || text;
    if (!fns.length) break;
    input = [...input, ...out];
    const outputs = [];
    for (const fn of fns) {
      let args = {};
      try { args = JSON.parse(fn.arguments || "{}"); } catch { args = {}; }
      calls.push({ name: fn.name, args });
      if (fn.name === "think_deeper" && !deep) { deep = true; model = DEEP; effort = "high"; live = live.filter((t) => t.name !== "think_deeper"); }
      if (fn.name === "entwurf_zeigen") { const e = entwurfAusArgs(args); if (e.status === "ok") draft = e.entwurf; }
      const result = samanthaToolResult(fn.name, args, scenario, a.variant.entwurfNote);
      outputs.push({ type: "function_call_output", call_id: fn.call_id, output: JSON.stringify(result) });
    }
    input = [...input, ...outputs];
  }
  return { calls, text, draft, deep, rewritten, rounds, rounds_ms, usage, model };
}

async function playConversation(scenario, variantName, key) {
  const a = assemble(scenario, variantName);
  const history = [...(scenario.history || [])];
  const turns = [];
  const started = performance.now();
  for (const turn of scenario.turns) {
    const prev = history.at(-1);
    const afterDraft = !!(prev && prev.role === "assistant" && /\[Entwurf in der Karte/.test(prev.content));
    const t = await playTurn(scenario, a, history, turn.message, key, afterDraft);
    turns.push(t);
    history.push({ role: "user", content: turn.message });
    history.push({ role: "assistant", content: [t.text, t.draft ? entwurfAlsText(t.draft) : ""].filter(Boolean).join("\n\n") || "…" });
  }
  return { turns, latency_ms: Math.round(performance.now() - started), prompt: { instructions: a.instructions.length, tools: JSON.stringify(a.tools).length } };
}

const report = { version: "samantha-v0.1", generated_at: new Date().toISOString(), mode: dry ? "assembly_check" : "real_model",
  models: dry ? null : { fast: FAST, deep: DEEP, deep_effort: DEEP_EFFORT }, repeat, variants, cases: cases.length, results: {} };

if (dry) {
  const problems = checkVariants();
  report.results.assembly = cases.map((s) => {
    let expectations = null;
    try { expectations = s.expect(s.turns.map(() => ({ calls: [], text: "" }))).length; } catch (e) { expectations = "THREW: " + e.message; }
    if (typeof expectations !== "number" || !s.reference || !s.look || !["train", "holdout"].includes(s.group)) problems.push(s.id);
    return { id: s.id, group: s.group, expectations, variants: variants.map((v) => { const a = assemble(s, v);
      return { variant: v, instructions_chars: a.instructions.length, tools: a.tools.length }; }) };
  });
  if (problems.length) { report.problems = problems; process.exitCode = 1; }
} else {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY not available; the bench never retrieves a runtime key");
  for (const v of variants) {
    const rows = [];
    for (const s of cases) {
      const plays = [];
      for (let i = 0; i < repeat; i++) {
        try {
          const c = await playConversation(s, v, key);
          const checks = s.expect(c.turns).map(([name, ok]) => ({ name, ok: !!ok }));
          plays.push({ pass: checks.every((x) => x.ok), checks, latency_ms: c.latency_ms, prompt: c.prompt,
            usage: c.turns.reduce((u, t) => ({ input: u.input + t.usage.input, output: u.output + t.usage.output }), { input: 0, output: 0 }),
            // Everything she did and said, every turn: read next to the reference.
            turns: c.turns.map((t) => ({ said: String(t.text || "").slice(0, 2400), model: t.model, deep: t.deep, rewritten: t.rewritten, rounds: t.rounds, rounds_ms: t.rounds_ms, usage: t.usage,
              calls: t.calls.map((x) => ({ name: x.name, args: x.name === "entwurf_zeigen" ? x.args : trimArgs(x.args) })) })) });
        } catch (e) {
          if (e?.fatal) { report.error = "provider_rejected_the_bench_key"; report.error_detail = String(e.message || e).slice(0, 300); writeReport(); process.exit(2); }
          plays.push({ pass: false, checks: [], error: String(e.message || e).slice(0, 200) });
        }
      }
      const failed = new Map();
      for (const p of plays) for (const c of p.checks || []) if (!c.ok) failed.set(c.name, (failed.get(c.name) || 0) + 1);
      rows.push({ id: s.id, group: s.group, about: s.about, look: s.look, reference: s.reference,
        pass_all: plays.every((p) => p.pass), passes: plays.filter((p) => p.pass).length, of: plays.length,
        failed_checks: [...failed].map(([name, times]) => ({ name, times })), errors: plays.filter((p) => p.error).map((p) => p.error),
        input_tokens: Math.round(avg(plays.map((p) => p.usage?.input || 0))), output_tokens: Math.round(avg(plays.map((p) => p.usage?.output || 0))),
        plays: plays.map((p) => ({ pass: p.pass, checks: p.checks, turns: p.turns, error: p.error })) });
      process.stderr.write(rows.at(-1).pass_all ? "·" : "x");
    }
    const rate = (g) => { const r = rows.filter((x) => !g || x.group === g); return r.length ? r.filter((x) => x.pass_all).length / r.length : 0; };
    report.results[v] = { pass_rate: rate(), train: rate("train"), holdout: rate("holdout"), cases: rows,
      mean_input_tokens: Math.round(avg(rows.map((r) => r.input_tokens))) };
    process.stderr.write("\n");
  }
}

function trimArgs(args) { const out = {}; for (const [k, v] of Object.entries(args || {})) out[k] = typeof v === "string" ? v.slice(0, 300) : v; return out; }
function avg(xs) { const v = xs.filter((x) => Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; }
function writeReport() {
  const json = JSON.stringify(report, null, 2);
  if (output) { mkdirSync(output.replace(/\/[^/]+$/, ""), { recursive: true }); writeFileSync(output, json + "\n"); }
  process.stdout.write(json + "\n");
}
writeReport();
