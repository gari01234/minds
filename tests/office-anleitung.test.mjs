// Office · office_anleitung (07.12.2026). Gari: «si le pregunto a Agnes qué significa la codificación del Planner … o
// cualquier cosa que esté dentro del Office, debe poder decírmela; si le pido ayuda con un punto de LPH 3, que lo haga».
// The assistant reads the Office's own guides (public pages) on demand. Synthetic pages here, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,OFFICE_ANLEITUNGEN,OFFICE_ANLEITUNG_BASIS,OFFICE_ANLEITUNGEN_LISTE,
  anleitungAbschnitte,anleitungSuchen,anleitungenAusListe,officeAnleitungen,officeAnleitung} from '../supabase/functions/_shared/office-tools.mjs';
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
  // 20.12.2026: the guides come from the Office's own list, so «seite» is any id of that list, not a fixed enum.
  assert.equal(t.parameters.properties.seite.type,'string');
  assert.equal(t.parameters.properties.seite.enum,undefined);
  assert.match(t.description,/So arbeitet das Office/);
  assert.match(t.description,/The list of guides comes from the Office, so a new guide is found here by itself\./);
  assert.equal(OFFICE_ANLEITUNG_BASIS,'https://tbarchitekten.github.io/');
  assert.equal(OFFICE_ANLEITUNGEN_LISTE,'anleitungen.json');
  assert.deepEqual(OFFICE_ANLEITUNGEN.map(s=>s.pfad).slice(0,4),['planner-lph3-hilfe.html','docs/LPH3-AUFGABENBIBLIOTHEK-v0.3.md','terminplan-hilfe.html','kostenberechnung-hilfe.html']);
  for(const id of ['system','planner-lph5','aufgabenbibliothek-lph5','vergabe','aufgabenbibliothek-lph67','bauzeitenplan','lv','pages'])
    assert.ok(seite(id),'the fallback list knows '+id);
  assert.deepEqual(anleitungenAusListe({anleitungen:OFFICE_ANLEITUNGEN}),OFFICE_ANLEITUNGEN,'the fallback passes its own checks');
  assert.match(OFFICE_TOOL_RULES,/^OFFICE · ANLEITUNG: office_anleitung lee las guías del propio Office, todas/);
  assert.match(OFFICE_TOOL_RULES,/«So arbeitet das Office» \(seite system\) explica cómo se conectan las herramientas/);
  assert.match(OFFICE_TOOL_RULES,/Antes de proponer algo que toca varias herramientas, lee cómo se conectan/);
  assert.match(OFFICE_TOOL_RULES,/no expliques el Office de memoria/);
  // The guides are German: a question in Spanish finds the Spanish connector notes instead (seen 20.12.2026).
  assert.match(OFFICE_TOOL_RULES,/busca con las palabras alemanas del Office: las guías están en alemán/);
  assert.match(t.parameters.properties.frage.description,/^What to look up, in German words as the Office uses them/);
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

// 20.12.2026 (Gari: «Agnes debería (¡) poder leer todos los Anleitungen que hay»): the Office keeps the list of its guides
// (anleitungen.json); a guide it adds is read without a change in the engine.
test('the list of the Office: every entry checked; addresses stay on the Office site; nothing usable is null',()=>{
  const l=anleitungenAusListe({anleitungen:[
    {id:'system',titel:'So arbeitet das Office',pfad:'docs/OFFICE-SYSTEM.md'},
    {id:'neu-lph9',titel:'  Anleitung   LPH 9 ',pfad:'planner-lph9-hilfe.html'},
    {id:'system',titel:'doppelt',pfad:'docs/X.md'},
    {id:'Gross',titel:'Großbuchstaben',pfad:'a.md'},
    {id:'ohne-titel',titel:'',pfad:'a.md'},
    {id:'fremd',titel:'Fremde Seite',pfad:'https://example.org/a.html'},
    {id:'protokoll',titel:'Protokoll',pfad:'//example.org/a.md'},
    {id:'hoch',titel:'Nach oben',pfad:'../geheim.md'},
    {id:'mitte',titel:'In der Mitte',pfad:'docs/../x.md'},
    {id:'versteckt',titel:'Versteckt',pfad:'docs/.env.md'},
    {id:'skript',titel:'Skript',pfad:'app/app.js'},
    {id:'leer',titel:'Leerzeichen',pfad:'docs/a b.md'},
    {id:'zahl',titel:1,pfad:'a.md'},
    'kein Objekt',null
  ]});
  assert.deepEqual(l.map(s=>[s.id,s.titel,s.pfad]),[['system','So arbeitet das Office','docs/OFFICE-SYSTEM.md'],['neu-lph9','Anleitung LPH 9','planner-lph9-hilfe.html'],['zahl','1','a.md']]);
  assert.ok(Object.isFrozen(l)&&Object.isFrozen(l[0]));
  assert.equal(anleitungenAusListe({anleitungen:[{id:'x',titel:'a',pfad:'a.md'}]}),null,'an id needs two characters');
  assert.equal(anleitungenAusListe({anleitungen:[]}),null);
  assert.equal(anleitungenAusListe({}),null);
  assert.equal(anleitungenAusListe(null),null);
  const viele=Array.from({length:120},(_,i)=>({id:'a'+i,titel:'A'+i,pfad:'a'+i+'.md'}));
  assert.equal(anleitungenAusListe({anleitungen:viele}).length,80);
});

test('reading with the list of the Office: its guides are read; without it the fallback, tried again after a minute',async()=>{
  const LISTE=JSON.stringify({version:1,anleitungen:[
    {id:'nachrichten',titel:'Nachrichten',pfad:'docs/NACHRICHTEN.md'},
    {id:'neu',titel:'Neue Anleitung',pfad:'docs/NEU.md'}]});
  const NEU='# Neue Anleitung\n\n## Vergabe\n\nDer Preisspiegel vergleicht die Angebote je Position.';
  let liste={ok:true,text:async()=>LISTE};const aufrufe=[];let uhr=50_000_000;
  const fetchImpl=async url=>{aufrufe.push(url);
    if(url===OFFICE_ANLEITUNG_BASIS+'anleitungen.json')return liste;
    if(url.endsWith('docs/NEU.md'))return {ok:true,text:async()=>NEU};
    if(url.endsWith('NACHRICHTEN.md'))return {ok:true,text:async()=>NACHRICHTEN};
    return {ok:false,status:404,text:async()=>''}};
  const deps={fetchImpl,jetzt:()=>uhr};
  const r=await officeAnleitung({frage:'Preisspiegel Angebote'},deps);
  assert.equal(r.status,'ok');
  assert.equal(r.treffer[0].link,'https://tbarchitekten.github.io/docs/NEU.md');
  assert.equal(r.nicht_erreichbar,undefined,'only the guides of the list are read');
  assert.ok(!aufrufe.some(u=>u.endsWith('terminplan-hilfe.html')));
  assert.equal((await officeAnleitung({frage:'Preisspiegel',seite:'neu'},deps)).status,'ok','an id of the list');
  assert.deepEqual((await officeAnleitung({frage:'x',seite:'terminplan'},deps)).guides,['nachrichten','neu'],'unknown ids name the list');
  assert.equal(aufrufe.filter(u=>u.endsWith('anleitungen.json')).length,1,'the list is kept ten minutes');
  uhr+=601000;liste={ok:false,status:404,text:async()=>''};
  assert.deepEqual((await officeAnleitungen(deps)).map(s=>s.id),OFFICE_ANLEITUNGEN.map(s=>s.id),'without the list: the fallback');
  uhr+=30000;liste={ok:true,text:async()=>LISTE};
  assert.equal((await officeAnleitungen(deps)).length,OFFICE_ANLEITUNGEN.length,'the fallback is kept a minute');
  uhr+=31000;
  assert.deepEqual((await officeAnleitungen(deps)).map(s=>s.id),['nachrichten','neu'],'then the list is read again');
  uhr+=601000;liste={ok:true,text:async()=>'{kein JSON'};
  assert.equal((await officeAnleitungen(deps)).length,OFFICE_ANLEITUNGEN.length,'broken JSON: the fallback');
  uhr+=61000;liste={ok:true,text:async()=>JSON.stringify({anleitungen:[{id:'boese',titel:'x',pfad:'https://example.org/x.md'}]})};
  assert.equal((await officeAnleitungen(deps)).length,OFFICE_ANLEITUNGEN.length,'nothing usable: the fallback');
  uhr+=61000;
  const wirft=async url=>{if(url.endsWith('anleitungen.json'))throw new Error('offline');return fetchImpl(url)};
  assert.equal((await officeAnleitungen({fetchImpl:wirft,jetzt:()=>uhr})).length,OFFICE_ANLEITUNGEN.length,'no network: the fallback');
});

test('codes of every library: LPH 5 and LPH 6–7, also the codes of an Abgabe (L5.A5.AUS-02), win as exactly as LPH 3',()=>{
  const S={id:'planner-lph5',titel:'Anleitung Planner LPH 5',pfad:'planner-lph5-hilfe.html'};
  const LPH5=`<h3 id="codes">Codes lesen</h3><p>L5 ist die Leistungsphase.</p>
<article class="pl-karte" id="L5.A5.AUS"><h4>L5.A5.AUS · Ausführungsstand übergeben</h4><ol><li id="L5.A5.AUS-02">02 Prüfstand an den Auftraggeber</li></ol></article>
<article class="pl-karte" id="L5.GRL.1"><h4>L5.GRL.1 · Grundlagenvermerk</h4><ol><li id="L5.GRL.1-02">02 Baugenehmigung liegt vor</li></ol></article>
<article class="pl-karte" id="L6.VTP.1"><h4>L6.VTP.1 · Vergabeterminplan</h4><ol><li id="L6.VTP.1-03">03 Bindefristen eingetragen</li></ol></article>`;
  const a=anleitungAbschnitte(LPH5,S);
  assert.deepEqual(anleitungSuchen(a,'Hilf mir mit L5.A5.AUS-02',{max:2}).map(x=>x.titel),['L5.A5.AUS-02','L5.A5.AUS']);
  assert.equal(anleitungSuchen(a,'Was heißt L5.GRL.1-02?',{max:1})[0].link,'https://tbarchitekten.github.io/planner-lph5-hilfe.html#L5.GRL.1-02');
  assert.equal(anleitungSuchen(a,'L6.VTP.1-03',{max:1})[0].titel,'L6.VTP.1-03');
});
