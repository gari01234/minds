// TBA Office · What the assistant may write in the Office (Gari, 28.11.2026: «Que pueda escribir: guardar en el
// Desktop, añadir filas a las listas y crear tareas del Planner, siempre como propuesta»).
// Only the office profile gets these tools (assistant-profile.mjs: profileTools); Window never sees them. Every call
// becomes a proposal that the member confirms in the chat, and the Office app writes it with the member's own
// session, so the database rules (RLS) decide what may be written, not the model. Names the model passes (project,
// bucket, person) are resolved here against what the member can read; anything unclear goes back to the model as
// candidates to ask about, never as a guess.

export const OFFICE_TOOL_NAMES = Object.freeze(new Set(["create_planner_task"]));

export const OFFICE_TOOLS = Object.freeze([
  {
    type: "function",
    name: "create_planner_task",
    description: "Propose a new task in the Planner of an Office project; the whole project team sees it. Always a proposal that the member confirms. For the member's own private to-dos use create_task instead. Give the project as the member names it; a bucket and an assignee only when named or obvious from the conversation. Dates as YYYY-MM-DD.",
    strict: false,
    parameters: { type: "object", properties: {
      project: { type: "string", description: "Project name or number as the member says it, e.g. «Bernried» or «2608»." },
      title: { type: "string" },
      bucket: { type: "string", description: "Optional: name of the Planner bucket (column)." },
      assignee: { type: "string", description: "Optional: name of the project team member who is responsible." },
      start_date: { type: "string", description: "Optional YYYY-MM-DD." },
      due_date: { type: "string", description: "Optional YYYY-MM-DD." },
      notes: { type: "string", description: "Optional short notes for the task." },
      checklist: { type: "array", items: { type: "string" }, description: "Optional checklist items." }
    }, required: ["project", "title"] }
  }
]);

export const OFFICE_TOOL_RULES = "OFFICE · PLANNER: create_planner_task propone una tarea en el Planner de un proyecto del Office, que ve todo el equipo del proyecto; create_task sigue siendo para las tareas propias. Siempre es una propuesta que la persona confirma: no digas que ya está creada antes de que la confirme. Si el proyecto, el bucket o la persona no quedan claros, la herramienta devuelve opciones: pregunta en lugar de adivinar.";

const clip = (value, max) => String(value ?? "").replace(/\s+/gu, " ").trim().slice(0, max);
const rawDate = value => (value == null ? "" : String(value).trim());

/** YYYY-MM-DD of a real calendar day, otherwise null. */
export function isoDay(value) {
  const s = rawDate(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T12:00:00Z");
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}

/** Case, umlauts, accents and punctuation do not matter: «Höhenweg», «Hoehenweg» and «HÖHENWEG.» are the same. */
export function fold(value) {
  return String(value ?? "").replace(/[äÄ]/gu, "ae").replace(/[öÖ]/gu, "oe").replace(/[üÜ]/gu, "ue").replace(/ß/gu, "ss")
    .normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** One item for a name: an exact label, or else a whole word or the start of a label. A match inside a word
 * («haus» in «Wohnhaus») is only offered as an option (status "partial"), never picked on its own. */
export function pickByName(query, items, labels) {
  const q = fold(query);
  if (!q) return { status: "none", items: [] };
  const ranked = [];
  for (const item of Array.isArray(items) ? items : []) {
    const ls = labels(item).map(fold).filter(Boolean);
    const rank = ls.some(l => l === q) ? 3
      : ls.some(l => l.startsWith(q + " ") || l.split(" ").includes(q) || (q.includes(" ") && l.startsWith(q))) ? 2
      : ls.some(l => l.includes(q)) ? 1 : 0;
    if (rank) ranked.push({ item, rank });
  }
  if (!ranked.length) return { status: "none", items: [] };
  const best = Math.max(...ranked.map(x => x.rank));
  const top = ranked.filter(x => x.rank === best).map(x => x.item);
  if (best === 1) return { status: "partial", items: top };
  return top.length === 1 ? { status: "ok", item: top[0] } : { status: "ambiguous", items: top };
}

const projectLabel = p => [p?.number, p?.name].filter(Boolean).join(" ");
/** The options to offer: the close matches first, then everything else. */
const options = (match, all, max) => [...new Set([...(match.items || []), ...(all || [])])].slice(0, max);
const unclear = (match, notFound, ambiguous) => match.status === "ambiguous" ? ambiguous : notFound;

/** The model's arguments, cleaned; names are resolved later by bindPlannerProposal. */
export function plannerProposal(a = {}) {
  return {
    kind: "planner_task", action: "create",
    project_query: clip(a.project, 120), title: clip(a.title, 200),
    bucket_query: clip(a.bucket, 120) || null, assignee_query: clip(a.assignee, 120) || null,
    start_date: rawDate(a.start_date) || null, due_date: rawDate(a.due_date) || null,
    notes: String(a.notes ?? "").trim().slice(0, 2000) || null,
    checklist: (Array.isArray(a.checklist) ? a.checklist : []).map(x => clip(x, 200)).filter(Boolean).slice(0, 20)
  };
}

/**
 * Resolves project, bucket and assignee with the member's own client (only what RLS lets them read).
 * @param {any} sb @param {any} p
 * @returns {Promise<{status:string,proposal?:any,candidates?:string[],project?:string,fields?:string[],guidance?:string}>}
 */
export async function bindPlannerProposal(sb, p) {
  if (!sb) return { status: "unavailable" };
  if (!p?.title) return { status: "title_required" };
  if (!p.project_query) return { status: "project_required" };
  const bad = ["start_date", "due_date"].filter(k => p[k] && !isoDay(p[k]));
  if (bad.length) return { status: "invalid_date", fields: bad, guidance: "Use YYYY-MM-DD and propose again." };
  const start = isoDay(p.start_date), due = isoDay(p.due_date);
  if (start && due && due < start) return { status: "due_before_start" };

  const projects = await sb.from("office_projects").select("id,number,name").eq("status", "aktiv").limit(300);
  if (projects.error) return { status: "projects_unavailable" };
  const project = pickByName(p.project_query, projects.data || [], x => [x.name, x.number, projectLabel(x)]);
  if (project.status !== "ok") return {
    status: unclear(project, "project_not_found", "project_ambiguous"),
    candidates: options(project, projects.data, 12).map(projectLabel),
    guidance: "Ask the member which project they mean; do not guess."
  };
  const P = project.item;

  let bucket = null;
  if (p.bucket_query) {
    const buckets = await sb.from("minds_work_buckets").select("id,name").eq("project_id", P.id).eq("archived", false)
      .order("sort_order", { ascending: true }).limit(100);
    if (buckets.error) return { status: "buckets_unavailable" };
    const b = pickByName(p.bucket_query, buckets.data || [], x => [x.name]);
    if (b.status !== "ok") return {
      status: unclear(b, "bucket_not_found", "bucket_ambiguous"), project: projectLabel(P),
      candidates: options(b, buckets.data, 20).map(x => x.name),
      guidance: "Ask which bucket, or propose the task without a bucket."
    };
    bucket = b.item;
  }

  let assignee = null;
  if (p.assignee_query) {
    const team = await sb.from("office_project_members").select("user_id").eq("project_id", P.id).limit(100);
    if (team.error) return { status: "team_unavailable" };
    const ids = (team.data || []).map(x => x.user_id).filter(Boolean);
    const people = ids.length
      ? await sb.from("office_members").select("user_id,display_name").in("user_id", ids).eq("is_active", true)
      : { data: [], error: null };
    if (people.error) return { status: "team_unavailable" };
    const a = pickByName(p.assignee_query, people.data || [], x => [x.display_name, String(x.display_name || "").split(/\s+/u)[0]]);
    if (a.status !== "ok") return {
      status: unclear(a, "assignee_not_in_team", "assignee_ambiguous"), project: projectLabel(P),
      candidates: options(a, people.data, 20).map(x => x.display_name),
      guidance: "Only members of the project team can be responsible. Ask, or propose the task without an assignee."
    };
    assignee = a.item;
  }

  return { status: "ok", proposal: {
    kind: "planner_task", action: "create",
    project_id: P.id, project: projectLabel(P), title: p.title,
    bucket_id: bucket?.id || null, bucket: bucket?.name || null,
    assignee_id: assignee?.user_id || null, assignee: assignee?.display_name || null,
    start_date: start, due_date: due, notes: p.notes || null, checklist: p.checklist || []
  } };
}
