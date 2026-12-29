import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {Script} from 'node:vm';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFileSync(resolve(root,path),'utf8');
const sql=read('supabase/migrations/20261011083000_durable_chat_and_push_diagnostics.sql');
const server=read('supabase/functions/isabella-chat/index.ts');
const app=read('apps/isabella/app.js');
const ai=read('apps/isabella/ai.js');
const push=read('supabase/functions/isabella-push/index.ts');

// 29.12.2026 (Gari: «sí, hazlo»): the text-only «durable» chat is retired. No client had asked for it since 11.11.2026, and a
// worker looked at its table every minute. The table stays with its rows and its rules; an answer that arrives while the
// app is closed is recovered by its receipt.
test('90.8: the «durable» chat is retired: no code, no schedule, no worker, and its table still belongs to its owner',()=>{
  for(const gone of ['wantsDurable','minds_chat_jobs','chat_runner','durable:true','background:true,store:true'])assert.ok(!server.includes(gone),gone);
  assert.match(server,/body\?\.stream===true\|\|body\?\.durable===true\)return json\(\{fallback:true,reason:"requires_original_tool_or_action_path"\},409\)/,'a request that still asks takes the ordinary path');
  assert.ok(!app.includes('minds_chat_jobs'));assert.ok(!app.includes('syncDurableChatJobs'));assert.ok(!app.includes('result?.durable)'));
  const retired=read('supabase/retired-functions.txt').split('\n').filter(x=>x&&!x.startsWith('#')),config=read('supabase/config.toml');
  assert.deepEqual(retired,['isabella-fast-stream','isabella-chat-runner']);
  for(const name of retired){assert.ok(!existsSync(resolve(root,'supabase/functions/'+name)),name);assert.ok(!config.includes(name),name)}
  const migration=read('supabase/migrations/20261229211000_retire_durable_chat_runner.sql');
  assert.match(migration,/cron\.unschedule\('minds-chat-runner'\)/);assert.doesNotMatch(migration,/drop|delete|truncate/i);
  assert.match(sql,/alter table public\.minds_chat_jobs enable row level security/);
  assert.match(sql,/grant select on public\.minds_chat_jobs to authenticated/);
  assert.doesNotMatch(sql,/grant (?:insert|update|delete|all) on public\.minds_chat_jobs to authenticated/i);
});
test('90.8: retiring a function is a step of its own, and never one that still has code',()=>{
  const w=read('.github/workflows/retire-functions.yml');
  assert.match(w,/on:\n  workflow_dispatch:\n/);assert.ok(w.includes("github.repository == 'gari01234/minds' && github.ref == 'refs/heads/main'"));
  assert.ok(w.includes('PROJECT_REF: lodexwyyynlarkqgkyhy'));assert.ok(w.includes('still has a folder in supabase/functions'));
});
test('90.8: Chat loads answers that arrived while it was closed, not only a streaming callback',()=>{
  assert.ok(app.includes('void reconcileReadOnlyBrowserReceipts()'));
  assert.ok(app.includes("setInterval(()=>{if(!document.hidden)void reconcileReadOnlyBrowserReceipts()},7000)"));
  assert.ok(app.includes("document.visibilityState==='visible'"));
  assert.ok(ai.includes("from('minds_chat_stream_delivery_receipts')"));
  assert.ok(!ai.includes('if(response.status===409)continue'));
  assert.doesNotThrow(()=>new Script(app,{filename:'app.js'}));
  assert.doesNotThrow(()=>new Script(ai,{filename:'ai.js'}));
});
test('90.8: Push diagnostic is explicitly requested, owner-scoped and rate-limited',()=>{
  assert.ok(sql.includes("minds_claim_push_test"));
  assert.ok(sql.includes("interval '90 seconds'"));
  assert.ok(sql.includes('revoke all on function public.minds_claim_push_test(uuid) from public,anon,authenticated'));
  assert.ok(push.includes('if(action==="test")'));
  assert.ok(push.includes('await userClient.auth.getUser()'));
  assert.ok(push.includes('.eq("user_id",user.id).eq("active",true)'));
  assert.ok(push.includes('minds_claim_push_test'));
  assert.ok(push.includes('accepted_by_push_service'));
  assert.ok(push.includes('sendPushNotification('));
  assert.ok(app.includes('Enviar aviso de prueba'));
  assert.ok(app.includes('Renovar registro'));
  assert.ok(app.includes('esta aceptación no garantiza su visualización'));
});
test('90.8: asset update is PWA-cache coherent',()=>{
  const html=read('apps/isabella/index.html'),sw=read('apps/isabella/sw.js');
  assert.ok(html.includes('app.js?v=155'));
  assert.ok(html.includes('ai.js?v=66'));
  assert.ok(sw.includes('isabella-shell-v214'));
  assert.ok(sw.includes('app.js?v=155'));
  assert.ok(sw.includes('ai.js?v=66'));
});
