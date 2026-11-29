// Voice inside the chat (29.11.2026). Gari: «integra la voz al chat … así no funciona tampoco en Claude o en GPT».
// Like ChatGPT and Claude: the sound wave next to the microphone starts the conversation at once, the message field
// turns into the voice bar (what is happening, mute, voice settings, «Beenden»), and what is said shows in the chat
// while it is said. What is kept comes back with the conversation itself. No sheet, no frame, no player.
// Same engine as live.js: GPT-Live over WebRTC; facts, memory and actions are delegated to the canonical
// isabella-chat and come back only with checked receipts. The Live page stays for a test on its own.
(()=>{
  "use strict";
  if(typeof window==="undefined"||typeof document==="undefined")return;
  const OFFICE=window.APP_PROFILE==="office";
  const lv=(es,de)=>OFFICE?de:es;
  const IDLE_MS=120000,ICE_WAIT_MS=9000,SPEAKING_MS=1400,NOTE_MS=8000;
  const SETTINGS_KEY="minds-voice-settings",ORIGINAL_VOICE="isabella-original-v1";
  const VOICES=OFFICE
    ?[["nuri","Nuri"],["brise","Brise"],["juni","Juni"],["flitz","Flitz"],["marin","Marin"],["cedar","Cedar"],["sage","Sage"]]
    :[[ORIGINAL_VOICE,"Isabella · Original I"],["nuri","Nuri"],["brise","Brise"],["marin","Marin"],["cedar","Cedar"],
      ["coral","Coral"],["shimmer","Shimmer"],["sage","Sage"],["alloy","Alloy"],["ash","Ash"],["ballad","Ballad"],
      ["echo","Echo"],["verse","Verse"],["gleam","Gleam · Norteamérica"],["willow","Willow · Irlanda"],
      ["quartz","Quartz · Australia"],["ripple","Ripple · Australia"],["vesper","Vesper · Reino Unido"],
      ["stone","Stone · Irlanda"],["meridian","Meridian · Norteamérica"],["delta","Delta · EE. UU."],
      ["cinder","Cinder · EE. UU."],["beacon","Beacon · Filipinas"],["juni","Juni · alemán"],["flitz","Flitz · alemán"],
      ["sillage","Sillage · francés"],["bossa","Bossa · portugués"],["tempo","Tempo · portugués"],["nira","Nira · hindi"],
      ["harema","Harema · japonés"],["shida","Shida · japonés"],["noeul","Noeul · coreano"]];
  // Office: the name each member gave the assistant (28.11.2026), «KI-Assistent» until then; Window: Isabella.
  const say=template=>{
    if(!OFFICE)return String(template).replace(/\{(name|Wer|wer|wem|wen)\}/g,"Isabella");
    try{if(typeof window.MINDS_ASSISTANT_TEXT==="function")return String(window.MINDS_ASSISTANT_TEXT(template))}catch{}
    const forms={name:"KI-Assistent",Wer:"Der KI-Assistent",wer:"der KI-Assistent",wem:"dem KI-Assistenten",wen:"den KI-Assistenten"};
    return String(template).replace(/\{(name|Wer|wer|wem|wen)\}/g,(_,k)=>forms[k]);
  };
  const shownError={
    auth_required:lv("Inicia sesión antes de hablar con Isabella.","Melde dich bitte zuerst im TBA Office an."),
    invalid_session:lv("La sesión ha caducado. Vuelve a iniciar sesión.","Deine Anmeldung ist abgelaufen. Melde dich bitte neu an."),
    live_not_configured:lv("La voz todavía no está configurada en el servidor.","Das Sprachgespräch ist im Office noch nicht eingerichtet."),
    live_capacity_unavailable:lv("El servicio de voz está ocupado. Prueba en un momento.","Der Sprachdienst ist gerade ausgelastet. Versuch es gleich noch einmal."),
    live_provider_unavailable:lv("El servicio de voz no permitió iniciar la conversación.","Der Sprachdienst hat das Gespräch abgelehnt."),
    live_connection_failed:lv("No fue posible conectar el audio.","Die Audioverbindung kam nicht zustande."),
    invalid_audio_sdp:lv("El navegador no preparó una conexión de audio válida.","Der Browser konnte keine gültige Audioverbindung vorbereiten."),
    invalid_voice:lv("Esa voz no está disponible. Elige otra en los ajustes.","Diese Stimme gibt es nicht. Wähl in den Einstellungen eine andere."),
    original_voice_provider_unavailable:"La creación de la voz no se completó. Las voces existentes siguen disponibles.",
    original_voice_invalid_request:"OpenAI rechazó los parámetros de creación de la voz.",
    original_voice_access_denied:"La API rechazó el acceso para crear voces.",
    original_voice_invalid_response:"OpenAI no devolvió una voz utilizable.",
    original_voice_save_failed:"La voz se creó, pero no pude guardarla. No la uso sin un identificador verificado.",
    original_voice_unavailable:"No pude recuperar la voz original.",
    original_voice_not_ready:"La voz original todavía no está preparada."
  };
  const ICON={
    settings:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
    mic:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/><path class="voice-bar-slash" d="M4 4l16 16"/></svg>'
  };

  function readSettings(){
    let saved={};
    try{saved=JSON.parse(localStorage.getItem(SETTINGS_KEY)||"{}")||{}}catch{}
    // Like Claude and ChatGPT a sentence goes straight on; checking it first stays one tap away in the settings.
    return {voice:VOICES.some(([v])=>v===saved.voice)?saved.voice:"nuri",review:saved.review===true};
  }
  function writeSettings(next){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(next))}catch{}}
  const el=(tag,className,text)=>{
    const node=document.createElement(tag);
    if(className)node.className=className;
    if(text!=null)node.textContent=String(text);
    return node;
  };

  let ui=null;
  let peer=null,microphone=null,channel=null,idleTimer=null,speakingTimer=null,noteTimer=null,delegationTimer=null;
  let active=false,epoch=0,sessionReady=false,remoteTrack=false,playbackStarted=false,muted=false;
  let transcript=null,conversationId=null,waitingDelegation=null,pendingTurn=null;
  const seenDelegations=new Set(),captions=new Map();

  // The voice bar sits where the message field is; the live lines sit right under the conversation.
  function mount(){
    if(ui&&ui.bar.isConnected&&ui.live.isConnected)return ui;
    const messages=document.getElementById("messages");
    const wrap=messages?.closest("#assistantScreen")?.querySelector(".composer-wrap")||document.querySelector(".composer-wrap");
    if(!messages||!wrap)return null;
    const bar=el("div","voice-bar hidden");
    bar.dataset.state="idle";bar.setAttribute("role","group");
    bar.setAttribute("aria-label",lv("Conversación de voz","Sprachgespräch"));
    const wave=el("span","voice-bar-wave");wave.setAttribute("aria-hidden","true");
    for(let i=0;i<5;i++)wave.append(el("i"));
    const status=el("span","voice-bar-status");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
    const sound=el("button","voice-bar-sound hidden",lv("Activar sonido","Ton einschalten"));sound.type="button";
    const gear=el("button","voice-bar-icon voice-bar-settings");gear.type="button";gear.innerHTML=ICON.settings;
    gear.setAttribute("aria-label",lv("Voz y ajustes","Stimme und Einstellungen"));gear.setAttribute("aria-expanded","false");
    const mute=el("button","voice-bar-icon voice-bar-mute");mute.type="button";mute.innerHTML=ICON.mic;
    mute.setAttribute("aria-pressed","false");mute.setAttribute("aria-label",lv("Silenciar el micrófono","Mikrofon stummschalten"));
    const end=el("button","voice-bar-end",lv("Finalizar","Beenden"));end.type="button";
    const panel=el("div","voice-settings hidden");panel.setAttribute("role","group");
    panel.setAttribute("aria-label",lv("Ajustes de la voz","Einstellungen für das Sprachgespräch"));
    const voiceRow=el("label","voice-settings-row");
    const select=el("select","voice-settings-voice");
    for(const [value,label] of VOICES){const option=el("option",null,label);option.value=value;select.append(option)}
    voiceRow.append(el("span",null,say(lv("Voz de {name}","Stimme für {wen}"))),select);
    const hint=el("p","voice-settings-hint hidden",lv("Se aplica desde la próxima conversación.","Gilt ab dem nächsten Gespräch."));
    const reviewRow=el("label","voice-settings-check");
    const reviewBox=el("input","voice-settings-review");reviewBox.type="checkbox";
    reviewRow.append(reviewBox,el("span",null,say(lv("Revisar lo que entendió antes de consultar","Text prüfen, bevor er an {wen} geht"))));
    const keep=el("p","voice-settings-note",lv("El chat guarda el texto de lo hablado; el audio no se guarda.",
      "Im Chat bleibt, was du sagst, und jede geprüfte Antwort. Der Ton wird nicht gespeichert."));
    panel.append(voiceRow,hint,reviewRow,keep);
    bar.append(wave,status,sound,gear,mute,end,panel);
    wrap.append(bar);
    const live=el("div","voice-live-turns");live.hidden=true;
    messages.after(live);
    const audio=el("audio","voice-audio");audio.autoplay=true;audio.setAttribute("playsinline","");audio.hidden=true;
    document.body.append(audio);
    gear.addEventListener("click",()=>{
      const open=panel.classList.contains("hidden");
      if(open){const s=readSettings();select.value=s.voice;reviewBox.checked=s.review;hint.classList.toggle("hidden",!active)}
      panel.classList.toggle("hidden",!open);gear.setAttribute("aria-expanded",open?"true":"false");
    });
    select.addEventListener("change",()=>writeSettings({...readSettings(),voice:select.value}));
    reviewBox.addEventListener("change",()=>writeSettings({...readSettings(),review:reviewBox.checked}));
    document.addEventListener("pointerdown",e=>{
      if(!panel.classList.contains("hidden")&&!panel.contains(e.target)&&!gear.contains(e.target)){
        panel.classList.add("hidden");gear.setAttribute("aria-expanded","false");
      }
    });
    mute.addEventListener("click",()=>setMuted(!muted));
    end.addEventListener("click",()=>stop());
    sound.addEventListener("click",tryPlay);
    audio.addEventListener("playing",()=>{if(active&&remoteTrack){playbackStarted=true;sound.classList.add("hidden")}});
    audio.addEventListener("error",()=>{if(active&&remoteTrack)sound.classList.remove("hidden")});
    ui={wrap,bar,status,sound,gear,mute,end,panel,live,audio};
    return ui;
  }
  function scroller(){
    for(let node=ui?.live.parentElement;node&&node!==document.body;node=node.parentElement){
      const overflow=getComputedStyle(node).overflowY;
      if((overflow==="auto"||overflow==="scroll")&&node.scrollHeight>node.clientHeight)return node;
    }
    return null;
  }
  function scrollToEnd(){
    const box=scroller();
    if(box&&box.scrollHeight-box.scrollTop-box.clientHeight<320)box.scrollTop=box.scrollHeight;
  }
  function hideLiveIfEmpty(){if(ui&&!ui.live.children.length)ui.live.hidden=true}
  function phase(value,message){
    if(!ui)return;
    ui.bar.dataset.state=value;ui.status.textContent=message||"";
  }
  function listening(){
    if(!active)return;
    if(!sessionReady&&!remoteTrack)return phase("connecting",lv("Conectando…","Verbinde …"));
    if(pendingTurn?.busy)return phase("thinking",say(lv("{name} lo está consultando…","{name} schaut nach …")));
    if(pendingTurn)return phase("review",lv("Revisa el texto en el chat","Prüf den Text im Chat"));
    if(muted)return phase("muted",lv("Micrófono silenciado","Mikrofon aus"));
    phase("listening",lv("Te escucho","Ich höre zu"));
  }
  function speaking(){
    if(!active)return;
    if(!pendingTurn)phase("speaking",say(lv("{name} habla","{name} spricht")));
    clearTimeout(speakingTimer);
    speakingTimer=setTimeout(listening,SPEAKING_MS);
  }
  // A line about the conversation (it ended, a check failed); it goes away by itself.
  function note(message){
    const view=mount();
    if(!view||!message)return;
    let box=view.live.querySelector(".voice-note");
    if(!box){box=el("p","voice-note");box.setAttribute("role","status");view.live.append(box)}
    box.textContent=String(message);view.live.hidden=false;
    clearTimeout(noteTimer);
    noteTimer=setTimeout(()=>{box.remove();hideLiveIfEmpty()},NOTE_MS);
    scrollToEnd();
  }
  // What is being said right now. A line the chat keeps leaves as soon as the conversation shows it.
  function caption(part,author){
    if(!ui||!part||part.author!==author)return;
    let node=captions.get(part.id);
    if(!node){
      // Office keeps what the person says and the checked answers; the voice's own words are heard, not kept.
      if(OFFICE&&author==="gari")dropSpoken();
      node=el("div","message "+(author==="gari"?"user":"assistant")+" voice-live");
      node.dataset.voiceTurn=part.id;
      if(author!=="gari"){
        const tag=el("span","voice-live-tag",say(lv("{name} · de viva voz","{name} · gesprochen")));
        tag.setAttribute("aria-hidden","true");node.append(tag);
      }
      node.append(el("span","voice-live-text"));
      ui.live.insertBefore(node,ui.live.querySelector(".voice-review,.voice-note"));
      captions.set(part.id,node);ui.live.hidden=false;
    }
    node.querySelector(".voice-live-text").textContent=part.text;
    scrollToEnd();
  }
  function dropCaption(id){
    const node=captions.get(id);
    if(node){node.remove();captions.delete(id)}
    hideLiveIfEmpty();
  }
  function dropSpoken(){
    for(const [id,node] of captions)if(node.classList.contains("assistant")){node.remove();captions.delete(id)}
  }
  async function refresh(){
    // Office rebuilds the chat from its conversation; Window pulls it with the rest of its data.
    try{
      const chat=window.TBA_OFFICE_ENGINE_CHAT;
      if(chat?.reconcile&&await chat.reconcile()===false){
        await new Promise(r=>setTimeout(r,700));
        await chat.reconcile();
      }
    }catch{}
    try{await window.ISABELLA_SYNC_PULL_NOW?.()}catch{}
  }
  function makeTranscript(auth,conversation){
    return window.ISABELLA_LIVE_TRANSCRIPT.turns({id:()=>crypto.randomUUID(),write:async turn=>{
      // Office speech is a client-authored transcript; a model's unverified
      // voice output must never be inserted as a canonical agent reply.
      if(OFFICE&&turn.author==="isabella")return;
      const response=await fetch(auth.url+"/functions/v1/isabella-live-session",{method:"POST",keepalive:true,
        headers:{apikey:auth.key,Authorization:"Bearer "+auth.token,"Content-Type":"application/json"},
        body:JSON.stringify({action:"save_transcript",conversation_id:conversation,...turn})});
      const receipt=await response.json();
      if(!response.ok||receipt.saved!==true||receipt.turn_id!==turn.turn_id)throw Error("voice_write_failed");
      // Kept: the conversation shows it now, so the live line goes.
      void refresh().then(()=>dropCaption(turn.turn_id));
    },onError:()=>note(lv("Quedó una transcripción sin comprobar. Revisa el chat.","Eine Transkription ließ sich nicht bestätigen. Schau bitte im Chat nach."))});
  }
  function send(obj){
    if(channel?.readyState!=="open")return false;
    try{channel.send(JSON.stringify({...obj,event_id:crypto.randomUUID()}));return true}
    catch{return false}
  }
  function keepAlive(){
    clearTimeout(idleTimer);idleTimer=null;
    if(!active)return;
    const token=epoch;
    // Every second is billed: two minutes in which nobody spoke end it, unless an answer is on its way.
    idleTimer=setTimeout(()=>{
      if(token!==epoch||!active)return;
      if(pendingTurn?.busy||waitingDelegation){keepAlive();return}
      stop(lv("Conversación cerrada tras 2 minutos sin hablar.","Nach 2 Minuten ohne Gespräch beendet."));
    },IDLE_MS);
  }
  function setMuted(value){
    muted=!!value;
    try{microphone?.getAudioTracks().forEach(t=>{t.enabled=!muted})}catch{}
    if(ui){
      ui.mute.setAttribute("aria-pressed",muted?"true":"false");
      ui.mute.setAttribute("aria-label",muted?lv("Activar el micrófono","Mikrofon einschalten"):lv("Silenciar el micrófono","Mikrofon stummschalten"));
      ui.bar.classList.toggle("is-muted",muted);
    }
    keepAlive();listening();
  }
  function tryPlay(){
    if(!ui)return;
    ui.audio.muted=false;
    const attempt=ui.audio.play();
    if(attempt&&typeof attempt.catch==="function")attempt.catch(()=>{if(active&&remoteTrack)ui.sound.classList.remove("hidden")});
  }

  // Checking first (a setting): what was understood appears under the conversation; nothing goes on without «Senden».
  function showReview(turn,text){
    const view=mount();
    if(!view)return;
    view.live.querySelector(".voice-review")?.remove();
    const card=el("div","voice-review");card.setAttribute("role","group");
    card.setAttribute("aria-label",lv("Revisar antes de consultar","Vor dem Senden prüfen"));
    const label=el("label","voice-review-label",say(lv("Revisa lo que entendí antes de consultarlo.","Prüf, was {wer} verstanden hat. Erst wenn du es freigibst, geht es weiter.")));
    const area=el("textarea","voice-review-text");area.rows=2;area.maxLength=2000;area.value=text;
    area.id="voiceReview"+Date.now();label.htmlFor=area.id;
    const go=el("button","voice-review-send primary",lv("Consultar","Senden"));go.type="button";
    const drop=el("button","voice-review-drop secondary",lv("Descartar","Verwerfen"));drop.type="button";
    const actions=el("div","voice-review-actions");actions.append(go,drop);
    card.append(label,area,actions);
    view.live.insertBefore(card,view.live.querySelector(".voice-note"));view.live.hidden=false;
    area.addEventListener("input",keepAlive);
    go.addEventListener("click",()=>{
      const message=area.value.trim();
      if(!message){area.focus();return}
      card.remove();hideLiveIfEmpty();
      void sendToCanonical(turn,message);
    });
    drop.addEventListener("click",()=>{
      card.remove();hideLiveIfEmpty();
      if(pendingTurn!==turn)return;
      turn.done=true;pendingTurn=null;
      send({type:"session.commentary.append",delegation_id:turn.delegationId||null,content:lv("De acuerdo, lo dejo.","Gut, dann lasse ich das.")});
      keepAlive();listening();
    });
    listening();scrollToEnd();
  }
  async function sendToCanonical(turn,message){
    if(!active||!turn||turn.busy||turn.done||turn.epoch!==epoch||turn!==pendingTurn)return;
    if(!message||message.length>2000){
      note(lv("Comprueba la frase: entre 1 y 2000 caracteres.","Bitte zwischen 1 und 2000 Zeichen."));
      turn.done=true;pendingTurn=null;listening();return;
    }
    turn.busy=true;turn.requestId=crypto.randomUUID();listening();
    const token=epoch;
    try{
      const sb=window.MINDS_SUPABASE,cfg=window.MINDS_SUPABASE_CONFIG;
      if(!sb||!cfg?.url||!cfg.publishableKey)throw Error("offline");
      const {data:{session},error}=await sb.auth.getSession();
      if(error||!session?.access_token)throw Error("session");
      if(token!==epoch||turn!==pendingTurn)return;
      // Use the *same* canonical tool-capable and source-first backend as the text chat.
      // Never infer read-only authority or replay an ambiguous transport failure.
      const response=await fetch(cfg.url+"/functions/v1/isabella-chat",{method:"POST",
        headers:{apikey:cfg.publishableKey,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
        body:JSON.stringify({message,context:{
          locale:navigator.language||(OFFICE?"de-DE":"es-MX"),
          timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||"Europe/Berlin",
          recent_local_conversation:[],preferences:{}
        },background:false,attachments:[],stream:false,
          surface:"chat_browser",client_message_id:turn.requestId,voice_delegation:true,voice_conversation_id:conversationId})});
      const result=await response.json().catch(()=>null);
      if(token!==epoch||turn!==pendingTurn)return;
      if(!response.ok||result?.error){
        note(String(result?.message||lv("No pude confirmar el resultado. Revisa el chat antes de repetirlo.","Das Ergebnis ist nicht bestätigt. Schau bitte in den Chat, bevor du es wiederholst.")).slice(0,240));
        return;
      }
      const integrity=window.MINDS_TURN_INTEGRITY;
      const outcome=window.ISABELLA_LIVE_CANONICAL?.admission?.(result,integrity?.validate,integrity?.summary);
      if(!outcome?.ok){
        note(lv("La respuesta no tiene un comprobante completo; no la leo en voz alta.","Es liegt kein vollständiger Prüfbeleg vor. Die Antwort wird nicht vorgelesen."));
        return;
      }
      // What is kept (the checked answer, a card to confirm) is in the conversation now.
      void refresh();
      // A verified canonical result can be paraphrased by GPT-Live; a transcript
      // fragment, inferred intent or model claim never becomes an action receipt.
      if(!send({type:"session.commentary.append",delegation_id:turn.delegationId||null,content:outcome.spoken}))
        note(lv("No pude pasar la respuesta a la voz; está en el chat.","Vorlesen ließ sich die Antwort nicht; sie steht im Chat."));
      else if(outcome.hasReview)
        note(say(lv("Isabella dejó una propuesta en el chat. No se ha aplicado.","{Wer} hat dir einen Vorschlag in den Chat gelegt. Er ist noch nicht ausgeführt.")));
    }catch{
      if(token!==epoch||turn!==pendingTurn)return;
      // The request may already have reached the backend. Do NOT retry it.
      note(lv("No pude confirmar el resultado. Puede que ya haya llegado: revisa el chat antes de repetirlo.","Das Ergebnis ließ sich nicht bestätigen. Die Anfrage könnte schon angekommen sein. Schau bitte zuerst in den Chat."));
    }finally{
      if(token===epoch&&turn===pendingTurn){turn.busy=false;turn.done=true;pendingTurn=null;keepAlive();listening()}
    }
  }
  function tryDelegation(){
    const waiting=waitingDelegation;
    if(!waiting)return;
    const owner=transcript?.ownerAt(waiting.offset);
    if(!owner){
      clearTimeout(delegationTimer);
      delegationTimer=setTimeout(()=>{
        if(waitingDelegation!==waiting)return;
        waitingDelegation=null;
        send({type:"session.commentary.append",delegation_id:waiting.id,content:lv("No recibí una frase completa. ¿Me la repites?","Ich habe keinen ganzen Satz gehört. Sagst du es noch einmal?")});
      },1800);
      return;
    }
    clearTimeout(delegationTimer);waitingDelegation=null;
    if(pendingTurn){
      send({type:"session.commentary.append",delegation_id:waiting.id,content:lv("Hay otra consulta en curso.","Eine andere Anfrage läuft bereits.")});
      return;
    }
    pendingTurn={delegationId:waiting.id,epoch,requestId:null,busy:false,done:false};
    const text=String(owner.text||"").trim().slice(0,2000);
    if(readSettings().review)showReview(pendingTurn,text);
    else void sendToCanonical(pendingTurn,text);
  }
  function handleEvent(raw,token){
    if(token!==epoch)return;
    let event;
    try{event=JSON.parse(raw)}catch{return}
    const type=event?.type;
    if(type==="session.started"){
      sessionReady=true;keepAlive();listening();
    }else if(type==="session.input_transcript.delta"){
      keepAlive();
      const part=transcript?.add("gari",event);
      if(part?.author==="gari")caption(part,"gari");
      if(waitingDelegation){clearTimeout(delegationTimer);delegationTimer=setTimeout(tryDelegation,250)}
    }else if(type==="session.output_transcript.delta"){
      keepAlive();
      const part=transcript?.add("isabella",event);
      if(part?.author==="isabella")caption(part,"isabella");
      speaking();
    }else if(type==="session.delegation.created"){
      keepAlive();
      // Delegation metadata does not contain the user's utterance; it is taken from the transcript.
      const id=event?.delegation?.id;
      if(event?.delegation?.target==="client"&&typeof id==="string"&&
         /^[A-Za-z0-9_-]{5,200}$/.test(id)&&!seenDelegations.has(id)){
        seenDelegations.add(id);
        // Suppress speculative spoken progress, then wait for the owner's utterance.
        send({type:"session.thinking.append",delegation_id:id,content:""});
        waitingDelegation={id,offset:event.offset_ms};
        tryDelegation();
      }
    }else if(type==="session.closed"){
      stop(lv("La conversación terminó.","Das Gespräch wurde beendet."));
    }else if(type==="error"||type==="session.error"){
      note(lv("El servicio de voz informó de un error. Si ya no responde, finaliza y vuelve a empezar.","Beim Sprachdienst ist ein Fehler aufgetreten. Wenn nichts mehr kommt, beende das Gespräch und starte neu."));
    }
  }
  async function iceReady(pc){
    if(pc.iceGatheringState==="complete")return;
    await new Promise((resolve,reject)=>{
      let finished=false;
      const done=error=>{
        if(finished)return;
        finished=true;clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange",check);
        error?reject(error):resolve();
      };
      const check=()=>{if(pc.iceGatheringState==="complete")done()};
      const timer=setTimeout(()=>done(new Error("ice_timeout")),ICE_WAIT_MS);
      pc.addEventListener("icegatheringstatechange",check);
      check();
    });
  }
  async function connect(view,voice,token){
    try{
      const sb=window.MINDS_SUPABASE,cfg=window.MINDS_SUPABASE_CONFIG;
      if(!sb||!cfg?.url||!cfg.publishableKey)throw new Error(lv("No hay conexión con el servidor.","Keine Verbindung zum Office."));
      const {data:{session},error}=await sb.auth.getSession();
      if(error||!session?.access_token)throw new Error(shownError.auth_required);
      if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)
        throw new Error(lv("Este navegador no admite conversaciones de voz.","Dieser Browser unterstützt keine Sprachgespräche."));
      if(token!==epoch)return;
      try{
        microphone=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      }catch(e){
        throw new Error(e?.name==="NotAllowedError"
          ?lv("Permite el micrófono para hablar con Isabella.","Erlaube das Mikrofon, damit du sprechen kannst.")
          :lv("No pude abrir el micrófono.","Das Mikrofon ließ sich nicht öffnen."));
      }
      if(token!==epoch){microphone?.getTracks().forEach(t=>t.stop());microphone=null;return}
      if(voice===ORIGINAL_VOICE){
        phase("connecting","Preparando la voz original de Isabella…");
        const created=await fetch(cfg.url+"/functions/v1/isabella-live-session",{method:"POST",
          headers:{apikey:cfg.publishableKey,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
          body:JSON.stringify({action:"ensure_original_voice"})});
        const payload=await created.json().catch(()=>null);
        if(token!==epoch)return;
        if(!created.ok||payload?.ready!==true)throw new Error(shownError[payload?.error]||"No pude crear la voz original de Isabella.");
      }
      const connection=new RTCPeerConnection();
      peer=connection;
      connection.addEventListener("track",event=>{
        if(token!==epoch||event.track.kind!=="audio")return;
        remoteTrack=true;
        view.audio.srcObject=new MediaStream([event.track]);
        tryPlay();listening();
      });
      connection.addEventListener("connectionstatechange",()=>{
        if(token===epoch&&connection.connectionState==="failed")stop(lv("La conexión de voz se interrumpió.","Die Audioverbindung wurde unterbrochen."));
      });
      microphone.getAudioTracks().forEach(track=>connection.addTrack(track,microphone));
      channel=connection.createDataChannel("oai-events");
      channel.addEventListener("message",e=>handleEvent(e.data,token));
      channel.addEventListener("close",()=>{if(token===epoch&&active)stop(lv("El canal de voz se cerró.","Der Sprachkanal wurde geschlossen."))});
      const offer=await connection.createOffer();
      await connection.setLocalDescription(offer);
      await iceReady(connection);
      if(token!==epoch)return;
      const response=await fetch(cfg.url+"/functions/v1/isabella-live-session",{method:"POST",
        headers:{apikey:cfg.publishableKey,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
        body:JSON.stringify({sdp:connection.localDescription?.sdp||"",voice})});
      const result=await response.json().catch(()=>null);
      if(token!==epoch)return;
      if(!response.ok)throw new Error(shownError[result?.error]||lv("El servidor no abrió la conversación.","Der Server hat das Gespräch nicht geöffnet."));
      if(result?.transport?.type!=="webrtc"||typeof result.transport.sdp!=="string"||
         result.transport.sdp.length<50||!result.transport.sdp.startsWith("v=0"))
        throw new Error(lv("La respuesta de audio no es válida.","Die Audioantwort ist ungültig."));
      conversationId=result.session?.conversation_id;
      if(!conversationId)throw new Error(lv("No pude identificar tu chat para guardar la conversación.","Der zugehörige Chat ließ sich nicht bestätigen."));
      transcript=makeTranscript({url:cfg.url,key:cfg.publishableKey,token:session.access_token},conversationId);
      await connection.setRemoteDescription({type:"answer",sdp:result.transport.sdp});
      if(token!==epoch)return;
      listening();
    }catch(error){
      if(token!==epoch)return;
      const name=error instanceof Error?error.message:"";
      stop(name==="ice_timeout"?lv("El navegador no pudo negociar el audio.","Der Browser konnte die Audioverbindung nicht aufbauen.")
        :(name||lv("No se pudo iniciar la conversación.","Das Gespräch konnte nicht starten.")));
    }
  }
  // Synchronous on purpose: it runs inside the tap, so the audio element may start playing (iOS).
  function start(){
    if(active||peer)return true;
    const view=mount();
    if(!view)return false;
    try{
      view.audio.srcObject=typeof MediaStream==="function"?new MediaStream():null;
      const attempt=view.audio.play();
      if(attempt&&typeof attempt.catch==="function")attempt.catch(()=>{});
    }catch{}
    const {voice}=readSettings();
    const token=++epoch;
    active=true;sessionReady=false;remoteTrack=false;playbackStarted=false;muted=false;
    seenDelegations.clear();pendingTurn=null;waitingDelegation=null;
    clearTimeout(noteTimer);view.live.querySelector(".voice-note")?.remove();hideLiveIfEmpty();
    document.body.classList.add("voice-active");view.wrap.classList.add("voice-on");
    view.bar.classList.remove("hidden");view.bar.classList.remove("is-muted");view.sound.classList.add("hidden");
    view.mute.setAttribute("aria-pressed","false");
    listening();keepAlive();
    try{view.end.focus({preventScroll:true})}catch{}
    void connect(view,voice,token);
    return true;
  }
  function stop(message){
    const view=ui,wasActive=active||!!peer;
    if(pendingTurn?.busy)message=say(lv("La consulta ya se envió y puede continuar. Mira el chat antes de repetirla.","Die Anfrage ist schon an {wen} gegangen. Schau bitte zuerst in den Chat, bevor du sie wiederholst."));
    clearTimeout(delegationTimer);clearTimeout(idleTimer);clearTimeout(speakingTimer);
    idleTimer=null;waitingDelegation=null;pendingTurn=null;
    const finishing=transcript?transcript.finish():null;
    transcript=null;conversationId=null;
    epoch++;active=false;sessionReady=false;remoteTrack=false;playbackStarted=false;muted=false;
    const oldChannel=channel;channel=null;
    try{oldChannel?.close()}catch{}
    const oldPeer=peer;peer=null;
    try{oldPeer?.close()}catch{}
    const oldMic=microphone;microphone=null;
    try{oldMic?.getTracks().forEach(t=>t.stop())}catch{}
    if(view){
      try{view.audio.pause()}catch{}
      view.audio.srcObject=null;
      view.wrap.classList.remove("voice-on");
      view.bar.classList.add("hidden");view.bar.dataset.state="idle";view.status.textContent="";
      view.panel.classList.add("hidden");view.gear.setAttribute("aria-expanded","false");
      // What was only on its way leaves; what was kept comes back with the conversation.
      for(const node of view.live.querySelectorAll(".voice-live,.voice-review"))node.remove();
    }
    captions.clear();
    document.body.classList.remove("voice-active");
    if(wasActive)void Promise.resolve(finishing).catch(()=>{}).then(()=>refresh());
    if(message)note(message);else hideLiveIfEmpty();
  }
  window.addEventListener("pagehide",()=>{if(active)stop()});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden&&active)stop(lv("La conversación se detuvo al salir de la pantalla.","Beim Verlassen des Bildschirms beendet."));
  });
  window.ISABELLA_VOICE_CHAT=Object.freeze({
    start,
    stop:()=>stop(),
    isActive:()=>active,
    getState:()=>({active,sessionReady,remoteTrack,playbackStarted,muted})
  });
})();
