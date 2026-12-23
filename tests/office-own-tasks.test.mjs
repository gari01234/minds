// Whose tasks does the assistant speak about? (23.12.2026) In the Office the rule of «Heute»: responsible, or created with nobody responsible. In
// Window the queries stay exactly as they were. The filters on the team are those of PostgREST; the Office checks them against a real one in its CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ownTasks,ownTaskIds} from '../supabase/functions/_shared/own-tasks.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ANNA='anna',BEN='ben';
const TASKS=[{id:'t1',user_id:ANNA,title:'Assigned by Anna to Ben',due_date:'2027-01-12',team:[BEN]},{id:'t2',user_id:ANNA,title:'Anna, nobody responsible',due_date:'2027-01-14',team:[]},{id:'t3',user_id:ANNA,title:'Anna and Ben together',due_date:'2027-01-11',team:[ANNA,BEN]},
  {id:'t4',user_id:BEN,title:'Ben, no date',due_date:null,team:[]},{id:'t5',user_id:BEN,title:'Done',due_date:'2027-01-02',team:[BEN],completed_at:'2027-01-03'}];
// As much of PostgREST as these queries use; calls keeps what was asked.
function db(rows=TASKS,fail=''){
  const calls=[];
  const from=table=>{assert.equal(table,'isabella_tasks');const q={cols:'',f:[]},step=(name,...a)=>{q.f.push([name,...a]);return b};
    const b={select:c=>{q.cols=c;return b},eq:(...a)=>step('eq',...a),is:(...a)=>step('is',...a),lt:(...a)=>step('lt',...a),order:(...a)=>step('order',...a),limit:(...a)=>step('limit',...a),
      then:(ok,no)=>{calls.push(q);const inner=/team:minds_work_task_assignees!minds_work_task_assignees_task_id_fkey!inner\(person_id\)$/.test(q.cols),empty=/team:minds_work_task_assignees!minds_work_task_assignees_task_id_fkey\(\)$/.test(q.cols);
        if(fail&&(fail==='inner')===inner)return Promise.resolve({data:null,error:{message:'down'}}).then(ok,no);
        let l=rows.filter(r=>q.f.every(([n,c,v])=>n==='eq'?c==='team.person_id'?(assert.ok(inner),r.team.includes(v)):r[c]===v:n==='is'?c==='team'?(assert.ok(empty),!r.team.length):(r[c]??null)===v:n==='lt'?r[c]!==null&&r[c]<v:true));
        const lim=q.f.find(([n])=>n==='limit')?.[1];l=l.sort((a,b)=>String(a.due_date||'9').localeCompare(String(b.due_date||'9'))).slice(0,lim??99);
        return Promise.resolve({data:l.map(({user_id:_u,team,...r})=>inner||empty?{...r,team:inner?team.map(p=>({person_id:p})):[]}:r),error:null}).then(ok,no)}};
    return b};
  return {from,calls};
}
const open=q=>q.is('completed_at',null).order('due_date',{ascending:true}),office={multi_user:true};

test('Office: a member hears of what they are responsible for, whoever typed it, and not of what they handed on',async()=>{
  const ben=await ownTasks(db(),BEN,office,'id,title,due_date',open,40);assert.deepEqual(ben.data.map(t=>t.id),['t3','t1','t4'],'the nearest first, without a date last');
  const anna=await ownTasks(db(),ANNA,office,'id,title,due_date',open,40);assert.deepEqual(anna.data.map(t=>t.id),['t3','t2']);
  assert.ok(ben.data.every(t=>!('team' in t)),'the team does not leak into what the model reads');
  assert.deepEqual((await ownTasks(db(),BEN,office,'id,title,due_date',open,2)).data.map(t=>t.id),['t3','t1'],'the limit counts both parts together');
  assert.deepEqual((await ownTasks(db(),BEN,office,'id,title,due_date',q=>open(q).lt('due_date','2027-01-12'),20)).data.map(t=>t.id),['t3'],'shape filters each part');
});
test('A failed part is an error, never half a list; Window asks exactly as before',async()=>{
  for(const part of ['inner','created'])assert.deepEqual(await ownTasks(db(TASKS,part),BEN,office,'id',open),{data:null,error:{message:'down'}});
  const d=db(),r=await ownTasks(d,ANNA,{multi_user:false},'id,title,due_date',open,20);assert.equal(r.data.length,3,'what the owner typed');
  assert.deepEqual(d.calls.map(c=>[c.cols,c.f]),[['id,title,due_date',[['eq','user_id',ANNA],['is','completed_at',null],['order','due_date',{ascending:true}],['limit',20]]]]);
});
test('In a list of everybody\'s tasks, which are mine; without an answer nothing is claimed',async()=>{
  const sb=error=>({from:t=>{assert.equal(t,'minds_work_task_assignees');return {select:c=>{assert.equal(c,'task_id,person_id');return {in:async(k,ids)=>{assert.equal(k,'task_id');return error?{data:null,error}:{data:TASKS.filter(x=>ids.includes(x.id)).flatMap(x=>x.team.map(p=>({task_id:x.id,person_id:p}))),error:null}}}}}}});
  assert.deepEqual([...await ownTaskIds(sb(),BEN,TASKS)].sort(),['t1','t3','t4','t5']);assert.deepEqual([...await ownTaskIds(sb(),ANNA,TASKS)].sort(),['t2','t3']);
  assert.deepEqual([...await ownTaskIds(sb(),ANNA,[])],[]);assert.equal(await ownTaskIds(sb({message:'down'}),ANNA,TASKS),null);
  const chat=read('supabase/functions/isabella-chat/index.ts');assert.match(chat,/if\(office\)\{\n\s+const owner=[^\n]+\n\s+own=await ownTaskIds\(sb,owner\?\.id\|\|"",\[\.\.\.\(tasks\|\|\[\]\),\.\.\.\(openBefore\|\|\[\]\)\]\);/,'only in the Office');assert.match(chat,/\.\.\.\(own\?\{mine:own\.has\(x\.id\)\}:\{\}\)/);
});
test('Every place that speaks about a member\'s tasks goes by this rule',()=>{
  for(const [p,n] of [['supabase/functions/isabella-heartbeat/index.ts',1],['supabase/functions/isabella-routine-runner/index.ts',2],['supabase/functions/_shared/isabella-presence.mjs',1],['supabase/functions/_shared/live-context.mjs',1]]){
    const t=read(p);assert.equal(t.match(/\bownTasks\(sb,/g)?.length,n,p);assert.doesNotMatch(t,/from\(["']isabella_tasks["']\)\.select\([^)]*\)\.eq\(["']user_id["']/,p+': never by who typed it');
  }
  const chat=read('supabase/functions/isabella-chat/index.ts');assert.match(chat,/member\?ownTasks\(sb,member,\{multi_user:true\},AGENDA_TASK_COLS,/);assert.match(chat,/agenda:canonicalAgendaContext\(req,temporal\.current_date,temporal\.timezone,assistantProfile\.multi_user\?assistantUserId:null\)/);
  assert.match(chat,/\.\.\.\(assistantProfile\.multi_user\?\{agenda_scope:/,'and the model is told whose list it is');
  assert.match(read('supabase/functions/isabella-live-session/index.ts'),/loadVoiceContext\(id\.client,user\.id,conversationId,new Date\(\),ASSISTANT_PROFILE\.id\)/);
  assert.match(read('supabase/functions/isabella-routine-runner/index.ts'),/assistantProfile\.multi_user\?\{\}:\{userId:routine\.user_id\}/,'in the Office the names come from whoever assigned them');
});
