// «Was … sich gemerkt hat» in the Office (06.12.2026, Gari: «solo aparecen nombres y no el contexto»): a page (one per
// person or topic) showed only its name. Now the name opens the page as the assistant wrote it, with its kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const personal=readFileSync(new URL('../apps/isabella/office-personal.js',import.meta.url),'utf8');

test('a page keeps its text and kind for the panel',()=>{
  assert.match(personal,/map\(x=>\(\{kind:'entity',id:x\.id,label:x\.name,\n\s+art:String\(x\.entity_type\|\|''\),seite:String\(x\.metadata\.page\)\}\)\)/);
  assert.match(personal,/sb\.from\('isabella_entities'\)\.select\('id,name,entity_type,metadata'\)/,'the kind is already selected');
  assert.match(personal,/const SEITEN_ART=Object\.freeze\(\{gari:'über dich',isabella:'über sich',person:'Person',topic:'Thema',relationship:'Beziehung'\}\);/);
});

test('the name opens the page; text only as textContent; memories and claims stay one line',()=>{
  assert.match(personal,/const seite=t\('details',null,'office-personal-seite'\),kopf=t\('summary',String\(item\.label\)\.slice\(0,200\)\);/);
  assert.match(personal,/if\(SEITEN_ART\[item\.art\]\)kopf\.append\(' ',t\('span',SEITEN_ART\[item\.art\],'office-personal-seite-art'\)\);/,'a space, so the kind is read as its own word');
  assert.match(personal,/seite\.append\(kopf,t\('p',item\.seite\.slice\(0,4000\),'office-personal-seite-text'\)\);line\.appendChild\(seite\);/);
  assert.match(personal,/\}else line\.appendChild\(t\('span',String\(item\.label\)\.slice\(0,1000\)\)\);/);
  assert.doesNotMatch(personal,/innerHTML/,'never HTML from stored text');
  // «Vergessen» stays next to each entry, pages included.
  const zeile=personal.slice(personal.indexOf('for(const item of items){'),personal.indexOf("body.appendChild(t('p','Anzeigen und Vergessen"));
  assert.match(zeile,/const del=t\('button','Vergessen','secondary'\)/);
  assert.match(zeile,/line\.appendChild\(del\);body\.appendChild\(line\);/);
});
