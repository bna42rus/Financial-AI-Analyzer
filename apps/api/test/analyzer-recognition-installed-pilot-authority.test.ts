import {strict as assert} from 'node:assert';
import {test,type TestContext} from 'node:test';
import {Pool} from 'pg';
import {recognitionSyntheticCandidateVersion} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {bindInstalledSyntheticRecognitionPilotRuntime as bind,consumeInstalledSyntheticRecognitionPilotPermit as consume,installedSyntheticRecognitionPilotPermitVersion,
 issueInstalledSyntheticRecognitionPilotPermit as issue,readInstalledSyntheticRecognitionPilotInputs as shape,
 retireInstalledSyntheticRecognitionPilotPermit as retire} from '../src/analyzer-recognition-installed-pilot-authority.ts';
import {syntheticCreditDatasetId} from '../src/analyzer-recognition-synthetic-credit-dataset.ts';
import type {Config} from '../src/types.ts';

const id=(n:number)=>'da22b98d-d5a4-4a14-9c88-'+String(n).padStart(12,'0');
const now=Date.now();
const database={name:'finance_security_test_23c3ee2d4149fa39',port:56439};
const artifact={revision:'a'.repeat(40),tree:'b'.repeat(40),sourceSha256:'c'.repeat(64)},entrySha='d'.repeat(64);
const identities=[1,7].map(n=>({accountId:id(n),transactionId:id(n+1),observationId:id(n+2),
 components:{principal:id(n+3),interest:id(n+4),fee:id(n+5)}}));
const settings={version:recognitionSyntheticCandidateVersion,policy:'synthetic_approved_s_c_credit_only',modelPolicy:'disabled',
 artifact,database,owner:{id:'synthetic-recognition-candidate-'+id(20),generation:id(21),dataRevision:'14',accessRevision:'8'},
 dataset:{id:syntheticCreditDatasetId,identities,snapshotSha256:'e'.repeat(64)},permitId:id(22),validUntilMs:now+60_000};

function setup(t:TestContext){
 const options={host:'127.0.0.1',port:database.port,database:database.name,user:'finance_api'};
 // Lazy local pools only: no connect/query is exercised by these pure tests.
 const create=(extra:Partial<ConstructorParameters<typeof Pool>[0]>= {})=>{
  const pool=new Pool({...options,...extra});t.after(()=>pool.end());return pool;
 };
 const config:Config={profile:'finance',environment:'test',pool:create(),baseURL:'http://127.0.0.1:39144',
  origin:'http://127.0.0.1:39145',authSecret:'synthetic-only-'.repeat(3),wrappingKey:Buffer.alloc(32,13)};
 return {config,create};
}

test('only exact test finance config, local TCP pool and unchanged small S-C permit are accepted as preflight',t=>{
 const {config,create}=setup(t);
 const accepted=shape(config,settings,entrySha,now);assert.ok(accepted);
 assert.equal(accepted.entrySha256,entrySha);
 assert.equal(accepted.candidate.policy,'synthetic_approved_s_c_credit_only');
 assert.equal(accepted.candidate.modelPolicy,'disabled');
 assert.deepEqual(accepted.candidate.dataset.identities,identities);
 assert.deepEqual(accepted.candidate.artifact,artifact);
 for(const wrong of [
  {...config,environment:'development'}, {...config,environment:'staging'}, {...config,environment:'production'},
  {...config,profile:'control'}, {...config,origin:'https://test.cashneuro.ru'}, {...config,origin:'http://localhost:39145'},
  {...config,origin:'http://[::1]:39145'}, {...config,origin:config.origin+'/custom'}, {...config,origin:config.origin+'/'},
  {...config,origin:'http://127.0.0.1'}, {...config,baseURL:'http://127.0.0.1:135'}, {...config,baseURL:'http://0.0.0.0:39144'},
  {...config,analyzerNextAll:true}, {...config,assistantProvider:{}}, {...config,classificationEnabled:true},
  {...config,taskProvider:{}}, {...config,accessPayments:{}}, {...config,kmsKey:{}}, {...config,mode:'deterministic'},
  {...config,authSecret:'short'}, {...config,wrappingKey:Buffer.alloc(31)},
  {...config,pool:create({host:'198.51.100.1'})}, {...config,pool:create({host:'/tmp/socket'})},
  {...config,pool:create({connectionString:'postgresql://finance_api@127.0.0.1:56439/finance_security_test_23c3ee2d4149fa39'})},
  {...config,pool:create({database:'finance_staging'})}, {...config,pool:create({user:'postgres'})}, {...config,pool:create({port:database.port+1})},
 ])assert.equal(shape(wrong,settings,entrySha,now),null);
 for(const wrong of [
  {...settings,policy:'synthetic_empty_workspace_only'}, {...settings,modelPolicy:'test_model'},
  {...settings,owner:{...settings.owner,id:'ordinary-user'}}, {...settings,owner:{...settings.owner,accessRevision:'-1'}},
  {...settings,validUntilMs:now},{...settings,validUntilMs:now+60*60*1000+1},
  {...settings,artifact:{...artifact,tree:'invalid'}},{...settings,dataset:{...settings.dataset,identities:[...identities,...identities]}},
 ])assert.equal(shape(config,wrong,entrySha,now),null);
 assert.equal(shape(config,settings,entrySha.toUpperCase(),now),null);
});

test('default-off and copied descriptors cannot obtain a startup permit or trigger a pool connection',async t=>{
 const {config}=setup(t);
 let connects=0;
 Object.defineProperty(config.pool,'connect',{value:async()=>{connects++;throw new Error('test verifies zero actual database operations');}});
 assert.equal(await issue(config,settings,'invalid'),null);
 assert.equal(await issue({...config,environment:'staging'},settings,entrySha),null);
 assert.equal(await issue(config,{...settings,owner:{...settings.owner,id:'other'}},entrySha),null);
 const lookalike={version:installedSyntheticRecognitionPilotPermitVersion} as const;
 assert.equal(await consume(lookalike,config),null);
 assert.equal(bind(lookalike,config,{pool:config.pool,version:recognitionSyntheticCandidateVersion,database:database.name}),false);
 retire(lookalike);
 assert.equal(await consume(structuredClone(lookalike),config),null);
 const getters={...config};Object.defineProperty(getters,'origin',{enumerable:true,get(){assert.fail('service must not evaluate an unregistered config accessor');}});
 assert.equal(await issue(getters,settings,entrySha),null);
 assert.equal(connects,0);
});
