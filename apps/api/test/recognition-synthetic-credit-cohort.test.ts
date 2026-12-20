import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {pinSyntheticCreditCohort,readSyntheticCreditCohorts,readSyntheticCreditRunArguments,scoreSyntheticCreditTurn} from './recognition-synthetic-credit-cohort.ts';

test('synthetic credit cohorts use original public byte pins and no closed or unknown fixture paths',async()=>{
 const [modes,open,variants]=await readSyntheticCreditCohorts(['accounting-modes','open-dialogues','variants']);
 assert.ok(modes&&open&&variants);
 assert.deepEqual(modes.scenarios.map(s=>[s.id,s.turns.length]),[
  ['loan-modes-baseline',1],['loan-modes-conversational',3],['loan-modes-structural',1],['loan-modes-boundary',1],
 ]);
 assert.deepEqual([modes,open,variants].map(c=>c.scenarios.flatMap(s=>s.turns).flatMap(t=>t.checks).length),[54,26,184]);
 for(const ids of [[],['../x'],['independent-10b'],['accounting-modes','accounting-modes']])
  await assert.rejects(readSyntheticCreditCohorts(ids),/SYNTHETIC_CREDIT_PUBLIC_COHORT_DENIED/u);
 const raw=await readFile(new URL('../../../docs/architecture/analyzer-v2/fixtures/credit-ledger-accounting-modes.json',import.meta.url),'utf8');
 assert.throws(()=>pinSyntheticCreditCohort('accounting-modes',raw+'\n'),/SYNTHETIC_CREDIT_PUBLIC_COHORT_DENIED/u);
});

test('candidate rehearsal accepts only exact SHA plus original local package, never mode or approval inputs',()=>{
 const revision='a'.repeat(40),flags=['--rehearse-rollback','--package','/safe/approved-final.zip'];
 assert.deepEqual(readSyntheticCreditRunArguments([revision,...flags]),{revision,keys:['accounting-modes'],approvedPackage:flags[2]});
 assert.deepEqual(readSyntheticCreditRunArguments([revision,'variants']),{revision,keys:['variants'],approvedPackage:undefined});
 for(const args of [[revision+'\n',...flags],[revision,'--rehearse-rollback'],[revision,...flags,'--approve'],
  [revision,...flags,'--environment','staging'],[revision,...flags,'--cohort','closed-10b'],[revision,...flags,'--model','live'],
  [revision,'--rehearse-rollback','--package','https://example.test/approved.zip'],[revision,'--package',flags[2]!]])
   assert.throws(()=>readSyntheticCreditRunArguments(args),/SYNTHETIC_CREDIT_COHORT_USAGE/u);
});

test('blocked, blank and mode-only responses cannot earn a credit cohort assertion pass',async()=>{
 const [cohort]=await readSyntheticCreditCohorts(['accounting-modes']);
 const turn=cohort!.scenarios[0]!.turns[0]!;
 for(const score of [scoreSyntheticCreditTurn(turn,'NOT_RUN_PREDECESSOR'),scoreSyntheticCreditTurn(turn,'HTTP_REFUSED',{status:409,body:{}}),
  scoreSyntheticCreditTurn(turn,'SIGNED_PLANLESS',{status:200,body:{answer:{text:'   '},result:{status:'planless'}}})]){
  assert.equal(score.verdict,'NOT_EVALUATED');assert.deepEqual(score.checks,{original:9,evaluated:0,met:0,failed:0,notEvaluated:9});
 }
 const score=scoreSyntheticCreditTurn(turn,'SIGNED_PLANLESS',{status:200,body:{answer:{text:'Недостаточно данных.'},result:{status:'planless'}}});
 assert.equal(score.verdict,'ORIGINAL_ASSERTIONS_FAILED');assert.deepEqual(score.checks,{original:9,evaluated:9,met:1,failed:8,notEvaluated:0});
 assert.equal(score.legacyExpectedStatus,'explanation');assert.equal(score.nativeStatus,'planless');
 const observed={answer:{mode:'deterministic',text:turn.checks.filter(c=>c.op==='contains').map(c=>c.value).join('\n')},result:{status:'partial'}};
 assert.equal(scoreSyntheticCreditTurn(turn,'HTTP_WITHOUT_FRESH_SIGNED_HEAD',{status:200,body:observed}).verdict,'ASSERTIONS_ALONE_NOT_ROUTE_EVIDENCE');
 assert.equal(scoreSyntheticCreditTurn(turn,'SIGNED_LOCAL_RESULT',{status:200,body:observed}).verdict,'ORIGINAL_ASSERTIONS_MET_NOT_GRADED');
});
