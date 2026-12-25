// Office · read_vorschriften (25.12.2026). Building law from the official wording the Office keeps: the assistant looks it up, cites the
// article and never recalls a rule. The engine only cleans the request; the Office function office-werkzeug-lesen checks every sentence
// against the wording in force. Window never gets the tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,vorschriftenAnfrage} from '../supabase/functions/_shared/office-tools.mjs';
import {profileTools} from '../supabase/functions/_shared/assistant-profile.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const chat=read('supabase/functions/isabella-chat/index.ts');

test('one read tool for building law, only in the Office; a question is enough, a project is optional',()=>{
  assert.ok(OFFICE_TOOL_NAMES.has('read_vorschriften'),'Window refuses it like the other Office tools');
  const t=OFFICE_TOOLS.find(x=>x.name==='read_vorschriften');
  assert.deepEqual(t.parameters.required,['frage']);
  assert.deepEqual(Object.keys(t.parameters.properties),['frage','project','land','gebaeudeklasse','vergleich','haus']);
  assert.match(t.description,/never from memory/);
  assert.match(t.description,/«ab» means decided, in force from that day; «bis» means in force until that day\./);
  // What the Office answers since 25.12.2026: the project's house, calculated dates, court decisions, the services of a Leistungsphase.
  for(const x of [/am_haus says what follows for that house, aendert_sich in it what is decided differently from a known day on/,/«Fristen Bauantrag 11\.01\.2027»\) returns the calculated dates \(termine\)/,/«Urteile Dachterrasse» for court decisions/,/«HOAI Anlage 10 LPH 3»/])assert.match(t.description,x);
  assert.match(t.description,/No Bebauungsplan, no Satzungen, no DIN texts\. Read-only\.$/);
  assert.deepEqual(profileTools([t],'office','Alex Beispiel').map(x=>x.name),['read_vorschriften'],'the Office profile does not filter it out');
});

test('the request is cleaned before it leaves the engine',()=>{
  assert.deepEqual(vorschriftenAnfrage({frage:'  Höhe   Geländer ',project:' 2701 ',land:' Bayern ',gebaeudeklasse:'4',vergleich:true,werkzeug:'controlling',extra:1}),
    {werkzeug:'vorschriften',frage:'Höhe Geländer',project:'2701',land:'Bayern',gebaeudeklasse:4,vergleich:true},'the tool name is fixed: nothing else can be read through it');
  assert.deepEqual(vorschriftenAnfrage({frage:'x'.repeat(500),gebaeudeklasse:9,vergleich:'ja'}),{werkzeug:'vorschriften',frage:'x'.repeat(200)});
  assert.deepEqual(vorschriftenAnfrage({gebaeudeklasse:2.5}),{werkzeug:'vorschriften',frage:''});
  assert.deepEqual(vorschriftenAnfrage({frage:'Haus prüfen',haus:' hoehe:9.8,wohnungen:8 '}),{werkzeug:'vorschriften',frage:'Haus prüfen',haus:'hoehe:9.8,wohnungen:8'});
  assert.equal(vorschriftenAnfrage({frage:'x',haus:'a'.repeat(900)}).haus.length,300);
  assert.deepEqual(vorschriftenAnfrage(null),{werkzeug:'vorschriften',frage:''});
});

test('without a question nothing is called; an outage never turns into a rule from memory',()=>{
  assert.match(chat,/\}else if\(call\.name==="read_vorschriften"\)\{[\s\S]{0,260}const anfrage=vorschriftenAnfrage\(args\);\n\s+const result=anfrage\.frage\?await readOfficeWerkzeug\(req,anfrage,"Say you could not read the Vorschriften right now; never state a rule from memory instead\."\)/);
  assert.match(chat,/read_project_werkzeug:"allow",read_vorschriften:"allow"\n\};/);
  assert.match(chat,/if\(call\.name==="read_vorschriften"\)sourceTainted=true;/,'what comes back is data for this turn, never her memory');
});

test('rules: look it up before stating it, answer with sentence and citation, say what the Office does not have',()=>{
  assert.match(OFFICE_TOOL_RULES,/OFFICE · VORSCHRIFTEN: read_vorschriften da las reglas del Baurecht/);
  assert.match(OFFICE_TOOL_RULES,/Úsalo antes de afirmar, confirmar o corregir una regla, también cuando la persona cita una de memoria; nunca respondas de memoria\./);
  assert.match(OFFICE_TOOL_RULES,/su cita completa \(«Art\. 33 Abs\. 2 BayBO»\): la app la convierte en un enlace al texto\./);
  assert.match(OFFICE_TOOL_RULES,/Si una regla lleva «ab» o «bis», di desde o hasta qué día vale\./);
  assert.match(OFFICE_TOOL_RULES,/am_haus dice lo que resulta para esa casa: empieza por ahí.*lo que está «offen» no lo decidas tú.*Los días de un plazo salen de termine, nunca de tu cuenta/);
  assert.match(OFFICE_TOOL_RULES,/no asesoría jurídica\./);
  assert.match(read('apps/isabella/ai.js'),/read_vorschriften:\['⚖️ \{Wer\} liest in den Vorschriften …','Vorschriften gelesen'\]/);
});
