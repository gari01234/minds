// Pasos visibles en Window (08.12.2026, Gari: «hazlo como propones … igual que en el Office»). Reglas sin navegador;
// el chat real lo prueba tests/browser-pasos-visibles.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const portion=(src,start,end)=>{const i=src.indexOf(start),j=src.indexOf(end,i);assert.ok(i>=0&&j>i,start);return src.slice(i,j)};

test('Hilo: los pasos hechos en una línea, como máximo cuatro; se vacían al terminar',()=>{
  const work=read('apps/isabella/work.js');
  const code=portion(work,"let threadProgress={id:null","function threadRead(id){");
  const nodes={'#workThreadProgress':{textContent:'',hidden:true,dataset:{}},'#workThreadSteps':{textContent:'',hidden:true},
    '#workThreadForm':{classList:{toggle(){}}}};
  const ctx={$:s=>nodes[s]||null,activeThreadId:'t1',threadInFlight:new Set(['t1'])};
  vm.runInNewContext(code+';this.set=setThreadProgress;this.get=()=>threadProgress;',ctx);
  const linea=()=>nodes['#workThreadSteps'].hidden?'':nodes['#workThreadSteps'].textContent;
  ctx.set('t1','sending','📨 Enviando mensaje…');
  ctx.set('t1','saved','💾 Mensaje guardado.','Mensaje guardado');
  assert.equal(linea(),'');
  ctx.set('t1','thinking','📚 Isabella está reuniendo el contexto…','Contexto reunido');
  assert.equal(linea(),'✓ Mensaje guardado');
  ctx.set('t1','thinking','💭 Isabella está pensando…','Pensado');
  ctx.set('t1','thinking','📂 Isabella está buscando en los documentos del proyecto…','Documentos revisados');
  ctx.set('t1','thinking','💭 Isabella está pensando…','Pensado');
  ctx.set('t1','thinking','✍️ Isabella está escribiendo…','Respuesta escrita');
  assert.equal(linea(),'✓ Contexto reunido · ✓ Pensado · ✓ Documentos revisados · ✓ Pensado','como máximo cuatro');
  // El mismo texto de nuevo (cada trozo del texto) no añade nada.
  ctx.set('t1','thinking','✍️ Isabella está escribiendo…','Respuesta escrita');
  assert.equal(ctx.get().steps.length,4);
  assert.equal(nodes['#workThreadProgress'].textContent,'✍️ Isabella está escribiendo…');
  ctx.set('t1','received','Respuesta recibida.');
  assert.equal(linea(),'');
  // Otro hilo empieza sin los pasos del anterior.
  ctx.set('t1','thinking','💭 Isabella está pensando…','Pensado');
  ctx.set('t2','thinking','📚 Isabella está reuniendo el contexto…','Contexto reunido');
  assert.equal(ctx.get().steps.length,0);
});

test('Chat: «Leído» solo con la fase «reading»; ya no «preparando la respuesta»; el envío con emoji',()=>{
  const app=read('apps/isabella/app.js'),work=read('apps/isabella/work.js');
  assert.match(app,/chatSteps=\[\.\.\.chatSteps,chatStepNow\.done\]\.slice\(-4\)/);
  assert.match(app,/onProgress:event=>\{if\(event\?\.phase==='reading'\)showRead\(userTurn\?\.id\);if\(event\?\.label\)\{orb\('thinking',event\.label\);setChatActivity\(event\.label,event\)\}\}/);
  assert.match(app,/setChatActivity\(assistantUi\('chat_answering','✍️ Isabella está respondiendo…'\),\{done:'Respuesta escrita'\}\)/);
  assert.match(app,/setChatActivity\(assistantUi\('sending','📨 Enviando a Isabella…'\)\)/);
  assert.doesNotMatch(app,/setChatActivity\(assistantUi\('chat_preparing'/);
  assert.match(app,/r\.textContent='Leído'/);
  assert.match(work,/onProgress:event=>\{if\(event\?\.phase==='reading'\)threadRead\(thread\.id\);if\(event\?\.label\)setThreadProgress\(thread\.id,'thinking',String\(event\.label\),event\.done\)\}/);
  assert.doesNotMatch(work,/revisando el contexto del proyecto|Enviando mensaje a MINDS|Mensaje guardado en MINDS/);
});

test('Textos de Window: cada paso empieza con emoji y tiene su texto de «hecho»',()=>{
  const ai=read('apps/isabella/ai.js');
  const ventana=portion(ai,"      // Window (08.12.2026","    const toolText=")+portion(ai,"      :{search_calendar:['📅 Isabella","    const onProgress=");
  const pares=[...ventana.matchAll(/([a-z_]+):\['([^']*)','([^']*)'\]/g)];
  assert.ok(pares.length>=40,String(pares.length));
  for(const [,clave,ahora,hecho] of pares){
    assert.match(ahora,/^\p{Extended_Pictographic}️? Isabella /u,clave);
    assert.ok(hecho.length>2&&!/Isabella/.test(hecho),clave);
  }
});

test('Estilos: solo colores del sistema; la caché sube con los archivos',()=>{
  const css=read('apps/isabella/chat-apple-finish.css'),nuevo=css.slice(css.indexOf('/* Visible steps (08.12.2026'));
  assert.ok(nuevo.length>200);
  assert.doesNotMatch(nuevo,/#[0-9a-f]{3,6}\b|rgb\(/i);
  const html=read('apps/isabella/index.html'),sw=read('apps/isabella/sw.js');
  for(const v of ['./app.js?v=153','./work.js?v=36','./ai.js?v=65','./chat-apple-finish.css?v=2']){assert.ok(html.includes(v),v);assert.ok(sw.includes("'"+v+"'"),v)}
  assert.match(sw,/const CACHE_NAME = 'isabella-shell-v210';/);
  assert.match(read('.github/workflows/verify.yml'),/run: node tests\/browser-pasos-visibles\.cjs/);
});
