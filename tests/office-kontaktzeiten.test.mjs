// Kontaktzeiten (Gari, 06.12.2026): when and how often the Office assistant writes on its own, chosen by each member
// («Wann»: days and hours; «Wie oft»: selten, normal, öfter), also from the chat («ab jetzt nur vormittags»).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {presenceRhythm,personalRhythm,kontaktzeitenFromValue,dayAllowed,presenceGate,morningGate,KONTAKT_STANDARD,KONTAKT_WIE_OFT} from '../supabase/functions/_shared/isabella-presence.mjs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,contactScheduleProposal} from '../supabase/functions/_shared/office-tools.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const TZ='Europe/Berlin';
const at=(iso)=>new Date(iso); // Berlin is UTC+1 in December

test('the standard gives exactly the Office rhythm of 28.11.2026',()=>{
  const office=presenceRhythm('office'),r=personalRhythm(office,KONTAKT_STANDARD);
  for(const k of ['first','last','promisedFirst','promisedLast','ownPerDay','callsPerDay'])assert.equal(r[k],office[k],k);
  for(const k of ['morning','vispera','cierre'])assert.deepEqual([...r[k]],[...office[k]],k);
  assert.deepEqual([...r.days],[1,2,3,4,5]);
  assert.deepEqual(KONTAKT_WIE_OFT.normal,{own:2,calls:5});
});

test('Window keeps Isabella’s rhythm; no stored times keep the profile’s',()=>{
  const win=presenceRhythm('window');
  assert.equal(personalRhythm(win,{tage:[1],von:'09:00',bis:'12:00',wie_oft:'oefter'}),win,'no morning greeting: not adapted');
  assert.equal(personalRhythm(presenceRhythm('office'),null),presenceRhythm('office'));
});

test('stored times are cleaned like the database; anything invalid falls back to the profile',()=>{
  assert.deepEqual(kontaktzeitenFromValue({kontaktzeiten:{tage:[6,1,1,9],von:'09:00',bis:'12:00',wie_oft:'selten'}}),{tage:[1,6],von:'09:00',bis:'12:00',wie_oft:'selten'});
  for(const k of [{tage:[],von:'09:00',bis:'12:00',wie_oft:'normal'},{tage:[1],von:'11:30',bis:'12:00',wie_oft:'normal'},
    {tage:[1],von:'04:30',bis:'12:00',wie_oft:'normal'},{tage:[1],von:'09:00',bis:'22:30',wie_oft:'normal'},
    {tage:[1],von:'9:00',bis:'12:00',wie_oft:'normal'},{tage:[1],von:'09:00',bis:'12:00',wie_oft:'immer'}])
    assert.equal(kontaktzeitenFromValue({kontaktzeiten:k}),null,JSON.stringify(k));
  assert.equal(kontaktzeitenFromValue({}),null);
  assert.equal(kontaktzeitenFromValue(null),null);
});

test('mornings only: the windows move with the hours; «selten» leaves only the morning greeting',()=>{
  const r=personalRhythm(presenceRhythm('office'),{tage:[1,2,3,4,5,6],von:'08:00',bis:'12:00',wie_oft:'selten'});
  assert.deepEqual([r.first,r.last],[480,720]);
  assert.deepEqual([...r.morning],[495,600]);
  assert.deepEqual([...r.vispera],[480,600]);
  assert.deepEqual([...r.cierre],[600,720]);
  assert.equal(r.ownPerDay,0);
  // Saturday 10:00 Berlin is allowed now; Sunday not.
  assert.equal(dayAllowed(r,at('2026-12-05T09:00:00Z'),TZ),true);
  assert.equal(dayAllowed(r,at('2026-12-06T09:00:00Z'),TZ),false);
  const sonntag=presenceGate({now:at('2026-12-06T09:00:00Z'),tz:TZ,rhythm:r,state:{}});
  assert.deepEqual(sonntag,{go:false,reason:'no_contact_day'});
  const nachmittag=presenceGate({now:at('2026-12-07T13:30:00Z'),tz:TZ,rhythm:r,state:{}});
  assert.deepEqual(nachmittag,{go:false,reason:'outside_hours'});
  const morgen=morningGate({now:at('2026-12-07T07:20:00Z'),tz:TZ,rhythm:r,state:{}});
  assert.deepEqual(morgen,{go:true,reason:'morning'});
  assert.deepEqual(morningGate({now:at('2026-12-07T06:50:00Z'),tz:TZ,rhythm:r,state:{}}),{go:false,reason:'outside_hours'});
});

test('the standard still says «weekend» on Saturday, as before',()=>{
  assert.deepEqual(presenceGate({now:at('2026-12-05T10:00:00Z'),tz:TZ,rhythm:presenceRhythm('office'),state:{}}),{go:false,reason:'weekend'});
  assert.deepEqual(morningGate({now:at('2026-12-05T07:00:00Z'),tz:TZ,rhythm:presenceRhythm('office'),state:{}}),{go:false,reason:'weekend'});
});

test('the presence check reads the member’s times from the assistant preference',()=>{
  const src=read('supabase/functions/_shared/isabella-presence.mjs');
  assert.match(src,/const baseRhythm=presenceRhythm\(p\);/);
  assert.match(src,/const rhythm=personalRhythm\(baseRhythm,kontaktzeitenFromValue\(value\)\);/);
  assert.match(src,/sentToday:ownToday>=rhythm\.ownPerDay,ownToday,rhythm,assistant,/);
});

test('chat: propose_contact_schedule sends only what changes; the member confirms',()=>{
  assert.ok(OFFICE_TOOL_NAMES.has('propose_contact_schedule'));
  const tool=OFFICE_TOOLS.find(x=>x.name==='propose_contact_schedule');
  assert.deepEqual(Object.keys(tool.parameters.properties),['tage','von','bis','wie_oft']);
  assert.deepEqual(contactScheduleProposal({bis:'12:00'}),{kind:'kontaktzeiten',action:'update',bis:'12:00'});
  assert.deepEqual(contactScheduleProposal({tage:[6,1,9,'2'],wie_oft:'oefter'}),{kind:'kontaktzeiten',action:'update',tage:[1,2,6],wie_oft:'oefter'});
  assert.equal(contactScheduleProposal({}).status,'schedule_required');
  assert.equal(contactScheduleProposal({von:'11:30',bis:'12:00'}).status,'schedule_invalid');
  assert.equal(contactScheduleProposal({von:'23:00'}).status,'schedule_required');
  assert.match(OFFICE_TOOL_RULES,/OFFICE · CUÁNDO ESCRIBES: .*propose_contact_schedule con solo lo que cambia/);
  const chat=read('supabase/functions/isabella-chat/index.ts');
  assert.match(chat,/if \(name === "propose_contact_schedule"\) return contactScheduleProposal\(a\);/);
  assert.match(chat,/propose_contact_schedule:"confirm"/);
});

test('panel: «Wann» and «Wie oft» instead of the fixed sentence; saved at once through the database function',()=>{
  const p=read('apps/isabella/office-personal.js');
  assert.doesNotMatch(p,/Höchstens drei Nachrichten am Tag, werktags zwischen 7:30 und 19 Uhr\./);
  assert.match(p,/const kontakt=renderKontaktzeiten\(body,value,toggle\.checked\);/);
  assert.match(p,/finally\{toggle\.disabled=false;kontakt\.disabled=!toggle\.checked\}/);
  assert.match(p,/sb\.rpc\('office_assistent_kontaktzeiten_setzen',\{p_kontaktzeiten:k\?\?null\}\)/);
  assert.match(p,/const KONTAKT_TAGE=Object\.freeze\(\['Mo','Di','Mi','Do','Fr','Sa','So'\]\);/);
  assert.match(p,/\['selten','Selten','höchstens eine Nachricht am Tag, am Morgen'\]/);
  assert.match(p,/saveKontaktzeiten,kontaktText,/);
  // Saved from the chat card too, without the panel open: the signed-in member, like setRules.
  assert.match(p,/async function saveKontaktzeiten\(k\)\{\n  await currentOwner\(\);/);
  // The same reading as the engine: invalid stored times show the standard.
  const code=p.slice(p.indexOf('const KONTAKT_STANDARD='),p.indexOf('async function saveKontaktzeiten('));
  const api=new Function(code+';return {kontaktzeitenAus,kontaktText};')();
  assert.deepEqual(api.kontaktzeitenAus({}),{tage:[1,2,3,4,5],von:'07:30',bis:'19:00',wie_oft:'normal'});
  assert.equal(api.kontaktText(api.kontaktzeitenAus({})),'Mo–Fr, 7:30–19:00, normal');
  assert.equal(api.kontaktText({tage:[1,2,6,7],von:'08:00',bis:'12:00',wie_oft:'selten'}),'Mo, Di, Sa, So, 8:00–12:00, selten');
  assert.equal(api.kontaktText({tage:[1,3,4,5],von:'09:15',bis:'17:00',wie_oft:'oefter'}),'Mo, Mi–Fr, 9:15–17:00, öfter');
});

test('a pending card names what it changes',()=>{
  assert.match(read('apps/isabella/turn-integrity.js'),/if\(p\.kind==='kontaktzeiten'\)return 'Vorschlag: Kontaktzeiten ändern · Bestätigung ausstehend\.';/);
});
