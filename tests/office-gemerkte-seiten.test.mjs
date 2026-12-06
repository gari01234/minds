// «Was … sich gemerkt hat» in the Office (06.12.2026, Gari: «solo aparecen nombres y no el contexto»): a page (one per
// person or topic) showed only its name. Now the name opens the page as the assistant wrote it, with its kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const personal=readFileSync(new URL('../apps/isabella/office-personal.js',import.meta.url),'utf8');

test('a page keeps its text and kind for the panel',()=>{
  // The page itself, not String(page): pages are objects ({resumen, hechos}), which showed «[object Object]».
  assert.match(personal,/map\(x=>\(\{kind:'entity',id:x\.id,label:x\.name,\n\s+art:String\(x\.entity_type\|\|''\),seite:x\.metadata\.page\}\)\)/);
  assert.match(personal,/sb\.from\('isabella_entities'\)\.select\('id,name,entity_type,metadata'\)/,'the kind is already selected');
  assert.match(personal,/const SEITEN_ART=Object\.freeze\(\{gari:'über dich',isabella:'über sich',person:'Person',topic:'Thema',relationship:'Beziehung'\}\);/);
});

test('the name opens the page; text only as textContent; memories and claims stay one line',()=>{
  assert.match(personal,/const seite=t\('details',null,'office-personal-seite'\),kopf=t\('summary',String\(item\.label\)\.slice\(0,200\)\);/);
  assert.match(personal,/if\(SEITEN_ART\[item\.art\]\)kopf\.append\(' ',t\('span',SEITEN_ART\[item\.art\],'office-personal-seite-art'\)\);/,'a space, so the kind is read as its own word');
  assert.match(personal,/seite\.append\(kopf,\.\.\.pageNodes\(item\.seite\)\);line\.appendChild\(seite\);/);
  assert.match(personal,/\}else line\.appendChild\(t\('span',String\(item\.label\)\.slice\(0,1000\)\)\);/);
  assert.doesNotMatch(personal,/innerHTML/,'never HTML from stored text');
  // «Vergessen» stays next to each entry, pages included.
  const zeile=personal.slice(personal.indexOf('for(const item of items){'),personal.indexOf("body.appendChild(t('p','Anzeigen und Vergessen"));
  assert.match(zeile,/const del=t\('button','Vergessen','secondary'\)/);
  assert.match(zeile,/line\.appendChild\(del\);body\.appendChild\(line\);/);
});

test('a page object reads as summary and points with date and state; plain text pages still work',()=>{
  const body=personal.slice(personal.indexOf('function pageNodes(page){'),personal.indexOf('async function ownerMemories('));
  assert.match(body,/if\(typeof page==='string'\)return \[t\('p',page\.slice\(0,4000\),'office-personal-seite-text'\)\];/);
  assert.match(body,/const out=\[\],resumen=String\(page\?\.resumen\|\|''\)\.trim\(\);/);
  assert.match(body,/Array\.isArray\(page\?\.hechos\)\?page\.hechos:\[\]/);
  assert.match(body,/const item=t\('li',String\(h\.texto\)\.trim\(\)\.slice\(0,500\)\);/);
  assert.match(personal,/const FAKT_STAND=Object\.freeze\(\{reemplazado:'überholt',conflicto:'widersprüchlich',incierto:'unsicher'\}\);/);
  assert.match(body,/if\(h\.estado==='reemplazado'\)item\.classList\.add\('ist-ueberholt'\);/);
  assert.doesNotMatch(body,/String\(page\)/,'never stringify the object');
});

test('the rules are text areas that grow with the text; Enter adds the new rule instead of a line break',()=>{
  const body=personal.slice(personal.indexOf('async function renderArbeitsweise('),personal.indexOf("box.appendChild(form);"));
  assert.match(body,/const box=t\('textarea'\);box\.rows=1;box\.maxLength=RULE_MAX;box\.value=value;/);
  assert.match(body,/if\(e\.key==='Enter'&&!e\.shiftKey&&!e\.isComposing\)\{e\.preventDefault\(\);onEnter\?\.\(\)\}/);
  assert.match(body,/const input=ruleBox\(value,'Regel'\);/);
  assert.match(body,/const fresh=ruleBox\('','Neue Regel',addFresh\);/);
  assert.doesNotMatch(body,/t\('input'\)/,'no single-line rule fields left');
  assert.match(personal,/function growBox\(box\)\{if\(!box\?\.isConnected\)return;box\.style\.height='auto';box\.style\.height=\(box\.scrollHeight\+box\.offsetHeight-box\.clientHeight\)\+'px'\}/);
  assert.match(personal,/requestAnimationFrame\(\(\)=>form\.querySelectorAll\('textarea'\)\.forEach\(growBox\)\);/);
  // Saving still reads every rule and the new one.
  assert.match(personal,/const next=\[\.\.\.rows\.map\(x=>x\.value\),fresh\.value\];/);
});

test('a new assistant name renames the pages about it and about the two of them, after saving and when the panel opens',()=>{
  assert.match(personal,/applyName\(\);await alignPageNames\(id\)\.catch\(\(\)=>0\);return assistantName\(\);/);
  assert.match(personal,/await alignPageNames\(id\)\.catch\(\(\)=>0\);\n\s+const \[value,items\]=await Promise\.all\(\[readOwnerPreference\(id\),ownerMemories\(id\)\]\);/);
  const body=personal.slice(personal.indexOf('async function alignPageNames(id){'),personal.indexOf('const t=(tag,'));
  assert.match(body,/\.in\('entity_type',\['isabella','relationship'\]\)\.order\('updated_at',\{ascending:false\}\)/);
  assert.match(body,/update\(\{name,normalized_name:normalizeName\(name\)\}\)\.eq\('id',entry\.id\)\.eq\('user_id',id\)/);
  // The same rule as in the panel: only the whole old name changes; the Spanish «y» becomes «e» before an i sound.
  const code=body.slice(body.indexOf('const esc='),body.indexOf('let renamed=0;'));
  const rename=(name,old,next)=>new Function('old','next','name',code+'return pairName(name);')(old,next,name);
  assert.equal(rename('Edgar y Samantha','Samantha','Agnes'),'Edgar y Agnes');
  assert.equal(rename('Samanthas Seite','Samantha','Agnes'),'Samanthas Seite','not inside another word');
  assert.equal(rename('Gari e Isabella','Isabella','Ana'),'Gari y Ana');
  assert.equal(rename('Edgar y Samantha','Samantha','Ingrid'),'Edgar e Ingrid');
  assert.equal(rename('Edgar y Samantha','Samantha','Hielo'),'Edgar y Hielo','«hie» is not an i sound');
  assert.equal(rename('Anna und Samantha','Samantha','Agnes'),'Anna und Agnes');
  assert.equal(rename('Edgar y Sam (Sam.)','Sam.','Agnes'),'Edgar y Sam (Agnes)');
});
