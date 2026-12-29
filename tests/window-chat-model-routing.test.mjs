import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chatTurnModel,documentModel,deepModel,officeTerra,FAST_MODEL,DEEP_MODEL,OFFICE_DEEP_MODEL} from '../supabase/functions/_shared/chat-model-routing.mjs';
import CREDIT from '../supabase/functions/_shared/credit-model.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const turn=x=>chatTurnModel({env:{},...x});

test('everyday chat stays on Luna; complex turns go to Terra',()=>{
  assert.equal(FAST_MODEL,'gpt-5.6-luna');
  assert.equal(DEEP_MODEL,'gpt-5.6-terra');
  assert.equal(turn({complexity:'light',depth:'standard'}).model,FAST_MODEL);
  assert.equal(turn({complexity:'standard',depth:'standard'}).model,FAST_MODEL);
  assert.deepEqual(turn({complexity:'deep',depth:'deep'}),{model:DEEP_MODEL,tier:'deep',reason:'complex_turn'});
  assert.equal(turn({complexity:'standard',depth:'deep'}).model,DEEP_MODEL,'a deep budget alone is enough');
});

test('Work Threads combine both: quick questions on Luna, normal and complex work on Terra',()=>{
  assert.deepEqual(turn({workThread:true,complexity:'light',depth:'standard'}),{model:FAST_MODEL,tier:'fast',reason:'work_thread_quick'});
  assert.deepEqual(turn({workThread:true,complexity:'standard',depth:'standard'}),{model:DEEP_MODEL,tier:'deep',reason:'work_thread'});
  assert.equal(turn({workThread:true,complexity:'deep',depth:'deep'}).model,DEEP_MODEL);
});

test('background turns never switch to Terra on their own',()=>{
  assert.equal(turn({background:true,complexity:'deep',depth:'deep'}).model,FAST_MODEL);
  assert.equal(turn({background:true,workThread:true,complexity:'standard'}).model,FAST_MODEL);
});

test('secrets: OPENAI_MODEL still sets the everyday model, OPENAI_DEEP_MODEL switches Terra off or on',()=>{
  assert.equal(turn({env:{OPENAI_MODEL:' gpt-5.6-luna-2026-07 '},complexity:'light'}).model,'gpt-5.6-luna-2026-07');
  const off={OPENAI_DEEP_MODEL:'gpt-5.6-luna'};
  assert.equal(turn({env:off,complexity:'deep'}).model,'gpt-5.6-luna');
  assert.equal(documentModel(off),'gpt-5.6-luna');
  assert.equal(documentModel({}),DEEP_MODEL);
});

test('Isabella chat decides once per turn and reads documents with the document model',()=>{
  const chat=read('supabase/functions/isabella-chat/index.ts');
  // Office (01.12.2026): deepModel too, for drafts the member sends herself (entwurf_zeigen).
  assert.match(chat,/import \{chatTurnModel,documentModel,deepModel,officeTerra\} from "\.\.\/_shared\/chat-model-routing\.mjs";/);
  assert.match(chat,/const turnModel=chatTurnModel\(\{complexity:route\.complexity,depth:budget\.depth,workThread:!!currentWorkThread,background,env:modelEnv\(\),profile:assistantProfile\.id,greeting:greetingTurn\}\);/);
  // The decision comes after the last budget change, before the turn starts.
  assert.ok(chat.indexOf('const turnModel=')>chat.indexOf('maxOutput:Math.max(budget.maxOutput,responseContinuation?6200:4400)'));
  assert.equal((chat.match(/const model=turnModel\.model;/g)||[]).length,2,'durable start and direct stream');
  // The main loop can move to the deeper model when she asks for it (think_deeper, 11.11.2026).
  assert.match(chat,/let model=turnModel\.model;/);
  assert.match(chat,/deeperModel=chatTurnModel\(\{complexity:"deep",depth:"deep",workThread:!!currentWorkThread,background:false,env:modelEnv\(\)\}\);/);
  assert.match(chat,/exposure_scope:exposureScope,model:turnModel\.model,/);
  for(const fn of ['compareProjectSource','analyzeProjectSource','readWorkFile']){
    const body=chat.slice(chat.indexOf(`async function ${fn}(`));
    const first=body.match(/const model=([^;]+);/)[1];
    assert.equal(first,'documentModel(modelEnv())',fn);
  }
  // No chat turn falls back to a hard-coded Luna; utility work keeps its own setting.
  assert.doesNotMatch(chat,/const model=Deno\.env\.get\("OPENAI_MODEL"\)\|\|"gpt-5\.6-luna";/);
  assert.equal((chat.match(/Deno\.env\.get\("OPENAI_UTILITY_MODEL"\)\|\|Deno\.env\.get\("OPENAI_MODEL"\)\|\|"gpt-5\.6-luna"/g)||[]).length,4);
  assert.match(chat,/\(footprint as any\)\.model_route=\{model:turnModel\.model,tier:turnModel\.tier,reason:turnModel\.reason\}/);
});

test('Uso IA prices Terra, so the estimate stays right',()=>{
  const usd=CREDIT.costOf({model:'gpt-5.6-terra',input_tokens:100000,output_tokens:10000});
  assert.equal(Math.round(usd*1000)/1000,0.32,'0.20 $ input + 0.12 $ output');
});

// Office (07.12.2026, Gari: «súbelos de OpenAI Terra medio a alto»): every real Office turn on Terra, high reasoning.
test('Office: every turn except a greeting and background work on Terra; OFFICE_CHAT_TERRA=off restores the routing',()=>{
  assert.deepEqual(turn({profile:'office',complexity:'standard',depth:'standard'}),{model:OFFICE_DEEP_MODEL,tier:'deep',reason:'office_turn'});
  assert.equal(turn({profile:'office',complexity:'light',depth:'standard',greeting:true}).model,FAST_MODEL,'a bare greeting stays quick');
  assert.equal(turn({profile:'office',background:true,complexity:'standard'}).model,FAST_MODEL,'background never on its own');
  assert.equal(turn({profile:'window',complexity:'standard',depth:'standard'}).model,FAST_MODEL,'Window unchanged');
  const aus={OFFICE_CHAT_TERRA:' OFF '};
  assert.equal(officeTerra(aus),false);
  assert.equal(turn({profile:'office',complexity:'standard',depth:'standard',env:aus}).model,FAST_MODEL);
  assert.equal(turn({profile:'office',complexity:'standard',env:{OPENAI_DEEP_MODEL:'gpt-5.6-luna'}}).model,'gpt-5.6-luna','the Terra secret still rules');
  const chat=read('supabase/functions/isabella-chat/index.ts');
  assert.match(chat,/const modelEnv=\(\)=>\(\{OPENAI_MODEL:Deno\.env\.get\("OPENAI_MODEL"\),OPENAI_DEEP_MODEL:Deno\.env\.get\("OPENAI_DEEP_MODEL"\),OFFICE_CHAT_TERRA:Deno\.env\.get\("OFFICE_CHAT_TERRA"\),ASSISTANT_PROFILE:Deno\.env\.get\("ASSISTANT_PROFILE"\)\}\);/);
});

// Gari, 29.12.2026: the Office's assistant on GPT-6.1 Terra, half the price of the model before. Window keeps its own.
test('Office on the newer Terra everywhere she thinks: turns, a deeper look, drafts and documents; Window as before',()=>{
  assert.equal(OFFICE_DEEP_MODEL,'gpt-6.1-terra');
  const office={ASSISTANT_PROFILE:'office'},window={ASSISTANT_PROFILE:'window'};
  assert.equal(turn({profile:'office',complexity:'standard',env:office}).model,OFFICE_DEEP_MODEL);
  assert.equal(turn({complexity:'deep',depth:'deep',env:office}).model,OFFICE_DEEP_MODEL,'think_deeper names no profile: the environment does');
  assert.equal(documentModel(office),OFFICE_DEEP_MODEL);assert.equal(deepModel(office),OFFICE_DEEP_MODEL);
  for(const env of [window,{}]){assert.equal(documentModel(env),DEEP_MODEL);assert.equal(turn({complexity:'deep',depth:'deep',env}).model,DEEP_MODEL)}
  assert.equal(turn({profile:'office',complexity:'standard',env:{...office,OPENAI_DEEP_MODEL:'gpt-5.6-terra'}}).model,'gpt-5.6-terra','back without a deploy');
  assert.ok(CREDIT.costOf({model:OFFICE_DEEP_MODEL,input_tokens:1e5,output_tokens:1e4})<CREDIT.costOf({model:DEEP_MODEL,input_tokens:1e5,output_tokens:1e4})*.55,'priced, and about half');
});
