import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const css=read('apps/isabella/minds-calendar-shell.css');
const index=read('apps/isabella/index.html');
const sw=read('apps/isabella/sw.js');
const app=read('apps/isabella/app.js');
const ai=read('apps/isabella/ai.js');
const shell=read('apps/isabella/shell.js');
const work=read('apps/isabella/work.js');
const dashboard=read('apps/isabella/dashboard.js');
const model=require('../apps/isabella/dashboard-model.js');

test('Calendar/shell layer comes right before the Ahora/Bandeja layer (the last stylesheet) and both are precached',()=>{
  assert.match(index,/minds-sections-parity\.css\?v=1">\s*<link rel="stylesheet" href="\.\/minds-calendar-shell\.css\?v=2">\s*<link rel="stylesheet" href="\.\/ahora-bandeja\.css\?v=2">\s*<\/head>/);
  assert.match(sw,/minds-sections-parity\.css\?v=1',\s*'\.\/minds-calendar-shell\.css\?v=2',\s*'\.\/ahora-bandeja\.css\?v=2'/);
  assert.doesNotMatch(css,/@import|@font-face|url\(/);
});

test('Week is a proportional time grid that keeps task drag targets',()=>{
  const week=app.slice(app.indexOf('function week(){'),app.indexOf('function day(){'));
  assert.match(week,/class="week week-timegrid"/);
  assert.match(week,/window\.MINDS_DAY_LAYOUT\?\.layout\(x\.timed\)/);
  assert.match(week,/top:\$\{top\.toFixed\(1\)\}px;height:\$\{height\.toFixed\(1\)\}px/);
  assert.match(week,/<div class="wday" data-week-date="\$\{x\.di\}">/);
  assert.match(week,/class="calendar-entry task-item wk-chip/);
  assert.match(week,/class="calendar-entry event-item wk-event/);
  assert.match(css,/\.week-timegrid \.wk-event\{[^}]*position:absolute;/);
  assert.match(css,/calc\(var\(--wk-hours\) \* var\(--wk-hour\)\)/);
});

test('Multi-day tasks belong to every day of their window, never to a done day',()=>{
  const s={tasks:[
    {id:'own',date:'2026-11-02',sortOrder:5},
    {id:'span',startDate:'2026-10-28',date:'2026-11-05'},
    {id:'done',startDate:'2026-10-28',date:'2026-11-05',done:true},
    {id:'archived',startDate:'2026-10-28',date:'2026-11-05',archivedAt:'2026-10-30'}
  ]};
  assert.deepEqual(model.tasksForDay(s,'2026-11-02').map(x=>x.id),['own','span']);
  assert.deepEqual(model.tasksForDay(s,'2026-11-05').map(x=>x.id),['span','done']);
  assert.deepEqual(model.tasksForDay(s,'2026-10-27').map(x=>x.id),[]);
  assert.equal(model.spansDay(s.tasks[1],'2026-11-05'),false,'the due day is the task own day');
  assert.match(dashboard,/:scope > \.desk-task-row:not\(\.is-done\):not\(\.is-span\)/);
  assert.match(dashboard,/' · en curso hasta '/);
  assert.match(app,/spans\.map\(t=>'<button class="pill calendar-entry is-span" data-kind="task"/);
  assert.ok(!/pill calendar-entry is-span[^']*data-date/.test(app),'span pills cannot be dropped into a day');
  assert.match(ai,/in_progress:true,start_date:x\.startDate,due_date:x\.date/);
});

test('Ahora lists the calendar tasks of the day: running spans, overdue ones and reserved sessions',async()=>{
  const source=read('apps/isabella/ahora.js');
  const model=read('apps/isabella/dashboard-model.js');
  const today=new Date(),pad=n=>String(n).padStart(2,'0');
  const key=n=>{const d=new Date(today);d.setDate(d.getDate()+n);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
  const nodes={};const node=id=>nodes[id]||(nodes[id]={innerHTML:'',textContent:'',classList:{add(){},remove(){}}});
  const state={categories:[{id:'w',name:'Trabajo'}],projects:[{id:'p',name:'Bernried'}],
    tasks:[{id:'span',title:'Treppen',startDate:key(-2),date:key(3),categoryId:'w',projectId:'p'},
      {id:'late',title:'Angebot prüfen',date:key(-1)},
      {id:'done',title:'Erledigt',date:key(0),done:true},
      {id:'later',title:'Nächste Woche',date:key(7)}],
    events:[{id:'s1',date:key(0),start:'10:00',duration:120,metadata:{kind:'task_work_session_v1',task_client_key:'span'}},
      {id:'jf',title:'Jour fixe',date:key(1),start:'09:30',duration:60,projectId:'p'}]};
  const window={ISABELLA_APP:{getState:()=>JSON.parse(JSON.stringify(state))},addEventListener(){}};
  const context=vm.createContext({window,document:{body:{dataset:{}},querySelector:s=>node(s)},setTimeout,clearTimeout,console});
  vm.runInContext(model,context);vm.runInContext(source,context);
  window.MINDS_AHORA.paint();
  const day=nodes['#ahoraDay'].innerHTML,next=nodes['#ahoraNext'].innerHTML;
  assert.match(day,/Treppen[\s\S]*?Trabajo · Bernried · en curso hasta[\s\S]*?10:00 · 2 h reservados[\s\S]*?En curso/);
  assert.match(day,/Angebot prüfen[\s\S]*?Vencida/);
  assert.match(day,/is-checked[\s\S]*?Erledigt[\s\S]*?Hecha/);
  assert.doesNotMatch(day,/Nächste Woche/);
  assert.match(day,/data-ahora-toggle="span"/);
  assert.match(day,/data-ahora-task="span"/);
  assert.match(next,/Termin[\s\S]*?Jour fixe[\s\S]*?Bernried · 1 h/);
  assert.doesNotMatch(next,/Sesión|s1/,'A reserved session is not a Termin');
});

test('Idea replies that arrived as JSON text are shown as prose plus a formatted draft',()=>{
  const parts=new Function(app.slice(app.indexOf('function ideaWorkerParts('),app.indexOf('function renderIdeaWorkspace('))+';return ideaWorkerParts;')();
  const full=JSON.stringify({reply:'He avanzado.',artifact:{title:'Contrato',format:'markdown',content:'# Uno\n\n- a\n- b'}});
  assert.deepEqual(parts(full),{reply:'He avanzado.',artifact:{title:'Contrato',content:'# Uno\n\n- a\n- b'},complete:true});
  const cut=parts(full.slice(0,full.length-12));
  assert.equal(cut.reply,'He avanzado.');assert.equal(cut.complete,false);assert.match(cut.artifact.content,/^# Uno/);
  assert.equal(parts('Respuesta normal'),null);
  assert.match(app,/formatMessageText\(parts\?parts\.reply:\(m\.content\|\|''\)\)/);
  assert.match(app,/<div class="idea-markdown-render">\$\{formatMessageText\(content\)\}<\/div>/);
  assert.match(ai,/if\(parts&&parts\.complete\)/);
});

test('Every send button is the blue Chat send with the vector arrow and a calm working state',()=>{
  assert.ok(!shell.includes('<button class="send" aria-label="Enviar">↑</button>'));
  assert.ok(!work.includes('<button class="send" aria-label="Enviar">↑</button>'));
  assert.equal((shell.match(/class="send"[^>]*><svg class="chat-ui-icon"/g)||[]).length,3);
  assert.match(css,/:is\(\.idea-workspace-form,\.feed-thread-form,\.work-thread-composer\) \.send\{[^}]*background:#007aff!important;/);
  assert.match(css,/\.send\.is-working::before,\.surface-refresh\.is-working::before\{\s*content:none;/);
  assert.doesNotMatch(css,/conic-gradient|minds-send-spin/);
  assert.match(css,/\.composer \.send\.is-working,[^{]*\.composer \.send\.is-working:hover\{\s*background:#9ec9ff!important;/);
  assert.match(css,/\.app \.chat-activity:not\(\[hidden\]\):not\(:empty\)::before\{[^}]*animation:minds-dots-soft/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});

test('Desktop shell: no top bar or orb; the More menu sits under Thoughts',()=>{
  assert.match(shell,/<strong>Thoughts<\/strong><small>Dear: Thoughts<\/small><\/span><\/button>\s*<div class="minds-menu-slot lens-menu-slot" data-menu-slot="sidebar"><\/div>/);
  assert.match(app,/const host=desk\?document\.querySelector\('\[data-menu-slot="sidebar"\]'\)/);
  assert.match(app,/matchMedia\?\.\('\(min-width: 950px\)'\)\?\.addEventListener\?\.\('change',\(\)=>placeGlobalMenu\(state\.screen\)\)/);
  assert.match(css,/body\.desk-enabled \.app\{grid-template-rows:0 minmax\(0,1fr\)!important\}/);
  assert.match(css,/body\.desk-enabled \.topbar\{display:none!important\}/);
  assert.match(css,/body\.desk-enabled \.orb-dock\{display:none!important\}/);
  assert.equal((shell.match(/id="menuButton"/g)||[]).length,1);
});

test('Server agenda and briefing include multi-day tasks (needs function deploy)',()=>{
  const chat=read('supabase/functions/isabella-chat/index.ts');
  const routine=read('supabase/functions/isabella-routine-runner/index.ts');
  assert.match(chat,/const runsOn=\(x:any,day:string\)=>!!x\.start_date&&!!x\.date&&x\.start_date<=day&&day<x\.date;/);
  assert.match(chat,/in_progress:true,due_date:x\.date/);
  assert.match(chat,/tq\.or\(`due_date\.lte\.\$\{to\},start_date\.lte\.\$\{to\}`\)/);
  assert.match(routine,/ownTasks\(sb,routine\.user_id,assistantProfile,"id,title,due_date,start_date,completed_at/);
  assert.match(routine,/in_progress_today:true/);
});

test('Edge Function errors reach the chat as a clear sentence (e.g. OpenAI without credits)',async()=>{
  const start=ai.indexOf('async function functionErrorMessage('),end=ai.indexOf('function compact(state){');
  const readable=new Function(ai.slice(start,end)+';return functionErrorMessage;')();
  const err=body=>({name:'FunctionsHttpError',context:new Response(JSON.stringify(body),{status:502})});
  assert.match(await readable(err({error:'openai_error',status:429,detail:'You have no credits remaining. Add credits…'})),/se quedó sin créditos/);
  assert.match(await readable(err({error:'openai_error',status:429,detail:'Rate limit reached'})),/limitando las solicitudes/);
  assert.equal(await readable({name:'FunctionsFetchError'}),'');
  assert.match(ai,/const readable=await functionErrorMessage\(error\);\s*if\(readable\)throw new Error\(readable\);/);
});
