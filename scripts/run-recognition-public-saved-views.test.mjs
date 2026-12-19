import assert from 'node:assert/strict';
import test from 'node:test';
import {checkPublicSavedViewReport,parsePublicSavedViewArguments} from './run-recognition-public-saved-views.mjs';
const commit='a'.repeat(40),tree='b'.repeat(40),caseId='empty-finance-deep-variants/loan-monthly-graph-boundary';
const check=id=>({id});
const turns=[{checks:[check('first'),check('privacy')]},{checks:[check('chart')]}];
const r={version:'cashneuro-public-loan-chart-diagnostic/1',caseId,commit,tree,actualTurns:1,paidCalls:0,admission:'BLOCKED',
 originalFixtureSha256:'716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9',
 originalChecks:[{turn:1,visibleAssertionIds:['first','privacy'],mismatches:['first'],scope:'VISIBLE_ASSERTIONS_ONLY'}],
 scope:'original_first_turn_cadence_only',grade:'NOT_RUN',formal10A:false,formal10B:false,noDeployment:true,
 followUps:[{turn:2,status:'NOT_RUN',reason:'FROZEN_DIALOGUE_HAS_NO_RATE_CADENCE_CONFIRMATION'}]};
test('locks exact public modes and immutable committed target',()=>{
 assert.deepEqual(parsePublicSavedViewArguments(['--package','/archive.zip','--sha',commit,'--cash=structural']),{path:'/archive.zip',commit,variant:'structural'});
 for(const args of [['--package','./archive.zip','--sha',commit,'--cash=structural'],
  ['--package','/archive.zip','--sha','HEAD','--cash=structural'],['--package','/archive.zip','--sha',commit,'--open-10b'],
  ['--package','/archive.zip','--sha',commit,'--loan-boundary','--implicit-annual']])
  assert.throws(()=>parsePublicSavedViewArguments(args),/USAGE/u);
});
test('exact assertion IDs and original withheld loan turn cannot be replaced by synthetic success',()=>{
 const verify=x=>checkPublicSavedViewReport(x,{commit,tree,caseId,turns},'loan');
 assert.equal(verify(r).official10A,'NOT_GRADED');
 for(const mutate of [x=>x.commit='other',x=>x.caseId='other',x=>x.formal10A=true,x=>x.paidCalls=1,x=>x.actualTurns=2,
  x=>x.originalChecks[0].visibleAssertionIds.reverse(),x=>x.originalChecks[0].mismatches=['false'],x=>x.followUps[0].status='PASS']){
  const copy=structuredClone(r);mutate(copy);assert.throws(()=>verify(copy),/UNATTESTED|ORIGINAL_ASSERTIONS_SUBSTITUTED/u);
 }
});
