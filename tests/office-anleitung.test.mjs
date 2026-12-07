// Office · office_anleitung (07.12.2026). Gari: «si le pregunto a Agnes qué significa la codificación del Planner … o
// cualquier cosa que esté dentro del Office, debe poder decírmela; si le pido ayuda con un punto de LPH 3, que lo haga».
// The assistant reads the Office's own guides (public pages) on demand. Synthetic pages here, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,OFFICE_ANLEITUNGEN,OFFICE_ANLEITUNG_BASIS,
  anleitungAbschnitte,anleitungSuchen,officeAnleitung} from '../supabase/functions/_shared/office-tools.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

const PLANNER=`<html><head><style>.x{}</style><script>var geheim=1</script></head><body>
<h2 id="aufbau">Teil I · Aufbau</h2><p>So arbeitet der Planner LPH 3.</p>
<h3 id="codes">Codes lesen</h3><p>Ein Code hat die Form <code>L3.&lt;Objekt&gt;.&lt;Zustand&gt;</code>. L3 ist die Leistungsphase; PSV ist der Projektstartvermerk.</p>
<h3 id="karten">Karten</h3>
<article class="pl-karte" id="L3.PSV.1"><h4>L3.PSV.1 · Projektstart LPH 3</h4><p>Zweck: Grundlagen und Auftrag klären.</p>
<ol><li id="L3.PSV.1-01">01 Vorplanung freigegeben</li><li id="L3.PSV.1-02">02 Beauftragter Leistungsumfang geprüft &amp; dokumentiert</li></ol></article>
</body></html>`;
const NACHRICHTEN='# Nachrichten\n\nEinleitung.\n\n## Gelesen\n\nEin Chat gilt als gelesen, wenn er offen und sichtbar ist.\n\n## Mitteilungen\n\nNur in den eigenen Zeiten.';
const seite=id=>OFFICE_ANLEITUNGEN.find(s=>s.id===id);

test('the tool: an Office tool, read only, the guides of the Office; the rules say to read before explaining',()=>{
  const t=OFFICE_TOOLS.find(x=>x.name==='office_anleitung');
  assert.ok(t&&OFFICE_TOOL_NAMES.has('office_anleitung'),'Window refuses it like the other Office tools');
  assert.deepEqual(t.parameters.required,['frage']);
  assert.deepEqual(t.parameters.properties.seite.enum,['alle',...OFFICE_ANLEITUNGEN.map(s=>s.id)]);
  assert.equal(OFFICE_ANLEITUNG_BASIS,'https://tbarchitekten.github.io/');
  assert.deepEqual(OFFICE_ANLEITUNGEN.map(s=>s.pfad).slice(0,4),['planner-lph3-hilfe.html','docs/LPH3-AUFGABENBIBLIOTHEK-v0.3.md','terminplan-hilfe.html','kostenberechnung-hilfe.html']);
  assert.match(OFFICE_TOOL_RULES,/^OFFICE · ANLEITUNG: office_anleitung lee las guías del propio Office/);
  assert.match(OFFICE_TOOL_RULES,/no expliques el Office de memoria/);
  assert.match(OFFICE_TOOL_RULES,/trabaja el contenido como una colega del despacho: propón, redacta y calcula, no te limites a describir\./);
  const chat=read('supabase/functions/isabella-chat/index.ts');
  assert.match(chat,/read_project_list:"allow",office_anleitung:"allow",/);
  assert.match(chat,/\}else if\(call\.name==="office_anleitung"\)\{\n\s+\/\/ The Office's own guides[^\n]*\n\s+const result=await officeAnleitung\(args\)\.catch\(\(\)=>\(\{status:"unavailable"\}\)\);/);
});

test('sections: headings and every card and code of a guide; scripts and styles never; Markdown by its headings',()=>{
  const a=anleitungAbschnitte(PLANNER,seite('planner-lph3'));
  assert.ok(!a.some(x=>/geheim|\.x\{/.test(x.text)));
  const codes=a.find(x=>x.titel==='Codes lesen');
  assert.equal(codes.link,'https://tbarchitekten.github.io/planner-lph3-hilfe.html#codes');
  assert.match(codes.text,/Ein Code hat die Form L3\.<Objekt>\.<Zustand> \./);
  const pp=a.find(x=>x.anker==='L3.PSV.1-02');
  assert.deepEqual([pp.text,pp.link],['02 Beauftragter Leistungsumfang geprüft & dokumentiert','https://tbarchitekten.github.io/planner-lph3-hilfe.html#L3.PSV.1-02']);
  assert.ok(a.some(x=>x.anker==='L3.PSV.1'&&/Zweck: Grundlagen und Auftrag klären/.test(x.text)),'the card itself');
  const md=anleitungAbschnitte(NACHRICHTEN,seite('nachrichten'));
  assert.deepEqual(md.map(x=>x.titel),['Nachrichten','Gelesen','Mitteilungen']);
  assert.equal(md[1].link,'https://tbarchitekten.github.io/docs/NACHRICHTEN.md');
});

test('search: an exact code first, then its card; «Codierung» finds how codes are read; nothing for nothing',()=>{
  const a=[...anleitungAbschnitte(PLANNER,seite('planner-lph3')),...anleitungAbschnitte(NACHRICHTEN,seite('nachrichten'))];
  assert.deepEqual(anleitungSuchen(a,'Hilf mir mit dem Punkt L3.PSV.1-02').slice(0,2).map(x=>x.titel),['L3.PSV.1-02','L3.PSV.1']);
  assert.equal(anleitungSuchen(a,'¿Qué significa la codificación del Planner?')[0].titel,'Codes lesen');
  assert.equal(anleitungSuchen(a,'Was bedeutet die Codierung?')[0].titel,'Codes lesen');
  assert.equal(anleitungSuchen(a,'Wann gilt ein Chat als gelesen?')[0].titel,'Gelesen');
  assert.deepEqual(anleitungSuchen(a,'Photovoltaik Wärmepumpe'),[]);
  assert.ok(anleitungSuchen(a,'Planner',{max:2}).length<=2);
});

test('reading: on demand, kept ten minutes, a missing guide does not stop the others, a clear answer when nothing fits',async()=>{
  const aufrufe=[];let uhr=0;
  const fetchImpl=async url=>{aufrufe.push(url);
    if(url.endsWith('planner-lph3-hilfe.html'))return {ok:true,text:async()=>PLANNER};
    if(url.endsWith('NACHRICHTEN.md'))return {ok:true,text:async()=>NACHRICHTEN};
    return {ok:false,status:404,text:async()=>''}};
  const deps={fetchImpl,jetzt:()=>uhr};
  const r=await officeAnleitung({frage:'L3.PSV.1-02',seite:'planner-lph3'},deps);
  assert.equal(r.status,'ok');
  assert.equal(r.treffer[0].link,'https://tbarchitekten.github.io/planner-lph3-hilfe.html#L3.PSV.1-02');
  assert.match(r.hinweis,/Erkläre mit diesen Stellen und gib den Link an\./);
  await officeAnleitung({frage:'Codes',seite:'planner-lph3'},deps);
  assert.equal(aufrufe.filter(u=>u.endsWith('planner-lph3-hilfe.html')).length,1,'cached');
  uhr=601000;
  await officeAnleitung({frage:'Codes',seite:'planner-lph3'},deps);
  assert.equal(aufrufe.filter(u=>u.endsWith('planner-lph3-hilfe.html')).length,2,'read again after ten minutes');
  const alle=await officeAnleitung({frage:'gelesen Chat'},deps);
  assert.equal(alle.status,'ok');
  assert.ok(alle.nicht_erreichbar.includes('Anleitung Terminplan'),'missing guides are named');
  assert.equal((await officeAnleitung({frage:'Photovoltaik',seite:'nachrichten'},deps)).status,'no_match');
  assert.equal((await officeAnleitung({frage:'x',seite:'gibt-es-nicht'},deps)).error,'unknown_guide');
  assert.equal((await officeAnleitung({frage:''},deps)).error,'frage_required');
  assert.equal((await officeAnleitung({frage:'Termin',seite:'terminplan'},{fetchImpl,jetzt:()=>uhr})).status,'unavailable');
});
