// Does a script call something that does not exist? Until 24.12.2026 no check reported this: since September the Planner did
// not open any more as soon as a task carried a picture, because two functions it called were never written.
import test from 'node:test';
import assert from 'node:assert/strict';
import {missingMembers, parser, scriptsOnly, sources, unknownNames} from '../scripts/check-names.mjs';

const ts=parser(),skip=ts?false:'typescript is not here (GitHub installs it before this test)';
const js=(p,text)=>({p,text,server:p.startsWith('supabase')}),names=l=>l.map(f=>f.datei+' '+f.name);
// Known: these functions are not called any more since Isabella's own messages come from the server (phase 1, step 8).
const UNUSED=['apps/isabella/app.js normalizeText'];

test('GitHub has the parser, otherwise nobody would check here',()=>{
  assert.ok(ts||!process.env.NAMES_REQUIRED,'typescript is missing in verify.yml');
});

test('No script calls a name that does not exist',{skip},()=>{
  const l=sources();assert.ok(l.length>130,'pages and server: '+l.length);
  assert.ok(l.some(q=>q.p==='apps/isabella/work.js')&&l.some(q=>q.p.endsWith('.html'))&&l.some(q=>q.server&&q.p.endsWith('.ts')));
  assert.deepEqual([...new Set(names(unknownNames(ts,l)))],UNUSED);
});

test('No script calls a member one of our modules does not offer',{skip},()=>{
  const r=missingMembers(ts,sources());assert.deepEqual(names(r.funde),[]);assert.ok(r.genau/r.module>.7,r.genau+' of '+r.module);
});

test('The check reports both, also behind «?.» and through short names, and is silent where all is well',{skip},()=>{
  const module=js('module.js',"(function(root,make){const api=make();root.MINDS_PROBE=api;api.later=1})(globalThis,function(){const on=()=>1;return Object.freeze({on,off(){return 2}})});");
  assert.deepEqual(names(unknownNames(ts,[js('a.js','function f(){return missing(1)}\nf()'),js('b.js',"if(typeof maybe==='function')maybe();document.title=location.href"),js('supabase/functions/x/index.ts','const n:number=1;Deno.serve(()=>new Response(String(n+gone)))')])),['a.js missing','supabase/functions/x/index.ts gone']);
  assert.deepEqual(names(missingMembers(ts,[module,js('a.js','window.MINDS_PROBE.on();window.MINDS_PROBE?.away?.()'),js('b.js','const P=window.MINDS_PROBE;P.off();P.later;P.lost()'),js('c.js','const p=()=>window.MINDS_PROBE;p()?.on();p()?.never?.()')]).funde),['a.js MINDS_PROBE.away','b.js MINDS_PROBE.lost','c.js MINDS_PROBE.never']);
  assert.equal(scriptsOnly('x.html','<p>Text</p>\n<script>\ngo()\n</script>').split('\n')[2],'go()');
});
