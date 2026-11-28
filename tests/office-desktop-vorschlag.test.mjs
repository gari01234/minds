// Office (Gari, 28.11.2026): «guardar en el Desktop … siempre como propuesta». A file she generated or a text from
// the conversation, into a project's Desktop; project and folder resolved with the member's own client.
import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopProposal,bindDesktopProposal,desktopFileName,TEXT_LIMIT,OFFICE_TOOLS} from '../supabase/functions/_shared/office-tools.mjs';

function fakeClient(tables){
  return {from(table){
    let rows=[...(tables[table]||[])];
    const q={select(){return q},eq(k,v){rows=rows.filter(r=>r[k]===v);return q},in(k,vs){rows=rows.filter(r=>vs.includes(r[k]));return q},
      order(){return q},limit(n){rows=rows.slice(0,n);return q},
      maybeSingle(){return Promise.resolve({data:rows[0]||null,error:null})},
      then(resolve){resolve({data:rows,error:null})}};
    return q;
  }};
}
const ART='3f0c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const DB={office_projects:[{id:'p1',number:'2601',name:'Wohnhaus Bernried',status:'aktiv'}],
  minds_work_folders:[{id:'f1',project_id:'p1',name:'Protokolle'},{id:'f2',project_id:'p1',name:'Pläne'}],
  minds_artifacts:[{id:ART,title:'Protokoll Jour fixe 02',mime_type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',storage_path:'u1/artefakte/x.docx'}]};

test('the tool takes a generated file or a text, never both, and stays a proposal',()=>{
  const tool=OFFICE_TOOLS.find(t=>t.name==='save_to_desktop');
  assert.deepEqual(tool.parameters.required,['project']);
  assert.match(tool.description,/Always a proposal that the member confirms/);
  const p=desktopProposal({project:' Bernried ',folder:'Protokolle',title:'Notiz',text:'a\r\nb'});
  assert.equal(p.text,'a\nb');assert.equal(p.project_query,'Bernried');
});

test('file names people can read, with the right extension',()=>{
  assert.equal(desktopFileName('Protokoll / Jour fixe 02.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document'),'Protokoll Jour fixe 02.docx');
  assert.equal(desktopFileName('Bemusterung: Bäder','text/markdown'),'Bemusterung Bäder.md');
  assert.equal(desktopFileName('','text/markdown'),'Dokument.md');
  assert.equal(desktopFileName('x'.repeat(300),'text/markdown').length,120);
});

test('a generated file goes into the named folder of the project',async()=>{
  const r=await bindDesktopProposal(fakeClient(DB),desktopProposal({project:'Bernried',folder:'protokolle',artifact_id:ART}));
  assert.equal(r.status,'ok');
  assert.deepEqual(r.proposal,{kind:'desktop_file',action:'create',project_id:'p1',project:'2601 Wohnhaus Bernried',folder_id:'f1',folder:'Protokolle',
    file_name:'Protokoll Jour fixe 02.docx',source:'artifact',artifact_id:ART,artifact_path:'u1/artefakte/x.docx',
    mime_type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
});

test('a text becomes a Markdown document; without a folder it goes to the top of the Desktop',async()=>{
  const r=await bindDesktopProposal(fakeClient(DB),desktopProposal({project:'2601',title:'Bemusterung Bäder',text:'# Bäder\n- Fliesen'}));
  assert.equal(r.status,'ok');
  assert.equal(r.proposal.file_name,'Bemusterung Bäder.md');assert.equal(r.proposal.folder_id,null);
  assert.equal(r.proposal.source,'text');assert.equal(r.proposal.mime_type,'text/markdown');assert.equal(r.proposal.text,'# Bäder\n- Fliesen');
});

test('unclear or impossible requests come back to her instead of being guessed',async()=>{
  const sb=fakeClient(DB);
  assert.equal((await bindDesktopProposal(sb,desktopProposal({project:'Bernried'}))).status,'file_or_text_required');
  assert.equal((await bindDesktopProposal(sb,desktopProposal({project:'Bernried',artifact_id:ART,text:'x'}))).status,'file_or_text_required');
  const long=await bindDesktopProposal(sb,desktopProposal({project:'Bernried',text:'x'.repeat(TEXT_LIMIT+1)}));
  assert.equal(long.status,'text_too_long');
  const folder=await bindDesktopProposal(sb,desktopProposal({project:'Bernried',folder:'Verträge',text:'x'}));
  assert.equal(folder.status,'folder_not_found');assert.deepEqual(folder.candidates,['Protokolle','Pläne']);
  assert.equal((await bindDesktopProposal(sb,desktopProposal({project:'Bernried',artifact_id:'kein-uuid'}))).status,'artifact_not_found');
  assert.equal((await bindDesktopProposal(sb,desktopProposal({project:'Bernried',artifact_id:'00000000-0000-4000-8000-000000000000'}))).status,'artifact_not_found');
  assert.equal((await bindDesktopProposal(sb,desktopProposal({project:'Haus',text:'x'}))).status,'project_not_found');
});
