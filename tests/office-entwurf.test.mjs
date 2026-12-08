// Office (01.12.2026, Gari): «la tarjeta de correo es una excelente propuesta, me encanta como lo hace Claude […] da hasta
// más de una propuesta, y además después de la tarjeta da una explicación». Texts the member sends herself go through
// entwurf_zeigen: a card (one to three drafts, subject, text) and one or two sentences after it. Written by the deeper
// model (Gari: «concuerdo totalmente»), signed with the member's name as the Office has it, kept in the history.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {OFFICE_TOOLS,OFFICE_TOOL_NAMES,OFFICE_TOOL_RULES,entwurfAusArgs,entwurfAlsText,entwurfFirmaRegel} from '../supabase/functions/_shared/office-tools.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('the tool: one to three drafts, a subject for e-mails and letters, an address only when it is one',()=>{
  assert.ok(OFFICE_TOOL_NAMES.has('entwurf_zeigen'));
  const tool=OFFICE_TOOLS.find(t=>t.name==='entwurf_zeigen');
  assert.deepEqual(tool.parameters.required,['art','varianten']);
  assert.equal(tool.parameters.properties.varianten.maxItems,3);
  assert.match(OFFICE_TOOL_RULES,/OFFICE · ENTWÜRFE: .*entwurf_zeigen.*Un solo borrador si el camino es claro; dos o tres solo si llevan a resultados distintos/);
  assert.match(OFFICE_TOOL_RULES,/Correo: siempre con Betreff; si contestas, «AW: » y el asunto original\./);
  assert.match(OFFICE_TOOL_RULES,/Nunca repitas el borrador en tu texto\./);
});

// Gari, 03.12.2026: the first draft used «Sie» although his own e-mail in the thread already said «Hallo <Vorname> … dir»
// (the other side's «Es grüßt Sie» was read as the register); his correction got «habría sido mejor …» instead of a new
// draft; and the draft that accepted a meeting ended without asking whether to put it in the calendar.
test('register from the person, a correction is a new draft, a named date gets the app\'s calendar button',()=>{
  assert.match(OFFICE_TOOL_RULES,/El trato \(du o Sie\) es el que la propia persona ya usa con el destinatario en el hilo o la imagen/);
  assert.match(OFFICE_TOOL_RULES,/una fórmula de cortesía del otro \(«Es grüßt Sie»\) no lo cambia; sin indicios, «Sie»/);
  assert.match(OFFICE_TOOL_RULES,/Si la persona corrige o comenta un borrador que acabas de mostrar .*vuelve a usar entwurf_zeigen en ese mismo turno con la versión corregida/);
  // 05.12.2026 (Gari: «Botón sí»): the Office shows a calendar button under the card; she no longer has to ask.
  assert.match(OFFICE_TOOL_RULES,/Si el borrador nombra un día \(y una hora\), la app pone debajo de la tarjeta un botón para pasarlo al calendario, o a una tarea si es un plazo: no hace falta que lo preguntes\./);
  assert.doesNotMatch(OFFICE_TOOL_RULES,/termina con una sola pregunta concreta para dejarlo anotado/);
  assert.doesNotMatch(OFFICE_TOOL_RULES,/escribe solo una o dos frases/,'«solo» kept her from asking the next step');
  assert.doesNotMatch(OFFICE_TOOL_RULES,/«Sie», salvo que el hilo ya use «du»/);

  const ok=entwurfAusArgs({art:'email',an:'kontakt@beispiel.de',varianten:[
    {titel:'  Nachmittag   vorschlagen ',betreff:'AW: Musterstrahler',text:'Guten Tag Herr Beispiel,\r\n\r\nkönnten Sie am Nachmittag kommen?'},
    {titel:'Anderer Tag',betreff:'AW: Musterstrahler',text:'Guten Tag'},
    {titel:'Absagen',text:'Guten Tag'},{titel:'zu viel',text:'x'}]});
  assert.equal(ok.status,'ok');
  assert.equal(ok.entwurf.an,'kontakt@beispiel.de');
  assert.equal(ok.entwurf.varianten.length,3,'höchstens drei');
  assert.equal(ok.entwurf.varianten[0].titel,'Nachmittag vorschlagen');
  assert.equal(ok.entwurf.varianten[0].text,'Guten Tag Herr Beispiel,\n\nkönnten Sie am Nachmittag kommen?');
  assert.equal(ok.entwurf.varianten[2].betreff,null);
  assert.equal(entwurfAusArgs({art:'email',an:'Herr Beispiel <x@y.de>',varianten:[{titel:'A',text:'t'}]}).entwurf.an,null,'nur eine reine Adresse');
  assert.equal(entwurfAusArgs({art:'chat',varianten:[{titel:'A',betreff:'B',text:'t'}]}).entwurf.varianten[0].betreff,null,'Chat ohne Betreff');
  assert.equal(entwurfAusArgs({art:'fax',varianten:[{text:'t'}]}).entwurf.art,'email');
  assert.equal(entwurfAusArgs({art:'email',varianten:[{titel:'A',text:'   '}]}).status,'invalid');
  assert.equal(entwurfAusArgs({}).status,'invalid');
});

test('the history keeps the draft; the signature is the name as the Office has it, nothing invented',()=>{
  const {entwurf}=entwurfAusArgs({art:'email',an:'kontakt@beispiel.de',varianten:[{titel:'Nachmittag vorschlagen',betreff:'AW: Musterstrahler',text:'Guten Tag'}]});
  assert.equal(entwurfAlsText(entwurf),'[Entwurf in der Karte an kontakt@beispiel.de]\n«Nachmittag vorschlagen» · Betreff: AW: Musterstrahler\nGuten Tag');
  assert.equal(entwurfAlsText(null),'');
  assert.equal(entwurfFirmaRegel('  Erika   Beispiel '),'OFFICE · FIRMA: cierra los borradores con un saludo final como «Mit freundlichen Grüßen» y el nombre de la persona tal como figura en el Office: «Erika Beispiel». Sin cargo, teléfono ni dirección inventados.');
  assert.equal(entwurfFirmaRegel(''),'');
});

test('the turn: drafts on the deeper model with medium effort, a card in the reply and in the stored row',()=>{
  const server=read('supabase/functions/isabella-chat/index.ts');
  assert.match(server,/read_project_list:"allow",office_anleitung:"allow",frist_passt_so:"confirm",entwurf_zeigen:"allow"/);
  assert.match(server,/if\(assistantProfile\.id==="office"&&!deeperModel&&model!==deepModel\(modelEnv\(\)\)&&calls\.some\(\(x:any\)=>x\.name==="entwurf_zeigen"\)&&\n       !\(!fastAgenda&&!boundedGlobalChat&&conversationInfo\.id\)\)\{\n      deeperModel=\{model:deepModel\(modelEnv\(\)\),tier:"deep",reason:"writing"\};\n      model=deeperModel\.model;reasoningEffort="medium";\n      progress\?\.\("writing"\);/);
  assert.match(server,/\}else if\(call\.name==="entwurf_zeigen"\)\{\n        const entwurf:any=entwurfAusArgs\(args\);\n        if\(entwurf\.status==="ok"\)messageDraft=entwurf\.entwurf;/);
  assert.match(server,/const draftRow=\(row:any\)=>row&&messageDraft\?\{\.\.\.row,metadata:\{\.\.\.row\.metadata,message_draft:messageDraft\}\}:row;/);
  assert.match(server,/\.\.\.\(directAuthorization\?\{direct_create:true\}:\{\}\),\.\.\.\(messageDraft\?\{message_draft:messageDraft\}:\{\}\)\}\}\)\)/);
  assert.match(server,/exposure_scope:exposureScope,\n    message_draft:messageDraft\n  \};/);
  assert.match(server,/content: m\.role==="assistant"&&m\.metadata\?\.message_draft\?\[String\(m\.content\|\|""\),entwurfAlsText\(m\.metadata\.message_draft\)\]\.filter\(Boolean\)\.join\("\\n\\n"\):m\.content,/);
  assert.match(server,/memberDisplayName=String\(membership\.data\.display_name\|\|""\)\.trim\(\);/);
  assert.match(server,/\+\(entwurfFirmaRegel\(memberDisplayName\)\?"\\n"\+entwurfFirmaRegel\(memberDisplayName\):""\)/);
  assert.match(server,/const progressPhase=\(names:string\[\]\)=>names\.includes\("entwurf_zeigen"\)\?"writing"/);
  const ai=read('apps/isabella/ai.js');
  assert.ok(ai.includes("writing:['✍️ {Wer} schreibt den Entwurf …','Entwurf geschrieben']"));
  assert.ok(ai.includes("writing:['✍️ Isabella está redactando el borrador…','Borrador redactado']"));
});

// Samantha bench (04.12.2026): what a draft names as dates and times, as context for what may follow the card.
test('zeitpunkteImText: weekdays, dates and times as written, German and Spanish, no greeting',async()=>{
  const {zeitpunkteImText}=await import('../supabase/functions/_shared/office-tools.mjs');
  assert.deepEqual(zeitpunkteImText('Hallo Max,\nFreitag um 10 Uhr passt mir gut.'),['Freitag um 10 Uhr']);
  assert.deepEqual(zeitpunkteImText('die Pläne bekommst du am Montag.'),['am Montag']);
  assert.deepEqual(zeitpunkteImText('bitte bis spätestens 15.12.2026 senden'),['15.12.2026']);
  assert.deepEqual(zeitpunkteImText('el jueves a las 10 me va bien'),['el jueves a las 10']);
  assert.deepEqual(zeitpunkteImText('Guten Morgen Herr Weber, vielen Dank.'),[]);
  assert.deepEqual(zeitpunkteImText('Viele Grüße'),[]);
});

// Gari, 05.12.2026 (Samantha bench): the comment after the card sometimes came in German although he writes Spanish;
// «in der Sprache der Person» was read as the recipient's language.
test('the comment after the card is in the language the member writes in, not the recipient\'s',async()=>{
  const {ENTWURF_GEZEIGT,OFFICE_TOOLS}=await import('../supabase/functions/_shared/office-tools.mjs');
  assert.match(ENTWURF_GEZEIGT,/in der Sprache, in der die Person mit dir schreibt/);
  assert.match(OFFICE_TOOL_RULES,/en el idioma en que la persona te escribe \(no el del destinatario\)/);
  assert.match(OFFICE_TOOLS.find(t=>t.name==='entwurf_zeigen').description,/in the language the member writes to you in \(not the recipient's\)/);
});
