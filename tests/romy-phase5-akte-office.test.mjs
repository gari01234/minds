import test from 'node:test';
import {officeIngestAuthorized} from '../supabase/functions/_shared/office-akte-access.mjs';
import assert from 'node:assert/strict';
import {
  PFLEGE_INSTRUCTIONS,OFFICE_PFLEGE_INSTRUCTIONS,trustedPflegeWorkflow,
  trustedOfficePflegeWorkflow,officeAkteProposals,collectOfficeAkteSources,
  runOfficeAktePflege,failureCode
} from '../supabase/functions/_shared/akte-pflege.mjs';

const P='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const Q='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const A='11111111-1111-4111-8111-111111111111';
const B='22222222-2222-4222-8222-222222222222';

function fakeClient(rows){
  const seen=[];
  return {seen,from(table){
    const filters=[];
    const q={
      select(columns){seen.push({table,columns});return q},
      eq(k,v){filters.push(x=>x[k]===v);return q},
      in(k,v){filters.push(x=>v.includes(x[k]));return q},
      gt(k,v){filters.push(x=>x[k]>v);return q},
      order(){return q},limit(){return q},
      then(resolve,reject){return Promise.resolve({data:(rows[table]||[]).filter(x=>filters.every(f=>f(x))),error:null}).then(resolve,reject)}
    };
    return q;
  }};
}
test('Office Akte reads indexed project materials only, not another project or private thread',async()=>{
  const files=[
    {id:'file-p',user_id:A,project_id:P,name:'Fixture P.pdf',source_kind:'pdf',index_status:'indexed',updated_at:'2026-11-08T09:00:00Z',metadata:{}},
    {id:'file-q',user_id:B,project_id:Q,name:'Fixture Q.pdf',source_kind:'pdf',index_status:'indexed',updated_at:'2026-11-08T09:00:00Z',metadata:{}},
    {id:'private',user_id:A,project_id:P,name:'Private.txt',source_kind:'text',index_status:'indexed',updated_at:'2026-11-08T09:00:00Z',metadata:{visibility:'private'}}
  ];
  const sb=fakeClient({minds_work_files:files,minds_work_source_segments:[
    {file_id:'file-p',project_id:P,source_version:'a'.repeat(64),segment_no:0,content:'Termin laut fiktiver Quelle: 2026-11-15.',locator:{page:2}},
    {file_id:'file-q',project_id:Q,source_version:'b'.repeat(64),segment_no:0,content:'Nicht im Projekt P',locator:{page:3}}
  ]});
  const result=await collectOfficeAkteSources(sb,P,'2026-11-01T00:00:00Z');
  assert.deepEqual(result.map(x=>x.datei),['Fixture P.pdf']);
  assert.deepEqual(result[0].seiten,[2]);
  assert.doesNotMatch(JSON.stringify(result),/Projekt Q|Nicht im Projekt P/);
  assert.ok(sb.seen.every(x=>!['conversations','conversation_messages','minds_work_threads'].includes(x.table)));
  assert.match(sb.seen.find(x=>x.table==='minds_work_source_segments').columns,/locator/);
  assert.doesNotMatch(sb.seen.find(x=>x.table==='minds_work_source_segments').columns,/metadata/);
});
test('Only explicitly dated, source-grounded claims become unconfirmed proposals',()=>{
  const source={id:'file-p',source_version:'a'.repeat(64),datei:'Fixture P.pdf',text:'Frist für den Test ist der 15.11.2026. Die Entscheidung liegt noch nicht vor.'};
  const output=officeAkteProposals({
    fristen:[
      {titel:'Testfrist',datum:'2026-11-15',quelle:'Fixture P.pdf',grund:'Explizit genannt',zitat:'Frist für den Test ist der 15.11.2026.'},
      {titel:'Verfälschter Termin',datum:'2026-11-16',quelle:'Fixture Q.pdf',grund:'Nicht vorhanden',zitat:'Verfälschte Quelle'},
      {titel:'Ohne Quellenangabe',datum:'2026-11-16',quelle:'Fixture P.pdf',zitat:''}
    ],
    entscheidungen:[{titel:'Freigabe',quelle:'Fixture P.pdf',zitat:'Die Entscheidung liegt noch nicht vor.'}]
  },[source],['Freigabe']);
  assert.equal(output.length,1);
  assert.equal(output[0].memory_type,'deadline');
  assert.equal(output[0].source_file_id,'file-p');
  assert.equal(output[0].date,'2026-11-15');
  assert.equal(output[0].quote,'Frist für den Test ist der 15.11.2026.');
});
// 24.12.2026: a proposed task had no kind and no source, so no screen of the Office ever showed it; and an old contract brought its old deadlines.
test('A proposal names its file, a task keeps its due date, and what is over is not proposed any more',()=>{
  const source={id:'file-p',source_version:'a'.repeat(64),datei:'Vertrag.pdf',text:'Abgabe am 15.11.2026. Abnahme am 20.01.2027. Bitte die Unterlagen bis 12.01.2027 nachreichen.'};
  const found={fristen:[{titel:'Abgabe',datum:'2026-11-15',quelle:'Vertrag.pdf',grund:'',zitat:'Abgabe am 15.11.2026.'},{titel:'Abnahme',datum:'2027-01-20',quelle:'Vertrag.pdf',grund:'',zitat:'Abnahme am 20.01.2027.'}],
    aufgaben:[{titel:'Unterlagen nachreichen',faellig:'2027-01-12',quelle:'vertrag.pdf',grund:'Steht im Vertrag.',zitat:'Bitte die Unterlagen bis 12.01.2027 nachreichen.'}]};
  const out=officeAkteProposals(found,[source],[],'2026-12-24');
  assert.deepEqual(out.map(x=>[x.memory_type,x.title,x.date,x.due,x.source_name]),[['deadline','Abnahme','2027-01-20',null,'Vertrag.pdf'],['commitment','Unterlagen nachreichen',null,'2027-01-12','Vertrag.pdf']]);
  assert.equal(officeAkteProposals(found,[source],[],'2027-01-20').length,2,'on the day itself it still counts');
});
test('Office Pflege uses German-neutral instructions and its own OIDC, Window untouched',()=>{
  assert.match(PFLEGE_INSTRUCTIONS,/Isabella/);
  assert.match(OFFICE_PFLEGE_INSTRUCTIONS,/KI-Assistenz für gemeinsam berechtigte Office-Projektakten/);
  assert.doesNotMatch(OFFICE_PFLEGE_INSTRUCTIONS,/Gari|Isabella|Spanisch/);
  const office={repository:'TBArchitekten/tbarchitekten.github.io',ref:'refs/heads/main',
    workflow_ref:'TBArchitekten/tbarchitekten.github.io/.github/workflows/romy-akte-pflege.yml@refs/heads/main',event_name:'schedule',run_id:'12345'};
  assert.equal(trustedOfficePflegeWorkflow(office),true);
  assert.equal(trustedOfficePflegeWorkflow({...office,repository:'gari01234/minds'}),false);
  assert.equal(trustedOfficePflegeWorkflow({...office,ref:'refs/heads/test'}),false);
  assert.equal(trustedPflegeWorkflow(office),false);
});
test('Office Akte never writes anything for projects with no active team',async()=>{
  const rows={
    office_projects:[{id:P,name:'Projekt P',status:'aktiv'}],
    office_project_members:[{project_id:P,user_id:A}],
    office_members:[{user_id:A,is_active:false}]
  };
  const sb=fakeClient(rows);
  sb.rpc=()=>{throw Error('must not claim an inactive project')};
  const r=await runOfficeAktePflege({sb,callModel:async()=>{throw Error('must not call model')},now:new Date('2026-11-08T12:00:00Z')});
  assert.equal(r.ok,true);
  assert.equal(r.model_runs,0);
  assert.deepEqual(r.projects,[{status:'no_active_team'}]);
});

// Until 24.12.2026 a failed night left only «error»: last_run_at kept the last good pass, and nobody could say what had happened.
test('A failed night keeps its reason as a fixed word, the material waits, and a good night clears it',async()=>{
  const state=[{project_id:P,last_run_at:'2026-12-01T03:30:00Z',metadata:{proposal_count:2}}],usage=[],logs=[];
  const rows={office_projects:[{id:P,name:'Geheimer Projektname',status:'aktiv'}],office_project_members:[{project_id:P,user_id:A}],office_members:[{user_id:A,is_active:true}],office_romy_akte_maintenance_state:state,minds_work_memory:[],
    minds_work_files:[{id:'file-p',user_id:A,project_id:P,name:'Vertrag.pdf',source_kind:'pdf',index_status:'indexed',updated_at:'2026-12-20T09:00:00Z',metadata:{}}],
    minds_work_source_segments:[{file_id:'file-p',project_id:P,source_version:'a'.repeat(64),segment_no:0,content:'Frist: 15.01.2027',locator:{page:1}}]};
  const sb={rpc:async()=>({data:true,error:null}),from(table){
    const filters=[];let patch=null;
    const hit=()=>(rows[table]||[]).filter(x=>filters.every(f=>f(x)));
    const q={select(){return q},order(){return q},limit(){return q},eq(k,v){filters.push(x=>x[k]===v);return q},in(k,v){filters.push(x=>v.includes(x[k]));return q},gt(k,v){filters.push(x=>x[k]>v);return q},
      insert(x){if(table==='minds_ai_usage')usage.push(x);return q},update(x){patch=x;return q},
      async maybeSingle(){return {data:hit()[0]||null,error:null}},
      then(ok,no){const l=hit();if(patch)for(const x of l)Object.assign(x,patch);return Promise.resolve({data:l,error:null}).then(ok,no)}};
    return q;
  }};
  const night=(callModel,day)=>runOfficeAktePflege({sb,callModel,now:new Date('2026-12-'+day+'T02:30:00Z'),log:(...x)=>logs.push(x)});
  const quota=Object.assign(Error('model_failed:You exceeded your current quota for «Geheimer Projektname»'),{payload:{model:'m',usage:{input_tokens:5,output_tokens:0}}});
  assert.equal((await night(async()=>{throw quota},'21')).ok,false);
  assert.deepEqual([state[0].last_status,state[0].last_run_at,state[0].metadata],['error','2026-12-01T03:30:00Z',{proposal_count:2,error:{code:'model_credit',at:'2026-12-21T02:30:00.000Z'}}]);
  assert.deepEqual(logs,[['office_akte_pflege_failed','model_credit']]);assert.doesNotMatch(JSON.stringify([state,logs]),/Geheim|quota for/,'neither the log nor the state quotes anything');
  assert.equal(usage.length,1,'what the failed call used is counted');
  let written=[];const from=sb.from;sb.from=t=>{const q=from(t);if(t==='minds_work_memory')q.insert=rows=>{written=rows;return q};return q};
  await night(async()=>({value:{aufgaben:[{titel:'Unterlagen schicken',faellig:'2027-01-12',quelle:'Vertrag.pdf',grund:'Steht im Vertrag.',zitat:'Frist: 15.01.2027'}]},payload:{}}),'22');
  assert.deepEqual([state[0].last_status,state[0].last_run_at,state[0].metadata],['ok','2026-12-22T02:30:00.000Z',{proposal_count:1}]);
  assert.deepEqual(written.map(x=>[x.memory_type,x.status,x.metadata.author_kind,x.metadata.kind,x.metadata.faellig,x.metadata.quelle,x.metadata.source_quote]),[['commitment','proposed','system','aufgabe','2027-01-12','Vertrag.pdf','Frist: 15.01.2027']]);
  // Nothing new any more: an earlier failure must not stay either.
  state[0].metadata={proposal_count:1,error:{code:'timeout',at:'x'}};await night(async()=>{throw Error('no call without material')},'23');assert.deepEqual([state[0].last_status,state[0].metadata],['nothing_new',{proposal_count:1}]);
});
test('The reason is one of a few words',()=>{
  const e=(m,x={})=>failureCode(Object.assign(Error(m),x));
  assert.deepEqual([e('model_failed:Rate limit reached'),e('model_failed:503'),e('model_failed:400'),e('model_failed:200',{payload:{status:'incomplete'}}),e('The operation was aborted due to timeout'),e('x',{name:'TimeoutError'}),e('office_akte_register_unavailable'),e('Vertrag.pdf ist kaputt'),failureCode(undefined)],
    ['model_busy','model_busy','model_failed','model_incomplete','timeout','timeout','office_akte_register_unavailable','unknown','unknown']);
  let s;try{JSON.parse('{')}catch(x){s=x}assert.equal(failureCode(s),'model_answer_unreadable');
});

test('Office Docling ingestion rejects revoked member, wrong project and foreign files',async()=>{
  const job={project_id:P,user_id:A,file_id:'file-p'};
  const make=(memberActive=true,fileUser=A,projectStatus='aktiv',teamAllowed=true)=>{
    const data={
      office_project_members:teamAllowed?[{project_id:P,user_id:A}]:[],
      office_members:[{user_id:A,is_active:memberActive}],
      office_projects:[{id:P,status:projectStatus}],
      minds_work_files:[{id:'file-p',user_id:fileUser,project_id:P}]
    };
    const sb={from(table){
      const filters=[];
      const q={select(){return q},eq(k,v){filters.push(x=>x[k]===v);return q},
        async maybeSingle(){return {data:(data[table]||[]).find(x=>filters.every(f=>f(x)))||null,error:null}}};
      return q;
    }};
    return sb;
  };
  assert.equal(await officeIngestAuthorized(make(),job),true);
  assert.equal(await officeIngestAuthorized(make(false),job),false);
  assert.equal(await officeIngestAuthorized(make(true,A,'archiviert'),job),false);
  assert.equal(await officeIngestAuthorized(make(true,A,'aktiv',false),job),false);
  assert.equal(await officeIngestAuthorized(make(true,B),job),false);
  assert.equal(await officeIngestAuthorized(make(),{...job,project_id:Q}),false);
  assert.equal(await officeIngestAuthorized(make(),{...job,file_id:'another'}),false);
});
