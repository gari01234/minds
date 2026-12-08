'use strict';
// Pasos visibles en el chat de Window (08.12.2026, Gari: «hazlo como propones … igual que en el Office»): el paso de ahora
// con emoji, debajo los pasos hechos (como máximo cuatro, el más nuevo abajo); «Leído» bajo tu mensaje en cuanto el
// servidor lo tiene, y unos segundos después ya no. Al llegar la respuesta no queda nada. Sin red: el motor es un doble
// que llama a los mismos callbacks que ai.js con sus textos.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  // Sin service worker: su primera activación recarga la página y borraría el doble del motor.
  const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  await page.goto('http://127.0.0.1:8765/isabella/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.ISABELLA_APP&&!!window.ISABELLA_AI&&document.body.dataset.section==='assistant',null,{timeout:12000});
  await page.evaluate(()=>{
    window.__motor={opciones:null,fin:null};
    window.ISABELLA_AI.ask=(texto,state,opciones)=>new Promise(resolve=>{window.__motor.opciones=opciones;window.__motor.fin=resolve});
    window.__paso=(phase,label,done)=>window.__motor.opciones.onProgress({type:'status',phase,label,done});
  });
  await page.fill('#chatInput','¿Qué tengo mañana?');
  await page.click('#sendButton');
  await page.waitForFunction(()=>!!window.__motor.opciones,null,{timeout:5000});
  const ahora=()=>page.$eval('#isabellaChatActivity',e=>e.textContent).catch(()=>null);
  const hechos=()=>page.$$eval('#isabellaChatSteps li',l=>l.map(x=>x.textContent));
  assert.equal(await ahora(),'📨 Enviando a Isabella…');
  assert.equal(await page.$('#isabellaChatRead'),null,'todavía no leído');

  await page.evaluate(()=>window.__paso('reading','📚 Isabella está reuniendo el contexto…','Contexto reunido'));
  await page.waitForSelector('#isabellaChatRead',{timeout:3000});
  const leido=await page.$eval('#isabellaChatRead',r=>({texto:r.textContent,antes:r.previousElementSibling?.matches('.message.user')}));
  assert.deepEqual(leido,{texto:'Leído',antes:true});
  assert.equal(await ahora(),'📚 Isabella está reuniendo el contexto…');

  await page.evaluate(()=>window.__paso('thinking','💭 Isabella está pensando…','Pensado'));
  assert.deepEqual(await hechos(),['✓ Contexto reunido']);
  await page.evaluate(()=>window.__paso('tool:search_calendar','📅 Isabella está mirando el calendario…','Calendario revisado'));
  await page.evaluate(()=>window.__paso('thinking','💭 Isabella está pensando…','Pensado'));
  await page.evaluate(()=>window.__paso('tool:web_search','🌐 Isabella está buscando en internet…','Búsqueda en internet'));
  await page.evaluate(()=>window.__paso('tool:read_work_file','📄 Isabella está leyendo un documento…','Documento leído'));
  assert.equal(await ahora(),'📄 Isabella está leyendo un documento…');
  assert.deepEqual(await hechos(),['✓ Pensado','✓ Calendario revisado','✓ Pensado','✓ Búsqueda en internet'],'como máximo cuatro, el más nuevo abajo');
  const estilo=await page.$eval('#isabellaChatSteps',e=>({color:getComputedStyle(e).color,lista:getComputedStyle(e).listStyleType}));
  assert.deepEqual(estilo,{color:'rgb(112, 115, 122)',lista:'none'},'discreto, en --m-ink-faint');

  // «Leído» se va a los pocos segundos.
  await page.waitForFunction(()=>!document.getElementById('isabellaChatRead'),null,{timeout:7000});

  // Llega el texto: «respondiendo», el último paso en la lista; orden: ahora, hechos, texto.
  await page.evaluate(()=>window.__motor.opciones.onTextDelta('Mañana','Mañana'));
  assert.equal(await ahora(),'✍️ Isabella está respondiendo…');
  assert.equal((await hechos()).at(-1),'✓ Documento leído');
  assert.deepEqual(await page.$$eval('#messages > *',l=>l.slice(-3).map(e=>e.id||e.className)),
    ['isabellaChatActivity','isabellaChatSteps','message assistant message-streaming']);
  await page.evaluate(()=>window.__motor.fin({reply:'Mañana tienes la visita de obra a las 9.'}));
  await page.waitForFunction(()=>!document.getElementById('isabellaChatActivity')&&!document.getElementById('isabellaChatSteps'),null,{timeout:5000});
  await page.waitForFunction(()=>[...document.querySelectorAll('#messages .message.assistant')].some(m=>m.textContent.includes('visita de obra')),null,{timeout:5000});
  assert.equal(errors.length,0,'Unexpected uncaught JavaScript errors: '+errors.join(' / '));
  console.log('PASOS_VISIBLES ok');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
