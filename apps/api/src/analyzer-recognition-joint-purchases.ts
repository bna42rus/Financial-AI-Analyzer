import {isDeepStrictEqual} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {metricMatches,metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {ReportSection} from '../../../packages/analyzer/src/report.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {jointPurchaseCountId,jointPurchaseMeanId,recognitionPurchaseStatisticMetadata} from './analyzer-recognition-purchase-statistics.ts';

/** Native count includes every classified purchase; native gross mean
 * includes only those with an observed included negative expense part.
 * Do not give the user two contradictory denominators. Every counted parent
 * must genuinely take part in the same gross sum; neither quality nor a
 * matching count can substitute for exact membership. */
export function jointEligiblePurchaseUniverse(rows:readonly OperationRow[],range:{from:string;through:string},budget:RecognitionWorkBudget){
 const ids=new Set<string>();let sum=0n;
 for(const row of rows){
  budget.tick();
  if(row.classification.kind.value!=='purchase')continue;
  const day=operationDay(row.date);
  if(day<range.from||day>range.through)continue;
  if(ids.size>=1000||ids.has(row.id)||row.reviewReasons.includes('possible_duplicate'))return null;
  let amount=0n;
  const parts=new Set<string>();
  for(const p of row.parts){
   budget.tick();
   if(parts.has(p.id))return null;
   parts.add(p.id);
   if(p.included&&metricMatches('gross_expenses',p,row))amount+=metricAmount('gross_expenses',p,row);
  }
  if(amount<=0n)return null;
  ids.add(row.id);sum+=amount;
 }
 return {operationIds:[...ids].sort(),grossMinor:sum.toString()};
}

type Execution=Awaited<ReturnType<typeof import('./analyzer-recognition-execute.ts').executeRecognitionPlan>>;
type Actual=Execution['outputs'][number]['outputs'][number];
export function hasRecognitionJointPurchasePeriod(execution:Execution|null){
 return !!execution?.outputs.some(row=>row.id===jointPurchaseCountId||row.id===jointPurchaseMeanId);
}
/** Neither statistic owns another one's value or puts it in a reusable
 * public report fact. Authenticated ready branches must agree about
 * *identities*, time windows and source authority, including on replay. */
export function recognitionJointPurchasePeriodAnswer(execution:Execution|null):Answer|null{
 if(!execution||execution.outputs.length!==2||execution.nodeStates.length!==2||execution.metrics.invocations!==2||
    execution.metrics.materializations!==0||!['ok','partial','unavailable'].includes(execution.status)||
    execution.outputs[0]?.id!==jointPurchaseCountId||execution.outputs[1]?.id!==jointPurchaseMeanId)return null;
 const sections:ReportSection[]=[];
 let countFact:Actual['fact']|null=null,countMeta:ReturnType<typeof recognitionPurchaseStatisticMetadata>=null,seen=0;
 for(const [i,row] of execution.outputs.entries()){
  const kind=i===0?'sum':'mean',label=i===0?'Количество покупок':'Средняя сумма покупки';
  if(!execution.nodeStates.some(s=>isDeepStrictEqual(s,[row.id,row.status])))return null;
  const out=row.outputs.length===1&&row.outputs[0];if(!out||out.key!==recognitionResultKey)return null;
  const f=out.fact;
  if(f.quality==='unavailable'){
   if(row.status!=='unavailable'||i===0&&execution.outputs[1]?.outputs[0]?.fact.quality!=='unavailable')return null;
   if(i===1&&countMeta&&!(countMeta.analysis.value==='0'&&countFact?.quality==='exact'&&f.reason==='ledger_no_purchases_for_statistic'))return null;
   sections.push({index:i+1,label,error:{code:'UNAVAILABLE',text:countMeta?.analysis.value==='0'?
    'Средняя сумма не определена: в сверенном периоде покупок нет.':'Недостаточно данных для общей выборки покупок.'}});
   continue;
  }
  const m=recognitionPurchaseStatisticMetadata(out);
  if(!m||m.analysis.statistic!==kind||f.provenance.stepId!==row.id||row.status!==(f.quality==='exact'?'ok':'partial')||
    f.referenceEligible||m.analysis.value===null)return null;
  if(i===0){countFact=f;countMeta=m;}
  else if(!countMeta||!countFact||countFact.quality!==f.quality||
   countMeta.analysis.count!==m.analysis.count||countFact.provenance.contributorDigest!==f.provenance.contributorDigest||
   countFact.provenance.basisDigest!==f.provenance.basisDigest||countFact.provenance.planDigest!==f.provenance.planDigest||
   !isDeepStrictEqual(countFact.provenance.period,f.provenance.period)||!isDeepStrictEqual(countMeta.query.filter,m.query.filter)||
   !isDeepStrictEqual(countFact.provenance.coverage,f.provenance.coverage))return null;
  const {from,through}=m.query.filter;
  if(!from||!through)return null;
  seen++;
  sections.push({index:i+1,label,answer:{registryVersion,mode:'deterministic',...m,
   text:(kind==='sum'?m.analysis.value:factDisplay(m.analysis.value,'money'))+' за период '+from+' — '+through+' включительно. '+
    (kind==='mean'?'Расходная часть тех же покупок до возвратов. ':'')+
    (f.quality==='exact'?'Сверено по известным счетам.':m.analysis.notes.join(' '))}});
 }
 if(execution.status!==(seen===2&&countFact?.quality==='exact'?'ok':seen?'partial':'unavailable'))return null;
 return {registryVersion,mode:seen?'deterministic':'unavailable',
  text:sections.map(s=>s.label+': '+(s.answer?.text??s.error!.text)).join('\n'),report:{version:'cashneuro-report/1',sections,facts:[],narrative:[]}};
}
