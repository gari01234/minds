// What the assistant keeps about a person overnight needs that person's own yes in the Office (Gari, 23.12.2026), and
// counts from that moment. Window has one owner, who asked for it: nothing changes there.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {runIsabellaDream} from '../supabase/functions/_shared/isabella-dream.mjs';
import {profilePersonalSince} from '../supabase/functions/_shared/assistant-profile.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const NOW=new Date('2026-12-24T02:00:00Z');

// Rows per table; keeps the filters asked for, so the test sees from when the conversation is read.
function fakeSb(tables){
  const asked=[];
  return {asked,from(table){
    const q={table,filters:[],single:false};asked.push(q);
    const rows=()=>q.filters.reduce((r,[op,col,val])=>op==='eq'?r.filter(x=>x[col]===undefined||x[col]===val):op==='gt'?r.filter(x=>Date.parse(x[col])>Date.parse(val)):r,(tables[table]||[]).slice());
    const chain=new Proxy({},{get:(_,name)=>name==='then'?(ok,bad)=>Promise.resolve({data:q.write?null:q.single?rows()[0]||null:rows(),error:null}).then(ok,bad)
      :(...args)=>{if(['insert','upsert','update','delete'].includes(name))q.write={name,row:args[0]};else if(['maybeSingle','single'].includes(name))q.single=true;else q.filters.push([name,...args]);return chain}});
    return chain;
  }};
}
const member=(id,name)=>({user_id:id,display_name:name,is_active:true});
const office=prefs=>fakeSb({conversations:[{user_id:'u1',app_scope:'isabella',id:'c1'}],office_members:[member('u1','Alex Beispiel')],isabella_preferences:prefs,
  conversation_messages:[{id:'m1',conversation_id:'c1',role:'user',content:'Vor dem Ja gesagt',created_at:'2026-12-20T10:00:00Z'},{id:'m2',conversation_id:'c1',role:'user',content:'Nach dem Ja gesagt',created_at:'2026-12-23T15:00:00Z'}]});

test('without the person\'s yes the night reads nothing, in any form it is missing',async()=>{
  for(const prefs of [[],[{user_id:'u1',preference_key:'assistant',value:{curiosityEnabled:true}}],[{user_id:'u1',preference_key:'assistant',value:{personalEnabled:'ja'}}]]){
    const sb=office(prefs);let calls=0;
    const r=await runIsabellaDream({sb,now:NOW,profile:'office',callModel:async()=>{calls++;return {value:{}}}});
    assert.deepEqual([r.ok,r.users.map(u=>u.status),calls],[true,['personal_off'],0]);
    assert.equal(sb.asked.some(q=>q.table==='conversation_messages'),false,'the conversation is not even read');assert.equal(sb.asked.some(q=>q.write),false);
  }
});

test('with it, only what was said since; the moment of the yes wins over an older mark',async()=>{
  const yes={user_id:'u1',preference_key:'assistant',value:{personalEnabled:true,personalSince:'2026-12-23T12:00:00.000Z'}};
  const sb=office([yes]);let input=null;
  await runIsabellaDream({sb,now:NOW,profile:'office',callModel:async x=>{input=x;return {value:{}}}});
  const said=JSON.stringify(input?.transcripcion_nueva||[]);assert.match(said,/Nach dem Ja gesagt/);assert.doesNotMatch(said,/Vor dem Ja gesagt/);
  assert.equal(await profilePersonalSince(sb,'u1','office'),'2026-12-23T12:00:00.000Z');
  assert.equal(await profilePersonalSince(office([]),'u1','office'),null);assert.equal(await profilePersonalSince(null,'u1','office'),null);
  assert.equal(await profilePersonalSince({from(){throw new Error('offline')}},'u1','office'),null,'no answer is not a yes');
  assert.equal(await profilePersonalSince(null,null,'window'),'','Window: always on');
});

test('panel: the switch starts off, says what it does, and saves the moment of the yes',async()=>{
  const p=read('apps/isabella/office-personal.js');
  assert.match(p,/an\.checked=value\.personalEnabled===true/);assert.match(p,/renderPersoenliches\(body,value\);\n    body\.appendChild\(t\('h3',assistantText\('Was \{wer\} sich gemerkt hat'\)\)\);/);
  for(const s of ['Es zählt nur, was ihr ab jetzt besprecht.','im Office sieht es sonst niemand','Ausschalten kannst du es jederzeit'])assert.ok(p.includes(s),s);
  // The writer, run on its own: keeps what else the preference holds; off removes the moment, not what is remembered.
  const code=p.slice(p.indexOf('async function setPersonal('),p.indexOf('function renderPersoenliches('));let stored={behaviorRules:['A'],curiosityEnabled:false};
  const sb={from:()=>({upsert:async row=>{stored=row.value;return {error:null}}})};
  const run=vm.runInNewContext('(()=>{'+code+';return setPersonal})()',{sb,assertOwner:async()=>'u1',readOwnerPreference:async()=>stored,Date,Error});
  assert.equal(await run(true),true);assert.deepEqual([stored.behaviorRules,stored.curiosityEnabled,stored.personalEnabled,/^\d{4}-\d\d-\d\dT/.test(stored.personalSince)],[['A'],false,true,true]);
  assert.equal(await run(false),true);assert.deepEqual([stored.personalEnabled,'personalSince' in stored,stored.behaviorRules],[false,false,['A']]);
});
