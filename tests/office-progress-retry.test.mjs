// Office (01.12.2026): a Thread turn thought for two and a half minutes without any sign of life, and an earlier
// one ended because the provider broke the stream off. Now the stream stays open (comment lines), names what she
// is doing (progress) and runs a broken round once more when none of its text reached the person yet.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {readModelRound,finalRoundResponse} from '../supabase/functions/_shared/final-round.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const window={};
runInNewContext(read('apps/isabella/final-round.js'),{window,TextDecoder});
const client=window.ISABELLA_FINAL_ROUND;
const upstream=events=>new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('a silent round keeps the connection open with comment lines; progress reaches the app',async()=>{
  const canonical={reply:'Fertig.',outcome:{outcome:'answered'}};
  const response=finalRoundResponse({headers:{},heartbeatMs:30,save:async()=>{},
    execute:async(emit,progress)=>{progress('work');await sleep(140);progress('deep');await sleep(10);emit('Fer');emit('tig.');return Response.json(canonical)}});
  const raw=await response.text();
  assert.match(raw,/^: ping$/m,'comment line during the silence');
  assert.ok(raw.indexOf('event: progress\ndata: {"phase":"work"}')<raw.indexOf(': ping'),'progress first, then the keep-alive');
  assert.match(raw,/event: final\ndata: /);

  const phases=[],deltas=[];
  const again=finalRoundResponse({headers:{},heartbeatMs:30,save:async()=>{},
    execute:async(emit,progress)=>{progress('research');await sleep(100);emit('Fertig.');return Response.json(canonical)}});
  const result=await client.ask({send:async()=>again,recover:async()=>null,onDelta:d=>deltas.push(d),onProgress:p=>phases.push(p)});
  assert.deepEqual(JSON.parse(JSON.stringify(result)),canonical);
  assert.deepEqual(phases,['research']);assert.deepEqual(deltas,['Fertig.']);
});

test('the keep-alive stops with the turn and after the app went away',async()=>{
  const response=finalRoundResponse({headers:{},heartbeatMs:20,save:async()=>{},execute:async()=>{await sleep(60);return Response.json({reply:'ok'})}});
  const reader=response.body.getReader();
  await reader.read();await reader.cancel();
  await sleep(120); // no write after cancel may throw or keep the process busy (the test would hang)
});

test('a provider error in the stream carries its code and whether text already went out',async()=>{
  await assert.rejects(readModelRound(upstream([{type:'response.created'},{type:'error',code:'server_error',message:'x'}]),()=>{}),
    e=>e.message==='model_stream_failed'&&e.stream_code==='server_error'&&e.emitted===false);
  const deltas=[];
  await assert.rejects(readModelRound(upstream([{type:'response.output_text.delta',output_index:0,delta:'Hal'},{type:'error',code:'rate limit!'}]),d=>deltas.push(d),true),
    e=>e.message==='model_stream_failed'&&e.stream_code==='ratelimit'&&e.emitted===true);
  assert.deepEqual(deltas,['Hal']);
  await assert.rejects(readModelRound(upstream([{type:'response.created'}]),()=>{}),
    e=>e.message==='model_stream_interrupted'&&e.emitted===false);
  // A broken connection keeps its own message and says that nothing went out yet.
  const broken=new Response(new ReadableStream({start(c){c.error(new TypeError('connection reset'))}}),{headers:{'content-type':'text/event-stream'}});
  await assert.rejects(readModelRound(broken,()=>{}),e=>e.message==='connection reset'&&e.emitted===false);
});

test('the turn runs a broken round once more, only before any of its text went out',()=>{
  const server=read('supabase/functions/isabella-chat/index.ts');
  assert.match(server,/const PROVIDER_RETRY_STATUS=new Set\(\[500,502,503,504\]\);/);
  assert.match(server,/execute:\(emit:\(text:string\)=>void,progress:\(phase:string\)=>void\)=>executeTurn\(req,body,emit,progress\)/);
  assert.match(server,/async function executeTurn\(req:Request,body:any,emit\?: \(text:string\)=>void,progress\?: \(phase:string\)=>void\)\{/);
  const turn=server.slice(server.indexOf('async function executeTurn('));
  const call=turn.slice(turn.indexOf('const modelRequest={'),turn.indexOf('phaseRoundsMs.push(',turn.indexOf('const modelRequest={')));
  assert.match(call,/let response=await fetch\("https:\/\/api\.openai\.com\/v1\/responses",modelRequest\);/);
  assert.match(call,/if\(!providerRetried&&PROVIDER_RETRY_STATUS\.has\(response\.status\)\)\{\n      providerRetried=true;/);
  assert.match(call,/if\(!emit\|\|providerRetried\|\|streamError\?\.emitted!==false\)throw streamError;/);
  assert.equal(call.match(/fetch\("https:\/\/api\.openai\.com\/v1\/responses",modelRequest\)/g).length,3,'first try, 5xx retry, stream retry');
  assert.equal(call.match(/progress\?\.\("retry"\)/g).length,2);
  assert.match(turn,/model=deeperModel\.model;reasoningEffort="high";\n      progress\?\.\("deep"\);/);
  assert.match(turn,/progress\?\.\(progressPhase\(calls\.map\(\(x:any\)=>String\(x\.name\|\|""\)\)\)\);\n    const outputs:any\[\]=\[\];/);
  assert.match(turn,/provider_retries:providerRetries,/);
  assert.match(turn,/e\.message\+\(\(e as any\)\.stream_code\?":"\+\(e as any\)\.stream_code:""\)/);
});

test('the app names the phases in its own words; the Office flag exists before the sign-in message',()=>{
  const ai=read('apps/isabella/ai.js');
  assert.ok(ai.indexOf("const officeChat=window.APP_PROFILE==='office';")<ai.indexOf("if(!session)throw new Error(officeChat?"));
  // 08.12.2026: each phase with what it is now and, for the list of finished steps, what it was; the Office with emojis.
  for(const text of ["work:['📂 {Wer} liest in den Projektunterlagen …','Projektunterlagen gelesen']",
    "deep:['🧠 {Wer} denkt gründlicher nach. Das kann ein bis zwei Minuten dauern …','Gründlich nachgedacht']",
    "research:['🔎 {Wer} recherchiert …','Recherchiert']","retry:['🔁 {Wer} versucht es noch einmal …','Noch einmal versucht']",
    "reading:['📚 {Wer} sammelt den Zusammenhang …','Zusammenhang gesammelt']","thinking:['💭 {Wer} denkt nach …','Nachgedacht']",
    "search_calendar:['📅 {Wer} schaut in den Kalender …','Kalender angesehen']","office_anleitung:['📖 {Wer} liest in der Anleitung des Office …','Anleitung gelesen']",
    // Window (08.12.2026, Gari: «igual que en el Office»): también con emoji.
    "deep:['🧠 Isabella está pensando más a fondo; puede tardar uno o dos minutos…','Pensado a fondo']","thinking:['💭 Isabella está pensando…','Pensado']",
    "reading:['📚 Isabella está reuniendo el contexto…','Contexto reunido']","search_calendar:['📅 Isabella está mirando el calendario…','Calendario revisado']"])
    assert.ok(ai.includes(text),text);
  assert.match(ai,/onReset:options\.onTextReset,onProgress\}\);/);
  // An unknown phase or tool shows nothing (no prototype keys, no model text); «tool:» names a tool.
  assert.match(ai,/const name=String\(phase\|\|''\),map=name\.startsWith\('tool:'\)\?toolText:progressText,key=name\.startsWith\('tool:'\)\?name\.slice\(5\):name;/);
  assert.match(ai,/Object\.prototype\.hasOwnProperty\.call\(map,key\)/);
  assert.match(ai,/options\.onProgress\?\.\(\{type:'status',phase:name,label:officeChat\?officeText\(text\):text,done:officeChat\?officeText\(done\):done\}\);/);
});

test('the server says at once that it has the message, then each model round and each tool by name',()=>{
  const server=read('supabase/functions/isabella-chat/index.ts');
  const turn=server.slice(server.indexOf('async function executeTurn('));
  assert.match(turn,/if \(!message && !attachments\.length\) return json\(\{ error: "message_required" \}, 400\);\n(?:  \/\/[^\n]*\n)+  progress\?\.\("reading"\);/);
  assert.match(turn,/progress\?\.\("thinking"\);\n    const modelRoundStartedAt=performance\.now\(\);/);
  assert.match(turn,/usedTools\.push\(String\(call\.name\|\|""\)\);\n(?:      \/\/[^\n]*\n)+      progress\?\.\("tool:"\+String\(call\.name\|\|""\)\.replace\(\/\[\^a-z0-9_\]\/gi,""\)\.slice\(0,34\)\);/);
});
