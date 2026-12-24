// Dateien vor dem Hochladen (05.12.2026, Gari: «que la IA lea planos, imágenes, modelos … resuélvelo todo»).
// IFC: the browser writes a Modellauszug into the file's metadata and the engine reads only that; HEIC becomes JPEG
// where the browser can decode it; DWG/PLN get a hint. Fictitious model, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const P=createRequire(import.meta.url)('../apps/isabella/datei-vorbereitung.js');
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ifc=`ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');
FILE_NAME('Haus Lumen.ifc','2026-11-12T10:15:00',('Architekt'),('Musterbuero'),'IFC Engine','Testprogramm 1.0','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1= IFCPROJECT('0a',$,'Haus Lumen',$,$,'Neubau Einfamilienhaus',$,$,$);
#2= IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#10= IFCBUILDING('0b',$,'Geb\\X2\\00E4\\X0\\ude A',$,$,$,$,$,.ELEMENT.,$,$,$);
#20= IFCBUILDINGSTOREY('0c',$,'EG',$,$,$,$,$,.ELEMENT.,0.);
#21= IFCBUILDINGSTOREY('0d',$,'OG',$,$,$,$,$,.ELEMENT.,3100.);
#30= IFCSPACE('0e',$,'0.01',$,$,$,$,'Wohnen ''gro\\S\\_''',.ELEMENT.,.INTERNAL.,$);
#31= IFCSPACE('0f',$,'1.01',$,$,$,$,'Schlafen',.ELEMENT.,.INTERNAL.,$);
#40= IFCQUANTITYAREA('NetFloorArea',$,$,32.5,$);
#41= IFCQUANTITYAREA('GrossFloorArea',$,$,35.,$);
#42= IFCELEMENTQUANTITY('0g',$,'BaseQuantities',$,$,(#41,#40));
#43= IFCRELDEFINESBYPROPERTIES('0h',$,$,$,(#30),#42);
#44= IFCQUANTITYAREA('NetFloorArea',$,$,14.25,$);
#45= IFCELEMENTQUANTITY('0i',$,'BaseQuantities',$,$,(#44));
#46= IFCRELDEFINESBYPROPERTIES('0j',$,$,$,(#31),#45);
#50= IFCRELAGGREGATES('0k',$,$,$,#20,(#30));
#51= IFCRELAGGREGATES('0l',$,$,$,#21,(#31));
#60= IFCWALL('0m',$,'Wand',$,$,$,$,$,$);
#61= IFCWALL('0n',$,'Wand',$,$,$,$,$,$);
#62= IFCWINDOW('0o',$,'F1',$,'Fenster 1,26 x 1,51',$,$,$,1510.,1260.,$,$,$);
#63= IFCDOOR('0p',$,'T1',$,'Tuer 1,01 x 2,13',$,$,$,2135.,1010.,$,$,$);
#70= IFCRELCONTAINEDINSPATIALSTRUCTURE('0q',$,$,$,(#60,#62,#63),#20);
#71= IFCRELCONTAINEDINSPATIALSTRUCTURE('0r',$,$,$,(#61),#21);
#80= IFCMATERIAL('Stahlbeton',$,$);
#81= IFCMATERIAL('Ziegel',$,$);
#82= IFCPROPERTYSINGLEVALUE('Raumnummer',$,IFCLABEL('0.01'),$);
ENDSEC;
END-ISO-10303-21;
`;
const teile=(s,n=97)=>{const out=[];for(let i=0;i<s.length;i+=n)out.push(s.slice(i,i+n));return out};

test('STEP values: strings with escapes, references, lists, typed values, enums, null',()=>{
  assert.deepEqual(P.parseArgs("'a',$,(#1,#2),IFCLABEL('x'),.T.,3.5,'it''s'"),['a',null,['#1','#2'],{typ:'IFCLABEL',wert:['x']},'.T.',3.5,"it's"]);
  assert.equal(P.decodeStep('Geb\\X2\\00E4\\X0\\ude'),'Gebäude');
  assert.equal(P.decodeStep('gro\\S\\_'),'groß');
});

test('the Modellauszug: header, project, storeys with heights in metres, rooms with net areas, elements, materials',async()=>{
  const md=await P.ifcAuszug(teile(ifc),{name:'Haus Lumen.ifc'});
  assert.match(md,/^# IFC-Modellauszug: Haus Lumen\.ifc/);
  assert.match(md,/Schema IFC4 · erstellt mit Testprogramm 1\.0 · exportiert 2026-11-12/);
  assert.match(md,/Projekt: Haus Lumen \(Neubau Einfamilienhaus\) · Gebäude: Gebäude A/);
  assert.match(md,/- EG \(\+0,00 m\): Räume 1, Wände 1, Fenster 1, Türen 1/);
  assert.match(md,/- OG \(\+3,10 m\): Räume 1, Wände 1/);
  assert.match(md,/- EG · 0\.01 · Wohnen 'groß' – 32,50 m²/,'net area wins over gross area');
  assert.match(md,/Summe der angegebenen Raumflächen: 46,75 m² \(2 von 2 Räumen mit Fläche\)/);
  assert.match(md,/- Fenster 1,26 x 1,51: 1/);
  assert.match(md,/## Materialien\nStahlbeton, Ziegel/);
  assert.match(md,/Geometrie ist nicht ausgewertet/);
  assert.equal(md,await P.ifcAuszug([ifc],{name:'Haus Lumen.ifc'}),'chunk boundaries do not change the result');
  await assert.rejects(P.ifcAuszug([''],{name:'leer.ifc'}),/ifc_leer/);
});

test('preparing files: IFC gets the extract, HEIC without a decoder stays and says so, DWG gets a hint, others pass',async()=>{
  const datei=(name,inhalt='x')=>({name,type:'',size:inhalt.length,lastModified:1,text:async()=>inhalt});
  const m=await P.vorbereiten(datei('Haus Lumen.ifc',ifc));
  assert.equal(m.metadata.ifc_auszug_version,1);assert.match(m.metadata.ifc_auszug,/Wohnen 'groß'/);
  const h=await P.vorbereiten(datei('IMG_0001.HEIC'));
  assert.equal(h.file.name,'IMG_0001.HEIC');assert.match(h.hinweis,/HEIC nicht umwandeln/);
  assert.match((await P.vorbereiten(datei('Grundriss.dwg'))).hinweis,/als PDF oder das Modell als IFC/);
  assert.deepEqual((await P.vorbereiten(datei('Plan.pdf'))).metadata,{});
  assert.ok(P.AUSZUG_MAX<=40000);
});

test('the Desktop upload uses the preparation, stores its metadata and shows its hints',async()=>{
  const work=read('apps/isabella/work.js');
  const start=work.indexOf('async function uploadFiles(list){'),end=work.indexOf('async function openFile(');
  const rows=[],statuses=[];
  const fn=vm.runInNewContext('('+work.slice(start,end)+')',{
    getSession:async()=>({user:{id:'owner'}}),project:{id:'p',client_key:'k'},folderId:null,
    sb:{storage:{from:()=>({upload:async()=>({error:null})})},from:()=>({insert:async row=>{rows.push(row);return {error:null}}})},
    setStatus:s=>statuses.push(s),safeName:s=>s,sourceKind:()=>'document',renderDesktop:async()=>{},Date,Math,Promise,
    globalThis:{MINDS_DATEI_VORBEREITUNG:{vorbereiten:async f=>f.name.endsWith('.ifc')?{file:f,metadata:{ifc_auszug:'# Auszug'}}:{file:f,metadata:{},hinweis:'Hinweis zu '+f.name}}}
  });
  await fn([{name:'m.ifc',type:'',size:3,lastModified:5},{name:'p.dwg',type:'',size:3,lastModified:6}]);
  assert.equal(JSON.stringify(rows.map(r=>r.metadata)),JSON.stringify([{last_modified:5,ifc_auszug:'# Auszug'},{last_modified:6}]));
  assert.match(statuses.at(-1),/2 archivos guardados en Desktop\. Hinweis zu p\.dwg/);
  const html=read('apps/isabella/index.html'),sw=read('apps/isabella/sw.js');
  assert.ok(html.indexOf('datei-vorbereitung.js?v=1')<html.indexOf('work.js?v=37'));
  assert.ok(sw.includes("'./datei-vorbereitung.js?v=1'"));
});

test('the engine reads an IFC only through its extract and never downloads the model',()=>{
  const core=read('supabase/functions/_shared/work-ingest-core.ts');
  assert.match(core,/if\(ext==="ifc"&&!ifcAuszug\)return \{status:"waiting_parser",reason:"needs_ifc_auszug"/);
  assert.match(core,/if\(file\.size_bytes>fileMax&&!ifcAuszug&&!gelesen\)/);
  assert.match(core,/bytes=new TextEncoder\(\)\.encode\(ifcAuszug\)/);
  assert.match(core,/extractor:"ifc-auszug"/);
  const mat=read('supabase/functions/_shared/work-source-materialize.ts');
  assert.match(mat,/"gif","ifc"\]\.includes\(extension\)/);
  assert.match(mat,/"ifc-auszug-v1"/);
});
