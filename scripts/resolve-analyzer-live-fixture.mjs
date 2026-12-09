/** The wrapper must not maintain a second fixture allowlist. */
import {fileURLToPath} from 'node:url';
import {loadPublicAcceptanceFixtures} from './analyzer-v2-coverage.mjs';
import {assertLiveAcceptanceFixture} from './analyzer-acceptance-fixture.ts';
export async function resolveBuiltinLiveFixture(id){
 if(typeof id!=='string'||!/^[a-z0-9][a-z0-9-]{0,59}$/u.test(id))throw Error('ACCEPTANCE_FIXTURE_UNKNOWN');
 const f=(await loadPublicAcceptanceFixtures()).find(f=>f.id===id);
 if(!f)throw Error('ACCEPTANCE_FIXTURE_UNKNOWN');
 assertLiveAcceptanceFixture(f);
 return fileURLToPath(new URL('../docs/architecture/analyzer-v2/fixtures/'+id+'.json',import.meta.url));
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.argv.length!==3)throw Error('ACCEPTANCE_FIXTURE_SELECTOR_INVALID');
 console.log(await resolveBuiltinLiveFixture(process.argv[2]));
}
