// Window · which OpenAI model answers a turn.
// Luna answers everyday turns: fast and cheap. Terra answers where a wrong or missed
// detail costs more: complex turns, normal and complex turns inside a Work Thread,
// and reading or comparing project documents. Background turns stay on Luna so that
// routines never raise the bill on their own.
// Secrets: OPENAI_MODEL overrides Luna (as before), OPENAI_DEEP_MODEL overrides Terra (Window and Office).
// Setting OPENAI_DEEP_MODEL=gpt-5.6-luna switches Terra off without a deploy.
export const FAST_MODEL="gpt-5.6-luna";
export const DEEP_MODEL="gpt-5.6-terra";
// Office (29.12.2026, Gari): its assistant works on the newer Terra, at half the price. Window keeps its own.
export const OFFICE_DEEP_MODEL="gpt-6.1-terra";

const clean=value=>String(value||"").trim();
export function fastModel(env){return clean(env&&env.OPENAI_MODEL)||FAST_MODEL}
export function deepModel(env,profile){return clean(env&&env.OPENAI_DEEP_MODEL)||((clean(profile)||clean(env&&env.ASSISTANT_PROFILE))==="office"?OFFICE_DEEP_MODEL:DEEP_MODEL)}

// Office (07.12.2026, Gari: «súbelos de OpenAI Terra medio a alto»): in the office profile every turn except a bare
// greeting and background work runs on Terra, with high reasoning (isabella-chat). OFFICE_CHAT_TERRA=off restores the
// everyday routing without a deploy.
export function officeTerra(env){return clean(env&&env.OFFICE_CHAT_TERRA).toLowerCase()!=="off"}

// complexity comes from the router (light | standard | deep); depth from the turn budget.
export function chatTurnModel({complexity,depth,workThread,background,env,profile,greeting}={}){
  if(background)return {model:fastModel(env),tier:"fast",reason:"background"};
  const deep=deepModel(env,profile);
  if(profile==="office"&&!greeting&&officeTerra(env))return {model:deep,tier:"deep",reason:"office_turn"};
  if(complexity==="deep"||depth==="deep")return {model:deep,tier:"deep",reason:"complex_turn"};
  if(workThread&&complexity==="standard")return {model:deep,tier:"deep",reason:"work_thread"};
  return {model:fastModel(env),tier:"fast",reason:workThread?"work_thread_quick":"everyday_turn"};
}

// Reading, extracting from and comparing project documents in Work.
export function documentModel(env){return deepModel(env)}
