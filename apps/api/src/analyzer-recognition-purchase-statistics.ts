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
import {readRecognitionStandaloneStatisticPeriod} from './analyzer-recognition-ledger-binding.ts';
import type { VerifiedRecognitionNode, SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,type JsonObject,type JsonValue,type RecognitionSemantic} from './analyzer-recognition-wire.ts';

type Stat='sum'|'mean'|'median'|'min'|'max';
type Period=Readonly<{start:string;end:string}>;
type Span=Readonly<{start:number;end:number}>;
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
export type PurchaseStatProof=Readonly<{status:'proven';mode:'purchase_statistics';frame:RecognitionExtractionSource['frame'];
 expectedTask:JsonObject;semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[];
 statistic:Stat;period:Period}>;
export const purchaseStatsLocator='ledger.purchase_statistics/1';
export const medianExecutionKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'median'});
export const isPurchaseExtreme=(stat:unknown):stat is 'min'|'max'=>stat==='min'||stat==='max';
const extraStats=new Set(['min','max','median'].map(operation=>recognitionExecutionKey({action:'compute',subject:'report',operation})));
export const isExtraStatExecution=(key:string)=>extraStats.has(key);
const nodeId='purchase-statistic';
const issued=new WeakMap<PurchaseStatProof,RecognitionExtractionSource>();
const signatures=new Set(recognitionExecutionDescriptors().filter(d=>d.owner==='ledger'&&d.adapter==='ledger').map(d=>recognitionExecutionKey(d.signature)));
const rows=(period:Period)=>({rows:{and:[{field:'period',op:'eq',value:period},{field:'kind',op:'eq',value:'purchase'}]}});
export const purchaseStatsMetric=(s:Stat)=>s==='sum'?'operation_count':'gross_expenses';
const norm=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е');
const ws=/[ \t\u00a0\u202f]/u;
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;
// Word-level nominal grammar only. The complementary original span must prove
// one complete ledger calendar. No stem/prefix lookup and no inferred owners.
const statisticWords:Record<string,Stat>={средняя:'mean',среднюю:'mean',средний:'mean',медианная:'median',медианную:'median',медианный:'median',
 количество:'sum',число:'sum',сколько:'sum'};
const action=new Set(['покажи','покажите','выведи','выведите','посчитай','посчитайте','рассчитай','рассчитайте','подсчитай','вычисли']);
const asks=new Set(['какая','какова','какой','каков','какое','каково']);
type Core={stat:Stat;measure:Span;purchase:Span;core:Span};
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
export function isIssuedPurchaseStat(p:PurchaseStatProof,source:RecognitionExtractionSource){
 return issued.get(p)===source&&isIssuedRecognitionExtractionSource(source)&&p.frame===source.frame;
}
export function bindRecognitionPurchaseStatistics(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):PurchaseStatProof|null{
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>1024||syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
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
   const metric=purchaseStatsMetric(stat),signature={action:'compute',subject:'report',operation:stat} as const;
   if(!signatures.has(recognitionExecutionKey(signature)))continue;
   const task={id:nodeId,...signature,parameters:{'analysis.metric':metric,...(isPurchaseExtreme(stat)?{'analysis.grouping':'operation'}:{})},conditions:rows(time.period)};
   const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]})),expectedTask=semantic.tasks[0]!;
   if(!isDeepStrictEqual(task,expectedTask))continue;
   const mk=(id:string,at:Span,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation=>(
    {id,start:at.start,end:at.end,atom:{branch:nodeId,owner:'ledger',role:id,kind,path,normalized:v,unit:null,polarity:'positive',scope:'known_workspace_accounts'}});
   const obligations=[mk('intent',core.measure,'intent',['action'],'compute'),mk('subject',core.purchase,'subject',['subject'],'report'),
    mk('statistic',core.measure,'operation',['operation'],stat),mk('metric',core.purchase,'parameter',['parameters','analysis.metric'],metric),
    ...(isPurchaseExtreme(stat)?[mk('group',core.purchase,'parameter',['parameters','analysis.grouping'],'operation')]:[]),
    mk('kind',core.purchase,'condition',['conditions','rows','and',1,'value'],'purchase'),mk('period',span,'condition',['conditions','rows','and',0,'value'],time.period)];
   const at=(path:Obligation['atom']['path']):JsonValue=>path.reduce<JsonValue>((v,k)=>(v as JsonObject)[String(k)]!,expectedTask);
   if(compareRecognitionCoverage({original:text,obligations,claims:obligations.map(o=>({occurrence:o.id,
      atom:{...o.atom,normalized:at(o.atom.path)},sourceObligations:[o.id]})),origins:[],issues:[],hard,grammarComplete:true,
      model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')continue;
   const proof=freezeRecognitionValue({status:'proven' as const,mode:'purchase_statistics' as const,frame:source.frame,node:{...task,
    visible:true,proof:'true' as const,requestedOutputs:[recognitionResultKey]},semantic,expectedTask,obligations,statistic:stat,period:time.period});
   variants.set(recognitionDigest(task),proof);
  }
  if(variants.size!==1)return null;
  const p=variants.values().next().value!;issued.set(p,source);return p;
 }catch(e){if(e instanceof RecognitionWorkLimit)return null;throw e;}
}
export function purchaseStatisticsQuery(proof:PurchaseStatProof,source:RecognitionExtractionSource,plan:SealedRecognitionPlan,stepId:string,input:JsonObject,
 window:(start:string,end:string)=>{range:{from:string;through:string};period:Period}|null){
 if(!isIssuedPurchaseStat(proof,source)||source.frame.requestId!==plan.requestId||source.frame.basisDigest!==plan.basisDigest||
   source.frame.sourceDigest!==plan.sourceDigest||proof.node.id!==stepId||!isDeepStrictEqual(plan.nodes,[proof.node])||
   plan.bindings.length||!isDeepStrictEqual(plan.visibleRoots,[stepId])||!isDeepStrictEqual(input,{...proof.node.parameters,...proof.node.conditions}))return null;
 const w=window(proof.period.start,proof.period.end);if(!w)return null;
 const s=proof.statistic;
 return {...w,query:readCapability.parse({name:'query_finances',metric:purchaseStatsMetric(s),grouping:isPurchaseExtreme(s)?'operation':'none',comparison:'none',filter:{...w.range,kind:'purchase'},
   ...(s==='sum'?{}:{options:{statistic:s,...(isPurchaseExtreme(s)?{topN:1}:{})}})})};
}
export function purchaseStatisticsAnswerData(answer:Answer,query:ReturnType<typeof readCapability.parse>,stat:Stat){
 const a=answer.analysis,value=answer.result?.totals[query.metric];
 if(!a||query.metric!==purchaseStatsMetric(stat)||!isDeepStrictEqual(query,answer.query)||!isDeepStrictEqual(query.filter,answer.result?.filter)||
    answer.result?.comparisonFilter!==null||Object.keys(answer.result.totals).length!==1||a.statistic!==stat||
    a.unit!==(stat==='sum'?'count':'money')||typeof value!=='string'||!/^(?:0|[1-9][0-9]*)$/u.test(value)||a.sum!==value||
    !Number.isSafeInteger(a.count)||a.count<0||a.count>1000||!['sum','mean','median','min','max'].includes(stat)||a.value!==a[stat==='min'?'minimum':stat==='max'?'maximum':stat]||
    (stat==='sum'?(a.sum!==String(a.count)):a.value===null?a.count!==0:a.count===0||!/^(?:0|[1-9][0-9]*)$/u.test(a.value)))return null;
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
 if(stat!=='sum'&&stat!=='mean'&&stat!=='median'&&!isPurchaseExtreme(stat)||p.metric!==purchaseStatsMetric(stat)||p.unit!==(stat==='sum'?'count':'RUB')||
  ![p.contributorDigest,p.dependencyDigest,p.fileDigest].every(h=>typeof h==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(h)))return null;
 const {start,end}=p.period, a=f.value.analysis,{version,statistic,unit,sum,value,count,mean,median,minimum,maximum,notes}=a;
 if(typeof start!=='string'||typeof end!=='string'||start>=end||Object.keys(a).length!==11||version!=='cashneuro-analysis/1'||
  statistic!==stat||unit!==(stat==='sum'?'count':'money')||!unsigned(sum)||!unsigned(value)||typeof count!=='number'||
  !Number.isSafeInteger(count)||count<0||count>1000||minimum!==(stat==='min'?value:null)||maximum!==(stat==='max'?value:null)||
  mean!==(stat==='mean'?value:null)||median!==(stat==='median'?value:null)||!isDeepStrictEqual(notes,f.quality==='partial'?['Полнота выписок не подтверждена.']:[])||
  f.quality==='partial'&&sum==='0'||(stat==='sum'?sum!==String(count)||value!==sum:!count||BigInt(value)>BigInt(sum)))return null;
 try{
  dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});
  if(stat==='mean'&&String(roundSignedRatio(BigInt(sum),BigInt(count)))!==value)return null;
  const extreme=isPurchaseExtreme(stat);
  const through=new Date(Date.parse(end)-86400000).toISOString().slice(0,10),display=f.value.purchaseExtrema;
  if(extreme&&(f.quality!=='exact'||typeof p.windowDigest!=='string'||!/^[a-f0-9]{64}$/u.test(p.windowDigest)||
    p.displayDigest!==recognitionDigest(display??null)||!validPurchaseExtrema(display,stat,start,through,value,count)))return null;
  const query=readCapability.parse({name:'query_finances',metric:purchaseStatsMetric(stat),grouping:extreme?'operation':'none',comparison:'none',
   filter:{from:start,through:new Date(Date.parse(end)-86400000).toISOString().slice(0,10),kind:'purchase'},...(stat==='sum'?{}:{options:{statistic:stat,...(extreme?{topN:1}:{})}})});
  if(p.queryDigest!==recognitionDigest(query)||!isDeepStrictEqual(f.value.query,query))return null;
  return {query,...(extreme&&validPurchaseExtrema(display,stat,start,through,value,count)?{purchaseExtrema:display}:{}),analysis:{version,statistic:stat,unit:stat==='sum'?'count':'money',sum,count,value,
   mean:stat==='mean'?value:null,median:stat==='median'?value:null,minimum:stat==='min'?value:null,maximum:stat==='max'?value:null,notes:f.quality==='partial'?['Полнота выписок не подтверждена.']:[]}};
 }catch{return null;}
}
