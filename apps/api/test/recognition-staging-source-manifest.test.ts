import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync,openSync,closeSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {Pool} from 'pg';
import type {Config} from '../src/types.ts';
import {isOperatorStatementArchive,openOperatorStatementArchiveRegistry,operatorStatementArchiveBinding,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {readApplicationSourceManifest} from '../src/analyzer-recognition-application-startup.ts';
import {stagingStatementSourceManifestVersion,matchesStagingStatementSourceConfig,parseStagingStatementSourceManifest,readStagingStatementSourceManifest} from '../src/analyzer-recognition-staging-source-manifest.ts';

const source=(sourceBank:string)=>({sourceBank,profileId:'fixture-'+sourceBank,verifierId:'independent-fixture-'+sourceBank,keyId:'calendar-'+sourceBank,
 hash:(sourceBank==='sber'?'1':'2').repeat(64),authority:'trusted_declaration_reader' as const,sourceZone:'Europe/Moscow',tzdb:process.versions.tz!});
const profiles=[source('sber'),source('tbank')],keys=[Buffer.alloc(32,13),Buffer.alloc(32,29)];
const archive=openOperatorStatementArchiveRegistry(profiles.map((profile,i)=>({profile,key:keys[i]!})));
assert(isOperatorStatementArchive(archive));const archiveBinding=operatorStatementArchiveBinding(archive)!;
retireOperatorStatementArchive(archive);
const release={sourceSha256:'c'.repeat(64),archiveBinding,apiOrigin:'https://test.cashneuro.ru',webOrigin:'https://test.cashneuro.ru'};
const pins={...release,connectionPort:5411};
const manifest={version:stagingStatementSourceManifestVersion,realm:'staging/finance',database:'finance_staging',
 databaseRole:'finance_api',databasePort:5411,...release,profiles};
const config=(dsn='postgres://finance_api:fixture@127.0.0.1:5411/finance_staging',options={}):Config=>({environment:'staging',profile:'finance',
 baseURL:pins.apiOrigin,origin:pins.webOrigin,pool:new Pool({connectionString:dsn,...options}),authSecret:'x'.repeat(32),wrappingKey:Buffer.alloc(32,99)});
const denied=/ANALYZER_STAGING_SOURCE_CANDIDATE_DENIED/u;

test('staging source manifest requires exact signed release context and independent ordered roster; local source parser cannot admit it',()=>{
 assert.deepEqual(readStagingStatementSourceManifest(manifest,pins),manifest);
 assert.deepEqual(parseStagingStatementSourceManifest(JSON.stringify(manifest,null,2),pins),manifest);
 assert.throws(()=>readApplicationSourceManifest(manifest),/APPLICATION_SOURCE_DENIED/u);
 for(const bad of [{...manifest,database:'finance'},{...manifest,databasePort:5412},{...manifest,databaseRole:'postgres'},
  {...manifest,realm:'production/finance'},{...manifest,version:'cashneuro-application-statement-source/2'},
  {...manifest,archiveBinding:'d'.repeat(64)},{...manifest,sourceSha256:'a'.repeat(64)},
  {...manifest,webOrigin:'https://evil.example'},{...manifest,apiOrigin:'https://cashneuro.ru'},
  {...manifest,paid:true},{...manifest,profiles:[]},{...manifest,profiles:[...profiles].reverse()},
  {...manifest,profiles:[profiles[0],{...profiles[1],keyId:profiles[0]!.keyId}]},
  {...manifest,profiles:[profiles[0],{...profiles[1],profileId:profiles[0]!.profileId}]},
  {...manifest,profiles:[{...profiles[0],hash:'0'.repeat(64)}]},
  {...manifest,profiles:[{...profiles[0],sourceZone:'+03:00'}]},
  {...manifest,profiles:[{...profiles[0],tzdb:'2000a'}]},
  {...manifest,profiles:[{...profiles[0],sourceBank:'other'}]},
  {...manifest,profiles:Object.assign([...profiles],{other:profiles[0]})},
  Object.defineProperty({...manifest},'profiles',{get:()=>profiles})])
  assert.throws(()=>readStagingStatementSourceManifest(bad,pins),denied);
 assert.throws(()=>parseStagingStatementSourceManifest(JSON.stringify(manifest).replace('{"version":','{"realm":"production/finance","version":'),pins),denied);
 for(const wrong of [{...pins,apiOrigin:'https://cashneuro.ru'},{...pins,apiOrigin:'https://test.cashneuro.ru.evil'},{...pins,archiveBinding:'0'.repeat(64)},
 {...pins,webOrigin:'https://test.cashneuro.ru/'},{...pins,webOrigin:'https://test.cashneuro.ru:8443'},{...pins,extra:true}])
  assert.throws(()=>readStagingStatementSourceManifest({...manifest,...wrong},wrong),denied);
});

test('static staging source config does not accept a differently named/remote/production/overridden pool or legacy local mode',async()=>{
 const good=[config(),config('postgresql://finance_api:fixture@localhost:5411/finance_staging')];
 const bad=[config('postgres://finance_api:fixture@127.0.0.1:5412/finance_staging'),config('postgres://finance_api:fixture@127.0.0.1:5411/finance'),
  config('postgres://finance_api:fixture@127.0.0.1:5411/finance_staging?host=remote'),config('postgres://finance_api:fixture@remote.example:5411/finance_staging'),
  config('postgres://postgres:fixture@127.0.0.1:5411/finance_staging'),config('postgres://finance_api:fixture@127.0.0.1:5411/finance_staging#other'),
  config(undefined,{host:'remote'}),config(undefined,{port:5412}),config(undefined,{database:'different'}),
  {...config(),environment:'development' as const},{...config(),origin:'https://cashneuro.ru'}, {...config(),profile:'control' as const}];
 try{for(const g of good)assert(matchesStagingStatementSourceConfig(g,pins));for(const b of bad)assert(!matchesStagingStatementSourceConfig(b,pins));
  const other=config('postgres://finance_api:fixture@127.0.0.1:56594/finance_staging');
  try{const signed={...pins,connectionPort:56594};assert(matchesStagingStatementSourceConfig(other,signed));assert(!matchesStagingStatementSourceConfig(other,pins));
   assert.deepEqual(readStagingStatementSourceManifest({...manifest,databasePort:56594},signed),{...manifest,databasePort:56594});
   assert.throws(()=>readStagingStatementSourceManifest({...manifest,databasePort:5412},{...pins,connectionPort:5412}),denied);
  }finally{await other.pool.end();}
 }
 finally{for(const c of [...good,...bad])await c.pool.end();}
});

test('real inherited descriptors bind candidate to actual key material; closed and one-use; cannot issue runtime or contact SQL',()=>{
 const path=mkdtempSync(join(tmpdir(),'cn-source-candidate-'));
 try{
  const child=`
 import assert from 'node:assert/strict';
 import {fstatSync} from 'node:fs';
 import {Pool} from 'pg';
 import {prepareStagingRecognitionArchiveCandidate} from './src/analyzer-recognition-staging-source-manifest.ts';
 import {operatorStatementArchiveBinding,isOperatorStatementArchive,retireOperatorStatementArchive} from './src/analyzer-statement-source-archive.ts';
 import {issueRecognitionApplicationRuntime} from './src/analyzer-recognition-deterministic-runtime.ts';
 const pins=JSON.parse(process.argv[1]),good=process.argv[2]==='yes';
 const pool=new Pool({connectionString:'postgres://finance_api:fixture@127.0.0.1:5411/finance_staging'});
 let sql=0;
 pool.query=pool.connect=()=>{sql++;throw Error('SQL unexpectedly contacted');};
 const config={environment:'staging',profile:'finance',pool,baseURL:pins.apiOrigin,origin:pins.webOrigin,wrappingKey:Buffer.alloc(32,99),authSecret:'x'.repeat(32)};
 if(good){
  const archive=prepareStagingRecognitionArchiveCandidate(config,pins);
  assert(isOperatorStatementArchive(archive));assert.equal(operatorStatementArchiveBinding(archive),pins.archiveBinding);
  await assert.rejects(issueRecognitionApplicationRuntime(config,archive),/ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED/u);
  retireOperatorStatementArchive(archive);assert(!isOperatorStatementArchive(archive));
 }else assert.throws(()=>prepareStagingRecognitionArchiveCandidate(config,pins),/ANALYZER_STAGING_SOURCE_CANDIDATE_DENIED/u);
 for(const fd of [3,4])assert.throws(()=>fstatSync(fd),{code:'EBADF'});
 assert.throws(()=>prepareStagingRecognitionArchiveCandidate({...config,pool:new Pool()},pins),/ANALYZER_STAGING_SOURCE_CANDIDATE_DENIED/u);
 assert.equal(sql,0);await pool.end();
 `;
  let seq=0;
  for(const vector of [
   {manifest,secret:Buffer.concat(keys),mode:0o600,good:true},
   {manifest:{...manifest,archiveBinding:'7'.repeat(64)},secret:Buffer.concat(keys),mode:0o600,good:false},
   {manifest,secret:Buffer.concat([...keys].reverse()),mode:0o600,good:false},
   {manifest,secret:Buffer.alloc(64),mode:0o600,good:false},
   {manifest,secret:Buffer.concat([keys[0]!,keys[0]!]),mode:0o600,good:false},
   {manifest,secret:Buffer.concat([keys[0]!,Buffer.alloc(32,99)]),mode:0o600,good:false},
   {manifest,secret:Buffer.concat(keys),mode:0o644,good:false},
   {manifest,secret:Buffer.concat(keys).subarray(0,63),mode:0o600,good:false}
  ]){
   const mf=join(path,'manifest-'+seq),kf=join(path,'secret-'+seq++);
   writeFileSync(mf,JSON.stringify(vector.manifest),{mode:0o600,flag:'wx'});
   writeFileSync(kf,vector.secret,{mode:vector.mode,flag:'wx'});
   const f=openSync(mf,'r'),k=openSync(kf,'r');
   try{
    const childResult=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',child,JSON.stringify(pins),vector.good?'yes':'no'],
     {cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','pipe',f,k],timeout:10_000,encoding:'utf8'});
    assert.equal(childResult.status,0,childResult.error?.message??childResult.stderr);
   }finally{closeSync(f);closeSync(k);}
  }
 }finally{rmSync(path,{recursive:true,force:true});}
});
