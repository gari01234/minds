// Source-of-truth: Window repo; Office-only per-member controls for the assistant.
// 28.11.2026 (Gari): «a todos por default KI-Assistent y que cada quien pueda escoger el suyo». Each member names
// the assistant here (name, nickname, how it calls them); the engine reads the same preference (assistant_name).
// window.MINDS_ASSISTANT_NAME() gives the name to the whole page; elements marked with data-assistant-name,
// -text, -placeholder, -aria or -title follow it. Their templates are filled by MINDS_ASSISTANT_TEXT
// (assistant-i18n.js: {name}, {Wer}, {wer}, {wem}, {wen}, so the default keeps its article in a sentence).
// 29.11.2026 (Gari, paso 1): «Arbeitsweise». What a member confirmed about how the assistant works lives on the server
// (isabella_preferences 'assistant', value.behaviorRules), changed only through office_assistent_regeln_setzen with
// history and undo, so chat, morning message, Live, routines and every device follow the same rules. Rules a browser
// still had locally are brought over once. Wishes that need new code go to office_assistent_wuensche (own ones;
// administrators see and answer all).
// 05.12.2026: «Aussehen» (the assistant's avatar) sits right after the name; the editor is the Office's office-avatar.js.
// The Window profile exits without side effects. Only authenticated owner rows
// are read; forgetting uses a server-side RPC with independent owner checks.
(()=>{
'use strict';
if(typeof window==='undefined'||window.APP_PROFILE!=='office')return;
const sb=window.MINDS_SUPABASE;
if(!sb)return;
let ownerId=null,serial=0,busy=false;
const NAME_KEY='assistant_name',DEFAULT_NAME='KI-Assistent',CACHE='minds-assistant-name';
const cleanLabel=(value,max)=>{const s=String(value??'').normalize('NFC').replace(/\s+/gu,' ').trim();
  return s&&s.length<=max&&/^[\p{L}\p{M}][\p{L}\p{M}\p{N}' .-]*$/u.test(s)?s:null};
let identity=(()=>{try{const v=JSON.parse(localStorage.getItem(CACHE)||'null');return v&&typeof v==='object'?v:{}}catch{return {}}})();
const assistantName=()=>cleanLabel(identity.name,40)||DEFAULT_NAME;
window.MINDS_ASSISTANT_NAME=assistantName;
const assistantText=v=>{try{if(typeof window.MINDS_ASSISTANT_TEXT==='function')return String(window.MINDS_ASSISTANT_TEXT(v))}catch{}
  return String(v||'').replace(/\{(name|Wer|wer|wem|wen)\}/g,assistantName())};
function applyName(){
  const name=assistantName(),fill=assistantText;
  document.querySelectorAll('[data-assistant-name]').forEach(e=>{e.textContent=name});
  document.querySelectorAll('[data-assistant-text]').forEach(e=>{e.textContent=fill(e.dataset.assistantText)});
  document.querySelectorAll('[data-assistant-placeholder]').forEach(e=>{e.setAttribute('placeholder',fill(e.dataset.assistantPlaceholder))});
  document.querySelectorAll('[data-assistant-aria]').forEach(e=>{e.setAttribute('aria-label',fill(e.dataset.assistantAria))});
  document.querySelectorAll('[data-assistant-title]').forEach(e=>{e.setAttribute('title',fill(e.dataset.assistantTitle))});
  try{window.dispatchEvent(new CustomEvent('minds-assistant-name',{detail:{name}}))}catch{}
}
async function loadAssistantName(){
  const id=await activeOwner();if(!id)return;
  const {data,error}=await sb.from('isabella_preferences').select('value').eq('user_id',id).eq('preference_key',NAME_KEY).maybeSingle();
  if(error)return;
  identity=data?.value&&typeof data.value==='object'&&!Array.isArray(data.value)?data.value:{};
  try{localStorage.setItem(CACHE,JSON.stringify(identity))}catch{}
  applyName();
}
async function saveAssistantName(next){
  const value={};
  for(const [key,max] of [['name',40],['spitzname',24],['rufname',40]]){
    const raw=String(next?.[key]??'').trim();if(!raw)continue;
    const clean=cleanLabel(raw,max);if(!clean)throw new Error('Bitte nur Buchstaben, Ziffern, Leerzeichen, Punkt, Apostroph oder Bindestrich (höchstens '+max+' Zeichen).');
    value[key]=clean;
  }
  const id=await assertOwner();
  const {error}=await sb.from('isabella_preferences').upsert({
    user_id:id,preference_key:NAME_KEY,value,
    status:'confirmed',confidence:1,evidence:[{source:'explicit_user_setting',kind:'assistant_name'}],updated_at:new Date().toISOString()
  },{onConflict:'user_id,preference_key'});
  if(error)throw error;
  identity=value;try{localStorage.setItem(CACHE,JSON.stringify(identity))}catch{}
  applyName();await alignPageNames(id).catch(()=>0);return assistantName();
}
// Die Seite über den Assistenten und die über euch beide tragen seinen Namen; ändert er sich, ändern sie sich mit
// (Gari, 06.12.2026: «sí», sie sollen sich von selbst umbenennen). Der alte Name ist der der Seite über ihn; nur die
// jüngste Seite jeder Art (die nächtliche Pflege findet sie nach der Art, nicht nach dem Namen).
const normalizeName=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
async function alignPageNames(id){
  const next=assistantName();
  const {data,error}=await sb.from('isabella_entities').select('id,entity_type,name,metadata').eq('user_id',id)
    .in('entity_type',['isabella','relationship']).order('updated_at',{ascending:false}).limit(20);
  if(error||!data?.length)return 0;
  const latest=type=>data.find(e=>e.entity_type===type&&!e.metadata?.forgotten_at);
  const self=latest('isabella'),pair=latest('relationship');
  const old=String(self?.name||'').trim();
  if(!old||old===next)return 0;
  const esc=v=>v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const word=new RegExp('(^|[^\\p{L}\\p{N}])'+esc(old)+'(?![\\p{L}\\p{N}])','gu');
  // «Edgar y Agnes», aber «Gari e Isabella»: das spanische «y» wird vor einem i-Laut zu «e».
  const conj=/^h?i(?![aeiouáéíóú])/iu.test(next)?'e':'y';
  const pairName=name=>name.replace(word,(m,before)=>before+next)
    .replace(new RegExp('(^|\\s)(?:y|e)(\\s+)(?='+esc(next)+'(?![\\p{L}\\p{N}]))','u'),(m,a,b)=>a+conj+b);
  let renamed=0;
  for(const [entry,name] of [[self,next],[pair,pair?pairName(String(pair.name)):'']]){
    if(!entry||!name||name===entry.name)continue;
    const r=await sb.from('isabella_entities').update({name,normalized_name:normalizeName(name)}).eq('id',entry.id).eq('user_id',id);
    if(!r.error)renamed++;
  }
  return renamed;
}
const t=(tag,label='',className='')=>{
  const e=document.createElement(tag);if(label)e.textContent=String(label);
  if(className)e.className=className;return e;
};
function container(){
  window.ISABELLA_APP?.openModal?.('Mein Assistent','');
  const body=document.getElementById('modalBody');
  if(body)body.replaceChildren();
  return body;
}
async function activeOwner(){
  const {data,error}=await sb.auth.getSession();
  const id=!error?data?.session?.user?.id:null;
  if(!id)return null;
  const {data:member,error:memberError}=await sb.from('office_members')
    .select('is_active,must_change_password')
    .eq('user_id',id).maybeSingle();
  return !memberError&&member?.is_active===true&&!member.must_change_password?id:null;
}
async function assertOwner(){
  const id=await activeOwner();
  if(!id||ownerId!==id)throw new Error('Sitzung geändert. Bitte erneut anmelden.');
  return id;
}
async function readOwnerPreference(id){
  const {data,error}=await sb.from('isabella_preferences').select('value')
    .eq('user_id',id).eq('preference_key','assistant').maybeSingle();
  if(error)throw error;
  return data?.value&&typeof data.value==='object'&&!Array.isArray(data.value)?data.value:{};
}
// ---------- Arbeitsweise (way of working) ----------
const RULES_MAX=20,RULE_MAX=300;
const ruleKey=v=>String(v||'').toLocaleLowerCase('de-DE');
function cleanRules(list){
  const out=[],seen=new Set();
  for(const raw of Array.isArray(list)?list:[]){
    if(typeof raw!=='string')continue;
    const text=raw.replace(/\s+/gu,' ').trim();
    if(!text||seen.has(ruleKey(text)))continue;
    seen.add(ruleKey(text));out.push(text.slice(0,RULE_MAX));
    if(out.length>=RULES_MAX)break;
  }
  return out;
}
// null: the server never stored rules for this member (then this browser's list is brought over once).
async function serverRules(id){
  const value=await readOwnerPreference(id);
  return Array.isArray(value.behaviorRules)?cleanRules(value.behaviorRules):null;
}
function localRules(){try{return cleanRules(window.ISABELLA_APP?.getState?.()?.assistantPreferences?.behaviorRules)}catch{return []}}
function showRules(rules){try{window.ISABELLA_APP?.setAssistantRules?.(cleanRules(rules))}catch{}}
function ruleError(e){
  const m=String(e?.message||e||'');
  if(m.includes('arbeitsweise_veraltet'))return new Error('Die Arbeitsweise wurde inzwischen anderswo geändert. Bitte noch einmal öffnen.');
  if(m.includes('arbeitsweise_zu_lang'))return new Error('Eine Regel darf höchstens '+RULE_MAX+' Zeichen haben.');
  if(m.includes('arbeitsweise_zu_viele'))return new Error('Höchstens '+RULES_MAX+' Regeln.');
  return new Error('Nicht gespeichert.');
}
// The signed-in active member (the chat card and the panel both act for whoever is signed in now).
async function currentOwner(){const id=await activeOwner();if(!id)throw new Error('Bitte im Office anmelden.');return id}
async function setRules(rules,quelle,basis){
  await currentOwner();
  const {data,error}=await sb.rpc('office_assistent_regeln_setzen',{p_regeln:cleanRules(rules),p_quelle:quelle,p_basis:basis==null?null:cleanRules(basis)});
  if(error||!data||!['ok','unveraendert'].includes(data.status))throw ruleError(error);
  const next=cleanRules(data.regeln);showRules(next);
  return {status:data.status,regeln:next};
}
let arbeitsweiseFor=null;
async function loadArbeitsweise(){
  const id=await activeOwner();if(!id)return null;
  let rules;
  try{rules=await serverRules(id)}catch{return null}
  if(rules===null){
    // Once per member: what this browser still kept locally moves to the server (never overwrites server rules).
    try{rules=(await setRules(localRules(),'uebernahme',null)).regeln}catch{return null}
  }
  if(await activeOwner()!==id)return null;
  arbeitsweiseFor=id;showRules(rules);
  return rules;
}
// update_assistant_behavior, confirmed in the chat: applied to the server's list, not to a stale local copy.
async function applyRuleProposal(p){
  const id=await currentOwner();
  const current=(await serverRules(id))??localRules();
  const remove=new Set((Array.isArray(p?.remove_rules)?p.remove_rules:[]).map(x=>ruleKey(String(x||'').replace(/\s+/gu,' ').trim())).filter(Boolean));
  const next=current.filter(r=>!remove.has(ruleKey(r)));
  for(const raw of Array.isArray(p?.add_rules)?p.add_rules:[]){
    const rule=String(raw||'').replace(/\s+/gu,' ').trim();
    if(rule&&!next.some(x=>ruleKey(x)===ruleKey(rule)))next.push(rule);
  }
  return setRules(next,'ki',current);
}
async function undoRules(){
  await currentOwner();
  const {data,error}=await sb.rpc('office_assistent_regeln_rueckgaengig');
  if(error)throw ruleError(error);
  if(data?.status==='ok')showRules(data.regeln);
  return data||{status:'nichts'};
}
async function ruleHistory(id){
  const {data,error}=await sb.from('office_assistent_regeln_verlauf').select('id,vorher,nachher,quelle,created_at')
    .eq('user_id',id).order('id',{ascending:false}).limit(6);
  if(error)throw error;
  return data||[];
}
async function noteWish(p){
  const id=await currentOwner();
  const wunsch=String(p?.wunsch||'').replace(/\s+/gu,' ').trim().slice(0,1000);
  const warum=String(p?.warum||'').replace(/\s+/gu,' ').trim().slice(0,1000)||null;
  if(wunsch.length<3)throw new Error('Der Wunsch fehlt.');
  const {data,error}=await sb.from('office_assistent_wuensche').insert({user_id:id,wunsch,warum,quelle:p?.quelle==='hand'?'hand':'ki'}).select('id').single();
  if(error||!data?.id)throw new Error('Nicht notiert.');
  return data.id;
}
async function wishes(){
  // RLS: the member's own wishes; administrators see the whole team's.
  const {data,error}=await sb.from('office_assistent_wuensche').select('id,user_id,wunsch,warum,status,antwort,created_at')
    .order('created_at',{ascending:false}).limit(60);
  if(error)throw error;
  return data||[];
}
async function answerWish(wishId,status,antwort){
  await currentOwner();
  const {error}=await sb.from('office_assistent_wuensche').update({status,antwort:String(antwort||'').trim().slice(0,1000)||null}).eq('id',wishId);
  if(error)throw new Error('Nicht gespeichert.');
}
const WISH_STATUS={offen:'offen',geplant:'geplant',erledigt:'erledigt',verworfen:'verworfen'};
const HISTORY_SOURCE={hand:'von dir',ki:'im Chat bestätigt',rueckgaengig:'rückgängig gemacht',uebernahme:'aus dem Browser übernommen'};
const shortDate=iso=>{try{return new Date(iso).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}catch{return ''}};
function historyText(entry){
  const before=cleanRules(entry.vorher),after=cleanRules(entry.nachher);
  const had=new Set(before.map(ruleKey)),has=new Set(after.map(ruleKey));
  const added=after.filter(r=>!had.has(ruleKey(r))),removed=before.filter(r=>!has.has(ruleKey(r)));
  const parts=[...added.map(r=>'+ «'+r+'»'),...removed.map(r=>'− «'+r+'»')];
  return (parts.length?parts.join(' '):'Reihenfolge geändert').slice(0,600);
}
// Höhe nach dem Inhalt (Rand eingerechnet), damit die ganze Regel zu sehen ist.
function growBox(box){if(!box?.isConnected)return;box.style.height='auto';box.style.height=(box.scrollHeight+box.offsetHeight-box.clientHeight)+'px'}
async function renderArbeitsweise(box,id){
  box.replaceChildren(t('p','Lade die Arbeitsweise …'));
  const [rules,history,list,me]=await Promise.all([
    serverRules(id).then(async r=>r??(await loadArbeitsweise())??localRules()),ruleHistory(id).catch(()=>[]),wishes().catch(()=>null),
    sb.from('office_members').select('role').eq('user_id',id).maybeSingle()
  ]);
  if(await activeOwner()!==id)return;
  box.replaceChildren();
  box.appendChild(t('h3','Arbeitsweise'));
  box.appendChild(t('p',assistantText('So arbeitet {wer} für dich: im Chat, in der Morgennachricht, in Live und in den Routinen, auf allen Geräten. Ändern kannst du es hier oder im Chat («ab jetzt …»).')));
  const form=t('form',null,'office-personal-rules');
  const rows=[];
  // Ganze Regeln lesen (Gari, 06.12.2026: «un box grande en el que pueda leer todo el texto»): Felder, die mit dem Text
  // wachsen. Enter fügt keine Zeile ein (eine Regel ist ein Satz); im neuen Feld fügt Enter die Regel hinzu.
  const ruleBox=(value,label,onEnter)=>{
    const box=t('textarea');box.rows=1;box.maxLength=RULE_MAX;box.value=value;box.setAttribute('aria-label',label);
    box.addEventListener('input',()=>growBox(box));
    box.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();onEnter?.()}});
    return box;
  };
  const addRow=value=>{
    const row=t('div',null,'office-personal-memory-row');
    const input=ruleBox(value,'Regel');
    const del=t('button','Entfernen','secondary');del.type='button';
    del.addEventListener('click',()=>{row.remove();rows.splice(rows.indexOf(input),1)});
    row.append(input,del);form.insertBefore(row,adder);rows.push(input);
  };
  const adder=t('div',null,'office-personal-memory-row');
  const addFresh=()=>{const v=fresh.value.trim();if(v){addRow(v);fresh.value='';growBox(fresh);requestAnimationFrame(()=>rows.forEach(growBox))}};
  const fresh=ruleBox('','Neue Regel',addFresh);fresh.placeholder='Neue Regel, z. B. «Morgens zuerst die Termine, dann die Fristen.»';
  const add=t('button','Hinzufügen','secondary');add.type='button';
  add.addEventListener('click',addFresh);
  adder.append(fresh,add);form.appendChild(adder);
  if(!rules.length)form.insertBefore(t('p','Noch keine Regeln. Sag im Chat zum Beispiel: «Ab jetzt in der Morgennachricht zuerst die Termine.»'),adder);
  rules.forEach(addRow);
  const save=t('button','Speichern');save.type='submit';form.appendChild(save);
  const note=t('p','');note.setAttribute('role','status');form.appendChild(note);
  form.addEventListener('submit',async e=>{
    e.preventDefault();save.disabled=true;note.textContent='';
    const next=[...rows.map(x=>x.value),fresh.value];
    try{const r=await setRules(next,'hand',rules);note.textContent=r.status==='ok'?'Gespeichert.':'Nichts geändert.';await renderArbeitsweise(box,id)}
    catch(err){note.textContent=String(err?.message||err)}
    finally{save.disabled=false}
  });
  box.appendChild(form);
  requestAnimationFrame(()=>form.querySelectorAll('textarea').forEach(growBox));
  if(history.length){
    box.appendChild(t('h4','Verlauf'));
    for(const entry of history)box.appendChild(t('p',shortDate(entry.created_at)+' · '+(HISTORY_SOURCE[entry.quelle]||entry.quelle)+': '+historyText(entry),'small'));
    const undo=t('button',history[0].quelle==='rueckgaengig'?'Wiederherstellen':'Letzte Änderung rückgängig','secondary');undo.type='button';
    const undoNote=t('p','');undoNote.setAttribute('role','status');
    undo.addEventListener('click',async()=>{
      undo.disabled=true;
      try{const r=await undoRules();if(r.status==='ok')await renderArbeitsweise(box,id);else undoNote.textContent='Nichts rückgängig zu machen.'}
      catch(err){undoNote.textContent=String(err?.message||err);undo.disabled=false}
    });
    box.append(undo,undoNote);
  }
  box.appendChild(t('h3','Wünsche an das Office'));
  box.appendChild(t('p','Was noch nicht geht, steht hier als Wunsch. Die Administration sieht es und antwortet.'));
  if(list===null){box.appendChild(t('p','Die Wünsche sind gerade nicht erreichbar.'));return}
  const own=list.filter(w=>w.user_id===id),team=list.filter(w=>w.user_id!==id);
  if(!own.length)box.appendChild(t('p','Noch keine Wünsche.','small'));
  for(const w of own)box.appendChild(t('p','«'+w.wunsch+'» · '+(WISH_STATUS[w.status]||w.status)+(w.antwort?' · '+w.antwort:''),'small'));
  const wishForm=t('form',null,'office-personal-memory-row');
  const wishInput=t('input');wishInput.type='text';wishInput.maxLength=1000;wishInput.placeholder='Eigenen Wunsch notieren';wishInput.setAttribute('aria-label','Eigener Wunsch');
  const wishSave=t('button','Notieren','secondary');wishSave.type='submit';
  wishForm.append(wishInput,wishSave);
  wishForm.addEventListener('submit',async e=>{
    e.preventDefault();if(wishInput.value.trim().length<3)return;wishSave.disabled=true;
    try{await noteWish({wunsch:wishInput.value,quelle:'hand'});await renderArbeitsweise(box,id)}
    catch(err){wishSave.disabled=false;box.appendChild(t('p',String(err?.message||err)))}
  });
  box.appendChild(wishForm);
  if(me?.data?.role==='admin'&&team.length){
    box.appendChild(t('h4','Wünsche aus dem Team'));
    const ids=[...new Set(team.map(w=>w.user_id))];
    const names=await sb.from('office_members').select('user_id,display_name').in('user_id',ids);
    const name=Object.fromEntries((names.data||[]).map(x=>[x.user_id,String(x.display_name||'').split(/\s+/u)[0]]));
    for(const w of team){
      const row=t('form',null,'office-personal-memory-row');
      row.appendChild(t('span',(name[w.user_id]||'Jemand')+': «'+w.wunsch+'»'+(w.warum?' ('+w.warum+')':'')));
      const status=t('select');status.setAttribute('aria-label','Status');
      for(const [k,label] of Object.entries(WISH_STATUS)){const o=t('option',label);o.value=k;o.selected=w.status===k;status.appendChild(o)}
      const answer=t('input');answer.type='text';answer.maxLength=1000;answer.value=w.antwort||'';answer.placeholder='Antwort';answer.setAttribute('aria-label','Antwort');
      const ok=t('button','Speichern','secondary');ok.type='submit';
      row.append(status,answer,ok);
      row.addEventListener('submit',async e=>{
        e.preventDefault();ok.disabled=true;
        try{await answerWish(w.id,status.value,answer.value);ok.textContent='Gespeichert'}
        catch(err){ok.textContent=String(err?.message||err)}
        finally{ok.disabled=false}
      });
      box.appendChild(row);
    }
  }
}
// ---------- Kontaktzeiten (Gari, 06.12.2026) ----------
// Wann und wie oft der Assistent von sich aus schreibt: «Wann» (Tage, von–bis) und «Wie oft» (selten, normal, öfter),
// auch im Chat änderbar («ab jetzt nur vormittags»). Ohne eigene Wahl der Standard des Office, wie bisher. Gespeichert
// sofort beim Ändern, wie der Schalter darüber, über office_assistent_kontaktzeiten_setzen (prüft wie der Motor,
// isabella-presence.mjs); null stellt den Standard wieder her.
const KONTAKT_STANDARD=Object.freeze({tage:Object.freeze([1,2,3,4,5]),von:'07:30',bis:'19:00',wie_oft:'normal'});
const KONTAKT_TAGE=Object.freeze(['Mo','Di','Mi','Do','Fr','Sa','So']);
const KONTAKT_WIE_OFT=Object.freeze([['selten','Selten','höchstens eine Nachricht am Tag, am Morgen'],
  ['normal','Normal','bis zu drei am Tag'],['oefter','Öfter','bis zu fünf am Tag']]);
const kontaktMinuten=v=>{const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v||''));return m?Number(m[1])*60+Number(m[2]):null};
function kontaktzeitenAus(value){
  const k=value?.kontaktzeiten,standard=()=>({...KONTAKT_STANDARD,tage:[...KONTAKT_STANDARD.tage]});
  if(!k||typeof k!=='object'||Array.isArray(k))return standard();
  const tage=[...new Set((Array.isArray(k.tage)?k.tage:[]).filter(d=>Number.isInteger(d)&&d>=1&&d<=7))].sort((a,b)=>a-b);
  const von=kontaktMinuten(k.von),bis=kontaktMinuten(k.bis);
  if(!tage.length||von===null||bis===null||von<300||bis>1320||bis-von<60||!KONTAKT_WIE_OFT.some(([v])=>v===k.wie_oft))return standard();
  return {tage,von:k.von,bis:k.bis,wie_oft:k.wie_oft};
}
// «Mo–Fr, 7:30–19:00, normal»: Tage als Bereiche, Zeiten ohne führende Null.
function kontaktText(k){
  const tage=[...(k?.tage||[])].sort((a,b)=>a-b),teile=[];
  for(let i=0;i<tage.length;){let j=i;while(j+1<tage.length&&tage[j+1]===tage[j]+1)j++;
    teile.push(j-i>=2?KONTAKT_TAGE[tage[i]-1]+'–'+KONTAKT_TAGE[tage[j]-1]:tage.slice(i,j+1).map(d=>KONTAKT_TAGE[d-1]).join(', '));i=j+1}
  const uhr=v=>String(v||'').replace(/^0(\d)/,'$1');
  const oft=(KONTAKT_WIE_OFT.find(([v])=>v===k?.wie_oft)||[])[1]||'';
  return teile.join(', ')+', '+uhr(k?.von)+'–'+uhr(k?.bis)+(oft?', '+oft.toLowerCase():'');
}
// Auch aus dem Chat (Karte «Kontaktzeiten ändern»), ohne offenes Panel: wie setRules nur die angemeldete Person.
async function saveKontaktzeiten(k){
  await currentOwner();
  const {data,error}=await sb.rpc('office_assistent_kontaktzeiten_setzen',{p_kontaktzeiten:k??null});
  if(error)throw error;
  if(!data||!data.kontaktzeiten)throw new Error('Speicherung nicht bestätigt');
  return data;
}
function renderKontaktzeiten(body,value,enabled){
  let jetzt=kontaktzeitenAus(value),uhr=0;
  const box=t('fieldset',null,'office-personal-kontakt');box.disabled=!enabled;
  box.appendChild(t('legend','Wann'));
  const tage=t('div',null,'office-personal-kontakt-tage');
  const tagKnoepfe=KONTAKT_TAGE.map((name,i)=>{const b=t('button',name);b.type='button';b.dataset.tag=String(i+1);tage.appendChild(b);return b});
  box.appendChild(tage);
  const zeit=t('div',null,'office-personal-kontakt-zeit');
  const uhrFeld=(label)=>{const f=t('input');f.type='time';f.min='05:00';f.max='22:00';f.step='900';f.setAttribute('aria-label',label);return f};
  const von=uhrFeld('Von'),bis=uhrFeld('Bis');
  zeit.append(t('span','von'),von,t('span','bis'),bis);box.appendChild(zeit);
  box.appendChild(t('p','Wie oft','office-personal-kontakt-titel'));
  const oft=t('div',null,'office-personal-kontakt-oft');oft.setAttribute('role','radiogroup');oft.setAttribute('aria-label','Wie oft');
  const radios=KONTAKT_WIE_OFT.map(([wert,name,erklaerung])=>{
    const zeile=t('label'),r=t('input');r.type='radio';r.name='office-kontakt-wie-oft';r.value=wert;
    zeile.append(r,t('span',name),t('small',erklaerung));oft.appendChild(zeile);return r;
  });
  box.appendChild(oft);
  const fuss=t('div',null,'office-personal-kontakt-fuss');
  const status=t('p','','office-personal-kontakt-status');status.setAttribute('role','status');
  const standard=t('button','Standard','secondary');standard.type='button';
  fuss.append(status,standard);box.appendChild(fuss);
  box.appendChild(t('p',assistantText('Ändern kannst du es auch im Chat, etwa «ab jetzt nur vormittags». Was {wer} dir zugesagt hat («ich melde mich um 15 Uhr»), kommt dazu, aber nur in dieser Zeit.'),'office-personal-kontakt-hinweis'));
  const zeigen=k=>{
    tagKnoepfe.forEach(b=>b.setAttribute('aria-pressed',String(k.tage.includes(Number(b.dataset.tag)))));
    von.value=k.von;bis.value=k.bis;radios.forEach(r=>{r.checked=r.value===k.wie_oft});
    standard.hidden=JSON.stringify(k)===JSON.stringify({...KONTAKT_STANDARD,tage:[...KONTAKT_STANDARD.tage]});
  };
  const lesen=()=>({tage:tagKnoepfe.filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>Number(b.dataset.tag)),
    von:von.value,bis:bis.value,wie_oft:(radios.find(r=>r.checked)||{}).value||jetzt.wie_oft});
  const speichern=async k=>{
    status.textContent='Speichere …';
    try{const r=await saveKontaktzeiten(k);jetzt=kontaktzeitenAus({kontaktzeiten:r.kontaktzeiten});zeigen(jetzt);status.textContent='Gespeichert: '+kontaktText(jetzt)+'.'}
    catch(e){zeigen(jetzt);status.textContent='Nicht gespeichert: '+String(e?.message||e)}
  };
  const geaendert=()=>{
    const k=lesen(),a=kontaktMinuten(k.von),b=kontaktMinuten(k.bis);
    if(!k.tage.length){status.textContent='Mindestens ein Tag.';return}
    if(a===null||b===null||a<300||b>1320||b-a<60){status.textContent='«Bis» mindestens eine Stunde nach «von», zwischen 5 und 22 Uhr.';return}
    standard.hidden=false;status.textContent='';clearTimeout(uhr);uhr=setTimeout(()=>void speichern(k),500);
  };
  tagKnoepfe.forEach(b=>b.addEventListener('click',()=>{b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));geaendert()}));
  von.addEventListener('change',geaendert);bis.addEventListener('change',geaendert);
  radios.forEach(r=>r.addEventListener('change',geaendert));
  standard.addEventListener('click',()=>{clearTimeout(uhr);void speichern(null)});
  zeigen(jetzt);body.appendChild(box);
  return box;
}
async function setPresence(enabled){
  const id=await assertOwner();
  const value=await readOwnerPreference(id);
  await assertOwner();
  const next={...value,curiosityEnabled:enabled===true};
  const {error}=await sb.from('isabella_preferences').upsert({
    user_id:id,preference_key:'assistant',value:next,
    status:'confirmed',confidence:1,evidence:[{source:'explicit_user_setting',kind:'presence_opt_in'}],updated_at:new Date().toISOString()
  },{onConflict:'user_id,preference_key'});
  if(error)throw error;
  return (await readOwnerPreference(id)).curiosityEnabled===enabled;
}
// Persönliches (Gari, 23.12.2026): Die nächtliche Durchsicht der Gespräche gibt es im Office nur, wenn die Person sie selbst einschaltet
// (personalEnabled); der Motor liest ab diesem Augenblick (personalSince), nie, was davor gesagt wurde (assistant-profile.mjs).
async function setPersonal(enabled){
  const id=await assertOwner(),value=await readOwnerPreference(id);await assertOwner();
  const next={...value,personalEnabled:enabled===true};if(enabled===true)next.personalSince=new Date().toISOString();else delete next.personalSince;
  const {error}=await sb.from('isabella_preferences').upsert({
    user_id:id,preference_key:'assistant',value:next,
    status:'confirmed',confidence:1,evidence:[{source:'explicit_user_setting',kind:'personal_opt_in'}],updated_at:new Date().toISOString()
  },{onConflict:'user_id,preference_key'});
  if(error)throw error;
  return (await readOwnerPreference(id)).personalEnabled===(enabled===true);
}
function renderPersoenliches(body,value){
  const text=assistantText('{Wer} darf sich Persönliches merken'),label=t('label',text),an=t('input');
  an.type='checkbox';an.checked=value.personalEnabled===true;an.setAttribute('aria-label',text);label.prepend(an);
  const status=t('p','');status.setAttribute('role','status');
  body.append(label,t('p',assistantText('Dann liest {wer} nachts eure Gespräche des Tages noch einmal und merkt sich, was dir wichtig ist, wie es dir nach deinen eigenen Worten ging und wonach später zu fragen ist. Es zählt nur, was ihr ab jetzt besprecht. Das gehört zu deinem Konto; im Office sieht es sonst niemand, auch keine Administration. Ausschalten kannst du es jederzeit, Einzelnes unten vergessen lassen.'),'office-personal-hinweis'),status);
  an.addEventListener('change',async()=>{
    an.disabled=true;
    try{if(!await setPersonal(an.checked))throw new Error('Speicherung nicht bestätigt');status.textContent=an.checked?'Eingeschaltet.':'Ausgeschaltet. Was schon gemerkt ist, steht unten.'}
    catch(e){an.checked=!an.checked;status.textContent='Nicht gespeichert: '+String(e?.message||e)}
    finally{an.disabled=false}
  });
}
const SEITEN_ART=Object.freeze({gari:'über dich',isabella:'über sich',person:'Person',topic:'Thema',relationship:'Beziehung'});
// Eine Seite aus der nächtlichen Pflege ist ein Objekt: Zusammenfassung und Punkte mit Datum und Stand
// (isabella-dream.mjs); ältere Seiten können reiner Text sein. Bisher stand hier «[object Object]» (Gari, 06.12.2026).
const FAKT_STAND=Object.freeze({reemplazado:'überholt',conflicto:'widersprüchlich',incierto:'unsicher'});
const isoDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?String(v).split('-').reverse().join('.'):'';
function pageNodes(page){
  if(typeof page==='string')return [t('p',page.slice(0,4000),'office-personal-seite-text')];
  const out=[],resumen=String(page?.resumen||'').trim();
  if(resumen)out.push(t('p',resumen.slice(0,1200),'office-personal-seite-text'));
  const hechos=(Array.isArray(page?.hechos)?page.hechos:[]).filter(h=>String(h?.texto||'').trim()).slice(0,40);
  if(hechos.length){
    const list=t('ul',null,'office-personal-seite-punkte');
    for(const h of hechos){
      const item=t('li',String(h.texto).trim().slice(0,500));
      const meta=[isoDay(h.fecha),FAKT_STAND[h.estado]||''].filter(Boolean).join(' · ');
      if(meta)item.append(' ',t('span',meta,'office-personal-seite-meta'));
      if(h.estado==='reemplazado')item.classList.add('ist-ueberholt');
      list.appendChild(item);
    }
    out.push(list);
  }
  return out.length?out:[t('p','Noch kein Text.','office-personal-seite-text')];
}
async function ownerMemories(id){
  const [memories,claims,entities]=await Promise.all([
    sb.from('isabella_memories').select('id,content,client_key,created_at')
      .eq('user_id',id).eq('status','active').order('created_at',{ascending:false}).limit(100),
    sb.from('isabella_model_claims').select('id,claim,status')
      .eq('user_id',id).in('status',['confirmed','hypothesis']).limit(100),
    sb.from('isabella_entities').select('id,name,entity_type,metadata')
      .eq('user_id',id).is('metadata->>forgotten_at',null).limit(100)
  ]);
  for(const response of [memories,claims,entities])if(response.error)throw response.error;
  return [
    ...(memories.data||[]).map(x=>({kind:'memory',id:x.id,label:x.content})),
    ...(claims.data||[]).map(x=>({kind:'claim',id:x.id,label:x.claim})),
    ...(entities.data||[]).filter(x=>x.metadata?.page).map(x=>({kind:'entity',id:x.id,label:x.name,
      art:String(x.entity_type||''),seite:x.metadata.page}))
  ].filter(x=>x.id&&x.label);
}
async function forget(kind,id){
  if(!['memory','claim','entity'].includes(kind)||!id)return false;
  await assertOwner();
  const {data,error}=await sb.rpc('office_romy_forget_private_memory',{p_kind:kind,p_id:id});
  if(error||data?.status!=='forgotten')throw error||new Error('Entfernung nicht bestätigt.');
  return true;
}
async function openPanel(){
  if(busy)return;
  busy=true;
  const seq=++serial;
  const body=container();
  if(!body){busy=false;return}
  body.appendChild(t('p','Persönliche Erinnerungen gehören nur zu deinem Konto. Die Projektakte ist davon getrennt.'));
  body.appendChild(t('p','Lade persönliche Angaben …'));
  try{
    const id=await activeOwner();
    if(!id)throw new Error('Bitte im Office anmelden.');
    if(ownerId!==id)ownerId=id;
    await alignPageNames(id).catch(()=>0);
    const [value,items]=await Promise.all([readOwnerPreference(id),ownerMemories(id)]);
    if(seq!==serial||await activeOwner()!==id)return;
    body.replaceChildren();
    // Name, nickname and how it calls you. Empty name: «KI-Assistent».
    body.appendChild(t('h3','Name'));
    const form=t('form',null,'office-personal-name');
    const field=(key,labelText,hint,max)=>{
      const l=t('label',labelText);const input=t('input');input.type='text';input.name=key;input.maxLength=max;
      input.value=String(identity[key]||'');input.placeholder=hint;input.autocomplete='off';l.appendChild(input);form.appendChild(l);return input;
    };
    field('name','Wie soll dein Assistent heißen?',DEFAULT_NAME,40);
    field('spitzname','Spitzname (optional)','z. B. Sam',24);
    field('rufname','Wie soll dein Assistent dich nennen? (optional)','dein Vorname',40);
    const save=t('button','Speichern');save.type='submit';form.appendChild(save);
    const note=t('p','');note.setAttribute('role','status');form.appendChild(note);
    form.addEventListener('submit',async e=>{
      e.preventDefault();save.disabled=true;note.textContent='';
      try{const name=await saveAssistantName(Object.fromEntries(new FormData(form)));note.textContent='Gespeichert. Dein Assistent heißt jetzt '+name+'.';}
      catch(err){note.textContent='Nicht gespeichert: '+String(err?.message||err);}
      finally{save.disabled=false}
    });
    body.appendChild(form);
    // Aussehen (05.12.2026, Gari: Avatar «Serie Blanca v3»): der Editor kommt aus dem Office-Modul office-avatar.js;
    // fehlt es (oder scheitert es), bleibt der Abschnitt weg und der Rest des Panels unverändert.
    if(typeof window.TBA_OFFICE_AVATAR?.editor==='function'){
      const aussehen=t('section',null,'office-personal-aussehen');body.appendChild(aussehen);
      try{window.TBA_OFFICE_AVATAR.editor(aussehen)}catch{aussehen.remove()}
    }
    const arbeitsweise=t('section',null,'office-personal-arbeitsweise');body.appendChild(arbeitsweise);
    void renderArbeitsweise(arbeitsweise,id).catch(()=>{arbeitsweise.replaceChildren(t('p','Die Arbeitsweise ist gerade nicht erreichbar.'))});
    const heading=t('h3','Meine persönlichen Einstellungen');body.appendChild(heading);
    const label=t('label',assistantText('{Wer} darf mir von sich aus schreiben'));
    const toggle=t('input');toggle.type='checkbox';toggle.checked=value.curiosityEnabled!==false;
    toggle.setAttribute('aria-label',assistantText('{Wer} darf mir von sich aus schreiben'));
    label.prepend(toggle);
    body.appendChild(label);
    const kontakt=renderKontaktzeiten(body,value,toggle.checked);
    toggle.addEventListener('change',async()=>{
      toggle.disabled=true;
      try{
        if(!await setPresence(toggle.checked))throw new Error('Speicherung nicht bestätigt');
      }catch(e){toggle.checked=!toggle.checked;body.appendChild(t('p','Nicht gespeichert: '+String(e?.message||e)));}
      finally{toggle.disabled=false;kontakt.disabled=!toggle.checked}
    });
    renderPersoenliches(body,value);
    body.appendChild(t('h3',assistantText('Was {wer} sich gemerkt hat')));
    if(!items.length)body.appendChild(t('p','Noch keine gespeicherten Einträge.'));
    for(const item of items){
      const line=t('div',null,'office-personal-memory-row');
      if(item.seite){
        // Eine Seite je Person oder Thema (Gari, 06.12.2026: «solo aparecen nombres y no el contexto»): der Name öffnet
        // die Seite, wie der Assistent sie geschrieben hat; die Art sagt, wovon sie handelt.
        const seite=t('details',null,'office-personal-seite'),kopf=t('summary',String(item.label).slice(0,200));
        if(SEITEN_ART[item.art])kopf.append(' ',t('span',SEITEN_ART[item.art],'office-personal-seite-art'));
        seite.append(kopf,...pageNodes(item.seite));line.appendChild(seite);
      }else line.appendChild(t('span',String(item.label).slice(0,1000)));
      const del=t('button','Vergessen','secondary');del.type='button';
      del.setAttribute('aria-label','Persönlichen Eintrag vergessen');
      del.addEventListener('click',async()=>{
        if(!window.confirm('Diesen persönlichen Eintrag samt verknüpfter Erinnerung vergessen?'))return;
        del.disabled=true;
        try{
          await assertOwner();
          if(await forget(item.kind,item.id)){line.remove();}
        }catch{del.disabled=false;body.appendChild(t('p','Nicht gelöscht: Der Server hat die Änderung nicht bestätigt.'));}
      });
      line.appendChild(del);body.appendChild(line);
    }
    body.appendChild(t('p','Anzeigen und Vergessen beziehen sich auf gespeicherte Erinnerungen, nicht auf das vollständige Gesprächsarchiv.'));
  }catch(e){
    if(seq===serial){body.replaceChildren();body.appendChild(t('p',String(e?.message||'Persönliche Daten derzeit nicht verfügbar.')));}
  }finally{busy=false}
}
function menu(){
  if(document.getElementById('officePersonalMemory'))return;
  const signout=document.getElementById('officeSignOut');
  if(!signout?.parentNode)return;
  const b=t('button','Mein Assistent','office-assistant-menu-action');
  b.id='officePersonalMemory';b.type='button';
  b.addEventListener('click',()=>{document.getElementById('closeDrawer')?.click();void openPanel()});
  signout.parentNode.insertBefore(b,signout);
}
sb.auth.onAuthStateChange?.((_event,session)=>{
  if(ownerId&&session?.user?.id!==ownerId){
    ++serial;ownerId=null;
    window.ISABELLA_APP?.closeModal?.();
  }
  // Another person on this device: never show the previous person's name for the assistant.
  if(!session?.user?.id){identity={};arbeitsweiseFor=null;try{localStorage.removeItem(CACHE)}catch{};applyName();}
  else{void loadAssistantName();if(arbeitsweiseFor!==session.user.id)void loadArbeitsweise();}
});
window.TBA_OFFICE_PERSONAL=Object.freeze({openPanel,setPresence,setPersonal,forget,ownerMemories,activeOwner,loadAssistantName,saveAssistantName,assistantName,
  saveKontaktzeiten,kontaktText,
  loadArbeitsweise,applyRuleProposal,undoRules,noteWish,cleanRules});
menu();
applyName();
void loadAssistantName();
void loadArbeitsweise();
})();
