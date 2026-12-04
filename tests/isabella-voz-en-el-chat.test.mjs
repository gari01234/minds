// Voice inside the chat (29.11.2026; Gari: «integra la voz al chat … así no funciona tampoco en Claude o en GPT»).
// Like ChatGPT and Claude: the sound wave starts the conversation at once and the message field becomes the voice bar;
// what is said shows under the conversation while it is said. No sheet, no frame, no player. Checked without network:
// the chat no longer has the sheet, the voice module is loaded and cached, the engine rules of live.js still hold
// (Office never keeps the voice model's words, a live line leaves only after a checked save, a delegated question goes
// to the canonical chat once and is never replayed), and the Office keeps the checked answer of a spoken question.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const shell=read('apps/isabella/shell.js'),app=read('apps/isabella/app.js'),sync=read('apps/isabella/sync.js');
const html=read('apps/isabella/index.html'),sw=read('apps/isabella/sw.js'),css=read('apps/isabella/voice-output.css');
const voice=read('apps/isabella/live/voice-chat.js'),chat=read('supabase/functions/isabella-chat/index.ts');

test('the chat has no sheet any more: the sound wave starts the voice in the chat itself',()=>{
  assert.doesNotMatch(shell,/id="liveSheet"|id="liveFrame"|id="liveSheetClose"|class="live-frame"/);
  assert.match(shell,/id="liveButton" class="mic mic-live" type="button"/);
  assert.doesNotMatch(app,/openLiveSheet|closeLiveSheet|ISABELLA_LIVE_DIAGNOSTIC|'isabella-live'/);
  assert.match(app,/liveButton\.onclick=\(\)=>\{window\.ISABELLA_VOICE_OUTPUT\?\.stop\(\);if\(!window\.ISABELLA_VOICE_CHAT\?\.start\(\)\)location\.href='\.\/live\/'\}/);
  assert.doesNotMatch(css,/\.live-sheet|\.live-frame/);
  assert.match(css,/\.composer-wrap\.voice-on>\.composer,/);
  assert.match(css,/\.voice-bar\{position:relative;display:flex;/);
});

test('the voice module is loaded before the app and cached with the shell',()=>{
  const at=name=>html.indexOf(name);
  for(const file of ['./live/canonical.js?v=4','./live/transcript.js?v=1','./live/voice-chat.js?v=1']){
    assert.ok(at(file)>at('./turn-integrity.js')&&at(file)<at('./app.js?v=152'),file);
    assert.ok(sw.includes("'"+file+"'"),file);
  }
  assert.match(sw,/isabella-shell-v206/);
});

test('one bar where the message field is: state, mute, voice settings and «Beenden»; the audio is never a player',()=>{
  assert.match(voice,/wrap\.append\(bar\)/);
  assert.match(voice,/messages\.after\(live\)/);
  assert.match(voice,/bar\.append\(wave,status,sound,gear,mute,end,panel\)/);
  assert.match(voice,/audio\.autoplay=true;audio\.setAttribute\("playsinline",""\);audio\.hidden=true;/);
  assert.doesNotMatch(voice,/controls|<iframe|postMessage|location\.href/);
  // The tap itself starts playback (iOS), before anything waits.
  const start=voice.slice(voice.indexOf('function start(){'),voice.indexOf('function stop(message){'));
  assert.ok(start.indexOf('view.audio.play()')<start.indexOf('void connect('));
  assert.doesNotMatch(start,/await /);
  // Mute keeps the connection and only silences the microphone.
  assert.match(voice,/microphone\?\.getAudioTracks\(\)\.forEach\(t=>\{t\.enabled=!muted\}\)/);
  // Every second is billed: two minutes without anyone speaking end it.
  assert.match(voice,/IDLE_MS=120000/);
});

test('settings: the voice and checking first, kept on this device; a sentence goes straight on by default',()=>{
  assert.match(voice,/SETTINGS_KEY="minds-voice-settings"/);
  assert.match(voice,/review:saved\.review===true/);
  assert.match(voice,/if\(readSettings\(\)\.review\)showReview\(pendingTurn,text\);\n\s*else void sendToCanonical\(pendingTurn,text\);/);
  // The Office list has no personal Original voice.
  const office=voice.slice(voice.indexOf('const VOICES=OFFICE'),voice.indexOf(':[[ORIGINAL_VOICE'));
  assert.doesNotMatch(office,/ORIGINAL_VOICE|isabella-original/);
});

test('engine rules from live.js: Office never keeps the voice model, a live line leaves only after a checked save',()=>{
  const write=voice.slice(voice.indexOf('function makeTranscript'),voice.indexOf('function send(obj)'));
  assert.match(write,/if\(OFFICE&&turn\.author==="isabella"\)return;/);
  assert.ok(write.indexOf('throw Error("voice_write_failed")')<write.indexOf('dropCaption(turn.turn_id)'));
  // A question goes to the same canonical chat as typing, once; an unclear transport result is never replayed.
  assert.match(voice,/surface:"chat_browser",client_message_id:turn\.requestId,voice_delegation:true,voice_conversation_id:conversationId/);
  assert.match(voice,/The request may already have reached the backend\. Do NOT retry it\./);
  assert.match(voice,/const outcome=window\.ISABELLA_LIVE_CANONICAL\?\.admission\?\.\(result,integrity\?\.validate,integrity\?\.summary\);/);
  assert.match(voice,/session\.commentary\.append",delegation_id:turn\.delegationId\|\|null,content:outcome\.spoken/);
  // Window still pulls voice turns into the chat.
  assert.match(sync,/const voiceTurn=source==='isabella_live';\n\s*if\(!runtimeAssistant&&!sharedSurface&&!voiceTurn\)return;/);
});

test('Office keeps the checked answer to a spoken question; Window keeps the voice turns as before',()=>{
  const block=chat.slice(chat.indexOf('// Office voice in the chat (29.11.2026)'),chat.indexOf('return json(responsePayload);',chat.indexOf('// Office voice in the chat (29.11.2026)')));
  assert.match(block,/if\(voiceDelegation&&assistantProfile\.multi_user&&browserTurn&&!toolProposals\.length&&outcomeReceipt\.outcome==="answered"\)/);
  assert.match(block,/author:assistantProfile\.assistant_id,outcome:"answered"/);
  assert.match(block,/metadata:\{\.\.\.row\.metadata,modality:"voice"\}/);
  // Code review 30.11.2026: a failed save must not pass as delivered (the voice would say "it is in the chat").
  assert.match(block,/if\(!row\|\|!await persistServerAssistantTurn\(req,\{\.\.\.row,metadata:\{\.\.\.row\.metadata,modality:"voice"\}\}\)\)\s*return json\(\{error:"office_assistant_delivery_unverified"/);
  assert.doesNotMatch(block,/if\(row\)await persistServerAssistantTurn/);
  // The ordinary turn is still not written twice for a spoken question.
  assert.match(chat,/const serverPersisted=!voiceDelegation&&browserReceiptSaved&&browserTurn/);
});
