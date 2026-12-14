import assert from 'node:assert/strict';
import test from 'node:test';
import { rubAmount } from '../../../packages/analyzer/src/cost.ts';
import { acceptanceBatchPolicy, acceptanceBatchQuote, acceptanceBatchMode, acceptancePermitMatches, acceptanceQuestionHash,
 parseStagingAcceptancePermit } from '../src/analyzer-staging-acceptance-authorization.ts';

const account='synthetic-staging-user';
const source='a'.repeat(64);
const id='11111111-1111-4111-8111-111111111111';
const run='22222222-2222-4222-8222-222222222222';
const text='Сколько стоил синтетический тестовый вклад?';
const weak={modelVersion:'openai/gpt-oss-120b',inputTokens:131072,outputTokens:2400,
 price:{version:'cloud',currency:'RUB' as const,inputRubPerMillion:'15.86',outputRubPerMillion:'61'}};
const requests=Array.from({length:25},(_,i)=>({id:id.slice(0,-2)+String(i).padStart(2,'0'),questionSha256:acceptanceQuestionHash(text)}));
const value={version:'cashneuro-staging-acceptance-authorization/1',runId:run,userId:account,sourceSha256:source,
 dataset:'standard_ledger',startsAt:'2026-12-13T08:00:00.000Z',expiresAt:'2026-12-13T09:00:00.000Z',requests,
 quoteAtoms:acceptanceBatchQuote(25,weak).toString()};
const now=new Date('2026-12-13T08:30:00Z');

test('staging accounting uses a separate exact batch project and computed total quote',()=>{
 const permit=parseStagingAcceptancePermit(value);
 const policy=acceptanceBatchPolicy(permit,weak);
 assert.equal(policy.projectId,'staging/acceptance/'+run);
 assert.equal(rubAmount(policy.projectLimitRub),BigInt(value.quoteAtoms));
 assert.ok(rubAmount(policy.projectLimitRub)>rubAmount('150'));
 assert.throws(()=>acceptanceBatchPolicy({...permit,quoteAtoms:'150000000000'},weak),/STAGING_ACCEPTANCE_AUTHORIZATION_DENIED/);
});

test('authorization binds the exact deployment, account, request and expiry',()=>{
 const permit=parseStagingAcceptancePermit(value);
 const body={id:requests[0]!.id,text};
 assert.equal(acceptancePermitMatches(permit,source,account,body,now),true);
 assert.equal(acceptancePermitMatches(permit,source,account,{...body,id:'33333333-3333-4333-8333-333333333333'},now),false);
 for(const [grant,release,owner,request,at] of [[permit,source,'other',body,now],[permit,'b'.repeat(64),account,body,now],
  [permit,source,account,{...body,text:'Другой вопрос'},now],
  [permit,source,account,body,new Date(value.expiresAt)]] as const)
  assert.throws(()=>acceptancePermitMatches(grant,release,owner,request,at),/STAGING_ACCEPTANCE_AUTHORIZATION_DENIED/);
 assert.throws(()=>parseStagingAcceptancePermit({...value,requests:[requests[0],requests[0]]}),/STAGING_ACCEPTANCE_AUTHORIZATION_DENIED/);
});

test('weak-only permits reserve at most three primary calls per turn and cannot silently become mixed',()=>{
 const mixed=parseStagingAcceptancePermit(value);
 const quote=acceptanceBatchQuote(25,weak,'weak_only');
 assert.equal(quote,166890144000n);
 const permit={...mixed,quoteAtoms:quote.toString()};
 assert.equal(acceptanceBatchMode(25,weak,permit.quoteAtoms),'weak_only');
 assert.equal(acceptanceBatchMode(25,weak,mixed.quoteAtoms),'mixed');
 assert.equal(rubAmount(acceptanceBatchPolicy(permit,weak).projectLimitRub),quote);
 assert.throws(()=>acceptanceBatchMode(25,weak,(quote+1n).toString()),/STAGING_ACCEPTANCE_AUTHORIZATION_DENIED/);
 const empty=parseStagingAcceptancePermit({...value,dataset:'empty_workspace',quoteAtoms:quote.toString()});
 assert.equal(rubAmount(acceptanceBatchPolicy(empty,weak).projectLimitRub),quote);
 assert.throws(()=>acceptanceBatchPolicy({...empty,quoteAtoms:mixed.quoteAtoms},weak),/STAGING_ACCEPTANCE_AUTHORIZATION_DENIED/);
});
