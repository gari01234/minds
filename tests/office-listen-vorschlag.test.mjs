// Lists through the Projektdokumente specialist (Gari, 28.11.2026: the tool AIs become her specialists; lists «siempre
// como propuesta»). Samantha passes what should go into the Klärungsliste or the Entscheidungsliste to the specialist
// (office-dokumente-ai) as the member; it knows the columns and the rows already there and gives each proposal its
// source. The member confirms the card; then the proposals wait in the list for the team. Never decisions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,listProposal,bindListProposal,callOfficeFunction} from '../supabase/functions/_shared/office-tools.mjs';

const chat=readFileSync(new URL('../supabase/functions/isabella-chat/index.ts',import.meta.url),'utf8');
const integrity=readFileSync(new URL('../apps/isabella/turn-integrity.js',import.meta.url),'utf8');
function fakeClient(tables){
  return {from(table){
    let rows=[...(tables[table]||[])];
    const q={select(){return q},eq(k,v){rows=rows.filter(r=>r[k]===v);return q},in(){return q},order(){return q},limit(){return q},
      maybeSingle:async()=>({data:rows[0]||null,error:null}),then(r){r({data:rows,error:null})}};
    return q;
  }};
}
const DB={office_projects:[{id:'p1',number:'2601',name:'Wohnhaus Bernried',status:'aktiv'},{id:'p2',number:'2608',name:'Villa Höhenweg',status:'aktiv'}],
  office_projektdokumente:[{id:'d1',project_id:'p1',art:'klaerungsliste'}]};
const MATERIAL='Antonia (Mail vom 27.11.): Der Brandschutzplaner fragt, ob das Treppenhaus T2 eine Rauchabzugsöffnung braucht.';

test('an Office tool, always a card; every list of the project (since 29.11.2026)',()=>{
  const tool=OFFICE_TOOLS.find(t=>t.name==='propose_list_rows');
  assert.ok(tool&&OFFICE_TOOL_NAMES.has('propose_list_rows'));
  assert.deepEqual(tool.parameters.properties.liste.enum,['Klärungsliste','Entscheidungsliste','Fachplanerbedarf','Schnittstellen','Fragenliste','Eingang','Planliste','Dokumente','Ausgaben','Verteiler','Austausch','Ablage']);
  assert.deepEqual(tool.parameters.required,['project','liste','material']);
  assert.match(chat,/note_wish:"confirm",propose_list_rows:"confirm"/);
  assert.match(chat,/if \(name === "propose_list_rows"\) return listProposal\(a\);/);
  assert.match(chat,/delegate:\(body:unknown\)=>callOfficeFunction\(\{url:Deno\.env\.get\("SUPABASE_URL"\)\|\|"",authorization:auth,apikey\},"office-dokumente-ai",body\),/);
  assert.match(OFFICE_TOOL_RULES,/OFFICE · LISTAS: para las listas de un proyecto \(Klärungsliste, Entscheidungsliste y las del Projektstart: Fachplanerbedarf, Schnittstellen, Fragenliste, Eingang, Planliste, Dokumente, Ausgaben, Verteiler, Austausch, Ablage\) usa propose_list_rows/);
  assert.doesNotMatch(OFFICE_TOOL_RULES,/Para las demás listas todavía no hay especialista/);
  assert.match(OFFICE_TOOL_RULES,/quedan como propuestas en la lista hasta que alguien del equipo las acepte o las descarte: dilo así\. Nunca propongas decisiones\./);
  assert.deepEqual(listProposal({project:' Bernried ',liste:'Klärungsliste',material:MATERIAL}),
    {kind:'list_rows',action:'create',project:'Bernried',art:'klaerungsliste',material:MATERIAL,hinweis:null});
  assert.equal(listProposal({liste:'Klaerungsliste'}).art,'klaerungsliste');
  assert.equal(listProposal({liste:'Entscheidungsliste'}).art,'entscheidungsliste');
  // Every list, also under the names people use for it; anything else is not a list.
  assert.equal(listProposal({liste:'Planliste'}).art,'planliste');
  assert.equal(listProposal({liste:'Schnittstellen- und Liefermatrix'}).art,'schnittstellen');
  assert.equal(listProposal({liste:'Rückfragenliste'}).art,'fragenliste');
  assert.equal(listProposal({liste:'Ablagestruktur'}).art,'ablage');
  assert.equal(listProposal({liste:'Kostenberechnung'}).art,null);
});

test('the specialist gets the member\'s list and material; its proposals become the card',async()=>{
  const asked=[];
  const delegate=async body=>{asked.push(body);return {ok:true,data:{result:{vorschlaege:[
    {art:'neu',zeile_id:null,nr:null,daten:{sachverhalt:'Rauchabzug Treppenhaus T2 klären',disziplin:'BRS',status:'offen'},fundstelle:'Mail Antonia, 27.11.',begruendung:'Frage des Brandschutzplaners'},
    {art:'aenderung',zeile_id:'z3',nr:3,daten:{status:'in Klärung'},fundstelle:'Mail Antonia, 27.11.',begruendung:''},
    {art:'aenderung',zeile_id:null,nr:4,daten:{status:'gelöst'},fundstelle:'x',begruendung:''}],hinweise:['Schon in der Liste: «Fenster Süd».']}}}};
  const r=await bindListProposal(fakeClient(DB),listProposal({project:'Bernried',liste:'Klärungsliste',material:MATERIAL,hinweis:'nur Brandschutz'}),{delegate,quelle:'Gespräch mit Samantha'});
  assert.equal(r.status,'ok');
  assert.deepEqual(asked,[{action:'vorschlaege',dokument_id:'d1',text:MATERIAL,quelle:'Gespräch mit Samantha',hinweis:'nur Brandschutz'}]);
  assert.equal(r.proposal.kind,'list_rows');assert.equal(r.proposal.liste,'Klärungsliste');assert.equal(r.proposal.project,'2601 Wohnhaus Bernried');
  assert.deepEqual(r.proposal.vorschlaege.map(v=>[v.art,v.zeile_id,v.titel]),[['neu',null,'Rauchabzug Treppenhaus T2 klären'],['aenderung','z3','in Klärung']],'a change without its row is dropped');
  assert.deepEqual(r.proposal.hinweise,['Schon in der Liste: «Fenster Süd».']);
});

test('anything unclear goes back to her: list, material, project, list missing, specialist down, nothing new',async()=>{
  const never=async()=>{throw Error('not asked')};
  const fremd=await bindListProposal(fakeClient(DB),listProposal({project:'Bernried',liste:'Kostenberechnung',material:MATERIAL}),{delegate:never});
  assert.equal(fremd.status,'list_not_supported');
  assert.equal(fremd.lists.length,12);
  // A list of the Projektstart that the project does not have yet: created in Work → Listen.
  assert.equal((await bindListProposal(fakeClient(DB),listProposal({project:'Bernried',liste:'Planliste',material:MATERIAL}),{delegate:never})).status,'list_not_found');
  assert.equal((await bindListProposal(fakeClient(DB),listProposal({project:'Bernried',liste:'Klärungsliste',material:'kurz'}),{delegate:never})).status,'material_required');
  const unclear=await bindListProposal(fakeClient(DB),listProposal({project:'Haus',liste:'Klärungsliste',material:MATERIAL}),{delegate:never});
  assert.equal(unclear.status,'project_not_found');
  assert.equal((await bindListProposal(fakeClient(DB),listProposal({project:'Höhenweg',liste:'Klärungsliste',material:MATERIAL}),{delegate:never})).status,'list_not_found');
  assert.deepEqual(await bindListProposal(fakeClient(DB),listProposal({project:'Bernried',liste:'Klärungsliste',material:MATERIAL}),{delegate:async()=>({ok:false,error:'ai_request_not_allowed'})}),
    {status:'specialist_unavailable',reason:'ai_request_not_allowed'});
  const none=await bindListProposal(fakeClient(DB),listProposal({project:'Bernried',liste:'Klärungsliste',material:MATERIAL}),{delegate:async()=>({ok:true,data:{result:{vorschlaege:[],hinweise:['Schon in der Liste: «Rauchabzug».']}}})});
  assert.equal(none.status,'no_rows');assert.deepEqual(none.hinweise,['Schon in der Liste: «Rauchabzug».']);
});

test('calling the specialist: as the member, to the Office function, with a time limit',async()=>{
  const calls=[];
  const ok=await callOfficeFunction({url:'https://office.example.invalid/',authorization:'Bearer member',apikey:'pub',
    fetchImpl:async(u,o)=>{calls.push([u,o.headers,JSON.parse(o.body)]);return {ok:true,json:async()=>({result:{vorschlaege:[]}})}}},'office-dokumente-ai',{action:'vorschlaege'});
  assert.equal(ok.ok,true);
  assert.deepEqual(calls,[['https://office.example.invalid/functions/v1/office-dokumente-ai',{Authorization:'Bearer member',apikey:'pub','Content-Type':'application/json'},{action:'vorschlaege'}]]);
  assert.deepEqual(await callOfficeFunction({url:'https://x.invalid',authorization:'Bearer m',fetchImpl:async()=>({ok:false,status:429,json:async()=>({error:'ai_request_not_allowed'})})},'office-dokumente-ai',{}),
    {ok:false,error:'ai_request_not_allowed'});
  assert.deepEqual(await callOfficeFunction({url:'https://x.invalid',authorization:'Bearer m',timeoutMs:5,fetchImpl:(u,o)=>new Promise((_,rej)=>o.signal.addEventListener('abort',()=>rej(Object.assign(Error('aborted'),{name:'AbortError'}))))},'office-dokumente-ai',{}),
    {ok:false,error:'specialist_timeout'});
  assert.equal((await callOfficeFunction({url:'',authorization:'Bearer m'},'office-dokumente-ai',{})).ok,false);
  assert.equal((await callOfficeFunction({url:'https://x.invalid',authorization:'Bearer m'},'../secret',{})).ok,false);
});

test('the app line names the list and the project',()=>{
  assert.match(integrity,/if\(p\.kind==='list_rows'\)\{const k=Array\.isArray\(p\.vorschlaege\)\?p\.vorschlaege\.length:0;/);
  assert.match(integrity,/' für die '\+String\(p\.liste\|\|'Liste'\)/);
});

// The other lists of the Projektstart (29.11.2026): the same specialist, the row is named by the list's own field.
test('a Fragenliste row goes to the same specialist and reads by its question',async()=>{
  const db={...DB,office_projektdokumente:[...DB.office_projektdokumente,{id:'d2',project_id:'p1',art:'fragenliste'}]};
  const asked=[];
  const r=await bindListProposal(fakeClient(db),listProposal({project:'Bernried',liste:'Fragenliste',material:MATERIAL,hinweis:'nur Brandschutz'}),
    {delegate:async body=>{asked.push(body);return {ok:true,data:{result:{vorschlaege:[
      {art:'neu',zeile_id:null,nr:null,daten:{disziplin:'BRS',frage:'Braucht das Treppenhaus T2 eine Rauchabzugsöffnung?',status:'offen'},fundstelle:'Mail Antonia vom 27.11.',begruendung:'Frage des Brandschutzplaners.'}],hinweise:[]}}}}});
  assert.deepEqual(asked,[{action:'vorschlaege',dokument_id:'d2',text:MATERIAL,quelle:'Gespräch mit dem Assistenten',hinweis:'nur Brandschutz'}]);
  assert.equal(r.status,'ok');
  assert.equal(r.proposal.liste,'Fragenliste');
  assert.equal(r.proposal.art,'fragenliste');
  assert.deepEqual(r.proposal.vorschlaege.map(v=>v.titel),['Braucht das Treppenhaus T2 eine Rauchabzugsöffnung?']);
});
