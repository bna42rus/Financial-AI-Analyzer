import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
const delivery='Подсчитай замена доставки: стоимость доставки: 310 рублей; стоимость замены: 200 рублей; доставок в неделю: 2; недель: 9';
const transit='Экономия на такси рассчитать: срок 3 месяца; такси в месяц 3900 рублей; оставшееся такси в месяц 0 рублей; проездной в месяц 2000 рублей';
const income='Подсчитай распределение дохода: чистый доход: 100000 рублей в месяц; обязательные расходы: 60000 рублей в месяц; взнос в резерв: 30000 рублей; взнос на цель: 20000 рублей; порядок за месяц: обязательные расходы, резерв, цель';
const salary='Распределение зарплаты рассчитать: порядок за месяц: обязательные расходы, резерв, цель, досуг; доход на руки: 100000 рублей в месяц; обязательные расходы: 60000 рублей в месяц; взнос в резерв: 30000 рублей; взнос на цель: 20000 рублей; сумма на досуг: 5000 рублей';
registerStockFinancialScenarios('issued arithmetic heading, independent original terms',[
 [delivery,'delivery_savings','saving','198000'],[transit,'transit_savings','saving','570000'],
 [income,'income_allocation','goal','1000000'],[salary,'salary_allocation','leisure','0'],
],[
 delivery.replace('Подсчитай','Не подсчитай'),delivery.replace('замена доставки','распределение дохода'),
 transit.replace('проездной в месяц','проездной в неделю'),
 income.replace('чистый доход','доход до налогов'),salary.replace('резерв, цель, досуг','цель, резерв, досуг'),
],39769);

import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {issueFlatTermsFrame,hasFlatTermsFrame} from '../src/analyzer-recognition-flat-terms-frame.ts';
import {proveRecognitionSubstitutionSource} from '../src/analyzer-recognition-substitution-source.ts';
import {proveRecognitionAllocationSource} from '../src/analyzer-recognition-allocation-source.ts';
test('flat role frame cannot authorize a different original, caller copy, retired source or unpaid missing relation',()=>{
 const b=()=>recognitionWorkBudget(1000,()=>0,65536),basis={globalScope:'unfiltered',globalRevision:0,globalSnapshotDigest:'b'.repeat(64),checkpointHead:null,checkpointMac:null};
 function src(text:string,id:string){const frame={requestId:id,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());assert.equal(x.status,'issued');return x.source;}
 for(const text of [delivery,transit,income,salary]){
  const original=src(text,'flat-scope'),other=src(text,'different-request'),f=issueFlatTermsFrame(original,basis,b());assert.ok(f,text);
  const proof=(s:typeof original,frame?:typeof f)=>f.owner.endsWith('allocation')?proveRecognitionAllocationSource(s,b(),undefined,frame):proveRecognitionSubstitutionSource(s,b(),frame);
  assert.equal(proof(original),null,'legacy parser was independently closed');assert.equal(proof(original,f)?.owner,f.owner);
  assert.equal(proof(other,f),null);assert.equal(proof(original,{...f}),null);
  assert.equal(issueFlatTermsFrame(original,{...basis,checkpointHead:'later'},b()),null);
  retireRecognitionExtractionSource(original);assert.equal(hasFlatTermsFrame(original,f),false);assert.equal(proof(original,f),null);
 }
});
