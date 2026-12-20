import { isDeepStrictEqual as same } from 'node:util';
import { calculateFinancial,calculatorRublesMinor, calculatorText, calculatorVersion } from '../../../packages/analyzer/src/calculators.ts';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import { registryVersion } from '../../../packages/analyzer/src/registry.ts';
import { dateFact, uuid } from '../../../packages/finance-core/src/model.ts';
import { maxStatementCoverageDays } from '../../../packages/finance-core/src/statement-coverage.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { DayRange } from '../../../packages/finance-core/src/statement-coverage.ts';
import { recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { verifiesRecognitionLedgerWindows } from './analyzer-recognition-ledger-window.ts';
import type { RecognitionLedgerWindows } from './analyzer-recognition-ledger-window.ts';
import { recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { recognitionExpenseLoanContributorDigest } from './analyzer-recognition-expense-loan-lineage.ts';
import { operationsDataset } from './operations.ts';
import type { NextRecognitionStaged } from './analyzer-next-store.ts';

import { isRecognitionExpenseCalculationVersion,recognitionExpenseCalculation,recognitionExpenseLoanWindowVersion,
  recognitionExpensePercentageWindowVersion } from './analyzer-recognition-exact-expense-calculation.ts';
import type { RecognitionExpenseCalculationWindowVersion } from './analyzer-recognition-exact-expense-calculation.ts';
export { recognitionExpenseLoanWindowVersion };
const policyFor=(version:RecognitionExpenseCalculationWindowVersion)=>
  recognitionExpenseCalculation(version===recognitionExpensePercentageWindowVersion?'percentage':'loan');
const ledger = { action:'compute', subject:'report', operation:'sum' } as const, ledgerKey = recognitionExecutionKey(ledger);
const source = 't1', consumer = 't2', output = 'report.total';
const dayMs = 86_400_000;
const object = (v:unknown):v is Record<string,unknown> => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const exact = (v:unknown,keys:readonly string[]) => object(v) && Reflect.ownKeys(v).length === keys.length &&
  keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const hex = (v:unknown):v is string => typeof v==='string' && /^[a-f0-9]{64}$/u.test(v);
const id = (v:unknown):v is string => {
  try { return typeof v==='string'&&v.length===36&&uuid(v)===v; } catch { return false; }
};
const ids = (v:unknown):v is readonly string[] => Array.isArray(v)&&v.length<=65536&&
  v.every((item,i)=>id(item)&&(i===0||v[i-1]<item));
type Stage = Pick<NextRecognitionStaged,'outcomes'|'execution'|'planDigest'>;
type Frame = RecognitionSourceFrame;
type Manifest = RecognitionLedgerWindows[number];
type Authority = Parameters<typeof verifiesRecognitionLedgerWindows>;

export type RecognitionExpenseLoanWindowReceipt = Readonly<Frame & {
  version:RecognitionExpenseCalculationWindowVersion; planDigest:string; sourceReceiptDigest:string;
  manifestDigest:string; contributorDigest:string; dependencyDigest:string;
}>;

export const recognitionExpenseLoanDependencyDigest = (transactions:readonly string[],statementFiles:readonly string[]) =>
  recognitionDigest({transactions:[...transactions],statementFiles:[...statementFiles]});

/** Canonical metadata only. This does not authenticate storage, verify a
 * statement, or issue C09 authority. Use only in an explicit private C10
 * branch after guard and normal signed result/dependency verification. */
export function requireRecognitionExpenseLoanHiddenWindow(
  staged:Stage, frame:Frame, recorded:unknown, manifests:unknown,
  transactions:readonly string[],statementFiles:readonly string[],
): DayRange|null {
  if(!id(frame.requestId)||!hex(frame.sourceDigest)||!hex(frame.basisDigest)||
    !object(recorded)||!exact(recorded,['version','requestId','sourceDigest','basisDigest','planDigest','sourceReceiptDigest','manifestDigest','contributorDigest','dependencyDigest'])||
    !isRecognitionExpenseCalculationVersion(recorded.version)||recorded.requestId!==frame.requestId||
    recorded.sourceDigest!==frame.sourceDigest||recorded.basisDigest!==frame.basisDigest||
    !hex(recorded.planDigest)||staged.planDigest!==recorded.planDigest||!hex(recorded.sourceReceiptDigest)||
    !hex(recorded.manifestDigest)||!hex(recorded.contributorDigest)||!ids(transactions)||!transactions.length||!ids(statementFiles)||!statementFiles.length||
    recorded.dependencyDigest!==recognitionExpenseLoanDependencyDigest(transactions,statementFiles)||
    !Array.isArray(staged.outcomes)||staged.outcomes.length!==2) return null;
  const [left,right]=staged.outcomes, exec=staged.execution,policy=policyFor(recorded.version);
  if(!left||!right||!exact(left,['id','status','nodes'])||!exact(right,['id','status','nodes'])||
    left.id!==source||right.id!==consumer||left.status!=='semantic_ready'||right.status!=='semantic_ready'||
    !Array.isArray(left.nodes)||left.nodes.length!==1||!Array.isArray(right.nodes)||right.nodes.length!==1||
    !exec||!exact(exec,['status','outputs','nodeStates','metrics'])||exec.status!=='ok'||
    !same(exec.nodeStates,[[source,'ok'],[consumer,'ok']])||!same(exec.metrics,{invocations:2,materializations:1})||
    !Array.isArray(exec.outputs)||exec.outputs.length!==1) return null;
  const parent=left.nodes[0], child=right.nodes[0], visible=exec.outputs[0];
  const rows=parent?.conditions?.rows, p=child?.parameters;
  if(!object(rows)||!exact(rows,['field','op','value'])||rows.field!=='period'||rows.op!=='eq'||
    !same(parent,{id:source,...ledger,visible:false,proof:'true',parameters:{'analysis.metric':'expenses'},
      conditions:{rows},requestedOutputs:[output]})||
    !p||!exact(p,[policy.slot,...policy.terms])||
    !same(p[policy.slot],{ref:source,output})||!same(child,{id:consumer,...policy.signature,visible:true,proof:'true',variant:'registered',
      parameters:p,requestedOutputs:[recognitionResultKey]})||
    !visible||!exact(visible,['id','status','outputs'])||visible.id!==consumer||visible.status!=='ok'||
    !Array.isArray(visible.outputs)||visible.outputs.length!==1) return null;
  const period=rows.value,selected=visible.outputs[0], fact=selected?.fact;
  if(!object(period)||!exact(period,['start','end'])||typeof period.start!=='string'||typeof period.end!=='string'||
    period.start<'0001-01-01'||period.end<=period.start||!selected||!exact(selected,['key','fact'])||
    selected.key!==recognitionResultKey||!fact||fact.quality!=='exact'||!object(fact.value)||
    !exact(fact,['quality','value','type','role','referenceEligible','provenance','producer','output','basisDigest'])||
    fact.type!=='display_result'||fact.role!=='display'||fact.referenceEligible||fact.producer!==consumer||
    fact.output!==recognitionResultKey||fact.basisDigest!==frame.basisDigest) return null;
  const v=fact.value, inputs=v.input;
  let range:DayRange, minor:string;
  try {
    if(policy.mode==='loan'){
      if(!exact(v,['version','kind','input','principalMinor','regularPaymentMinor','totalPaidMinor','interestMinor','months',
          'interestSavedMinor','monthsSaved','unappliedPrepayments','rows','assumptions'])||
        v.kind!=='loan'||v.version!==calculatorVersion||typeof v.principalMinor!=='string'||
        !/^[1-9][0-9]{0,15}$/u.test(v.principalMinor)||!object(inputs)||
        !exact(inputs,['kind','principalRubles','annualRatePercent','months','payment'])||inputs.kind!=='loan'||
        typeof inputs.principalRubles!=='string'||inputs.principalRubles.length>40||
        typeof inputs.annualRatePercent!=='string'||inputs.annualRatePercent!==p['loan.annualRate']||
        typeof inputs.months!=='number'||!Number.isSafeInteger(inputs.months)||String(inputs.months)!==p['loan.months']||
        (inputs.payment!=='annuity'&&inputs.payment!=='differentiated')||inputs.payment!==p['loan.payment']||
        calculatorRublesMinor(inputs.principalRubles)!==v.principalMinor)return null;
      minor=v.principalMinor;
    }else{
      if(!object(inputs)||!exact(inputs,['kind','baseRubles','percent'])||inputs.kind!=='percentage'||
        typeof inputs.baseRubles!=='string'||inputs.baseRubles.length>40||
        typeof inputs.percent!=='string'||inputs.percent!==p['scenario.percent']||!same(v,calculateFinancial(inputs)))return null;
      minor=calculatorRublesMinor(inputs.baseRubles);
    }
    dateFact({precision:'day',date:period.start});dateFact({precision:'day',date:period.end});
    const span=(Date.parse(period.end)-Date.parse(period.start))/dayMs;
    if(!Number.isSafeInteger(span)||span<1||span>maxStatementCoverageDays)return null;
    range={from:period.start,through:new Date(Date.parse(period.end)-dayMs).toISOString().slice(0,10)};
  }catch{return null;}
  const planStep={id:consumer,action:'compute',operation:policy.key,inputs:p};
  const plan={steps:[{id:source,action:'compute',operation:ledgerKey,inputs:{'analysis.metric':'expenses',rows:rows as JsonObject}},
    planStep],outputs:[{ref:consumer,output:recognitionResultKey}]};
  const materialized={...planStep,inputs:{...p,[policy.slot]:minor}};
  if(recognitionDigest(plan)!==recorded.planDigest||!same(fact.provenance,{basisDigest:frame.basisDigest,planDigest:recorded.planDigest,
    registryHash:recognitionWire.registryHash,stepId:consumer,owner:policy.mode,variant:'registered',inputDigest:recognitionDigest(materialized),
    calculatorVersion:v.version,locator:'native_result',sourceReceipts:[recorded.sourceReceiptDigest]}))return null;
  const m=Array.isArray(manifests)&&manifests.length===1?manifests[0] as Manifest:undefined;
  const liveStatements=new Set(statementFiles);
  if(!exact(m,['from','through','digest','fileIds'])||!m||m.from!==range.from||m.through!==range.through||
    m.digest!==recorded.manifestDigest||!ids(m.fileIds)||!m.fileIds.length||!m.fileIds.every(f=>liveStatements.has(f)))return null;
  return Object.freeze(range);
}

/** Common exact-window revalidation on the caller's already-held client.
 * This never opens a nested transaction or grants a wider scope. Caller must
 * first establish owned current epoch/access/global, signed/issued evidence,
 * and (when writing) the same active lease and zero-cost journal. */
export async function verifiesRecognitionExpenseLoanHiddenWindow(
  db:Authority[0], basis:Authority[1]&{dataRevision:string}, staged:Stage, frame:Frame,
  receipt:RecognitionExpenseLoanWindowReceipt, manifests:unknown,
  transactions:readonly string[],statementFiles:readonly string[],trust:Authority[4],budget:RecognitionWorkBudget,
):Promise<boolean>{
  const range=requireRecognitionExpenseLoanHiddenWindow(staged,frame,receipt,manifests,transactions,statementFiles);
  if(!range||!trust||statementFiles.length>1000)return false;
  budget.tick(statementFiles.length+1);
  const dataset=await operationsDataset(db,basis.ownerId);
  if(dataset.state.generation!==basis.generation||dataset.state.revision!==basis.dataRevision||
    recognitionExpenseLoanContributorDigest(dataset,range,transactions,budget)!==receipt.contributorDigest)return false;
  // Covered certificate files are verified below. Guard any supplemental
  // import dependencies too, including a same-ID block/cancellation.
  const eligible=await db.query(`SELECT f.id FROM finance.ingestion_file f JOIN finance.ingestion_batch b
      ON (b.user_id,b.id)=(f.user_id,f.batch_id)
    WHERE f.user_id=$1 AND f.id=ANY($2::uuid[]) AND b.generation=$3 AND NOT f.blocked AND f.cancelled_at IS NULL
      AND b.status IN ('completed','partial') FOR SHARE OF f,b`,[basis.ownerId,statementFiles,basis.generation]);
  if(eligible.rowCount!==statementFiles.length)return false;
  budget.tick();
  const live=await verifiesRecognitionLedgerWindows(db,basis,[range],manifests,trust,dataset);
  budget.tick();
  return live;
}

/** Presentation of the independently verified native t2 only. The caller
 * must require the hidden-window shape and authenticate/currently recheck it. */
export function recognitionExpenseLoanAnswer(staged:Stage,version:RecognitionExpenseCalculationWindowVersion=recognitionExpenseLoanWindowVersion):Answer|null{
  const owner=policyFor(version).mode;
  const fact=staged.execution?.outputs[0]?.outputs[0]?.fact;
  if(fact?.quality!=='exact'||fact.provenance.owner!==owner||!object(fact.value)||fact.value.kind!==owner)return null;
  const calculation=fact.value as unknown as CalculatorResult;
  return {registryVersion,mode:'deterministic',calculation,text:owner==='loan'?calculatorText(calculation):'От подтверждённого итога расходов за указанный период. '+calculatorText(calculation)};
}
