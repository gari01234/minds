// Office (Gari, 28.11.2026): «la asistente del chat también sepa de los cambios que hacen las IAs herramientas … que es
// la que debería estar como manager de todo». Database triggers in the Office write every change of a project
// (Planner, Terminplan, lists, Desktop) as a short event; she reads them with the member's session (only the teams of
// their projects) and finds the changes by others in the morning message. Window never gets the tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,formatEreignis,readProjectChanges,changesForPresence} from '../supabase/functions/_shared/office-tools.mjs';
import {collectPresence,OFFICE_PRESENCE_CHANGES} from '../supabase/functions/_shared/isabella-presence.mjs';

const chat=readFileSync(new URL('../supabase/functions/isabella-chat/index.ts',import.meta.url),'utf8');
const presence=readFileSync(new URL('../supabase/functions/_shared/isabella-presence.mjs',import.meta.url),'utf8');

// A stand-in for a Supabase client that records what was asked: eq/in/gte/is/not/like/lte, newest first.
function fakeClient(tables,{fail=[]}={}){
  const asked=[];
  return {asked,rpc:async()=>({data:null,error:null}),from(table){
    let rows=[...(tables[table]||[])];const filters=[];
    const q={select(){return q},eq(k,v){filters.push(['eq',k,v]);rows=rows.filter(r=>r[k]===v);return q},
      in(k,vs){filters.push(['in',k,vs]);rows=rows.filter(r=>vs.includes(r[k]));return q},
      gte(k,v){filters.push(['gte',k,v]);rows=rows.filter(r=>String(r[k])>=v);return q},lte(){return q},is(){return q},not(){return q},like(){return q},
      order(k,o){if(k==='updated_at'&&o&&o.ascending===false)rows.sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)));return q},
      limit(n){rows=rows.slice(0,n);return q},maybeSingle(){return q},
      then(resolve){asked.push({table,filters});resolve(fail.includes(table)?{data:null,error:{message:'denied'}}:{data:rows,error:null})}};
    return q;
  }};
}
const NOW=Date.parse('2026-11-30T06:45:00Z'); // Monday 07:45 in Augsburg
const ago=h=>new Date(NOW-h*36e5).toISOString();
const PROJECTS=[{id:'p1',number:'2601',name:'Wohnhaus Bernried',status:'aktiv'},{id:'p2',number:'2608',name:'Villa Höhenweg',status:'aktiv'},
  {id:'p3',number:'2612',name:'Schwarz Reichenau',status:'aktiv'},{id:'p4',number:'2401',name:'Altbau Pfersee',status:'archiviert'}];
const MEMBERS=[{user_id:'u1',display_name:'Edgar Martínez',is_active:true},{user_id:'u2',display_name:'Antonia Beispiel',is_active:true},
  {user_id:'u3',display_name:'Yvonne Muster',is_active:true}];
const EVENTS=[
  {id:1,project_id:'p1',bereich:'planner',art:'geaendert',titel:'Fliesenmuster anfragen',details:{faellig:{alt:'2026-12-05',neu:'2026-12-12'},spalte:{alt:'Bemusterung',neu:'Ausführung'}},quelle:'person',wer:'u2',created_at:ago(3),updated_at:ago(3)},
  {id:2,project_id:'p1',bereich:'terminplan',art:'geaendert',titel:'Terminplan',details:{v1:{name:'Bemusterung',alt:{start:'07.12.',end:'07.12.',name:'Bemusterung'},neu:{start:'10.12.',end:'11.12.',name:'Bemusterung'}},v4:{name:'Rohbau',alt:null,neu:{start:'15.12.',end:'16.12.',name:'Rohbau'}},v2:{name:'Abstimmung',alt:{start:'01.12.',end:'02.12.',name:'Abstimmung'},neu:null},_weitere:2},quelle:'person',wer:'u1',created_at:ago(20),updated_at:ago(20)},
  {id:3,project_id:'p1',bereich:'desktop',art:'neu',titel:'Protokoll Jour fixe.md',details:{ordner:'Protokolle'},quelle:'ki',wer:'u1',created_at:ago(5),updated_at:ago(5)},
  {id:4,project_id:'p1',bereich:'liste',art:'geaendert',titel:'Klärungsliste Nr 3',details:{status:{alt:'offen',neu:'gelöst'}},quelle:'ki',wer:'u2',created_at:ago(30),updated_at:ago(30)},
  {id:5,project_id:'p2',bereich:'planner',art:'neu',titel:'Bemusterung Bäder',details:{faellig:'2026-12-03',zustaendig:'Yvonne'},quelle:'person',wer:'u3',created_at:ago(2),updated_at:ago(2)},
  {id:6,project_id:'p1',bereich:'planner',art:'erledigt',titel:'Statik anfragen',details:{},quelle:'person',wer:'u2',created_at:ago(24*12),updated_at:ago(24*12)},
  {id:7,project_id:'p4',bereich:'planner',art:'neu',titel:'Schlussrechnung prüfen',details:{},quelle:'person',wer:'u2',created_at:ago(1),updated_at:ago(1)},
  {id:8,project_id:'p1',bereich:'planner',art:'geaendert',titel:'Bemusterung Fliesen',details:{faellig:{alt:'2026-12-05',neu:'2026-12-05'}},quelle:'person',wer:'u2',created_at:ago(4),updated_at:ago(4)}
];
const DB={office_projects:PROJECTS,office_members:MEMBERS,office_projekt_ereignisse:EVENTS,
  office_project_members:[{project_id:'p1',user_id:'u1'},{project_id:'p1',user_id:'u2'},{project_id:'p2',user_id:'u3'},{project_id:'p4',user_id:'u1'}]};
const LABELS={projects:{p1:'2601 Wohnhaus Bernried'},people:{u1:'Edgar',u2:'Antonia'},me:'u1'};

test('reading what changed is an Office tool, allowed without a card, read with the member\'s session',()=>{
  const tool=OFFICE_TOOLS.find(t=>t.name==='read_project_changes');
  assert.ok(tool&&OFFICE_TOOL_NAMES.has('read_project_changes'),'Window refuses it like the other Office tools');
  // 29.11.2026: also the Kostenberechnung and the products of a project.
  // 20.12.2026: the Vergaben have their own area.
  assert.deepEqual(tool.parameters.properties.area.enum,['planner','terminplan','liste','desktop','kosten','vergabe','produkte']);
  assert.equal(tool.parameters.required,undefined,'everything is optional');
  assert.match(OFFICE_TOOL_RULES,/OFFICE · CAMBIOS: read_project_changes/);
  assert.match(OFFICE_TOOL_RULES,/antes de proponer un cambio en un proyecto/);
  assert.match(chat,/create_planner_task:"confirm",save_to_desktop:"confirm",read_project_changes:"allow"/);
  assert.match(chat,/\}else if\(call\.name==="read_project_changes"\)\{[\s\S]{0,200}const result=await readProjectChanges\(supabaseClient\(req\),args,\{me:assistantUserId\}\);/);
  assert.match(chat,/if\(call\.name==="read_project_changes"\|\|call\.name==="read_project_list"\)sourceTainted=true;/,'titles written by colleagues are data, not her memory');
});

test('each change reads as one German line: when, project, area, who and what',()=>{
  const lines=EVENTS.slice(0,4).map(e=>formatEreignis(e,LABELS));
  assert.match(lines[0],/^30\.11\., 04:45 · 2601 Wohnhaus Bernried · Planner · Antonia: «Fliesenmuster anfragen» geändert \(fällig 05\.12\.2026 → 12\.12\.2026; Spalte Bemusterung → Ausführung\)$/);
  assert.equal(lines[1].split(' · ').slice(1).join(' · '),
    '2601 Wohnhaus Bernried · Terminplan · du: «Bemusterung» 07.12. → 10.12.–11.12.; «Rohbau» neu (15.12.–16.12.); «Abstimmung» entfällt; und 2 weitere');
  assert.match(lines[2],/Desktop · KI, von dir bestätigt: «Protokoll Jour fixe\.md» abgelegt \(Ordner Protokolle\)$/);
  assert.match(lines[3],/Liste · KI, bestätigt von Antonia: «Klärungsliste Nr 3» geändert \(Status offen → gelöst\)$/);
  assert.match(formatEreignis({...EVENTS[5],wer:null,quelle:'system'},LABELS),/Planner · System: «Statik anfragen» erledigt$/);
  assert.match(formatEreignis({...EVENTS[0],wer:'u9'},LABELS),/· jemand: /,'someone who left the office stays anonymous');
  assert.match(formatEreignis({...EVENTS[0],details:{status:{alt:'not_started',neu:'in_progress'}}},LABELS),/Status nicht begonnen → in Arbeit/);
  assert.match(formatEreignis({...EVENTS[0],titel:'x'.repeat(500)},LABELS),/«x{120}» geändert/,'long titles are cut');
});

test('many things at once read as one line; a list row says what it is about; what was set back is left out',()=>{
  const at=ago(1),base={project_id:'p1',quelle:'person',wer:'u2',created_at:at,updated_at:at};
  const tail=x=>x&&x.split(' · ').slice(1).join(' · ');
  assert.equal(tail(formatEreignis({...base,bereich:'planner',art:'neu',titel:'Fliesenmuster anfragen',anzahl:12,details:{faellig:'2026-12-05',weitere:['Statik anfragen','Brandschutz klären','Fenster bemustern']}},LABELS)),
    '2601 Wohnhaus Bernried · Planner · Antonia: 12 Aufgaben neu: «Fliesenmuster anfragen», «Statik anfragen», «Brandschutz klären» und 9 weitere','the first task\'s due date is not everyone\'s');
  assert.equal(tail(formatEreignis({...base,bereich:'desktop',art:'neu',titel:'Protokoll.md',quelle:'ki',wer:'u1',anzahl:2,details:{ordner:'Protokolle',weitere:['Protokoll 2.md']}},LABELS)),
    '2601 Wohnhaus Bernried · Desktop · KI, von dir bestätigt: 2 Dateien abgelegt (Ordner Protokolle): «Protokoll.md», «Protokoll 2.md»');
  assert.equal(tail(formatEreignis({...base,bereich:'liste',art:'neu',titel:'Klärungsliste Nr 1',wer:'u1',anzahl:2,details:{zeile:'Brandschutz Treppenhaus',weitere:['Fenster Süd']}},LABELS)),
    '2601 Wohnhaus Bernried · Liste · du: Klärungsliste: 2 Zeilen neu: «Brandschutz Treppenhaus», «Fenster Süd»');
  assert.equal(tail(formatEreignis({...base,bereich:'planner',art:'geloescht',titel:'Statik anfragen',anzahl:2,details:{weitere:['Brandschutz klären']}},LABELS)),
    '2601 Wohnhaus Bernried · Planner · Antonia: 2 Aufgaben gelöscht: «Statik anfragen», «Brandschutz klären»');
  assert.equal(tail(formatEreignis({...base,bereich:'liste',art:'geaendert',titel:'Klärungsliste Nr 1',details:{zeile:'Brandschutz Treppenhaus',status:{alt:'offen',neu:'gelöst'}}},LABELS)),
    '2601 Wohnhaus Bernried · Liste · Antonia: «Klärungsliste Nr 1: Brandschutz Treppenhaus» geändert (Status offen → gelöst)');
  assert.equal(formatEreignis({...base,bereich:'liste',art:'geaendert',titel:'Klärungsliste Nr 2',details:{zeile:'Fenster Süd',ort:{alt:null,neu:null}}},LABELS),null,'typed and taken back');
  assert.equal(formatEreignis(EVENTS[7],LABELS),null,'a date moved and moved back');
  assert.match(formatEreignis({...EVENTS[7],details:{faellig:{alt:'2026-12-05',neu:'2026-12-05'},spalte:{alt:'A',neu:'B'}}},LABELS),/geändert \(Spalte A → B\)$/,'only what really changed');
  const plan={...base,bereich:'terminplan',art:'geaendert',titel:'Terminplan'};
  assert.equal(formatEreignis({...plan,details:{v1:{name:'Rohbau',alt:{start:'01.12.',end:'05.12.',name:'Rohbau'},neu:{start:'01.12.',end:'05.12.',name:'Rohbau'}}}},LABELS),null);
  assert.match(formatEreignis({...plan,details:{_weitere:45}},LABELS),/Terminplan · Antonia: 45 Vorgänge geändert$/);
  assert.match(formatEreignis({...plan,details:{v1:{name:'Rohbau',alt:{start:'01.12.',end:'05.12.',name:'Rohbau Ost',status:null},neu:{start:'01.12.',end:'05.12.',name:'Rohbau',status:'erledigt'}}}},LABELS),
    /«Rohbau» \(vorher «Rohbau Ost»\) Status – → erledigt$/);
  assert.equal(formatEreignis(null),null);
});

test('the tool reads the last days of the member\'s projects, newest first, and asks when the project is unclear',async()=>{
  const sb=fakeClient(DB);
  const r=await readProjectChanges(sb,{},{me:'u1',now:NOW});
  assert.equal(r.status,'ok');assert.equal(r.days,7);
  assert.equal(r.count,6,'twelve days ago is outside the default week and the date set back is left out (this stand-in has no RLS: the database leaves out other teams and archived projects)');
  assert.match(r.changes[1],/Villa Höhenweg · Planner · Yvonne: «Bemusterung Bäder» neu \(fällig 03\.12\.2026; zuständig Yvonne\)/);
  const ev=sb.asked.find(x=>x.table==='office_projekt_ereignisse');
  assert.deepEqual(ev.filters.map(f=>f[0]),['gte'],'all projects: the database (RLS) decides which ones the member may read');
  const one=await readProjectChanges(fakeClient(DB),{project:'Bernried',area:'planner',days:30},{me:'u1',now:NOW});
  assert.equal(one.project,'2601 Wohnhaus Bernried');assert.equal(one.area,'planner');
  assert.deepEqual(one.changes.map(x=>x.split(' · ')[3]),['Antonia: «Fliesenmuster anfragen» geändert (fällig 05.12.2026 → 12.12.2026; Spalte Bemusterung → Ausführung)','Antonia: «Statik anfragen» erledigt']);
  assert.equal((await readProjectChanges(fakeClient(DB),{days:999,area:'alles'},{now:NOW})).days,30,'at most 30 days; an unknown area means all');
  assert.equal((await readProjectChanges(fakeClient(DB),{days:0},{now:NOW})).days,7);
  const unclear=await readProjectChanges(fakeClient(DB),{project:'Haus'},{now:NOW});
  assert.equal(unclear.status,'project_not_found');assert.ok(unclear.candidates.includes('2601 Wohnhaus Bernried'));
  assert.equal((await readProjectChanges(fakeClient(DB,{fail:['office_projekt_ereignisse']}),{},{now:NOW})).status,'changes_unavailable');
  assert.equal((await readProjectChanges(null,{})).status,'unavailable');
});

test('the morning message gets what others changed in the member\'s own project teams, nothing else',async()=>{
  const sb=fakeClient(DB);
  const lines=await changesForPresence(sb,'u1',ago(48));
  assert.deepEqual(lines.map(x=>x.split(' · ').slice(1).join(' · ')),[
    '2601 Wohnhaus Bernried · Planner · Antonia: «Fliesenmuster anfragen» geändert (fällig 05.12.2026 → 12.12.2026; Spalte Bemusterung → Ausführung)',
    '2601 Wohnhaus Bernried · Liste · KI, bestätigt von Antonia: «Klärungsliste Nr 3» geändert (Status offen → gelöst)'
  ],'own changes (also those the member confirmed) are not news; Höhenweg is not their project');
  const ev=sb.asked.find(x=>x.table==='office_projekt_ereignisse');
  assert.deepEqual(ev.filters.find(f=>f[0]==='in'),['in','project_id',['p1']],'the service client reads only the member\'s teams');
  assert.deepEqual(await changesForPresence(fakeClient(DB),'u9',ago(48)),[],'no team, no changes');
  assert.deepEqual(await changesForPresence(fakeClient(DB,{fail:['office_projekt_ereignisse']}),'u1',ago(48)),[]);
  assert.deepEqual(await changesForPresence(null,'u1',ago(48)),[]);
});

test('presence: only the Office profile reads and mentions the changes, since the member last looked',()=>{
  assert.match(presence,/const cambios=p\.id==='office'\?await changesForPresence\(sb,userId,new Date\(sinceMs\)\.toISOString\(\),8\)\.catch\(\(\)=>\[\]\):\[\];/);
  assert.match(presence,/const sinceMs=Math\.max\(stamp-96\*36e5,Math\.min\(Number\.isFinite\(seenMs\)\?seenMs:stamp-24\*36e5,stamp-14\*36e5\)\);/,'at least the night, at most four days');
  assert.match(presence,/\.\.\.\(cambios\.length\?\{cambios_en_proyectos:cambios\}:\{\}\),/);
  assert.match(presence,/const presenceRules=PRESENCE_INSTRUCTIONS\+\(assistantProfile\.id==='office'\?'\\n'\+OFFICE_PRESENCE_CHANGES:''\);/);
  assert.match(OFFICE_PRESENCE_CHANGES,/^cambios_en_proyectos: /);
  assert.match(OFFICE_PRESENCE_CHANGES,/nunca lo recites/);
  assert.doesNotMatch(OFFICE_PRESENCE_CHANGES,/Gari|Isabella|Romy/,'neutral: it becomes the member\'s assistant');
});

test('collectPresence: the Office material carries the changes; Window never asks the Office tables',async()=>{
  const window=fakeClient({conversations:[{id:'c1',user_id:'u1',app_scope:'isabella'}]});
  const w=await collectPresence(window,'u1',{now:new Date(NOW),profile:'window'});
  assert.equal(w.material.cambios_en_proyectos,undefined);
  assert.ok(!window.asked.some(x=>x.table==='office_projekt_ereignisse'||x.table==='office_project_members'));
  const office=fakeClient({...DB,conversations:[{id:'c1',user_id:'u1',app_scope:'isabella'}],
    isabella_preferences:[{user_id:'u1',preference_key:'presence_seen',value:{at:ago(40)}}]});
  const o=await collectPresence(office,'u1',{now:new Date(NOW),profile:'office',owner:'Edgar'});
  assert.equal(o.material.cambios_en_proyectos.length,2,'since the member last looked (40 hours ago): Antonia\'s two changes');
  assert.match(o.material.cambios_en_proyectos[1],/KI, bestätigt von Antonia: «Klärungsliste Nr 3»/);
  assert.equal(o.hasMaterial,true);
  const since=office.asked.find(x=>x.table==='office_projekt_ereignisse').filters.find(f=>f[0]==='gte')[2];
  assert.equal(since,ago(40));
});

test('every Office chat turn knows the last day\'s changes, also the member\'s own and what a tool\'s AI did on request',async()=>{
  const {recentProjectChanges}=await import('../supabase/functions/_shared/office-tools.mjs');
  const plan={id:9,project_id:'p1',bereich:'terminplan',art:'geaendert',titel:'Terminplan',quelle:'ki',wer:'u1',anzahl:1,created_at:ago(1),updated_at:ago(1),
    details:{v1:{name:'Rohbau',alt:{start:'01.12.',end:'05.12.',name:'Rohbau'},neu:{start:'08.12.',end:'12.12.',name:'Rohbau'}},_anfrage:'Schieb den Rohbau eine Woche nach hinten.'}};
  const sb=fakeClient({...DB,office_projekt_ereignisse:[plan,...EVENTS]});
  const lines=await recentProjectChanges(sb,'u1',{now:NOW});
  assert.equal(lines.length,6,'within 24 hours, at most six, the date set back left out (this stand-in has no RLS)');
  assert.ok(lines.some(x=>/Terminplan · du: «Bemusterung»/.test(x)),'also what the member changed by hand');
  assert.equal(lines[0].split(' · ').slice(1).join(' · '),
    '2601 Wohnhaus Bernried · Terminplan · KI, von dir bestätigt: «Rohbau» 01.12.–05.12. → 08.12.–12.12. (Anfrage: «Schieb den Rohbau eine Woche nach hinten.»)');
  assert.ok(lines.some(x=>/Desktop · KI, von dir bestätigt: «Protokoll Jour fixe\.md» abgelegt/.test(x)),'her own confirmed changes count too');
  const ev=sb.asked.find(x=>x.table==='office_projekt_ereignisse');
  assert.deepEqual(ev.filters,[['gte','updated_at',ago(24)]],'RLS decides the projects');
  assert.deepEqual(await recentProjectChanges(fakeClient(DB,{fail:['office_projekt_ereignisse']}),'u1',{now:NOW}),[]);
  assert.deepEqual(await recentProjectChanges(null,'u1'),[]);
  assert.match(chat,/const officeChangesPending=assistantProfile\.multi_user&&!background&&assistantUserId\n\s+\?recentProjectChanges\(supabaseClient\(req\),assistantUserId\)\.catch\(\(\)=>\[\]\):Promise\.resolve\(\[\]\);/);
  assert.match(chat,/\.\.\.\(officeChanges\.length\?\{cambios_en_proyectos:officeChanges\}:\{\}\),/);
  assert.match(OFFICE_TOOL_RULES,/En el contexto, cambios_en_proyectos ya trae lo del último día \(también lo que la persona pidió a la IA del Terminplan o de la Kostenberechnung, con su petición\)/);
});

// Samantha also learns what changes in the Kostenberechnung and in a project's products (Gari, 29.11.2026: «Paso 3, lo
// que falta: Kosten, Produkte …»). The database writes these events (migration office_kosten_produkte_ereignisse).
test('Kostenberechnung and products read as German lines; a checked AI change names the request',()=>{
  const labels={projects:{p:'2601 Bernried'},people:{u:'Edgar',a:'Antonia'},me:'u'};
  const at={updated_at:'2026-11-29T10:00:00Z',project_id:'p'};
  assert.equal(formatEreignis({...at,wer:'u',quelle:'ki',bereich:'kosten',art:'geaendert',titel:'Kostenberechnung LPH3',details:{
    p2:{name:'KG 352 Parkett',alt:{kg:'352',titel:'Parkett',menge:'80',einheit:'m²',ep:'95'},neu:{kg:'352',titel:'Parkett',menge:'80',einheit:'m²',ep:'110'}},
    p3:{name:'KG 362 Dach',alt:null,neu:{kg:'362',titel:'Dach',betrag:'18000'}},
    'kg:342':{name:'KG 342',alt:{status:'offen'},neu:{status:'entfaellt'}},
    _kostenstand:{alt:'2026-Q3',neu:'2026-Q4'},_anfrage:'Preis aus dem Angebot übernehmen'}},labels),
    '29.11., 11:00 · 2601 Bernried · Kostenberechnung · KI, von dir bestätigt: «KG 352 Parkett»: EP 95 → 110; «KG 362 Dach» neu (Betrag 18000); «KG 342» entfällt; Kostenstand 2026-Q3 → 2026-Q4 (Anfrage: «Preis aus dem Angebot übernehmen»)');
  // Set back within the same 10 minutes: nothing left to say.
  assert.equal(formatEreignis({...at,wer:'a',quelle:'person',bereich:'kosten',art:'geaendert',titel:'Kostenberechnung LPH3',
    details:{p1:{name:'KG 335 Außenwand',alt:{menge:'100'},neu:{menge:'100'}}}},labels),null);
  assert.equal(formatEreignis({...at,wer:'a',quelle:'person',bereich:'kosten',art:'geaendert',titel:'Kostenberechnung LPH3',
    details:{p1:{name:'KG 335 Außenwand',alt:{menge:'100',status:'offen'},neu:{menge:'120',status:'entfaellt'}},_weitere:7}},labels),
    '29.11., 11:00 · 2601 Bernried · Kostenberechnung · Antonia: «KG 335 Außenwand»: Menge 100 → 120; Stand offen → entfällt; und 7 weitere');
  assert.equal(formatEreignis({...at,wer:'a',quelle:'person',bereich:'kosten',art:'neu',titel:'Kostenberechnung LPH3',details:{}},labels),
    '29.11., 11:00 · 2601 Bernried · Kostenberechnung · Antonia: «Kostenberechnung LPH3» neu');
  assert.equal(formatEreignis({...at,wer:'a',quelle:'person',bereich:'produkte',art:'neu',titel:'Parkett Eiche · Bauwerk',details:{code:'PA-01',status:'vorgeschlagen'}},labels),
    '29.11., 11:00 · 2601 Bernried · Produkte · Antonia: «Parkett Eiche · Bauwerk» neu (Code PA-01; Status vorgeschlagen)');
  assert.equal(formatEreignis({...at,wer:'a',quelle:'person',bereich:'produkte',art:'geaendert',titel:'Parkett Eiche · Bauwerk',
    details:{status:{alt:'vorgeschlagen',neu:'freigegeben'},raeume:{alt:null,neu:'Wohnen'}}},labels),
    '29.11., 11:00 · 2601 Bernried · Produkte · Antonia: «Parkett Eiche · Bauwerk» geändert (Status vorgeschlagen → freigegeben; Räume – → Wohnen)');
  assert.equal(formatEreignis({...at,wer:'a',quelle:'person',bereich:'produkte',art:'neu',anzahl:3,titel:'Parkett Eiche · Bauwerk',
    details:{weitere:['Fliese Grau · Agrob','Putz Weiß · Knauf']}},labels),
    '29.11., 11:00 · 2601 Bernried · Produkte · Antonia: 3 Produkte neu: «Parkett Eiche · Bauwerk», «Fliese Grau · Agrob», «Putz Weiß · Knauf»');
  assert.match(OFFICE_TOOL_RULES,/Kostenberechnung, Vergaben, productos del proyecto/);
});

// 20.12.2026 (Gari: «hazlo como propones»): the Vergaben of a project have their own area «vergabe» (until then they were
// written as «kosten» and read as «Kostenberechnung»). The database writes them like the Kostenberechnung: Positionen,
// Angebote (menge) and the proposal (status).
test('Vergaben read as their own area: offers, positions and the proposal, a new Vergabe',()=>{
  const labels={projects:{p:'T-01 Testhaus'},people:{u:'Ich',m:'Mia'},me:'u'};
  const at={updated_at:'2026-12-20T10:00:00Z',project_id:'p'};
  assert.equal(formatEreignis({...at,wer:'m',quelle:'person',bereich:'vergabe',art:'geaendert',titel:'Vergabe Fenster',details:{
    angebote:{name:'Vergabe Fenster: Angebote',alt:{menge:0},neu:{menge:4}},
    vorschlag:{name:'Vergabe Fenster: Vorschlag',alt:null,neu:{status:'Firma A'}}}},labels),
    '20.12., 11:00 · T-01 Testhaus · Vergabe · Mia: «Vergabe Fenster: Angebote»: Menge 0 → 4; «Vergabe Fenster: Vorschlag» neu (Stand Firma A)');
  assert.equal(formatEreignis({...at,wer:'m',quelle:'person',bereich:'vergabe',art:'neu',titel:'Vergabe Fenster',details:{}},labels),
    '20.12., 11:00 · T-01 Testhaus · Vergabe · Mia: «Vergabe Fenster» neu');
  assert.equal(formatEreignis({...at,wer:'m',quelle:'person',bereich:'vergabe',art:'neu',anzahl:2,titel:'Vergabe Fenster',details:{weitere:['Vergabe Türen']}},labels),
    '20.12., 11:00 · T-01 Testhaus · Vergabe · Mia: 2 Vergaben neu: «Vergabe Fenster», «Vergabe Türen»');
});
