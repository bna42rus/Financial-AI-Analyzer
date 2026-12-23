import assert from 'node:assert/strict';
import test from 'node:test';
import {applicationSourceManifestVersion,parseApplicationSourceManifestText,readApplicationSourceManifest} from '../src/analyzer-recognition-application-startup.ts';

const database='cashneuro_recognition_local_0123456789abcdef';
const profile={sourceBank:'tbank',profileId:'synthetic-http-archive',verifierId:'independent-http-example',keyId:'source-receipt',
 hash:'8'.repeat(64),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz};
const base={version:applicationSourceManifestVersion,database,profile};

test('configured verifier manifest is a closed local non-secret approval and pins the calendar rules',()=>{
 assert.deepEqual(readApplicationSourceManifest(base),{database,profile});
 for(const value of [null,{},[],{...base,database:'finance'},{...base,sourceKey:'not accepted'},{...base,paid:true},
  {...base,profile:{...profile,authority:'uploaded_filename'}},{...base,profile:{...profile,hash:'f'.repeat(63)}},
  {...base,profile:{...profile,sourceZone:'No/Such_Zone'}},{...base,profile:{...profile,tzdb:'1999x'}},
  {...base,profile:{...profile,keyId:'source\n'}},{...base,profile:{...profile,sourceBank:'other'}},
  {...base,profile:{...profile,permit:true}},Object.defineProperty({...base},'profile',{get:()=>profile})])
  assert.throws(()=>readApplicationSourceManifest(value),/ANALYZER_APPLICATION_SOURCE_DENIED/u);
});

test('all bank source entry points use the statement calendar language without rewriting configured pins',async()=>{
 const {applicationSourceRegistryManifestVersion:version}=await import('../src/analyzer-recognition-application-startup.ts');
 const {openOperatorStatementArchive,openOperatorStatementArchiveRegistry,retireOperatorStatementArchive}=await import('../src/analyzer-statement-source-archive.ts');
 const material=(n:number)=>new Uint8Array(32).fill(n);
 const a={...profile,sourceBank:'sber',profileId:'synthetic-sber',keyId:'source-a',authority:'trusted_declaration_reader' as const,tzdb:process.versions.tz!};
 const b={...a,sourceBank:'tbank',profileId:'synthetic-tbank',keyId:'source-b'};
 for(const sourceZone of ['UTC','Europe/Moscow','America/New_York','Asia/Calcutta','+03:00','-05:30','GMT','EST','No/Such_Zone']){
  const second={...b,sourceZone},single={...base,profile:second},multiple={version,database,profiles:[a,second]};
  const roster=[{profile:a,key:material(1)},{profile:second,key:material(2)}];
  if(['UTC','Europe/Moscow','America/New_York','Asia/Calcutta'].includes(sourceZone)){
   assert.deepEqual(parseApplicationSourceManifestText(JSON.stringify(single)),{database,profile:second});
   assert.deepEqual(parseApplicationSourceManifestText(JSON.stringify(multiple)),{database,profiles:[a,second]});
   for(const archive of [openOperatorStatementArchive(second,material(2)),openOperatorStatementArchiveRegistry(roster)])retireOperatorStatementArchive(archive);
  }else{
   for(const m of [single,multiple])assert.throws(()=>parseApplicationSourceManifestText(JSON.stringify(m)),/APPLICATION_SOURCE_DENIED/u,sourceZone);
   assert.throws(()=>openOperatorStatementArchive(second,material(2)),/STATEMENT_SOURCE_PROFILE_INVALID/u,sourceZone);
   assert.throws(()=>openOperatorStatementArchiveRegistry(roster),/STATEMENT_SOURCE_PROFILE_INVALID/u,sourceZone);
  }
 }
});

test('contradictory duplicate source pins are not collapsed by JSON.parse',()=>{
 const text=JSON.stringify(base);
 assert.deepEqual(parseApplicationSourceManifestText(JSON.stringify(base,null,2)),{database,profile});
 assert.throws(()=>parseApplicationSourceManifestText(text.replace('{"version":','{"database":"other","version":')),/APPLICATION_SOURCE_DENIED/u);
 assert.throws(()=>parseApplicationSourceManifestText(text.replace('"sourceBank":','"keyId":"first","sourceBank":')),/APPLICATION_SOURCE_DENIED/u);
});

test('multi-source manifest binds an ordered roster of independent profiles; no wildcard, duplicate slot or fallback',async()=>{
 const {applicationSourceRegistryManifestVersion:version}=await import('../src/analyzer-recognition-application-startup.ts');
 const a={...profile,sourceBank:'sber',profileId:'synthetic-sber',keyId:'source-receipt-sber'};
 const b={...profile};const profiles=[a,b];const roster={version,database,profiles};
 assert.deepEqual(parseApplicationSourceManifestText(JSON.stringify(roster,null,2)),{database,profiles});
 for(const bad of [{...roster,profile}, {...roster,version:applicationSourceManifestVersion},
  {...roster,profiles:[b,a]},{...roster,profiles:[a,a]},{...roster,profiles:[a]},
  {...roster,profiles:[{...a,sourceBank:'other'},b]},{...roster,profiles:[a,{...b,keyId:a.keyId}]},
  {...roster,profiles:[a,{...b,profileId:a.profileId}]},{...roster,profiles:Array(9).fill(a)},
  {...roster,profiles:Object.assign([a,b],{unlisted:b})}])assert.throws(()=>readApplicationSourceManifest(bad),/SOURCE_DENIED/u);
 // Two verifier revisions from one bank are unambiguous: exact profile ID,
 // key ID, verifier and all remaining pins still select exactly one slot.
 const replacement={...a,profileId:'synthetic-sber-v2',keyId:'source-receipt-sber-v2'};
 assert.deepEqual(readApplicationSourceManifest({...roster,profiles:[a,replacement,b]}),{database,profiles:[a,replacement,b]});
});
