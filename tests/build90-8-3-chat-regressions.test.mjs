import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {Script} from 'node:vm';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFileSync(resolve(root,path),'utf8');
const app=read('apps/isabella/app.js');
const sync=read('apps/isabella/sync.js');
const ai=read('apps/isabella/ai.js');
const server=read('supabase/functions/isabella-chat/index.ts');

test('90.8.3: user request binding exists before the first save/sync',()=>{
  assert.match(app,/const durableRequestId=globalThis\.crypto\?\.randomUUID\?\.\(\)\|\|null;/);
  assert.match(app,/const userTurn=say\('user',text\|\|'Te envío esta imagen\.',\{id:durableRequestId\|\|undefined,attachments:copy,replyTo,/);
  assert.doesNotThrow(()=>new Script(app));
});

test('90.8.3: remote stale echo never removes locally established durable link',()=>{
  const fn=sync.slice(sync.indexOf('function mergeConversationMessages('),sync.indexOf('async function pullConversation('));
  const merge=new Function(fn+'\nreturn mergeConversationMessages;')();
  const remote=[{id:'a',role:'user',text:'mensaje',at:'2026-10-11T08:00:00Z',metadata:{source:'remote'}}];
  const local=[{id:'a',role:'user',text:'mensaje',at:'2026-10-11T08:00:00Z',metadata:{durable_request_id:'request-1'}}];
  const result=merge(remote,local);
  assert.equal(result.length,1);
  assert.equal(result[0].metadata.durable_request_id,'request-1');
  assert.equal(result[0].metadata.source,'remote');
  assert.doesNotThrow(()=>new Script(sync));
});

test('90.8.3: the agenda is canonical data; no phrase decides how a turn travels',()=>{
  // 11.11.2026: the app no longer classifies a message by its words; every turn has the tools.
  assert.ok(!ai.includes('function readOnlyDailyAgendaIntent('));
  assert.match(server,/tomorrow_tasks:tomorrowTasks\.slice\(0,80\)/);
  assert.match(server,/tomorrow_events:tomorrowEvents\.slice\(0,50\)/);
  assert.ok(!server.includes('readOnlyDailyAgendaIntent'),'retired with the durable path on 29.12.2026');
  assert.match(server,/usa exclusivamente tomorrow_date, tomorrow_tasks y tomorrow_events/);
  // Read-only agenda *data* remains canonical, but conversational transport
  // must no longer infer text-only execution from a phrase.
  assert.match(ai,/sb\.functions\.invoke\('isabella-chat'/);
  assert.doesNotMatch(ai.slice(ai.indexOf('async function ask(message,state,options={})'),
    ai.indexOf('async function brief(state)')),/askDurableChat\(/);
  assert.doesNotThrow(()=>new Script(ai));
});

test('90.8.3: menu reports current release and PWA pins all changed assets',()=>{
  const html=read('apps/isabella/index.html');
  const sw=read('apps/isabella/sw.js');
  const shell=read('apps/isabella/shell.js');
  assert.match(shell,/id="currentBuildInfo"/);
  for(const asset of ['app.js?v=155','ai.js?v=67','shell.js?v=113','sync.js?v=pwa41']){
    assert.ok(html.includes(asset));assert.ok(sw.includes(asset));
  }
  assert.ok(sw.includes('isabella-shell-v215'));
});