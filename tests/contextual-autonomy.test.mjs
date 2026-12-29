import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('11.11.2026: a creation phrased with a verb reaches Isabella herself, once, not a separate fast path',async()=>{
  let fastRequests=0,invokes=0,bodies=[];
  const c=vm.createContext({console,Date,Intl,TextDecoder,URL,crypto:webcrypto,navigator:{language:'es'},window:{MINDS_SUPABASE_CONFIG:{url:'https://test.invalid',publishableKey:'public'},
    MINDS_SUPABASE:{auth:{getSession:async()=>({data:{session:{access_token:'test'}}})},
      from:()=>{throw Error('The app must not read a preference to choose a path')},
      functions:{invoke:async(name,{body})=>{invokes++;bodies.push({name,body});return {data:{reply:'ok',proposal:null,proposals:[]},error:null}}}}},
    fetch:async()=>{fastRequests++;throw Error('No separate transport')}});
  vm.runInContext(read('apps/isabella/ai.js'),c);
  const result=await c.window.ISABELLA_AI.ask('Agrega Comprar papel en Casa',{categories:[],projects:[],tasks:[],events:[],messages:[]});
  assert.equal(result.reply,'ok');
  assert.equal(fastRequests,0);assert.equal(invokes,1);
  assert.equal(bodies[0].name,'isabella-chat');
  assert.equal(bodies[0].body.message,'Agrega Comprar papel en Casa');
  assert.equal(bodies[0].body.surface,'chat_browser');
});

test('Build 70 permission UI writes only after explicit review and renders sparse evidence honestly',async()=>{
  let nodes={},writes=0,html='';
  const c=vm.createContext({crypto:webcrypto,Date,console,Object,Number,window:{MINDS_SUPABASE:{rpc:async()=>{writes++;return {}}}},esc:s=>String(s??''),$:id=>nodes[id],
    modal:(_title,body)=>{html=body;nodes={};for(const [,id] of body.matchAll(/id="([^"]+)"/g))nodes['#'+id]={disabled:false,isConnected:true}},$$:()=>[]});
  vm.runInContext(read('shared/human-surface.js'),c);
  c.humanSurface=()=>c.window.MINDS_HUMAN_SURFACE;
  c.humanStateHTML=(value,technical='')=>'<b>'+value.headline+'</b><p>'+value.detail+'</p>'+technical;
  const s=read('apps/isabella/app.js');vm.runInContext(s.slice(s.indexOf('function autonomyContextLabel('),s.indexOf('function attentionRouteOptions(')),c);
  c.contextualAutonomyPanel=async()=>{};
  const unit={action:'create_task',context_key:'fast_task_undated_v1',scope_key:'category:test:project:none',scope_label:'Casa · sin proyecto',eligibility:'insufficient_evidence',accepted_unchanged:2,edited:0,rejected:0,review_days:1,evidence_version:'fresh'};
  assert.match(c.autonomyEvidenceHTML(unit),/Todavía estoy aprendiendo cómo prefieres resolver este caso/);
  c.reviewContextualPermission({...unit,eligibility:'eligible'},null,'allow');assert.equal(writes,0);assert.match(html,/Autorizar durante 30 días/);
  assert.match(html,/id="permissionCancel"/);assert.equal(writes,0);
  c.reviewContextualPermission(unit,{revision:1},'confirm');assert.match(html,/Revocar permiso/);
  const b=nodes['#permissionConfirm'];const pending=b.onclick();b.onclick();await pending;assert.equal(writes,1);
});
