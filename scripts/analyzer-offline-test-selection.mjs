/** Select the entire registered public acceptance denominator. No database,
 * model or network access. Literal direct registrations are a checked
 * contract between the HTTP suite and disposable staging runner. */
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {loadPublicAcceptanceFixtures} from './analyzer-v2-coverage.mjs';
export function publicAcceptanceHttpTests(fixtures,source){
 const fail=reason=>{throw Error('ACCEPTANCE_HTTP_REGISTRATION_INVALID: '+reason);};
 const byId=new Map(),names=new Set();
 const registrations=source.matchAll(/^test\('([^'\r\n]+)',async t=>(runLocalLedgerFixture|runEmptyAcceptanceFixture|runPopulatedAcceptanceFixture|runRevisionAcceptanceFixture)\(t(?:,'([a-z0-9-]+)')?(?:,'([a-z0-9-]+)')?\)\);$/gmu);
 for(const [,name,handler,explicit,seedProfile] of registrations){
  const id=handler==='runPopulatedAcceptanceFixture'&&!explicit?'standard-ledger-model-routes':explicit;
  if(!id||handler==='runPopulatedAcceptanceFixture'&&explicit||byId.has(id)||names.has(name))fail('duplicate or malformed '+String(id));
  byId.set(id,{id,name,handler,...(seedProfile?{seedProfile}:{})});names.add(name);
 }
 if(!fixtures.length||new Set(fixtures.map(f=>f.id)).size!==fixtures.length||byId.size!==fixtures.length)fail('inventory count');
 return fixtures.map(f=>{
  const reg=byId.get(f.id);
  if(!reg||f.corpus!=='public_dev'||reg.handler==='runEmptyAcceptanceFixture'&&!['empty_workspace','goal_history'].includes(f.dataSet)||reg.handler==='runLocalLedgerFixture'&&!['standard_ledger','credit_ledger'].includes(f.dataSet)||reg.handler==='runPopulatedAcceptanceFixture'&&f.dataSet!=='standard_ledger')fail('missing or incompatible '+f.id);
  if(f.execution==='isolated_revision'&&reg.handler!=='runRevisionAcceptanceFixture'||reg.handler==='runRevisionAcceptanceFixture'&&(f.execution!=='isolated_revision'||f.dataSet!=='standard_ledger')||(f.execution==='isolated_proposal'||f.execution==='isolated_read')&&reg.handler!=='runLocalLedgerFixture')fail('isolated executor '+f.id);
  if(reg.seedProfile&&(reg.handler!=='runLocalLedgerFixture'||f.execution!=='isolated_proposal'||f.dataSet!=='standard_ledger'||reg.seedProfile!==f.id.replace('standard-ledger-open-','standard-ledger-isolated-')||!f.id.startsWith('standard-ledger-open-')||!fixtures.some(p=>p.id===reg.seedProfile&&p.execution==='isolated_proposal'&&p.dataSet===f.dataSet)))fail('invalid seed profile '+f.id);
  return reg;
 });
}
export function publicAcceptanceHttpPattern(fixtures,source){
 return testPattern(publicAcceptanceHttpTests(fixtures,source));
}
const testPattern=registrations=>{
 const escape=name=>name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
 return '^(?:'+registrations.map(r=>escape(r.name)).join('|')+')$';
};
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 if(args.length>1||args.length&&args[0]!=='--batches')throw Error('ACCEPTANCE_HTTP_SELECTOR_ARGUMENTS');
 const registrations=publicAcceptanceHttpTests(await loadPublicAcceptanceFixtures(),await readFile(new URL('../apps/api/test/analyzer-next-http.test.ts',import.meta.url),'utf8'));
 if(!args.length)console.log(testPattern(registrations));
 else console.log(JSON.stringify(Array.from({length:Math.ceil(registrations.length/10)},(_,i)=>testPattern(registrations.slice(i*10,i*10+10)))));
}
