// A connected app (an MCP connector in another assistant) works through its connector; the assistant's own functions answer the person.
// Checked without network: the helper reads the app from a token, and every function a browser calls asks before it does anything else.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {connectedApp} from '../supabase/functions/_shared/connected-app.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const token=claims=>['{"alg":"ES256"}',JSON.stringify(claims),'signature'].map(x=>Buffer.from(x).toString('base64url')).join('.');
const request=t=>({headers:new Map([['Authorization',t]])});

test('The app is read from the token; a person, a key or nonsense names none',()=>{
  const person={sub:'p1',role:'authenticated',user_metadata:{name:'José Müller 名'}};
  assert.equal(connectedApp('Bearer '+token({...person,client_id:'app-1'})),'app-1');
  assert.equal(connectedApp(request('Bearer '+token({...person,client_id:'app-1'}))),'app-1');
  for(const t of ['Bearer '+token(person),token({...person,client_id:''}),token({...person,client_id:7}),'Bearer sb_publishable_x','Bearer a.b.c','',undefined])assert.equal(connectedApp(t),null,String(t).slice(0,30));
  assert.equal(connectedApp(request('')),null);
});

test('Every function a signed-in browser calls asks right after the method, before it reads the body or signs in',()=>{
  const config=read('supabase/config.toml');
  // The gateway verifies every function unless the configuration says otherwise.
  const verified=n=>!new RegExp('\\[functions\\.'+n+'\\][^\\[]*verify_jwt = false').test(config);
  const mine=['isabella-artifact','isabella-artifact-intake','isabella-capability-runtime','isabella-chat','isabella-feed','isabella-feed-story','isabella-ideas','isabella-live-session',
    'isabella-operating-model','isabella-push','isabella-research','isabella-transcribe'];
  for(const name of mine){
    const src=read('supabase/functions/'+name+'/index.ts'),at=src.search(/if ?\(connectedApp\(req\)\) ?return json\(\{ ?error: ?"connected_app_not_allowed" ?\}, ?403/);
    assert.ok(at>0,name);
    const serve=src.search(/Deno\.serve\(/),body=src.slice(serve).search(/req\.(json|formData|text)\(\)/);
    assert.ok(at>serve&&(body<0||at<serve+body)&&at<serve+src.slice(serve).search(/createClient\(|liveOwner\(|supabaseClient\(|OPENAI_API_KEY/),name+': before anything else');
    assert.ok(verified(name),name+': the gateway verifies the signature');
  }
  // A new function for the browser belongs in this list: it verifies the token and reads the person from it.
  const rest=readdirSync(new URL('../supabase/functions/',import.meta.url)).filter(n=>/^isabella-/.test(n)&&!mine.includes(n))
    .filter(n=>verified(n)&&/auth\.getUser\(/.test(read('supabase/functions/'+n+'/index.ts')));
  assert.deepEqual(rest,[]);
});
