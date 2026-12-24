// Does a script call something that does not exist? Such a mistake otherwise shows only when somebody takes exactly
// that path: a board does not open any more, or a button simply does nothing.
//   node scripts/check-names.mjs [repository folder]
//   CHECK_MODULES=<folder with node_modules> node scripts/check-names.mjs     when typescript is not in the repository
// Two checks:
//   unknownNames()  names nobody declares (scripts of the pages, scripts inside the pages, server functions)
//   missingMembers() what one of our modules (window.MINDS_…, window.ISABELLA_…) does not offer and is called anyway, «?.» included
// tests/names.test.mjs runs both over the whole repository. TBA Office has the same check (scripts/namen-pruefen.mjs).
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const REPO=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

// TypeScript's parser reads the scripts; it is not part of the repository. Without it: null.
export function parser(){
  for(const ort of [process.env.CHECK_MODULES&&path.join(path.resolve(process.env.CHECK_MODULES),'x.js'),import.meta.url].filter(Boolean))try{return createRequire(ort)('typescript')}catch{}
  return null;
}

// What a page or the server brings along without the same script saying so.
const UMGEBUNG='declare const supabase:any,PDFLib:any,launchQueue:any,process:any,module:any,require:any,Buffer:any,Deno:any,EdgeRuntime:any,clients:any,registration:any,skipWaiting:any,importScripts:any,WorkerGlobalScope:any;';
// Not checked: bundles of others, tests, experiments, and office-personal.js, which only TBA Office loads.
// (apps/theory shares its names between the scripts of one page; a check per script cannot follow that.)
const FREMD=/\.min\.js$|\.d\.ts$|\.test\.[a-z]+$|(?:^|\/)(?:vendor|src-tauri|design-lab|node_modules)\/|(?:^|\/)office-personal\.js$/;

export function sources(repo=REPO){
  const l=[],nimm=(ordner,endung,tief=false)=>{
    const d=path.join(repo,ordner);if(!fs.existsSync(d))return;
    for(const e of fs.readdirSync(d,{withFileTypes:true})){
      const p=path.posix.join(ordner,e.name);
      if(e.isDirectory()){if(tief&&e.name!=='node_modules')nimm(p,endung,true)}else if(endung.test(e.name)&&!FREMD.test(p))l.push(p);
    }};
  for(const o of ['apps/isabella','apps/isabella/live','apps/isabella-presence/ui'])nimm(o,/\.(js|mjs|html)$/);
  nimm('supabase/functions',/\.(ts|js|mjs)$/,true);
  return l.map(p=>({p,text:scriptsOnly(p,fs.readFileSync(path.join(repo,p),'utf8')),server:p.startsWith('supabase')})).filter(q=>q.text.trim());
}
// Of a page only the scripts remain; everything else turns into empty lines, so that the line in the report is right.
export function scriptsOnly(p,text){
  if(!p.endsWith('.html'))return text;
  let neu='',ab=0;const leer=t=>t.replace(/[^\n]/g,' ');
  for(const m of text.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="(?:application\/(?:ld\+)?json|importmap|text\/template)")[^>]*>([\s\S]*?)<\/script>/g)){
    const i=m.index+m[0].indexOf('>')+1;neu+=leer(text.slice(ab,i))+m[1];ab=i+m[1].length;
  }
  return neu+leer(text.slice(ab));
}

export function unknownNames(ts,liste){
  const V='/pruefung/',dateien=new Map(liste.map(q=>[V+q.p.replace(/\.html$/,'.html.js'),{...q,text:q.text+'\nexport {};\n'}]));
  dateien.set(V+'umgebung.d.ts',{text:UMGEBUNG});
  const host=ts.createCompilerHost({}),lies=host.getSourceFile.bind(host),da=host.fileExists.bind(host),roh=host.readFile.bind(host);
  host.fileExists=f=>dateien.has(f)||da(f);host.readFile=f=>dateien.get(f)?.text??roh(f);
  host.getSourceFile=(f,ziel,...r)=>dateien.has(f)?ts.createSourceFile(f,dateien.get(f).text,ziel,true):lies(f,ziel,...r);
  host.writeFile=()=>{};host.getCurrentDirectory=()=>V;
  const programm=ts.createProgram([...dateien.keys()],{allowJs:true,checkJs:true,noEmit:true,noResolve:true,skipLibCheck:true,types:[],moduleDetection:ts.ModuleDetectionKind.Force,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ESNext,lib:['lib.esnext.d.ts','lib.dom.d.ts','lib.dom.iterable.d.ts','lib.dom.asynciterable.d.ts']},host),funde=[];
  for(const f of programm.getSourceFiles()){
    const q=dateien.get(f.fileName);if(!q?.p)continue;
    const zeile=n=>f.getLineAndCharacterOfPosition(n).line+1,geprueft=new Set();
    // «typeof x» asks whether the name exists; what follows is safe.
    (function geh(n){if(ts.isTypeOfExpression(n)&&ts.isIdentifier(n.expression))geprueft.add(n.expression.text);ts.forEachChild(n,geh)})(f);
    for(const x of programm.getSyntacticDiagnostics(f))funde.push({datei:q.p,zeile:zeile(x.start),name:'syntax: '+ts.flattenDiagnosticMessageText(x.messageText,' ')});
    for(const x of programm.getSemanticDiagnostics(f)){
      const name=/^Cannot find name '([A-Za-z_$][\w$]*)'/.exec(ts.flattenDiagnosticMessageText(x.messageText,' '))?.[1];
      if(name&&!geprueft.has(name))funde.push({datei:q.p,zeile:zeile(x.start),name});
    }
  }
  return funde;
}

const NAME=/^(?:TBA|MINDS|ISABELLA|OFFICE)[A-Z0-9_a-z]*$/,WELT=/^(?:window|root|self|globalThis|global|w)$/;
export function missingMembers(ts,liste){
  const S=ts.SyntaxKind,nackt=e=>{while(e&&ts.isParenthesizedExpression(e))e=e.expression;return e};
  const baum=liste.filter(q=>!q.server).map(q=>({q,f:ts.createSourceFile(q.p+'.js',q.text,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)}));
  const jeder=(f,tu)=>(function geh(n){tu(n);ts.forEachChild(n,geh)})(f),oder=e=>ts.isBinaryExpression(e)&&[S.BarBarToken,S.QuestionQuestionToken].includes(e.operatorToken.kind);
  const setzt=n=>ts.isBinaryExpression(n)&&[S.EqualsToken,S.BarBarEqualsToken,S.QuestionQuestionEqualsToken].includes(n.operatorToken.kind);
  const modulVon=e=>{e=nackt(e);return e&&ts.isPropertyAccessExpression(e)&&ts.isIdentifier(e.expression)&&WELT.test(e.expression.text)&&NAME.test(e.name.text)?e.name.text:''};
  // Short names: const K=window.MINDS_X and const k=()=>window.MINDS_X. A name used for something else in the same script does not count.
  for(const b of baum){
    const kurz=new Map(),mal=new Map();
    jeder(b.f,n=>{
      if((ts.isVariableDeclaration(n)||ts.isParameter(n)||ts.isBindingElement(n))&&ts.isIdentifier(n.name))mal.set(n.name.text,(mal.get(n.name.text)||0)+1);
      if(!ts.isVariableDeclaration(n)||!ts.isIdentifier(n.name)||!n.initializer)return;
      let e=nackt(n.initializer),ruf='';if(ts.isArrowFunction(e)&&!e.parameters.length&&!ts.isBlock(e.body)){e=nackt(e.body);ruf='()'}
      if(oder(e))e=nackt(e.left);const m=modulVon(e);if(m)kurz.set(n.name.text+ruf,m);
    });
    b.modul=e=>{
      e=nackt(e);const m=modulVon(e);if(m||!e)return m;
      if(ts.isIdentifier(e))return mal.get(e.text)===1&&kurz.get(e.text)||(!mal.has(e.text)&&NAME.test(e.text)?e.text:'');
      return ts.isCallExpression(e)&&!e.arguments.length&&ts.isIdentifier(e.expression)&&mal.get(e.expression.text)===1&&kurz.get(e.expression.text+'()')||'';
    };
    b.mal=mal;
  }
  // Where a name comes from: a declaration in the same script, or the parameter of a function that is called on the spot.
  const woher=(id,von)=>{
    for(let n=von.parent;n;n=n.parent){
      if(ts.isFunctionLike(n)){const i=n.parameters?.findIndex(p=>ts.isIdentifier(p.name)&&p.name.text===id);if(i>=0){let r=n;while(ts.isParenthesizedExpression(r.parent))r=r.parent;return ts.isCallExpression(r.parent)&&nackt(r.parent.expression)===n?r.parent.arguments[i]:null}}
      for(const s of n.statements||[]){
        if(ts.isFunctionDeclaration(s)&&s.name?.text===id)return s;
        if(ts.isVariableStatement(s))for(const d of s.declarationList.declarations)if(ts.isIdentifier(d.name)&&d.name.text===id)return d.initializer||null;
      }
    }
    return null;
  };
  const kehrt=f=>{if(!f.body)return [];if(!ts.isBlock(f.body))return [f.body];const l=[];(function geh(n){if(ts.isReturnStatement(n)){if(n.expression)l.push(n.expression);return}if(!ts.isFunctionLike(n))ts.forEachChild(n,geh)})(f.body);return l};
  const nichts=()=>({kann:new Set(),offen:false}),unklar=()=>({kann:new Set(),offen:true}),dazu=(a,b)=>{for(const x of b.kann)a.kann.add(x);a.offen=a.offen||b.offen;return a};
  // Which names an expression offers. «offen» (open) means: not to be told exactly, then the check stays silent.
  function bietet(e,tiefe=0){
    e=nackt(e);if(!e||tiefe>12)return unklar();const weiter=x=>bietet(x,tiefe+1);
    if(ts.isObjectLiteralExpression(e)){const o=nichts();for(const p of e.properties){if(ts.isSpreadAssignment(p))dazu(o,weiter(p.expression));else if(p.name&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name)))o.kann.add(p.name.text);else o.offen=true}return o}
    if(ts.isIdentifier(e)){
      const h=woher(e.text,e);if(!h||h===e)return unklar();const o=weiter(h);
      jeder(e.getSourceFile(),n=>{if(!setzt(n))return;const l=nackt(n.left);if(ts.isPropertyAccessExpression(l)&&ts.isIdentifier(l.expression)&&l.expression.text===e.text)o.kann.add(l.name.text);else if(ts.isElementAccessExpression(l)&&ts.isIdentifier(l.expression)&&l.expression.text===e.text)o.offen=true});
      return o;
    }
    if(oder(e))return modulVon(e.left)?weiter(e.right):unklar();
    if(setzt(e))return weiter(e.right);
    if(ts.isCallExpression(e)){
      const c=nackt(e.expression),ruft=c.getText();
      if(ruft==='Object.freeze'||ruft==='Object.seal')return weiter(e.arguments[0]);
      if(ruft==='Object.assign')return e.arguments.reduce((o,a)=>dazu(o,weiter(a)),nichts());
      const f=ts.isIdentifier(c)?nackt(woher(c.text,c)):c;
      if(f&&ts.isFunctionLike(f)){const l=kehrt(f);return l.length?l.reduce((o,x)=>dazu(o,weiter(x)),nichts()):unklar()}
    }
    return unklar();
  }
  const module=new Map(),M=n=>{if(!module.has(n))module.set(n,{...nichts(),da:false});return module.get(n)};
  for(const {f,modul} of baum)jeder(f,n=>{
    if(setzt(n)){
      const m=modulVon(n.left),l=nackt(n.left);
      if(m){M(m).da=true;dazu(M(m),bietet(n.right))}
      else if(ts.isPropertyAccessExpression(l)&&modul(l.expression))M(modul(l.expression)).kann.add(l.name.text);
      else if(ts.isElementAccessExpression(l)&&modul(l.expression))M(modul(l.expression)).offen=true;
    }else if(ts.isCallExpression(n)&&n.expression.getText()==='Object.assign'&&modul(n.arguments[0]))for(const a of n.arguments.slice(1))dazu(M(modul(n.arguments[0])),bietet(a));
  });
  const funde=[];
  for(const {q,f,modul} of baum)jeder(f,n=>{
    if(!ts.isPropertyAccessExpression(n))return;const name=modul(n.expression),m=name&&module.get(name);
    if(m?.da&&!m.offen&&!m.kann.has(n.name.text))funde.push({datei:q.p,zeile:f.getLineAndCharacterOfPosition(n.name.getStart()).line+1,name:name+'.'+n.name.text});
  });
  return {funde,module:[...module.values()].filter(m=>m.da).length,genau:[...module.values()].filter(m=>m.da&&!m.offen).length};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const ts=parser();if(!ts){console.error('The package typescript is missing: npm install --no-save typescript@5.9.3');process.exit(2)}
  const liste=sources(process.argv[2]?path.resolve(process.argv[2]):REPO),a=unknownNames(ts,liste),b=missingMembers(ts,liste);
  for(const f of [...a,...b.funde])console.log('✗ '+f.datei+':'+f.zeile+'  '+f.name);
  console.log(liste.length+' scripts and '+b.genau+' of '+b.module+' modules checked, '+(a.length+b.funde.length)+' unknown names');
  process.exit(a.length+b.funde.length?1:0);
}
