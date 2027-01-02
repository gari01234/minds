// Office (Gari, 28.11.2026): «Que pueda escribir … crear tareas del Planner, siempre como propuesta».
// The engine resolves project, bucket and person against what the member can read and hands the Office app a
// proposal with ids; anything unclear goes back to the model as options. Window never gets the tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,plannerProposal,bindPlannerProposal,pickByName,fold,isoDay} from '../supabase/functions/_shared/office-tools.mjs';

const chat=readFileSync(new URL('../supabase/functions/isabella-chat/index.ts',import.meta.url),'utf8');

// A tiny stand-in for the member's Supabase client: eq/in/order/limit over fixed rows.
function fakeClient(tables,{fail=[]}={}){
  return {from(table){
    let rows=[...(tables[table]||[])];
    const q={select(){return q},eq(k,v){rows=rows.filter(r=>r[k]===v);return q},in(k,vs){rows=rows.filter(r=>vs.includes(r[k]));return q},
      order(){return q},limit(n){rows=rows.slice(0,n);return q},
      then(resolve){resolve(fail.includes(table)?{data:null,error:{message:'denied'}}:{data:rows,error:null})}};
    return q;
  }};
}
const PROJECTS=[{id:'p1',number:'2601',name:'Wohnhaus Bernried',status:'aktiv'},{id:'p2',number:'2608',name:'Villa Höhenweg',status:'aktiv'},
  {id:'p3',number:'2612',name:'Schwarz Reichenau',status:'aktiv'},{id:'p4',number:'2401',name:'Alt Bernried',status:'archiviert'}];
const DB={office_projects:PROJECTS,
  minds_work_buckets:[{id:'b1',project_id:'p1',name:'Ausführungsplanung',archived:false},{id:'b2',project_id:'p1',name:'Bemusterung',archived:false},{id:'b3',project_id:'p2',name:'Bemusterung',archived:false}],
  office_project_members:[{project_id:'p1',user_id:'u1'},{project_id:'p1',user_id:'u2'},{project_id:'p2',user_id:'u3'}],
  office_members:[{user_id:'u1',display_name:'Edgar Martínez',is_active:true},{user_id:'u2',display_name:'Antonia Beispiel',is_active:true},{user_id:'u3',display_name:'Yvonne Muster',is_active:true}]};

test('the tool exists only as an Office tool, always as a card, and the rules say so',()=>{
  assert.deepEqual(OFFICE_TOOLS.map(t=>t.name),['create_planner_task','save_to_desktop','read_project_changes','note_wish','propose_list_rows','send_anfrage','answer_anfrage','share_to_wissen','read_project_list','frist_passt_so','entwurf_zeigen','propose_contact_schedule','office_anleitung','read_project_werkzeug','read_vorschriften','read_notizbuch','note_to_notizbuch']);
  assert.ok(OFFICE_TOOL_NAMES.has('create_planner_task'));
  assert.deepEqual(OFFICE_TOOLS[0].parameters.required,['project','title']);
  assert.match(OFFICE_TOOL_RULES,/Siempre es una propuesta que la persona confirma/);
  assert.match(OFFICE_TOOL_RULES,/pregunta en lugar de adivinar/);
  assert.match(chat,/create_planner_task:"confirm",save_to_desktop:"confirm"/);
  assert.match(chat,/if\(assistantProfile\.id==="office"&&!background\)tools\.push\(\.\.\.\(OFFICE_TOOLS as any\[\]\)\);/,'never in background turns, never in Window');
  assert.match(chat,/\(assistantProfile\.id!=="office"&&OFFICE_TOOL_NAMES\.has\(String\(call\.name\|\|""\)\)\)/,'Window refuses an unadvertised call');
  assert.match(chat,/if\(rawProposal\?\.kind==="planner_task"\|\|rawProposal\?\.kind==="desktop_file"\)\{[\s\S]{0,200}const bound=await \(rawProposal\.kind==="planner_task"\?bindPlannerProposal:bindDesktopProposal\)\(supabaseClient\(req\),rawProposal\);/);
  assert.match(chat,/const officeToolRules=assistantProfile\.id==="office"&&tools\.some\(\(t:any\)=>OFFICE_TOOL_NAMES\.has\(String\(t\?\.name\|\|""\)\)\)/);
  assert.match(chat,/profileInstructions\(safeModelInstructions,assistantProfile\.id,assistantOwner,assistantIdentity\)\+officeToolRules;/);
});

test('names fold case, umlauts, accents and punctuation; dates must be real days',()=>{
  assert.equal(fold('Villa HÖHENWEG.'),'villa hoehenweg');
  assert.equal(fold('Hoehenweg'),'hoehenweg');
  assert.equal(fold('Martínez'),'martinez');
  assert.equal(isoDay('2026-12-05'),'2026-12-05');
  assert.equal(isoDay('2026-02-30'),null);
  assert.equal(isoDay('05.12.'),null);
  const items=[{n:'Bemusterung'},{n:'Bemusterung Bäder'},{n:'Ausführung'}];
  assert.equal(pickByName('bemusterung',items,x=>[x.n]).item.n,'Bemusterung','exact beats partial');
  assert.equal(pickByName('Bäder',items,x=>[x.n]).item.n,'Bemusterung Bäder');
  assert.equal(pickByName('xyz',items,x=>[x.n]).status,'none');
  assert.deepEqual(pickByName('muster',items,x=>[x.n]),{status:'partial',items:[items[0],items[1]]},'inside a word: only offered');
  assert.equal(pickByName('',items,x=>[x.n]).status,'none');
});

test('a clear request becomes a proposal with ids: project, bucket and someone from the team',async()=>{
  const raw=plannerProposal({project:'Bernried',title:'  Fliesenmuster   anfragen ',bucket:'bemusterung',assignee:'Antonia',due_date:'2026-12-05',checklist:['Muster A','',' Muster B ']});
  assert.equal(raw.title,'Fliesenmuster anfragen');
  assert.deepEqual(raw.checklist,['Muster A','Muster B']);
  const r=await bindPlannerProposal(fakeClient(DB),raw);
  assert.equal(r.status,'ok');
  assert.deepEqual(r.proposal,{kind:'planner_task',action:'create',project_id:'p1',project:'2601 Wohnhaus Bernried',title:'Fliesenmuster anfragen',
    bucket_id:'b2',bucket:'Bemusterung',assignee_id:'u2',assignee:'Antonia Beispiel',start_date:null,due_date:'2026-12-05',notes:null,checklist:['Muster A','Muster B']});
  // Archived projects are not offered; the number works too.
  assert.equal((await bindPlannerProposal(fakeClient(DB),plannerProposal({project:'2608',title:'x'}))).proposal.project_id,'p2');
});

test('anything unclear comes back as options to ask about, never as a guess',async()=>{
  const sb=fakeClient(DB);
  let r=await bindPlannerProposal(sb,plannerProposal({project:'Haus',title:'x'}));
  assert.equal(r.status,'project_not_found','«Haus» inside «Wohnhaus» is not enough');assert.equal(r.candidates[0],'2601 Wohnhaus Bernried','but offered first');
  r=await bindPlannerProposal(fakeClient({...DB,office_projects:[...PROJECTS,{id:'p5',number:'2620',name:'Bernried Süd',status:'aktiv'}]}),plannerProposal({project:'Bernried',title:'x'}));
  assert.equal(r.status,'project_ambiguous');assert.deepEqual(r.candidates.slice(0,2).sort(),['2601 Wohnhaus Bernried','2620 Bernried Süd'],'the two that fit come first');
  r=await bindPlannerProposal(sb,plannerProposal({project:'Bernried',title:'x',bucket:'Rohbau'}));
  assert.equal(r.status,'bucket_not_found');assert.deepEqual(r.candidates,['Ausführungsplanung','Bemusterung']);
  r=await bindPlannerProposal(sb,plannerProposal({project:'Bernried',title:'x',assignee:'Yvonne'}));
  assert.equal(r.status,'assignee_not_in_team','only the project team');assert.deepEqual([...r.candidates].sort(),['Antonia Beispiel','Edgar Martínez']);
  r=await bindPlannerProposal(sb,plannerProposal({project:'Bernried',title:'x',due_date:'5.12.'}));
  assert.equal(r.status,'invalid_date');assert.deepEqual(r.fields,['due_date']);
  r=await bindPlannerProposal(sb,plannerProposal({project:'Bernried',title:'x',start_date:'2026-12-10',due_date:'2026-12-05'}));
  assert.equal(r.status,'due_before_start');
  assert.equal((await bindPlannerProposal(sb,plannerProposal({project:'Bernried',title:''}))).status,'title_required');
  assert.equal((await bindPlannerProposal(fakeClient(DB,{fail:['office_projects']}),plannerProposal({project:'Bernried',title:'x'}))).status,'projects_unavailable');
  assert.equal((await bindPlannerProposal(null,plannerProposal({project:'Bernried',title:'x'}))).status,'unavailable');
});

test('the app line names a Planner proposal as such, in the Office only',async()=>{
  const vm=await import('node:vm');
  const src=readFileSync(new URL('../apps/isabella/turn-integrity.js',import.meta.url),'utf8');
  const office={APP_PROFILE:'office'};vm.runInNewContext(src,{window:office,globalThis:office,Date,Intl});
  const p={kind:'planner_task',action:'create',title:'Fliesenmuster anfragen',project:'2601 Wohnhaus Bernried',due_date:null,request_id:'r'};
  assert.equal(office.MINDS_TURN_INTEGRITY.summary({ok:true,outcome:'proposal_created',proposals:[p]}),
    'Vorschlag: Planner-Aufgabe «Fliesenmuster anfragen» in 2601 Wohnhaus Bernried · Bestätigung ausstehend.');
  assert.match(src,/if\(p\.kind==='planner_task'\)\{const due=naturalDayOffice\(p\.due_date\);/);
});
