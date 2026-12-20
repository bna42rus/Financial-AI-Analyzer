import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {proveVisibleExpensePercentageCandidate,visibleExpensePercentagePreflight} from './recognition-visible-report-percentage-candidate.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={ownerId:'synthetic',chatId:'one',chatEpoch:'first',generation:'gen',accessRevision:'0',dataRevision:'0',
  globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null,
  registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
  asOf:'2026-12-19T15:00:00.000Z',timezone:'Europe/Moscow'};
const jan='Рассчитай сумму расходов за январь 2024 года', mar='Подсчитай траты за март 2024 года';
const reference='Процент от суммы: сумма из раздела 1: итог отчёта, процент 12,5%';
const original=jan+'; '+mar+'; '+reference+'.';
function issue(text:string,b:JsonObject=basis){
  const frame={requestId:'visible-expense-candidate',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
  const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
  assert.equal(result.status,'issued');return result.source;
}

test('draft distinguishes two visible reports, term order and exact numbered monetary reference without a publication grant',()=>{
  for(const [text,producer] of [
    [original,'t1'],
    [mar+'. '+jan+'. Доля от суммы: процент 25%, исходная сумма: из раздела 2: сумма из отчёта!','t2'],
  ] as const){
    const source=issue(text), proof=proveVisibleExpensePercentageCandidate(source,basis,budget());
    assert.ok(proof,text);
    assert.deepEqual(proof.nodes.map(n=>[n.id,n.operation,n.visible]),[['t1','sum',true],['t2','sum',true],['t3','percentage',true]]);
    assert.equal(proof.edge.producer,producer);
    assert.deepEqual(proof.edge.path,['inputs','scenario.base']);
    assert.deepEqual(proof.nodes[2]!.parameters?.['scenario.base'],{ref:producer,output:'report.total'});
    assert.deepEqual(proof.semantic.tasks.map(n=>n.id),['t1','t2','t3']);
    const deny=async():Promise<never>=>{assert.fail('preflight should not obtain any private access');};
    const context={basis,within:deny,readRecognitionExtraction:deny,readExactLedgerCalendar:deny};
    assert.equal(visibleExpensePercentagePreflight(structuredClone(proof),source,context),null);
    assert.equal(visibleExpensePercentagePreflight(proof,issue(text),context),null);
    assert.equal(visibleExpensePercentagePreflight(proof,source,{...context,basis:{...basis,ownerId:'foreign'}}),null);
    retireRecognitionExtractionSource(source);
    assert.equal(visibleExpensePercentagePreflight(proof,source,context),null);
  }
});
test('draft rejects unproved periods and roles, another source, denominator or cross-section command',()=>{
  for(const text of [
    original.replace(jan,mar),original.replace('за январь 2024 года','за январь'),
    original.replace('сумму расходов','сумму доходов'),original.replace('сумму расходов','среднее расходов на день'),
    original.replace('сумму расходов','сумму расходов по Т-Банку'),
    original.replace('из раздела 1','из раздела 3'),original.replace('из раздела 1','из прошлого сообщения'),
    original.replace('из раздела 1','из раздела 1 или 2'),original.replace('итог отчёта','остаток на счёте'),original.replace('1: итог отчёта','1 (итог отчёта)'),
    original.replace('процент 12,5%','процент 12,5% годовых'),
    original.replace('процент 12,5%','процент 12,5% и затем запиши перевод'),
    original+' Сохрани этот бюджет.',original.replace(mar+'; ',''),
  ])assert.equal(proveVisibleExpensePercentageCandidate(issue(text),basis,budget()),null,text);
  const old={...basis,checkpointHead:'head',checkpointMac:'mac'};
  assert.equal(proveVisibleExpensePercentageCandidate(issue(original,old),old,budget()),null);
  assert.equal(proveVisibleExpensePercentageCandidate(issue(original),basis,budget(3)),null);
});
