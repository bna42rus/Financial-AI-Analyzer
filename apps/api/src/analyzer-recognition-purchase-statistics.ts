import {validPurchaseExtrema} from './analyzer-recognition-purchase-extrema.ts';
import { isDeepStrictEqual } from 'node:util';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {roundSignedRatio} from '../../../packages/analyzer/src/calculator-math-core.ts';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import { recognitionExecutionDescriptors, recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionLedgerComparisonPeriod,readRecognitionStandaloneStatisticPeriod} from './analyzer-recognition-ledger-binding.ts';
import type { VerifiedRecognitionNode, SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,type JsonObject,type JsonValue,type RecognitionSemantic} from './analyzer-recognition-wire.ts';

type Stat='sum'|'mean'|'median'|'min'|'max';
export const explicitPurchaseContributionBasis='included_gross_expense_contribution' as const;
type PurchaseAmountBasis=typeof explicitPurchaseContributionBasis;
type Period=Readonly<{start:string;end:string}>;
type Span=Readonly<{start:number;end:number}>;
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
export type PurchaseStatProof=Readonly<{status:'proven';mode:'purchase_statistics';frame:RecognitionExtractionSource['frame'];
 expectedTask:JsonObject;semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[];
 statistic:Stat;period:Period;amountBasis?:PurchaseAmountBasis}>;
export const purchaseStatsLocator='ledger.purchase_statistics/1';
export const medianExecutionKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'median'});
export const isPurchaseExtreme=(stat:unknown):stat is 'min'|'max'=>stat==='min'||stat==='max';
const extraStats=new Set(['min','max','median'].map(operation=>recognitionExecutionKey({action:'compute',subject:'report',operation})));
export const isExtraStatExecution=(key:string)=>extraStats.has(key);
const nodeId='purchase-statistic';
const issued=new WeakMap<PurchaseStatProof,RecognitionExtractionSource>();
const signatures=new Set(recognitionExecutionDescriptors().filter(d=>d.owner==='ledger'&&d.adapter==='ledger').map(d=>recognitionExecutionKey(d.signature)));
const rows=(period:Period)=>({rows:{and:[{field:'period',op:'eq',value:period},{field:'kind',op:'eq',value:'purchase'}]}});
export const isPurchaseStatCount=(s:Stat,basis?:PurchaseAmountBasis)=>s==='sum'&&basis===undefined;
export const purchaseStatsMetric=(s:Stat,basis?:PurchaseAmountBasis)=>isPurchaseStatCount(s,basis)?'operation_count':'gross_expenses';
const norm=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е');
const ws=/[ \t\u00a0\u202f]/u;
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;
// Word-level nominal grammar only. The complementary original span must prove
// one complete ledger calendar. No stem/prefix lookup and no inferred owners.
const statisticWords:Record<string,Stat>={средняя:'mean',среднюю:'mean',средний:'mean',медианная:'median',медианную:'median',медианный:'median',
 количество:'sum',число:'sum',сколько:'sum'};
const action=new Set(['покажи','покажите','выведи','выведите','посчитай','посчитайте','рассчитай','рассчитайте','подсчитай','вычисли']);
const asks=new Set(['какая','какова','какой','каков','какое','каково']);
type Core={stat:Stat;measure:Span;purchase:Span;core:Span;includedContribution?:Span};
function parseCore(text:string, budget:RecognitionWorkBudget):Core[] {
 const words=Array.from(text.matchAll(/[\p{L}\p{M}]+/gu),m=>({start:m.index,end:m.index+m[0].length,w:norm(m[0])}));
 const list:Core[]=[];
 const adjacent=(a:Span,b:Span)=>a.end<b.start&&/^[ \t\u00a0\u202f]+$/u.test(text.slice(a.end,b.start));
 for(const [i,t] of words.entries()){
  budget.tick();
  // The head is a singular purchase, never a category, a price of one item,
  // or 'minimum amount' with no request for the purchase itself. Agreeing
  // analytic and synthetic superlatives share the same operation-level read.
  const owner=words[i-1],prevStart=owner&&action.has(owner.w)&&adjacent(owner,t)?owner.start:t.start;
  const consumeExtreme=(stat:'min'|'max',measure:Span,purchase:typeof t|undefined,nom:boolean)=>{
   if(purchase?.w!==(nom?'покупка':'покупку')||!adjacent(measure,purchase))return;
   list.push({stat,purchase,measure,core:{start:prevStart,end:purchase.end}});
  };
  if(t.w==='самая'||t.w==='самую'){
    const modifier=words[i+1],nom=t.w==='самая';
    const high=nom?['большая','крупная']:['большую','крупную'],low=nom?['маленькая','мелкая']:['маленькую','мелкую'];
    const stat=modifier&&high.includes(modifier.w)?'max':modifier&&low.includes(modifier.w)?'min':null;
    if(stat&&modifier&&adjacent(t,modifier))consumeExtreme(stat,{start:t.start,end:modifier.end},words[i+2],nom);
  } else if(['наибольшая','наибольшую','крупнейшая','крупнейшую','наименьшая','наименьшую'].includes(t.w)){
    consumeExtreme(t.w.startsWith('наименьш')?'min':'max',t,words[i+1],t.w.endsWith('ая'));
  }
  const stat=Object.hasOwn(statisticWords,t.w)?statisticWords[t.w]:undefined;if(!stat)continue;
  const before=words[i-1],prev=before&&adjacent(before,t)&&(action.has(before.w)||asks.has(before.w))?before:t;
  const p=words[i+1];if(!p||!adjacent(t,p))continue;
  let purchase=p,last=p;
  if(stat==='sum'){
   if(p.w!=='покупок')continue;
   const aux=words[i+2];if(aux&&aux.w==='было'&&adjacent(p,aux))last=aux;
  }else if(p.w==='чек'&&(t.w==='средний'||t.w==='медианный')){ /* one receipt, not a calendar day */ }
  else {
   const n=words[i+2];if(!['сумма','сумму','стоимость'].includes(p.w)||!n||!adjacent(p,n)||!['покупки','покупок'].includes(n.w))continue;
   purchase=n;last=n;
  }
  list.push({stat,purchase,measure:t,core:{start:prev.start,end:last.end}});
 }
 return list;
}
/** A specific money measure, not the physical amount of one debit. The
 * aggregation, purchase population and gross-included contribution role each
 * have independent source spans. This grammar is shared across the two
 * periods; a second measure, filter or group is not silently discarded. */
function explicitContributionCores(text:string,budget:RecognitionWorkBudget):Core[]{
 const found:Core[]=[];
 const nominal=/(?<![\p{L}\p{M}\p{N}_])(?<measure>суммарный|общий|средний|медианный)[ \t\u00a0\u202f]+вклад[ \t\u00a0\u202f]+(?<purchase>покупки|покупок)[ \t\u00a0\u202f]+(?<included>в[ \t\u00a0\u202f]+расходы[ \t\u00a0\u202f]+до[ \t\u00a0\u202f]+возвратов)(?![\p{L}\p{M}\p{N}_])/dgiu;
 for(const hit of text.matchAll(nominal)){
  budget.tick();
  const g=hit.indices!.groups!,form=norm(hit.groups!.measure!),population=norm(hit.groups!.purchase!);
  const stat=form==='средний'?'mean':form==='медианный'?'median':'sum';
  // A mean/median needs the per-operation denominator, not a row grouping.
  if((stat==='sum'?'покупок':'покупки')!==population)continue;
  const span=([start,end]:[number,number])=>({start,end});
  found.push({stat,measure:span(g.measure!),purchase:span(g.purchase!),core:span(hit.indices![0]!),
   includedContribution:span(g.included!)});
 }
 return found;
}
const coreAmountBasis=(core:Core)=>core.includedContribution?explicitPurchaseContributionBasis:undefined;
const joint=new WeakMap<PurchaseStatProof,readonly [PurchaseStatProof,PurchaseStatProof]>();
export const jointPurchaseCountId='joint-purchase-period-count';
export const jointPurchaseMeanId='joint-purchase-period-mean';
export const isJointPurchaseStat=(proof:PurchaseStatProof)=>joint.has(proof);
export const purchaseWindowBaseId='joint-purchase-period-comparison-base';
export const purchaseWindowCurrentId='joint-purchase-period-comparison-current';
export const isJointPurchaseCountMean=(proof:PurchaseStatProof)=>joint.get(proof)?.[0].node.id===jointPurchaseCountId;
export const isPurchaseWindowComparisonStat=(proof:PurchaseStatProof)=>joint.get(proof)?.[0].node.id===purchaseWindowBaseId;

const jointRoot=(row:VerifiedRecognitionNode)=>({ref:row.id,output:recognitionResultKey});
function statTask(id:string,stat:Stat,period:Period,amountBasis?:PurchaseAmountBasis){
 const signature={action:'compute',subject:'report',operation:stat} as const;
 return signatures.has(recognitionExecutionKey(signature))?{id,...signature,parameters:{'analysis.metric':purchaseStatsMetric(stat,amountBasis),
  ...(isPurchaseExtreme(stat)?{'analysis.grouping':'operation'}:{})},conditions:rows(period)}:null;
}
function statObligations(id:string,core:Core,period:Period,span:Span){
 const {stat}=core;
 const mk=(role:string,at:Span,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation=>(
  {id:id===nodeId?role:id+':'+role,start:at.start,end:at.end,atom:{branch:id,owner:'ledger',role,kind,path,normalized:v,unit:null,polarity:'positive',scope:'known_workspace_accounts'}});
 return [mk('intent',core.measure,'intent',['action'],'compute'),mk('subject',core.purchase,'subject',['subject'],'report'),
  mk('statistic',core.measure,'operation',['operation'],stat),mk('metric',core.includedContribution??core.purchase,'parameter',['parameters','analysis.metric'],purchaseStatsMetric(stat,coreAmountBasis(core))),
  ...(isPurchaseExtreme(stat)?[mk('group',core.purchase,'parameter',['parameters','analysis.grouping'],'operation')]:[]),
  mk('kind',core.purchase,'condition',['conditions','rows','and',1,'value'],'purchase'),mk('period',span,'condition',['conditions','rows','and',0,'value'],period)];
}
function statLeaf(source:RecognitionExtractionSource,semantic:RecognitionSemantic,i:number,core:Core,period:Period,span:Span):PurchaseStatProof{
 const expectedTask=semantic.tasks[i]!,id=String(expectedTask.id);
 return {status:'proven',mode:'purchase_statistics',frame:source.frame,node:{id,action:'compute',subject:'report',operation:core.stat,
    parameters:expectedTask.parameters as JsonObject,conditions:expectedTask.conditions as JsonObject,
    visible:true,proof:'true',requestedOutputs:[recognitionResultKey]},semantic,expectedTask,obligations:statObligations(id,core,period,span),statistic:core.stat,period,
    ...(core.includedContribution?{amountBasis:explicitPurchaseContributionBasis}:{})};
}
function provesStatLeaves(source:RecognitionExtractionSource,leaves:readonly PurchaseStatProof[],budget:RecognitionWorkBudget){
 const obligations=leaves.flatMap(l=>l.obligations);
 const claims=leaves.flatMap(leaf=>leaf.obligations.map(o=>({occurrence:o.id,
  atom:{...o.atom,normalized:o.atom.path.reduce<JsonValue>((v,k)=>(v as JsonObject)[String(k)]!,leaf.expectedTask)},sourceObligations:[o.id]})));
 return compareRecognitionCoverage({original:source.evidence.text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,
    model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof==='true';
}
function purchaseSourceCurrent(source:RecognitionExtractionSource,basis:JsonObject){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))return false;
 const {text,lexical,syntax,incomplete}=source.evidence;
 return text.length<=1024&&!syntax.length&&!incomplete.length&&!lexical.some(x=>x.quoted||x.kind==='entity')&&!/[\p{Cf}\r\n\v\f]/u.test(text);
}

export function isIssuedPurchaseStat(p:PurchaseStatProof,source:RecognitionExtractionSource){
 return issued.get(p)===source&&isIssuedRecognitionExtractionSource(source)&&p.frame===source.frame;
}
export function bindRecognitionPurchaseStatistics(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):PurchaseStatProof|null{
 if(!purchaseSourceCurrent(source,basis))return null;
 const {text}=source.evidence;
 try{
  budget.tick(text.length);
  const crop=(a:number,b:number):Span=>{while(a<b&&ws.test(text[a]!))a++;while(a<b&&ws.test(text[b-1]!))b--;return {start:a,end:b};};
  const bounds=crop(0,text.length),max=bounds.end-Number(/[.?!]/u.test(text[bounds.end-1]??''));const variants=new Map<string,PurchaseStatProof>();
  for(const core of parseCore(text,budget)){
   const residual=[crop(bounds.start,core.core.start),crop(core.core.end,max)].filter(s=>s.end>s.start);
   if(residual.length!==1)continue;
   const span=residual[0]!,time=readRecognitionStandaloneStatisticPeriod(source,basis,{id:nodeId,...span},budget);
   if(time.status!=='proved_period'||time.span.start!==span.start||time.span.end!==span.end)continue;
   const {stat}=core;
   if(isPurchaseExtreme(stat)&&(basis.checkpointHead!=null||basis.checkpointMac!=null))continue;
   const task=statTask(nodeId,stat,time.period);if(!task)continue;
   const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]}));
   if(!isDeepStrictEqual(task,semantic.tasks[0]))continue;
   const proof=freezeRecognitionValue(statLeaf(source,semantic,0,core,time.period,span));
   if(provesStatLeaves(source,[proof],budget))variants.set(recognitionDigest(task),proof);
  }
  if(variants.size!==1)return null;
  const p=variants.values().next().value!;issued.set(p,source);return p;
 }catch(e){if(e instanceof RecognitionWorkLimit)return null;throw e;}
}
/** Existing native operation statistics over two physical, independently
 * proved closed periods. An explicit baseline has priority over chronology;
 * otherwise a symmetric conjunction compares later against earlier. Both
 * registered leaves keep their own denominator and no operand is a Ref. */
function bindRecognitionPurchaseWindowComparison(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const {text,lexical}=source.evidence;
 const crop=(a:number,b:number):Span=>{while(a<b&&ws.test(text[a]!))a++;while(a<b&&ws.test(text[b-1]!))b--;return {start:a,end:b};};
 const whole=crop(0,text.length),max=whole.end-Number(/[.?!]/u.test(text[whole.end-1]??''));
 const comparison=/^(сравни(?:те|ть)?|сопостав(?:ь(?:те)?|ить))(?=[ \t\u00a0\u202f])/iu.exec(text.slice(whole.start,max));
 if(!comparison)return null;
 const operator={start:whole.start,end:whole.start+comparison[0].length},from=crop(operator.end,max).start;
 if(!lexical.some(x=>x.kind==='operation'&&x.key==='compare'&&x.start===operator.start&&x.end===operator.end))return null;
 const cores=[...parseCore(text,budget).filter(c=>c.stat==='mean'||c.stat==='median'),...explicitContributionCores(text,budget)]
  .filter(c=>c.core.start===from);
 if(cores.length!==1)return null;
 const core=cores[0]!,tail=text.slice(core.core.end,max),matches=[...tail.matchAll(/[ \t\u00a0\u202f]+(?<sep>и|относительно)[ \t\u00a0\u202f]+/giu)];
 if(!matches.length||matches.length>8)return null;
 const variants=new Map<string,readonly [PurchaseStatProof,PurchaseStatProof]>();
 for(const match of matches){
  budget.tick();
  const start=core.core.end+match.index,end=start+match[0].length;
  const left=crop(core.core.end,start),right=crop(end,max);
  if(left.end<=left.start||right.end<=right.start||left.start===core.core.end)continue;
  const p=readRecognitionLedgerComparisonPeriod(source,basis,{id:purchaseWindowBaseId,...left},budget);
  const q=readRecognitionLedgerComparisonPeriod(source,basis,{id:purchaseWindowCurrentId,...right},budget);
  if(p.status!=='proved_period'||q.status!=='proved_period'||!isDeepStrictEqual(p.span,left)||!isDeepStrictEqual(q.span,right)||
     !(p.period.end<=q.period.start||q.period.end<=p.period.start))continue;
  const [base,current]=norm(match.groups!.sep!)==='и'&&p.period.start<q.period.start?[p,q]:[q,p];
  const amountBasis=coreAmountBasis(core);
  const tasks=[statTask(purchaseWindowBaseId,core.stat,base.period,amountBasis),statTask(purchaseWindowCurrentId,core.stat,current.period,amountBasis)];
  if(!tasks[0]||!tasks[1])continue;
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks}));
  if(!isDeepStrictEqual(tasks,semantic.tasks))continue;
  const edge={start,end};
  const leaf=(i:number,period:typeof base)=>{
   const leaf=statLeaf(source,semantic,i,core,period.period,period.span);
   const role=(id:string,span:Span):Obligation=>({id:leaf.node.id+':'+id,atom:{branch:leaf.node.id,owner:'ledger',role:id,
    kind:'intent',path:['action'],normalized:'compute',unit:null,polarity:'positive',scope:'known_workspace_accounts'},...span});
   return {...leaf,obligations:[...leaf.obligations,role('comparison_operator',operator),role('comparison_operand_connector',edge)]};
  };
  const pair=freezeRecognitionValue([leaf(0,base),leaf(1,current)] as const);
  if(provesStatLeaves(source,pair,budget))variants.set(recognitionDigest(tasks),pair);
 }
 return variants.size===1?variants.values().next().value!:null;
}

/** One proved purchase subject shared by count and mean, not a financial
 * reference. Only this complete affirmative pair gets two registered reads. */
export function bindRecognitionJointPurchasePeriod(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!purchaseSourceCurrent(source,basis)||basis.checkpointHead!=null||basis.checkpointMac!=null)return null;
 const {text,lexical}=source.evidence;
 try{
  budget.tick(text.length+lexical.length);
  const compare=bindRecognitionPurchaseWindowComparison(source,basis,budget);
  if(compare){compare.forEach(p=>{joint.set(p,compare);issued.set(p,source);});return compare;}
  if(!lexical.some(x=>x.kind==='marker'&&x.key==='and'))return null;
  const leftStarts=text.search(/[^ \t\u00a0\u202f]/u);
  const variants=new Map<string,readonly [PurchaseStatProof,PurchaseStatProof]>();
  const cores=parseCore(text,budget);
  for(const count of cores){
   budget.tick();
   if(count.stat!=='sum'||count.core.start!==leftStarts)continue;
   const pairTail=/^[ \t\u00a0\u202f]+(?:(?:(?:я[ \t\u00a0\u202f]+)?(?:сделал|сделала|совершил|совершила))[ \t\u00a0\u202f]+)?и[ \t\u00a0\u202f]+/iu.exec(text.slice(count.core.end));
   if(!pairTail)continue;
   const rightStart=count.core.end+pairTail[0].length;
   const candidates=cores.filter(c=>c.stat==='mean'&&c.core.start===rightStart);
   const bare=/^(?:(?:какова|какая)[ \t\u00a0\u202f]+)?(средняя)[ \t\u00a0\u202f]+сумма(?=[ \t\u00a0\u202f])/iu.exec(text.slice(rightStart));
   if(bare){
    const at=rightStart+bare[0].toLocaleLowerCase('ru').lastIndexOf('средняя');
    candidates.push({stat:'mean',purchase:count.purchase,measure:{start:at,end:at+'средняя'.length},core:{start:rightStart,end:rightStart+bare[0].length}});
   }
   for(const mean of candidates){
    let start=mean.core.end;
    while(start<text.length&&ws.test(text[start]!))start++;
    if(start===mean.core.end||start>=text.length)continue;
    const time=readRecognitionLedgerComparisonPeriod(source,basis,{id:jointPurchaseCountId,start,end:text.length},budget);
    if(time.status!=='proved_period'||time.span.start!==start)continue;
    const tasks=[statTask(jointPurchaseCountId,'sum',time.period),statTask(jointPurchaseMeanId,'mean',time.period)];
    if(tasks.some(x=>!x))continue;
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks}));
    if(!isDeepStrictEqual(tasks,semantic.tasks))continue;
    const leaves=freezeRecognitionValue([statLeaf(source,semantic,0,count,time.period,time.span),statLeaf(source,semantic,1,mean,time.period,time.span)] as const);
    if(provesStatLeaves(source,leaves,budget))variants.set(recognitionDigest(tasks),leaves);
   }
  }
  if(variants.size!==1)return null;
  const pair=variants.values().next().value!;pair.forEach(p=>{joint.set(p,pair);issued.set(p,source);});
  return pair;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

export function purchaseStatisticsQuery(proof:PurchaseStatProof,source:RecognitionExtractionSource,plan:SealedRecognitionPlan,stepId:string,input:JsonObject,
 window:(start:string,end:string)=>{range:{from:string;through:string};period:Period}|null){
 const pair=joint.get(proof),nodes=pair?pair.map(p=>p.node):[proof.node];
 if(!isIssuedPurchaseStat(proof,source)||source.frame.requestId!==plan.requestId||source.frame.basisDigest!==plan.basisDigest||
   source.frame.sourceDigest!==plan.sourceDigest||proof.node.id!==stepId||!isDeepStrictEqual(plan.nodes,nodes)||
   plan.bindings.length||!isDeepStrictEqual(plan.visibleRoots,nodes.map(n=>n.id))||
   pair&&(plan.blocked.length||plan.pruned.length||!isDeepStrictEqual(plan.plan.outputs,nodes.map(jointRoot)))||
   !isDeepStrictEqual(input,{...proof.node.parameters,...proof.node.conditions}))return null;
 const w=window(proof.period.start,proof.period.end);if(!w)return null;
 const s=proof.statistic;
 return {...w,query:readCapability.parse({name:'query_finances',metric:purchaseStatsMetric(s,proof.amountBasis),grouping:isPurchaseExtreme(s)?'operation':'none',comparison:'none',filter:{...w.range,kind:'purchase'},
   ...(s==='sum'?{}:{options:{statistic:s,...(isPurchaseExtreme(s)?{topN:1}:{})}})})};
}
export function purchaseStatisticsAnswerData(answer:Answer,query:ReturnType<typeof readCapability.parse>,stat:Stat,amountBasis?:PurchaseAmountBasis){
 const a=answer.analysis,value=answer.result?.totals[query.metric],count=isPurchaseStatCount(stat,amountBasis);
 if(!a||query.metric!==purchaseStatsMetric(stat,amountBasis)||!isDeepStrictEqual(query,answer.query)||!isDeepStrictEqual(query.filter,answer.result?.filter)||
    answer.result?.comparisonFilter!==null||Object.keys(answer.result.totals).length!==1||a.statistic!==stat||
    a.unit!==(count?'count':'money')||typeof value!=='string'||!/^(?:0|[1-9][0-9]*)$/u.test(value)||a.sum!==value||
    !Number.isSafeInteger(a.count)||a.count<0||a.count>1000||!['sum','mean','median','min','max'].includes(stat)||a.value!==a[stat==='min'?'minimum':stat==='max'?'maximum':stat]||
    (count?a.sum!==String(a.count):stat==='sum'?a.value!==a.sum||(a.sum==='0')!==(a.count===0):
     a.value===null?a.count!==0:a.count===0||!/^(?:0|[1-9][0-9]*)$/u.test(a.value)))return null;
 // Only disclose the requested statistic, total/denominator and provenance. Do
 // not call a count an amount or expose unasked extreme individual purchases.
 return {query,analysis:{version:a.version,statistic:stat,unit:a.unit,sum:a.sum,value:a.value,count:a.count,
   mean:stat==='mean'?a.mean:null,median:stat==='median'?a.median:null,minimum:stat==='min'?a.minimum:null,maximum:stat==='max'?a.maximum:null,notes:[] as string[]}};
}

type Execution=Awaited<ReturnType<typeof import('./analyzer-recognition-execute.ts').executeRecognitionPlan>>;
type ActualOutput=Execution['outputs'][number]['outputs'][number];
const object=(x:JsonValue|undefined):x is JsonObject=>!!x&&typeof x==='object'&&!Array.isArray(x);
const unsigned=(x:JsonValue|undefined):x is string=>typeof x==='string'&&x.length<=64&&/^(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(x);
/** Decodes only an existing authenticated, non-referenceable display fact, never a request.
 * Counts are whole operations; the mean/median is gross expense before linked refunds.
 * A median cannot be reconstructed from total and count: it was witnessed during selection. */
export function recognitionPurchaseStatisticMetadata(out:ActualOutput):(Required<Pick<Answer,'query'|'analysis'>>&Pick<Answer,'purchaseExtrema'>)|null{
 const f=out.fact;
 if(f.quality==='unavailable')return null;const p=f.provenance;
 if(out.key!==recognitionResultKey||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||
  p.locator!==purchaseStatsLocator||p.owner!=='ledger'||p.scope!=='known_workspace_accounts'||p.source!=='workspace_ledger'||
  p.flow!=='purchase_statistic'||!object(p.period)||Object.keys(p.period).length!==2||!object(p.coverage)||
  (p.coverage.status==='reconciled')!==(f.quality==='exact')||!object(f.value)||Object.keys(f.value).length!==(isPurchaseExtreme(p.statistic)?3:2)||
  !object(f.value.analysis)||!object(f.value.query))return null;
 const stat=p.statistic;
 if(stat!=='sum'&&stat!=='mean'&&stat!=='median'&&!isPurchaseExtreme(stat))return null;
 const amountBasis=p.amountBasis===explicitPurchaseContributionBasis?explicitPurchaseContributionBasis:undefined;
 if(Object.hasOwn(p,'amountBasis')&&(!amountBasis||isPurchaseExtreme(stat)||
    (p.stepId!==purchaseWindowBaseId&&p.stepId!==purchaseWindowCurrentId)))return null;
 const countUnit=isPurchaseStatCount(stat,amountBasis);
 if(p.metric!==purchaseStatsMetric(stat,amountBasis)||p.unit!==(countUnit?'count':'RUB')||
  ![p.contributorDigest,p.dependencyDigest,p.fileDigest].every(h=>typeof h==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(h)))return null;
 const {start,end}=p.period, a=f.value.analysis,{version,statistic,unit,sum,value,count,mean,median,minimum,maximum,notes}=a;
 if(typeof start!=='string'||typeof end!=='string'||start>=end||Object.keys(a).length!==11||version!=='cashneuro-analysis/1'||
  statistic!==stat||unit!==(countUnit?'count':'money')||!unsigned(sum)||!unsigned(value)||typeof count!=='number'||
  !Number.isSafeInteger(count)||count<0||count>1000||minimum!==(stat==='min'?value:null)||maximum!==(stat==='max'?value:null)||
  mean!==(stat==='mean'?value:null)||median!==(stat==='median'?value:null)||!isDeepStrictEqual(notes,f.quality==='partial'?['Полнота выписок не подтверждена.']:[])||
  f.quality==='partial'&&sum==='0'||(countUnit?sum!==String(count)||value!==sum:
   stat==='sum'?value!==sum||(sum==='0')!==(count===0):!count||BigInt(value)>BigInt(sum)))return null;
 try{
  dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});
  if(stat==='mean'&&String(roundSignedRatio(BigInt(sum),BigInt(count)))!==value)return null;
  const extreme=isPurchaseExtreme(stat);
  const through=new Date(Date.parse(end)-86400000).toISOString().slice(0,10),display=f.value.purchaseExtrema;
  if(extreme&&(f.quality!=='exact'||typeof p.windowDigest!=='string'||!/^[a-f0-9]{64}$/u.test(p.windowDigest)||
    p.displayDigest!==recognitionDigest(display??null)||!validPurchaseExtrema(display,stat,start,through,value,count)))return null;
  const query=readCapability.parse({name:'query_finances',metric:purchaseStatsMetric(stat,amountBasis),grouping:extreme?'operation':'none',comparison:'none',
   filter:{from:start,through:new Date(Date.parse(end)-86400000).toISOString().slice(0,10),kind:'purchase'},...(stat==='sum'?{}:{options:{statistic:stat,...(extreme?{topN:1}:{})}})});
  if(p.queryDigest!==recognitionDigest(query)||!isDeepStrictEqual(f.value.query,query))return null;
  return {query,...(extreme&&validPurchaseExtrema(display,stat,start,through,value,count)?{purchaseExtrema:display}:{}),analysis:{version,statistic:stat,unit:countUnit?'count':'money',sum,count,value,
   mean:stat==='mean'?value:null,median:stat==='median'?value:null,minimum:stat==='min'?value:null,maximum:stat==='max'?value:null,notes:f.quality==='partial'?['Полнота выписок не подтверждена.']:[]}};
 }catch{return null;}
}
