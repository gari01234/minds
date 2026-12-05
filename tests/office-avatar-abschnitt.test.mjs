// «Mein Assistent» in the Office (05.12.2026): the avatar editor («Aussehen») sits right after the name. The editor is
// the Office's own office-avatar.js; without it the panel stays exactly as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const personal=readFileSync(new URL('../apps/isabella/office-personal.js',import.meta.url),'utf8');

test('the avatar section follows the name and is optional',()=>{
  const name=personal.indexOf("body.appendChild(form);\n    // Aussehen");
  const aussehen=personal.indexOf("const aussehen=t('section',null,'office-personal-aussehen')");
  const arbeitsweise=personal.indexOf("const arbeitsweise=t('section',null,'office-personal-arbeitsweise')");
  assert.ok(name>0&&name<aussehen&&aussehen<arbeitsweise,'name, then Aussehen, then Arbeitsweise');
  assert.match(personal,/if\(typeof window\.TBA_OFFICE_AVATAR\?\.editor==='function'\)\{/);
  assert.match(personal,/try\{window\.TBA_OFFICE_AVATAR\.editor\(aussehen\)\}catch\{aussehen\.remove\(\)\}/);
  assert.match(personal,/if\(typeof window==='undefined'\|\|window\.APP_PROFILE!=='office'\)return;/,'Window itself never runs it');
});
