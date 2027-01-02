// Office · read_notizbuch and note_to_notizbuch (02.01.2027). The member's own Notizbuch: what they read, marked and think. The assistant
// looks it up when they speak about it and keeps a thought for them after a card. The engine only cleans the request; the Office function
// office-werkzeug-lesen reads with the member's own session. Window never gets the tools.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,notizbuchAnfrage,gedankeProposal} from '../supabase/functions/_shared/office-tools.mjs';
import {profileTools} from '../supabase/functions/_shared/assistant-profile.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const chat=read('supabase/functions/isabella-chat/index.ts');

test('two tools, only in the Office: reading needs nothing, a thought needs its words',()=>{
  for(const n of ['read_notizbuch','note_to_notizbuch'])assert.ok(OFFICE_TOOL_NAMES.has(n),n+': Window refuses it like the other Office tools');
  const lesen=OFFICE_TOOLS.find(x=>x.name==='read_notizbuch'),schreiben=OFFICE_TOOLS.find(x=>x.name==='note_to_notizbuch');
  assert.deepEqual([lesen.parameters.required,Object.keys(lesen.parameters.properties)],[undefined,['suche','text','ab_absatz','aehnlich','worin']]);
  assert.deepEqual(schreiben.parameters.required,['gedanke']);
  assert.match(lesen.description,/private to the member/);assert.match(lesen.description,/not on your own in project work/);assert.match(lesen.description,/Marked does not mean agreed/);assert.match(lesen.description,/Read-only\.$/);
  assert.match(lesen.description,/understands kinds, colours, times and moods/);assert.deepEqual(lesen.parameters.properties.worin.enum,['alles','inhalt','stimmung','licht','farbe','aufbau']);
  assert.doesNotMatch(lesen.description+OFFICE_TOOL_RULES.slice(OFFICE_TOOL_RULES.indexOf('OFFICE · NOTIZBUCH')),/Sof[ií]a/,'the notebook\'s assistant has no name');
  assert.match(schreiben.description,/not summarised, not improved/);assert.match(schreiben.description,/Always a proposal the member confirms\.$/);
  assert.deepEqual(profileTools([lesen,schreiben],'office','Alex Beispiel').map(x=>x.name),['read_notizbuch','note_to_notizbuch'],'the Office profile does not filter them out');
});

test('the request is cleaned before it leaves the engine; nothing else can be read through it',()=>{
  assert.deepEqual(notizbuchAnfrage({suche:'  Tür   Wand ',werkzeug:'controlling',person:'x'}),{werkzeug:'notizbuch',suche:'Tür Wand'});
  assert.deepEqual(notizbuchAnfrage({text:' Simmel Brücke und Tür ',ab_absatz:'7'}),{werkzeug:'notizbuch',text:'Simmel Brücke und Tür',ab_absatz:7});
  assert.deepEqual(notizbuchAnfrage({ab_absatz:7}),{werkzeug:'notizbuch'},'a paragraph needs its text');
  assert.deepEqual(notizbuchAnfrage({text:'x'.repeat(900),ab_absatz:-2}),{werkzeug:'notizbuch',text:'x'.repeat(200)});
  assert.deepEqual(notizbuchAnfrage(null),{werkzeug:'notizbuch'});
  const link='https://office.example/notizbuch.html?ansicht=buch&ding=aaaaaaaa-0000-4000-8000-000000000001';
  assert.deepEqual(notizbuchAnfrage({aehnlich:link,worin:'licht'}),{werkzeug:'notizbuch',aehnlich:link,worin:'licht'});
  assert.deepEqual(notizbuchAnfrage({aehnlich:link,worin:'preis'}),{werkzeug:'notizbuch',aehnlich:link},'an unknown sense means in everything');
  assert.deepEqual(notizbuchAnfrage({aehnlich:link,text:'Die Tür'}),{werkzeug:'notizbuch',text:'Die Tür'},'a text that is named is opened');
});

test('a thought stays as it was said and waits for the card; without words she asks',()=>{
  assert.deepEqual(gedankeProposal({gedanke:'  Die Tür spricht.\r\nDie Wand schweigt. '}),{kind:'notizbuch_gedanke',action:'create',gedanke:'Die Tür spricht.\nDie Wand schweigt.'});
  assert.equal(gedankeProposal({gedanke:'x'.repeat(9000)}).gedanke.length,8000);
  for(const leer of [null,{},{gedanke:'  '}])assert.equal(gedankeProposal(leer).status,'thought_required');
  assert.match(chat,/if \(name === "note_to_notizbuch"\) return gedankeProposal\(a\);/);
  assert.match(chat,/read_notizbuch:"allow",note_to_notizbuch:"confirm"\n\};/,'reading is free, writing is a card');
});

test('reading goes through the Office function with the member\'s session; an outage never becomes an invented note',()=>{
  assert.match(chat,/\}else if\(call\.name==="read_notizbuch"\)\{[\s\S]{0,200}readOfficeWerkzeug\(req,notizbuchAnfrage\(args\),"Say you could not open the Notizbuch right now; never guess what the member marked or wrote\."\)/);
  assert.match(chat,/if\(call\.name==="read_notizbuch"\)sourceTainted=true;/,'texts others wrote are data for this turn');
});

test('rules: only when they speak about it, in their words, and nothing leaves the Notizbuch unasked',()=>{
  const r=OFFICE_TOOL_RULES;
  assert.match(r,/OFFICE · NOTIZBUCH: «Mein Notizbuch» es la libreta del Office: textos sobre arquitectura para todos, y lo que cada persona subraya, comenta, piensa, reúne \(fotos, páginas de papel, croquis, enlaces, por temas\)/);
  assert.match(r,/no lo abras por tu cuenta en asuntos de un proyecto\./);assert.match(r,/Nunca le atribuyas una idea que no haya escrito o dicho\./);
  assert.match(r,/Nada de su Notizbuch pasa a un proyecto, a una tarea, a un mensaje o al Projektwissen sin que lo pida\./);
});

test('the app names both steps and the waiting card',()=>{
  const ai=read('apps/isabella/ai.js');
  assert.match(ai,/read_notizbuch:\['📓 \{Wer\} schlägt in deinem Notizbuch nach …','Notizbuch gelesen'\]/);assert.match(ai,/note_to_notizbuch:\['📓 \{Wer\} bereitet den Gedanken vor …','Gedanke vorbereitet'\]/);
  assert.match(read('apps/isabella/turn-integrity.js'),/if\(p\.kind==='notizbuch_gedanke'\)return 'Vorschlag: Gedanke in dein Notizbuch · Bestätigung ausstehend\.';/);
});
