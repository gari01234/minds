// Samantha bench (04.12.2026, Gari: «conversaciones ficticias … comparar y mejorar … sin reglas sobre reglas»; y memoria).
// Without a model: the conversations assemble as an Office turn, every variant really changes what it says it changes,
// and nothing real is in the scenarios (the repository is public).
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {SAMANTHA_SCENARIOS} from './bench/samantha-scenarios.mjs';
import {VARIANTS,checkVariants,ENTWUERFE_VERSTEHEN} from './bench/samantha-variants.mjs';

test('the conversations assemble for every variant, without a model',()=>{
  const out=execFileSync(process.execPath,['scripts/bench-samantha.mjs','--dry-run'],{encoding:'utf8'});
  const r=JSON.parse(out);
  assert.equal(r.problems,undefined,JSON.stringify(r.problems));
  assert.equal(r.results.assembly.length,SAMANTHA_SCENARIOS.length);
  assert.ok(r.results.assembly.every(a=>a.variants.every(v=>v.instructions_chars>20000&&v.tools>40)));
});

test('train and holdout, memory and more than e-mails',()=>{
  const ids=SAMANTHA_SCENARIOS.map(s=>s.id);
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(SAMANTHA_SCENARIOS.filter(s=>s.group==='holdout').length>=5);
  assert.ok(SAMANTHA_SCENARIOS.some(s=>s.turns.length>=3),'a fact said turns earlier');
  assert.ok(SAMANTHA_SCENARIOS.some(s=>/zwischen_tagen/.test(s.id)),'memory across days');
  assert.ok(SAMANTHA_SCENARIOS.some(s=>/erfunden|kein_/.test(s.id)),'not inventing a memory');
  assert.ok(SAMANTHA_SCENARIOS.filter(s=>!/entwurf/.test(JSON.stringify(s.reference))&&!s.turns.some(t=>/escr[ií]b|contesta|respuesta/i.test(t.message))).length>=6,'not only e-mails');
});

test('the variants change one thing each and production is imported, not copied',()=>{
  assert.deepEqual(checkVariants(),[]);
  assert.ok(VARIANTS.verstehen.rules.includes(ENTWUERFE_VERSTEHEN));
  assert.doesNotMatch(ENTWUERFE_VERSTEHEN,/Es grüßt Sie|Hallo Max|solo una o dos frases/);
  assert.equal(VARIANTS.verstehen.rules.replace(ENTWUERFE_VERSTEHEN,'').length<VARIANTS.produktion.rules.length,true);
  assert.equal(VARIANTS.verstehen_tief.deepAfterDraft,true);
  assert.match(readFileSync('supabase/functions/isabella-chat/index.ts','utf8'),/note:ENTWURF_GEZEIGT\}/,'the engine and the bench use the same note');
});

test('nothing real in the scenarios',()=>{
  const src=readFileSync('tests/bench/samantha-scenarios.mjs','utf8')+readFileSync('tests/bench/samantha-variants.mjs','utf8');
  // «Gari» (the owner of this repository) appears in the notes on who asked for what, as everywhere in Window.
  for(const w of ['Edgar','Titus','Bernhard','Antonia','Nataliia','Yvonne','Regina','Bernried','Höhenweg','Reichenau','Flei','Neumaier','Erco','Barit','iGuzzini','Lasnig','Andreas'])
    assert.ok(!new RegExp('\\b'+w+'\\b').test(src),w);
});
