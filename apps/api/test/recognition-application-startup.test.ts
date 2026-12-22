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

test('contradictory duplicate source pins are not collapsed by JSON.parse',()=>{
 const text=JSON.stringify(base);
 assert.deepEqual(parseApplicationSourceManifestText(JSON.stringify(base,null,2)),{database,profile});
 assert.throws(()=>parseApplicationSourceManifestText(text.replace('{"version":','{"database":"other","version":')),/APPLICATION_SOURCE_DENIED/u);
 assert.throws(()=>parseApplicationSourceManifestText(text.replace('"sourceBank":','"keyId":"first","sourceBank":')),/APPLICATION_SOURCE_DENIED/u);
});
