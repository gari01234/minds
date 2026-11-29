import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const root={};
runInNewContext(read("apps/isabella/turn-integrity.js"),{window:root,globalThis:root});
const {validate,summary}=root.MINDS_TURN_INTEGRITY;
const proposal={kind:"task",action:"update",title:"Besprechungsnotiz",date:"2026-10-13",
  request_id:"review-1",target_title:"Besprechungsnotiz",target_date:"2026-10-11"};
test("one canonical review receipt becomes a visible reviewable proposal",()=>{
 const x=validate({reply:"Already done!",outcome:{outcome:"proposal_created",proposal_count:1,applied_count:0},
   proposal,proposals:[]});
 assert.equal(x.ok,true);
 assert.equal(x.proposals.length,1);
 assert.match(summary(x),/Besprechungsnotiz/);
 assert.doesNotMatch(summary(x),/2026-10-13/,'natural dates only');
 assert.match(summary(x),/pendiente de tu confirmación/);
 assert.doesNotMatch(summary(x),/Ya quedó agregado|Already done/i);
});
test("typeless legacy fast proposal has an explicit review candidate, never inferred execution",()=>{
 const x=validate({reply:"Listo",proposal,fast_path:true});
 assert.equal(x.ok,true);assert.equal(x.outcome,"proposal_created");
 assert.equal(x.typed,false);
});
test("receipt mismatch fails closed and never gives the UI a proposal to apply",()=>{
 for(const x of [
  {outcome:{outcome:"proposal_created",proposal_count:1,applied_count:0},proposal:null},
  {outcome:{outcome:"answered",proposal_count:1,applied_count:0},proposal},
  {outcome:{outcome:"proposal_created",proposal_count:2,applied_count:0},proposal},
  {outcome:{outcome:"action_applied",proposal_count:0,applied_count:0}},
  {outcome:{outcome:"unknown",proposal_count:0,applied_count:0}},
  {proposal:{...proposal,request_id:""}},
  {proposal,proposals:[proposal]},
  {proposals:[proposal,{...proposal,kind:"event"}]}
 ]){
  const y=validate(x);
  assert.equal(y.ok,false,JSON.stringify(x));
  assert.equal(y.proposals.length,0);
  assert.match(summary(y),/no se da por hecho/);
 }
});
test("read-only conversation has no invented proposals",()=>{
 const x=validate({outcome:{outcome:"answered",proposal_count:0,applied_count:0},
   reply:"Hoy tienes una cita"});
 assert.equal(x.ok,true);assert.equal(x.proposals.length,0);
 assert.equal(summary(x),null);
});
test("no browser response can claim applied through a count alone",()=>{
 const x=validate({outcome:{outcome:"action_applied",proposal_count:0,applied_count:1}});
 assert.equal(x.ok,false);
});
test("full browser chat shows and persists review actions from typed result",()=>{
 const app=read("apps/isabella/app.js"),html=read("apps/isabella/index.html"),sw=read("apps/isabella/sw.js");
 assert.match(app,/MINDS_TURN_INTEGRITY\?\.validate\(result\)/);
 assert.match(app,/integrity\.proposals\.length/);
 assert.match(app,/review_proposals:integrity\.proposals/);
 assert.match(app,/data-review-message/);
 assert.match(app,/confirmProposals\(items\)/);
 assert.match(app,/finalizeInlineReview\(/);
 assert.ok(html.indexOf("turn-integrity.js?v=10")>0&&html.indexOf("turn-integrity.js?v=10")<html.indexOf("app.js?v=151"));
 assert.match(sw,/isabella-shell-v200/);
 assert.match(sw,/turn-integrity\.js\?v=10/);
});
test("receipt validation is independent of magic Spanish correction phrases",()=>{
 const file=read("apps/isabella/turn-integrity.js");
 assert.doesNotMatch(file,/corrígelo|corrige la tarea|Besprechungsnotiz/);
});

test("real message renderer restores the inline review button from saved message state",()=>{
 const app=read("apps/isabella/app.js");
 const begin=app.indexOf("function renderMessages(forceBottom=false){");
 const end=app.indexOf("\nfunction ",begin+12);
 assert.ok(begin>0&&end>begin);
 const statusStart=app.indexOf("function resolvedReviewText(m){");
 assert.ok(statusStart>0&&statusStart<begin);
 const statusRenderer=app.slice(statusStart,begin);
 const render=app.slice(begin,end);
 const buttons=[],calls=[],container={innerHTML:""},scroller={dataset:{initialScroll:"1"}};
 const messages=[{id:"assistant-review-1",role:"assistant",text:"Corrección propuesta",
   metadata:{review_proposals:[proposal]},sources:[],attachments:[],artifacts:[]}];
 const fakeDocument={querySelectorAll(selector){
   if(selector==="[data-review-message]"){
     const b={dataset:{reviewMessage:"assistant-review-1"},onclick:null};
     buttons.push(b);return [b];
   }
   return [];
 }};
 const ctx={
   state:{messages},document:fakeDocument,
   $:selector=>selector==="#messages"?container:scroller,
   normalizeMessages:x=>x,messageRenderKey:items=>JSON.stringify(items),
   syncOrbCompact:()=>{},lastMessagesRenderKey:"",
   captureAssistantScroll:()=>({nearBottom:true}),restoreAssistantScroll:()=>{},
   requestAnimationFrame:fn=>fn(),hydrateChatImages:()=>{},
   hydrateArtifactFiles:()=>{},bindMessageReactions:()=>{},
   esc:x=>String(x),replyAuthor:()=>"",isEventMessage:()=>false,replySnippet:()=>"",
   cleanGeneratedDeliverableText:x=>x,artifactSurfaceGroups:()=>({previews:[],deliverables:[]}),
   formatMessageText:x=>String(x),confirmProposals:items=>calls.push(items),
   console,Image:function(){},
 };
 runInNewContext(statusRenderer+"\n"+render+"\nrenderMessages();",ctx);
 assert.match(container.innerHTML,/data-review-message="assistant-review-1"/);
 assert.equal(buttons.length,1);
 buttons[0].onclick();
 assert.equal(calls.length,1);
 assert.equal(calls[0][0].request_id,"review-1");
});

test("Build 100A: typed execution has exact canonical receipt cardinality",()=>{
 const receipt={request_id:"turn-uuid",receipt_id:"receipt-uuid"};
 const ok=validate({outcome:{outcome:"action_applied",proposal_count:0,applied_count:1},
   action_receipts:[receipt],reply:"Model reply falsely claims something else"});
 assert.equal(ok.ok,true);
 assert.equal(ok.outcome,"action_applied");
 assert.equal(ok.applied_count,1);
 assert.match(summary(ok),/^Guardado\.$/);
 assert.doesNotMatch(summary(ok),/falsely claims/);
 for(const data of [
   {outcome:{outcome:"action_applied",proposal_count:0,applied_count:1},autonomy_execution:{id:"run-only"}},
   {outcome:{outcome:"action_applied",proposal_count:0,applied_count:2},action_receipts:[receipt]},
   {outcome:{outcome:"action_applied",proposal_count:0,applied_count:2},action_receipts:[receipt,receipt]},
   {outcome:{outcome:"action_applied",proposal_count:0,applied_count:1},action_receipts:[{receipt_id:"missing-turn"}]},
   {outcome:{outcome:"action_applied",proposal_count:0,applied_count:1},action_receipts:[{...receipt,receipt_id:" "}]},
   {outcome:{outcome:"answered",proposal_count:0,applied_count:1},action_receipts:[receipt]},
   {outcome:{outcome:"answered",proposal_count:0,applied_count:0},action_receipts:[receipt]},
   {outcome:{outcome:"proposal_created",proposal_count:0,applied_count:0},action_receipts:receipt},
   {outcome:{outcome:"failed",proposal_count:0,applied_count:-1}},
 ]) {
   const result=validate(data);
   assert.equal(result.ok,false,JSON.stringify(data));
   assert.equal(result.proposals.length,0);
   assert.match(summary(result),/no se da por hecho/);
 }
});
