// Paso 1 (Gari, 28.11.2026): «también debería de poder hacer cambios si le digo que quiero que cambie algo de la
// estructura de los mensajes que me enviará a las 07:45 y cosas así» (the 07:45 was only an example). What a member
// confirmed about how the assistant works lives on the server, with history and undo, and every part follows it: the
// chat (Office: the server's list wins), the morning message, Live and routines. Wishes that need new code go to a
// list the member and the administration see. Checked on the source and in small sandboxes, without network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {cleanRules,rulesFromValue,loadBehaviorRules,rulesInstruction,RULES_MAX,RULE_MAX} from '../supabase/functions/_shared/arbeitsweise.mjs';
import {wishProposal,OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES} from '../supabase/functions/_shared/office-tools.mjs';
import {buildVoiceSessionContext} from '../supabase/functions/_shared/live-context.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const chat=read('supabase/functions/isabella-chat/index.ts'),presence=read('supabase/functions/_shared/isabella-presence.mjs');
const live=read('supabase/functions/_shared/live-context.mjs'),liveSession=read('supabase/functions/isabella-live-session/index.ts');
const personal=read('apps/isabella/office-personal.js'),integrity=read('apps/isabella/turn-integrity.js');

test('rules are cleaned like the database does: whitespace, duplicates ignoring case, at most 20 of 300 characters',()=>{
  assert.deepEqual(cleanRules(['  Morgens zuerst   die Termine. ','morgens zuerst die termine.','',7,null,'Kurz antworten.']),
    ['Morgens zuerst die Termine.','Kurz antworten.']);
  assert.equal(cleanRules(Array.from({length:30},(_,i)=>'Regel '+i)).length,RULES_MAX);
  assert.equal(cleanRules(['x'.repeat(400)])[0].length,RULE_MAX);
  assert.deepEqual(cleanRules('nicht eine Liste'),[]);
  assert.equal(rulesFromValue({curiosityEnabled:false}),null,'never stored on the server: the app\'s list still counts');
  assert.deepEqual(rulesFromValue({behaviorRules:[]}),[],'stored and empty: no rules');
  assert.equal(rulesInstruction([]),'');
  const block=rulesInstruction(['Morgens zuerst die Termine.','Fristen mit Wochentag.']);
  assert.match(block,/^FORMA DE TRABAJAR que la persona te confirmó\. Son sus preferencias/);
  assert.match(block,/salvo que choquen con las reglas de privacidad, confirmación, silencio o seguridad de arriba\./);
  assert.match(block,/\n- Morgens zuerst die Termine\.\n- Fristen mit Wochentag\.$/);
});

test('the server\'s rules are read with the member\'s own client; nothing stored or an error means «not on the server»',async()=>{
  const client=(row,error=null)=>{const asked=[];return {asked,from(t){const q={select(){return q},eq(k,v){asked.push([t,k,v]);return q},maybeSingle:async()=>({data:row,error})};return q}}};
  const sb=client({value:{behaviorRules:['  Kurz antworten. ','kurz antworten.']}});
  assert.deepEqual(await loadBehaviorRules(sb,'u1'),['Kurz antworten.']);
  assert.deepEqual(sb.asked,[['isabella_preferences','user_id','u1'],['isabella_preferences','preference_key','assistant']]);
  assert.equal(await loadBehaviorRules(client(null),'u1'),null);
  assert.equal(await loadBehaviorRules(client({value:{curiosityEnabled:true}}),'u1'),null);
  assert.equal(await loadBehaviorRules(client(null,{message:'denied'}),'u1'),null);
  assert.equal(await loadBehaviorRules(null,'u1'),null);
});

test('chat: in the Office the server\'s list wins, for every device and for routines; Window keeps the app\'s list',()=>{
  assert.match(chat,/import \{loadBehaviorRules\} from "\.\.\/_shared\/arbeitsweise\.mjs";/);
  assert.match(chat,/if\(assistantProfile\.multi_user&&assistantUserId\)\{\n\s+const serverRules=await loadBehaviorRules\(supabaseClient\(req\),assistantUserId\);\n\s+if\(serverRules\)context\.preferences=\{\.\.\.\(context\.preferences&&typeof context\.preferences==="object"&&!Array\.isArray\(context\.preferences\)\?context\.preferences:\{\}\),assistant_behavior_rules:serverRules\};/);
  assert.ok(chat.indexOf('const serverRules=await loadBehaviorRules')<chat.indexOf('const background = !!body?.background;'),'before background runs branch off');
  assert.match(chat,/preferences:context\.preferences\|\|\{\},/,'the model reads the merged preferences');
});

test('wishes that need code: an Office tool, always a card, in German; asking again when the wish is missing',()=>{
  const tool=OFFICE_TOOLS.find(t=>t.name==='note_wish');
  assert.ok(tool&&OFFICE_TOOL_NAMES.has('note_wish'));
  assert.deepEqual(tool.parameters.required,['wunsch']);
  assert.match(chat,/read_project_changes:"allow",note_wish:"confirm"/);
  assert.match(chat,/if \(name === "note_wish"\) return wishProposal\(a\);/);
  assert.match(chat,/if\(rawProposal&&!rawProposal\.kind&&typeof rawProposal\.status==="string"\)\{\n\s+outputs\.push\(\{type:"function_call_output",call_id:call\.call_id,output:JSON\.stringify\(rawProposal\)\}\);continue;/);
  assert.deepEqual(wishProposal({wunsch:'  Der Planner soll   Feiertage zeigen. ',warum:'Fristen'}),
    {kind:'wunsch',action:'create',wunsch:'Der Planner soll Feiertage zeigen.',warum:'Fristen'});
  assert.equal(wishProposal({wunsch:'ja'}).status,'wish_required');
  assert.equal(wishProposal({wunsch:'x'.repeat(2000)}).wunsch.length,1000);
  assert.match(OFFICE_TOOL_RULES,/OFFICE · FORMA DE TRABAJAR: lo que la persona te confirma sobre cómo trabajar/);
  assert.match(OFFICE_TOOL_RULES,/«Mein Assistent → Arbeitsweise»\. Tú no cambias código, permisos, las reglas de la oficina ni lo de otras personas\./);
  assert.match(OFFICE_TOOL_RULES,/OFFICE · DESEOS: .*note_wish.*Nunca para contraseñas ni datos personales\./);
});

test('morning message and Live follow the same rules',()=>{
  assert.match(presence,/import \{rulesFromValue,rulesInstruction\} from '\.\/arbeitsweise\.mjs';/);
  assert.match(presence,/rules:rulesFromValue\(value\)\|\|\[\],/);
  assert.match(presence,/const workRules=rulesInstruction\(ctx\.rules\);\n\s+const \{value,payload\}=await callModel\(\{instructions:profileInstructions\(presenceRules\+\(relationship\?'\\n\\n'\+relationship:''\),assistantProfile,owner,ctx\.assistant\)\+\(workRules\?'\\n\\n'\+workRules:''\),/,'after the name adaptation');
  assert.match(live,/sb\.from\('isabella_preferences'\)\.select\('value'\)\.eq\('user_id',owner\)\.eq\('preference_key','assistant'\)\.maybeSingle\(\)/);
  assert.match(live,/rules:assistantPref\?\.error\?\[\]:\(rulesFromValue\(assistantPref\?\.data\?\.value\)\|\|\[\]\)/);
  assert.match(liveSession,/\{profile:ASSISTANT_PROFILE\.id,owner:ownerName,assistant,rules:context\.rules\}/);
  const withRules=buildVoiceSessionContext({hoy:'2026-11-30'},[],'',{profile:'office',owner:'Edgar',assistant:{name:'Samantha'},rules:['Sprich mich mit Gari an.']});
  assert.match(withRules.instructions,/FORMA DE TRABAJAR que la persona te confirmó\.[\s\S]*\n- Sprich mich mit Gari an\.$/,'last, and the member\'s words stay as written (no Gari → Edgar)');
  assert.doesNotMatch(buildVoiceSessionContext({hoy:'2026-11-30'},[],'',{profile:'office',owner:'Edgar'}).instructions,/FORMA DE TRABAJAR/);
});

const plain=v=>JSON.parse(JSON.stringify(v)); // values made inside the sandbox have the sandbox's prototypes
function sandbox({stored,local=[],role='member'}){
  const calls=[],shown=[];
  const value=stored;
  const sb={
    auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}},error:null}),onAuthStateChange(){}},
    rpc:async(name,args)=>{calls.push([name,args]);
      if(name==='office_assistent_regeln_rueckgaengig')return {data:{status:'ok',regeln:['A']},error:null};
      return {data:{status:'ok',regeln:args.p_regeln},error:null}},
    from(table){
      const q={select(){return q},eq(){return q},order(){return q},limit(){return q},in(){return q},
        insert(row){calls.push(['insert',table,row]);return q},single:async()=>({data:{id:'w1'},error:null}),
        maybeSingle:async()=>table==='office_members'?{data:{is_active:true,must_change_password:false,role},error:null}
          :table==='isabella_preferences'?{data:value===undefined?null:{value},error:null}:{data:null,error:null},
        then(r){r({data:[],error:null})}};
      return q;
    }
  };
  const window={APP_PROFILE:'office',MINDS_SUPABASE:sb,dispatchEvent(){},CustomEvent:class{},
    ISABELLA_APP:{getState:()=>({assistantPreferences:{behaviorRules:local}}),setAssistantRules:r=>shown.push(r)}};
  const document={querySelectorAll:()=>[],getElementById:()=>null};
  vm.runInNewContext(personal,{window,document,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},CustomEvent:class{},console});
  return {api:window.TBA_OFFICE_PERSONAL,calls,shown};
}

test('panel: a confirmed change applies to the server\'s list; local rules move over once; undo; wishes',async()=>{
  const a=sandbox({stored:{behaviorRules:['A','B'],curiosityEnabled:false}});
  await new Promise(r=>setTimeout(r,0));
  a.calls.length=0;
  const r=await a.api.applyRuleProposal({add_rules:['C','  a '],remove_rules:['b']});
  assert.deepEqual(plain(r.regeln),['A','C']);
  assert.deepEqual(plain(a.calls),[['office_assistent_regeln_setzen',{p_regeln:['A','C'],p_quelle:'ki',p_basis:['A','B']}]],'based on what the server had');
  assert.deepEqual(plain(a.shown.at(-1)),['A','C'],'the page shows the server\'s answer');
  assert.equal((await a.api.undoRules()).status,'ok');
  assert.deepEqual(plain(a.shown.at(-1)),['A']);
  await a.api.noteWish({wunsch:' Feiertage im Planner ',warum:''});
  assert.deepEqual(plain(a.calls.at(-1)),['insert','office_assistent_wuensche',{user_id:'u1',wunsch:'Feiertage im Planner',warum:null,quelle:'ki'}]);
  await assert.rejects(a.api.noteWish({wunsch:'x'}),/Der Wunsch fehlt/);

  const b=sandbox({stored:{curiosityEnabled:true},local:['Alte Regel aus dem Browser']});
  await new Promise(r=>setTimeout(r,0));
  assert.deepEqual(plain(b.calls[0]),['office_assistent_regeln_setzen',{p_regeln:['Alte Regel aus dem Browser'],p_quelle:'uebernahme',p_basis:null}],'the browser\'s rules move to the server once');
  const c=sandbox({stored:{behaviorRules:['Schon auf dem Server']},local:['Alte Regel']});
  await new Promise(r=>setTimeout(r,0));
  assert.ok(!c.calls.some(x=>x[1]?.p_quelle==='uebernahme'),'never overwrites what the server has');
  assert.deepEqual(plain(c.shown.at(-1)),['Schon auf dem Server']);
});

test('panel texts and the app lines speak «du», and every way in goes through the server',()=>{
  assert.match(personal,/t\('h3','Arbeitsweise'\)/);
  assert.match(personal,/So arbeitet \{wer\} für dich: im Chat, in der Morgennachricht, in Live und in den Routinen, auf allen Geräten\./);
  assert.match(personal,/sb\.rpc\('office_assistent_regeln_setzen',/);
  assert.match(personal,/sb\.rpc\('office_assistent_regeln_rueckgaengig'\)/);
  assert.match(personal,/'Letzte Änderung rückgängig'/);
  assert.match(personal,/t\('h3','Wünsche an das Office'\)/);
  assert.match(personal,/if\(me\?\.data\?\.role==='admin'&&team\.length\)/,'only administrators see and answer the team\'s wishes');
  assert.doesNotMatch(personal,/\b(Sie|Ihre|Ihnen)\b/);
  assert.match(integrity,/if\(p\.kind==='assistant_preferences'\)return 'Vorschlag: Arbeitsweise ändern · Bestätigung ausstehend\.';/);
  assert.match(integrity,/if\(p\.kind==='wunsch'\)return 'Vorschlag: Wunsch «'/);
  assert.match(integrity,/if\(p\.kind==='desktop_file'\)return 'Vorschlag: «'/);
});
