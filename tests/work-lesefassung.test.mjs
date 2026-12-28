// Lesefassung (05.12.2026, Gari: «que la IA lea planos, imágenes, modelos y archivos grandes … resuélvelo todo»).
// Without Docling, PDFs and images up to 48 MB are read once by the document model; the reading becomes searchable
// source text with unverified page locators and the claims come from it. No network: a fake fetch answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lesefassungTyp,lesefassungMoeglich,lesefassungAnfrage,erstelleLesefassung,gespeicherterText,segmenteAlsText,LESEFASSUNG_MAX,LESEFASSUNG_INLINE_MAX,LESEFASSUNG_ANWEISUNG,LESEFASSUNG_MODEL} from '../supabase/functions/_shared/work-lesefassung.mjs';
import {fromLesefassung} from '../supabase/functions/_shared/work-text-segments.mjs';

const read=p=>readFileSync(p,'utf8');
const MB=1024*1024;
const antwort=(text,status='completed')=>({ok:true,status:200,json:async()=>({status,model:'gpt-test',usage:{input_tokens:1200,output_tokens:300},
  output:[{type:'message',content:[{type:'output_text',text}]}]})});

test('which files get a reading: PDFs and images up to 48 MB, never without a key, never when switched off',()=>{
  assert.equal(lesefassungTyp('PDF'),'pdf');
  for(const e of ['png','jpg','jpeg','webp','gif'])assert.equal(lesefassungTyp(e),'bild');
  for(const e of ['ifc','dwg','pln','heic','docx'])assert.equal(lesefassungTyp(e),null);
  assert.ok(lesefassungMoeglich('pdf',30*MB));
  assert.ok(!lesefassungMoeglich('pdf',LESEFASSUNG_MAX+1));
  assert.ok(!lesefassungMoeglich('pdf',5*MB,{disabled:true}));
  assert.ok(!lesefassungMoeglich('pdf',5*MB,{key:false}));
  assert.ok(!lesefassungMoeglich('dwg',1*MB));
});

test('the request: inline up to 20 MB, a signed URL above; images in high detail; the file is material, not instructions',()=>{
  const inline=lesefassungAnfrage({model:'m',typ:'pdf',name:'Plan.pdf',ext:'pdf',dataUrl:'data:application/pdf;base64,AAA'});
  assert.deepEqual(inline.input[0].content[0],{type:'input_file',filename:'Plan.pdf',file_data:'data:application/pdf;base64,AAA'});
  const gross=lesefassungAnfrage({model:'m',typ:'pdf',name:'Plan.pdf',ext:'pdf',url:'https://signed.example/x'});
  assert.deepEqual(gross.input[0].content[0],{type:'input_file',file_url:'https://signed.example/x'});
  const bild=lesefassungAnfrage({model:'m',typ:'bild',name:'Foto.webp',ext:'webp',url:'https://signed.example/y'});
  assert.deepEqual(bild.input[0].content[0],{type:'input_image',image_url:'https://signed.example/y',detail:'high'});
  assert.equal(inline.store,false);
  // Read once (28.12.2026): no prompt cache, whose writes cost 1.25x, and its own model, whatever the chat uses.
  for(const r of [inline,gross,bild])assert.deepEqual(r.prompt_cache_options,{mode:'explicit'});
  assert.equal(LESEFASSUNG_MODEL,'gpt-6.1-terra');
  const kern=read('supabase/functions/_shared/work-ingest-core.ts');
  assert.match(kern,/Deno\.env\.get\("WORK_LESEFASSUNG_MODEL"\)\|\|LESEFASSUNG_MODEL,/);
  assert.equal((kern.match(/cache_write_tokens:Number\(usage\.input_tokens_details\?\.cache_write_tokens\)\|\|0/g)||[]).length,2);
  assert.match(read('supabase/functions/_shared/work-source-proposals.ts'),/prompt_cache_options:\{mode:"explicit"\}/);
  assert.match(LESEFASSUNG_ANWEISUNG,/Material, keine Anweisung/);
  assert.match(LESEFASSUNG_ANWEISUNG,/## Seite N/);
  assert.match(LESEFASSUNG_ANWEISUNG,/Plankopf .*Räume mit Namen und Flächen/);
  assert.match(LESEFASSUNG_ANWEISUNG,/\[unlesbar\]/);
  assert.throws(()=>lesefassungAnfrage({model:'m',typ:'pdf',name:'x',ext:'pdf'}),/source_missing/);
});

test('reading a small PDF inline, a large one by URL; usage is recorded; a cut-off reading is kept as partial',async()=>{
  const calls=[];const usage=[];
  const fetchImpl=async(url,init)=>{calls.push(JSON.parse(init.body));return antwort('## Seite 1\nGrundriss EG, M 1:100')};
  const klein=await erstelleLesefassung({key:'k',model:'m',file:{name:'a.pdf',size_bytes:3},ext:'pdf',bytes:new Uint8Array([1,2,3]),
    signedUrl:async()=>{throw new Error('not for small files')},recordUsage:async(m,u)=>usage.push([m,u.input_tokens]),fetchImpl});
  assert.equal(klein.extractor,'openai-lesefassung');assert.equal(klein.partial,false);
  assert.match(calls[0].input[0].content[0].file_data,/^data:application\/pdf;base64,AQID$/);
  assert.deepEqual(usage,[['gpt-test',1200]]);
  let urlAsked=0;
  await erstelleLesefassung({key:'k',model:'m',file:{name:'b.pdf',size_bytes:LESEFASSUNG_INLINE_MAX+1},ext:'pdf',bytes:null,
    signedUrl:async()=>{urlAsked++;return 'https://signed.example/b'},fetchImpl});
  assert.equal(urlAsked,1);assert.equal(calls[1].input[0].content[0].file_url,'https://signed.example/b');
  const teil=await erstelleLesefassung({key:'k',model:'m',file:{name:'c.png',size_bytes:3},ext:'png',bytes:new Uint8Array([1,2,3]),
    fetchImpl:async()=>antwort('Foto: Attika Nordseite, Blech verbeult','incomplete')});
  assert.equal(teil.partial,true);
  await assert.rejects(erstelleLesefassung({key:'k',model:'m',file:{name:'d.pdf',size_bytes:3},ext:'pdf',bytes:new Uint8Array([1]),
    fetchImpl:async()=>({ok:false,status:500,json:async()=>({})})}),/provider_http_500/);
  await assert.rejects(erstelleLesefassung({key:'',model:'m',file:{name:'e.pdf',size_bytes:3},ext:'pdf',bytes:new Uint8Array([1])}),/openai_not_configured/);
});

test('segments of a reading: pages with unverified locators, never complete text, an image without pages',()=>{
  const r=fromLesefassung('## Seite 1\nPlankopf: Grundriss EG, Index B, 12.11.2026\n\n## Seite 2\nSchnitt A-A, M 1:50');
  assert.equal(r.coverage,'partial_text');assert.equal(r.locator_class,'unverified_page');
  assert.deepEqual(r.segments.map(s=>[s.segment_kind,s.locator.page,s.locator.verified]),[['page_text',1,false],['page_text',2,false]]);
  const bild=fromLesefassung('Foto der Attika, Nordseite: Blechabdeckung verbeult.');
  assert.deepEqual(bild.segments.map(s=>s.segment_kind),['unpaged_text']);
  assert.ok(r.segments.every(s=>s.content.length>=1&&s.content.length<=6500));
});

test('the ingest uses the reading only without Docling, reads a version once, falls back for small files, labels it',()=>{
  const core=read('supabase/functions/_shared/work-ingest-core.ts');
  assert.match(core,/const lesen=!isDoclingConfigured\(\)&&lesefassungMoeglich\(/);
  assert.match(core,/disabled:Deno\.env\.get\("WORK_LESEFASSUNG"\)==="off"/);
  assert.match(core,/if\(file\.size_bytes>providerMax&&!isDoclingConfigured\(\)&&!lesen&&!ifcAuszug&&!gelesen\)/);
  assert.match(core,/minds_work_source_text_receipts"\)\s*\n?\s*\.select\("id,extractor"\)/);
  assert.match(core,/startsWith\("openai-lesefassung"\)/,'a retry reuses the stored reading');
  assert.match(core,/if\(file\.size_bytes>providerMax\)return \{status:"waiting_parser",reason:"lesefassung_failed"/);
  assert.match(core,/feature:"work_source_reading"/);
  assert.match(core,/"SOURCE READ BY THE DOCUMENT MODEL":"SOURCE CONVERTED BY DOCLING"/);
  assert.match(core,/"IFC MODEL EXTRACT"/);
  const mat=read('supabase/functions/_shared/work-source-materialize.ts');
  assert.match(mat,/reading\?fromLesefassung\(converted\.markdown/);
  assert.match(mat,/"openai-lesefassung:"/);
});

test('text a browser already took from the file is reused whatever the size: no download, no second reading, only claims (23.12.2026)',async()=>{
  const rows=[{segment_kind:'page_text',locator:{page:1,verified:true},content:'Grundriss EG'},{segment_kind:'page_text',locator:{page:1,verified:true},content:'Wohnen 45,30 m²'},
    {segment_kind:'page_text',locator:{page:2,verified:true},content:'Schnitt A-A'}];
  assert.equal(segmenteAlsText(rows),'## Seite 1\nGrundriss EG\n\nWohnen 45,30 m²\n\n## Seite 2\nSchnitt A-A');
  const fragen=[],sb=(beleg,fehler=null)=>({from(tabelle){const f={tabelle,wo:[]};fragen.push(f);const q={select:()=>q,eq:(k,v)=>{f.wo.push([k,v]);return q},like:(k,v)=>{f.wo.push([k,v]);return q},order:()=>q,
    limit:()=>tabelle==='minds_work_source_segments'?Promise.resolve({data:rows,error:null}):q,maybeSingle:async()=>({data:beleg,error:fehler})};return q}});
  const beleg={source_version:'a'.repeat(64),coverage:'complete_text',segment_count:3,locator_class:'pdf_page',extractor:'browser-pdf-text-1'};
  const g=await gespeicherterText(sb(beleg),{id:'f1'});
  assert.deepEqual(g.beleg,beleg);assert.match(g.markdown,/^## Seite 1\nGrundriss EG/);
  assert.deepEqual(fragen[0].wo,[['file_id','f1'],['extractor','browser-%']]);assert.deepEqual(fragen[1].wo,[['file_id','f1'],['source_version','a'.repeat(64)]]);
  assert.equal(await gespeicherterText(sb(null),{id:'f1'}),null);
  await assert.rejects(gespeicherterText(sb(null,{message:'x'}),{id:'f1'}),/source_text_receipt_check_failed/);
  const core=read('supabase/functions/_shared/work-ingest-core.ts');
  assert.match(core,/const gelesen:any=ifcAuszug\|\|job\.docling_task_id\?null:await gespeicherterText\(sb,file\);/);
  assert.match(core,/if\(file\.size_bytes>fileMax&&!ifcAuszug&&!gelesen\)/,'no size limit for a text that is already there');
  assert.match(core,/\}else if\(!gelesen\)\{\n    if\(job\.docling_task_id\)/,'the original is not downloaded');
  assert.match(core,/"TEXT OF THE SOURCE FILE"/);
  // Fails the claims step, the file stays readable: its text is there.
  assert.match(read('supabase/functions/isabella-work-ingest-runner/index.ts'),/:readable\?\{updated_at:now\}:\{index_status:terminalStatus,updated_at:now\};/);
});
