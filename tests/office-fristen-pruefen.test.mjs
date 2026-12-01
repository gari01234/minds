// Office · Fristen prüfen (Gari, 01.12.2026: «Samantha en el chat todavía no conoce estos avisos … esto hay que
// resolverlo también»). The morning check of the Office writes a hint when the Projektwissen contradicts a Frist of the
// Terminplan; the assistant sees the open ones of the member's projects in the chat and in the morning message, names a
// new one once, and «Passt so» is a card the member confirms. She never moves a Frist. Window never gets it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,fristenHinweiseFuerKontext,fristPasstProposal,bindFristPasst}
  from '../supabase/functions/_shared/office-tools.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const chat=read('supabase/functions/isabella-chat/index.ts'),presence=read('supabase/functions/_shared/isabella-presence.mjs');

// The member's client: only the rows the test gives; eq/in/gte/order/limit/maybeSingle like supabase-js.
function fakeClient(tables){
  return {from(table){
    let rows=[...(tables[table]||[])];let one=false;
    const q={select(){return q},eq(k,v){rows=rows.filter(r=>r[k]===v);return q},in(k,vs){rows=rows.filter(r=>vs.includes(r[k]));return q},
      gte(k,v){rows=rows.filter(r=>String(r[k]||'')>=v);return q},
      order(k,o){rows=rows.slice().sort((a,b)=>String(a[k]).localeCompare(String(b[k]))*(o?.ascending===false?-1:1));return q},
      limit(n){rows=rows.slice(0,n);return q},maybeSingle(){one=true;return q},
      then(resolve){resolve({data:one?rows[0]||null:rows,error:null})}};
    return q;
  }};
}
const DB={office_projects:[{id:'p1',number:'2601',name:'Wohnhaus Seeblick',status:'aktiv'},{id:'p2',number:'2608',name:'Villa Hang',status:'aktiv'},
    {id:'p3',number:'2201',name:'Altbau',status:'archiviert'}],
  office_project_members:[{project_id:'p1',user_id:'u1'},{project_id:'p2',user_id:'u1'},{project_id:'p3',user_id:'u1'},{project_id:'p2',user_id:'u2'}],
  office_abgleich_hinweise:[
    {id:'h1',project_id:'p1',status:'offen',frist_name:'M00A · Fachplaner beauftragt',frist_datum:'2026-12-04',seite_titel:'Fachplanerbeauftragung',
      zitat:'Vorgestellt wird beim Jour fixe am 07.12.2026.',befund:'Die Beauftragung kommt erst nach dem Jour fixe am 07.12.2026.',created_at:'2026-12-01T05:48:00Z'},
    {id:'h2',project_id:'p2',status:'offen',frist_name:'Bemusterung Bäder',frist_datum:'2026-12-15',seite_titel:'Bäder',
      zitat:'Die Bemusterung ist auf Januar verschoben.',befund:'Laut Wissen findet die Bemusterung erst im Januar statt.',created_at:'2026-11-27T05:48:00Z'},
    {id:'h3',project_id:'p2',status:'passt',frist_name:'Abgabe Entwurf',frist_datum:'2026-12-10',created_at:'2026-11-30T05:48:00Z'},
    {id:'h4',project_id:'p3',status:'offen',frist_name:'Alte Frist',frist_datum:'2026-12-02',created_at:'2026-12-01T05:48:00Z'}]};
const NOW=Date.parse('2026-12-01T10:00:00Z');

test('one Office tool, always a card; the rules: name a new one once, never move a Frist, never decide which side is right',()=>{
  assert.ok(OFFICE_TOOL_NAMES.has('frist_passt_so'));
  const tool=OFFICE_TOOLS.find(t=>t.name==='frist_passt_so');
  assert.deepEqual(tool.parameters.required,['hinweis']);
  assert.match(tool.description,/Always a proposal the member confirms\. Never to move a Frist/);
  assert.match(OFFICE_TOOL_RULES,/OFFICE · FRISTEN PRÜFEN: fristen_pruefen son avisos de la revisión de cada mañana del Office/);
  assert.match(OFFICE_TOOL_RULES,/nómbralo una vez/);
  assert.match(OFFICE_TOOL_RULES,/No decides tú cuál de los dos vale\. Tú no cambias Terminpläne/);
  assert.match(OFFICE_TOOL_RULES,/frist_passt_so propone «Passt so»/);
  assert.match(chat,/frist_passt_so:"confirm"/);
  assert.match(chat,/if \(name === "frist_passt_so"\) return fristPasstProposal\(a\);/);
  assert.match(chat,/const bound=await bindFristPasst\(supabaseClient\(req\),rawProposal,\{me:assistantUserId\}\);/);
  assert.match(chat,/const officeFristenPending=assistantProfile\.multi_user&&!background&&assistantUserId\n    \?fristenHinweiseFuerKontext\(supabaseClient\(req\),assistantUserId\)/);
  assert.match(chat,/\.\.\.\(officeFristen\?\{fristen_pruefen:officeFristen\}:\{\}\),/);
  assert.match(presence,/const fristen=p\.id==='office'\?await fristenHinweiseFuerKontext\(sb,userId,\{now:stamp,tage:2,limit:3\}\)/);
  assert.match(presence,/fristen_pruefen: un Frist del Terminplan que el Projektwissen contradice/);
  assert.match(read('apps/isabella/turn-integrity.js'),/if\(p\.kind==='frist_passt'\)return 'Vorschlag: Frist «'/);
});

test('context: open hints of the member\'s active projects, nearest Frist first, with project, Wissen and neu',async()=>{
  const sb=fakeClient(DB);
  assert.deepEqual(await fristenHinweiseFuerKontext(sb,'u1',{now:NOW}),[
    {id:'h1',projekt:'2601 Wohnhaus Seeblick',frist:'M00A · Fachplaner beauftragt',datum:'04.12.2026',
      befund:'Die Beauftragung kommt erst nach dem Jour fixe am 07.12.2026.',wissen:'Fachplanerbeauftragung',
      zitat:'Vorgestellt wird beim Jour fixe am 07.12.2026.',seit:'01.12., 06:48',neu:true},
    {id:'h2',projekt:'2608 Villa Hang',frist:'Bemusterung Bäder',datum:'15.12.2026',
      befund:'Laut Wissen findet die Bemusterung erst im Januar statt.',wissen:'Bäder',
      zitat:'Die Bemusterung ist auf Januar verschoben.',seit:'27.11., 06:48',neu:false}]);
  // The morning message: only those of the last two days.
  assert.deepEqual((await fristenHinweiseFuerKontext(sb,'u1',{now:NOW,tage:2})).map(x=>x.id),['h1']);
  // Only her teams: u2 is only in p2.
  assert.deepEqual((await fristenHinweiseFuerKontext(sb,'u2',{now:NOW})).map(x=>x.id),['h2']);
  assert.equal(await fristenHinweiseFuerKontext(sb,'u9',{now:NOW}),null);
  assert.equal(await fristenHinweiseFuerKontext(null,'u1'),null);
});

test('«Passt so»: only an open hint in her projects, by id or Frist; a single one is taken; unclear goes back',async()=>{
  const sb=fakeClient(DB);
  assert.deepEqual(fristPasstProposal({hinweis:'  M00A  '}),{kind:'frist_passt',action:'update',hinweis_query:'M00A'});
  const ok=await bindFristPasst(sb,fristPasstProposal({hinweis:'M00A'}),{me:'u1'});
  assert.deepEqual(ok,{status:'ok',proposal:{kind:'frist_passt',action:'update',hinweis_id:'h1',project_id:'p1',project:'2601 Wohnhaus Seeblick',
    frist:'M00A · Fachplaner beauftragt',datum:'04.12.2026',befund:'Die Beauftragung kommt erst nach dem Jour fixe am 07.12.2026.',wissen:'Fachplanerbeauftragung'}});
  assert.equal((await bindFristPasst(sb,fristPasstProposal({hinweis:'h2'}),{me:'u1'})).proposal.hinweis_id,'h2');
  // Not hers (another team), already «passt», or an archived project: never.
  assert.equal((await bindFristPasst(sb,fristPasstProposal({hinweis:'h1'}),{me:'u2'})).proposal.hinweis_id,'h2','u2 has only h2: the single one is taken');
  const vague=await bindFristPasst(sb,fristPasstProposal({hinweis:'Frist'}),{me:'u1'});
  assert.equal(vague.status,'hint_not_found');
  assert.deepEqual(vague.candidates,['2601 Wohnhaus Seeblick · M00A · Fachplaner beauftragt · 04.12.2026','2608 Villa Hang · Bemusterung Bäder · 15.12.2026']);
  assert.equal((await bindFristPasst(sb,fristPasstProposal({hinweis:'Alte Frist'}),{me:'u1'})).status,'hint_not_found');
  assert.equal((await bindFristPasst(sb,fristPasstProposal({hinweis:''}),{me:'u1'})).status,'hint_required');
  assert.equal((await bindFristPasst(sb,fristPasstProposal({hinweis:'M00A'}),{me:'u9'})).status,'no_open_hints');
  assert.equal((await bindFristPasst(sb,fristPasstProposal({hinweis:'M00A'}),{})).status,'unavailable');
});
