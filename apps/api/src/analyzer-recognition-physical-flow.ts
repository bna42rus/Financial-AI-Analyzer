import {isDeepStrictEqual} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {literalReadFilter} from '../../../packages/analyzer/src/next/read-filters.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {dateFact,operationDay} from '../../../packages/finance-core/src/model.ts';
import {parsePersistedMinor} from '../../../packages/finance-core/src/money.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionStandaloneStatisticPeriod} from './analyzer-recognition-ledger-binding.ts';
import type {SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,type JsonObject,type JsonValue,type RecognitionSemantic} from './analyzer-recognition-wire.ts';

type Direction='credit'|'debit';
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type Range=Readonly<{from:string;through:string}>;
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
export type PhysicalFlowProof=Readonly<{status:'proven';mode:'physical_flow';frame:RecognitionExtractionSource['frame'];
 expectedTask:JsonObject;semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[];
 direction:Direction;period:Period}>;
export const physicalFlowLocator='ledger.physical_flow/1';
export const physicalFlowCoverageNote='Полнота выписок не подтверждена.';
const nodeId='physical-flow';
const issued=new WeakMap<PhysicalFlowProof,RecognitionExtractionSource>();
const signature={action:'compute',subject:'report',operation:'sum'} as const;
const ws=/[ \t\u00a0\u202f]/u;
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;
// Operative literal lexemes only, not income/expense, charges vs fees, a request to
// list rows, or informal 'перевели' with an unresolved reference or destination.
const eventOnly=new Set(['поступило','зачислено','списано','списали']);
const nounOnly=new Set(['поступлений','зачислений','списаний']);
function nativeScope(direction:Direction){
 return direction==='credit'?{amountFrom:'1',amountBasis:'signed_operation' as const}:
  {amountThrough:'-1',amountBasis:'signed_operation' as const};
}
function predicate(direction:Direction){
 return {field:'operationAmount',op:direction==='credit'?'gt':'lt',value:{basis:'signed_operation',unit:'RUB',minor:'0'}};
}
function physicalQuery(range:Range,direction:Direction){
 return readCapability.parse({name:'query_finances',metric:'turnover',grouping:'none',comparison:'none',
   filter:{...range,...nativeScope(direction)}});
}
export function isIssuedRecognitionPhysicalFlow(p:PhysicalFlowProof,source:RecognitionExtractionSource){
 return issued.get(p)===source&&isIssuedRecognitionExtractionSource(source)&&p.frame===source.frame;
}
/** Prove the entire amount intent, one side of the physical movement and a
 * single independent historical interval. No previous filter is cleared. */
export function bindRecognitionPhysicalFlow(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):PhysicalFlowProof|null{
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
   basis.checkpointHead!=null||basis.checkpointMac!=null)return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>1024||syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 try{
  budget.tick(text.length);
  const words=Array.from(text.matchAll(/[\p{L}\p{M}]+/gu),m=>({start:m.index,end:m.index+m[0].length,w:m[0].toLocaleLowerCase('ru-RU')}));
  const adjacent=(a:Span,b:Span)=>a.end<b.start&&/^[ \t\u00a0\u202f]+$/u.test(text.slice(a.end,b.start));
  const trim=(start:number,end:number)=>{while(start<end&&ws.test(text[start]!))start++;while(end>start&&ws.test(text[end-1]!))end--;return {start,end};};
  const bounds=trim(0,text.length),end=bounds.end-Number(/[.?!]/u.test(text[bounds.end-1]??'')),matches=new Map<string,PhysicalFlowProof>();
  for(const [i,name] of words.entries()){
   budget.tick();
   const event=eventOnly.has(name.w);if(!event&&!nounOnly.has(name.w))continue;
   const side=literalReadFilter('amount',text.slice(name.start,name.end));
   const direction=side?.amountFrom==='1'?'credit':side?.amountThrough==='-1'?'debit':null;
   if(!direction||!isDeepStrictEqual(side,nativeScope(direction)))continue;
   const prior=words[i-1],prev=words[i-2];if(!prior||!adjacent(prior,name))continue;
   // Verb phrase needs an explicit quantity question; noun phrase an
   // explicit total/sum, not merely 'покажи' (amount or rows).
   const first=event?(prior.w==='сколько'?prior:prior.w==='всего'&&prev?.w==='сколько'&&adjacent(prev,prior)?prev:null):
    ['сумму','сумма'].includes(prior.w)?(prev&&adjacent(prev,prior)&&['покажи','покажите','посчитай','рассчитай','какая','какова','общая'].includes(prev.w)?prev:prior):null;
   if(!first)continue;
   const segments=[trim(bounds.start,first.start),trim(name.end,end)].filter(s=>s.end>s.start);
   if(segments.length!==1)continue;
   const span=segments[0]!,calendar=readRecognitionStandaloneStatisticPeriod(source,basis,{id:nodeId,...span},budget);
   if(calendar.status!=='proved_period'||!isDeepStrictEqual(calendar.span,span))continue;
   const condition=predicate(direction),conditions={rows:{and:[{field:'period',op:'eq',value:calendar.period},condition]}};
   const task={id:nodeId,...signature,parameters:{'analysis.metric':'turnover'},conditions};
   const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]})),expectedTask=semantic.tasks[0]!;
   if(!isDeepStrictEqual(task,expectedTask))continue;
   const mk=(id:string,at:Span,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation=>
    ({id,start:at.start,end:at.end,atom:{branch:nodeId,owner:'ledger',role:id,kind,path,normalized:v,unit:null,polarity:'positive',scope:'known_workspace_accounts'}});
   const core={start:first.start,end:name.end};
   const obligations=[mk('intent',core,'intent',['action'],'compute'),mk('subject',name,'subject',['subject'],'report'),
    mk('sum',core,'operation',['operation'],'sum'),mk('physical_flow',name,'parameter',['parameters','analysis.metric'],'turnover'),
    mk('signed_side',name,'condition',['conditions','rows','and',1],condition),mk('period',span,'condition',['conditions','rows','and',0,'value'],calendar.period)];
   const at=(path:Obligation['atom']['path']):JsonValue=>path.reduce<JsonValue>((v,k)=>(v as JsonObject)[String(k)]!,expectedTask);
   if(compareRecognitionCoverage({original:text,obligations,claims:obligations.map(o=>({occurrence:o.id,
    atom:{...o.atom,normalized:at(o.atom.path)},sourceObligations:[o.id]})),origins:[],issues:[],hard,grammarComplete:true,
    model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')continue;
   matches.set(recognitionDigest(task),freezeRecognitionValue({status:'proven',mode:'physical_flow',frame:source.frame,node:{...task,
    visible:true,proof:'true',requestedOutputs:[recognitionResultKey]},semantic,expectedTask,obligations,direction,period:calendar.period}));
  }
  if(matches.size!==1)return null;
  const proof=matches.values().next().value!;issued.set(proof,source);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function recognitionPhysicalFlowQuery(proof:PhysicalFlowProof,source:RecognitionExtractionSource,plan:SealedRecognitionPlan,stepId:string,input:JsonObject,
 window:(start:string,end:string)=>{range:Range;period:Period}|null){
 if(!isIssuedRecognitionPhysicalFlow(proof,source)||source.frame.requestId!==plan.requestId||source.frame.basisDigest!==plan.basisDigest||
   source.frame.sourceDigest!==plan.sourceDigest||proof.node.id!==stepId||!isDeepStrictEqual(plan.nodes,[proof.node])||
   plan.bindings.length||plan.blocked.length||plan.pruned.length||
   !isDeepStrictEqual(plan.visibleRoots,[stepId])||!isDeepStrictEqual(plan.plan.outputs,[{ref:stepId,output:recognitionResultKey}])||
   !isDeepStrictEqual(input,{...proof.node.parameters,...proof.node.conditions}))return null;
 const civil=window(proof.period.start,proof.period.end);
 return civil&&{...civil,query:physicalQuery(civil.range,proof.direction)};
}
/** Read each canonical included ledger movement once from its signed amount;
 * terminal parts only confirm the native turnover adapter did not lose, split
 * twice or redirect money. Related rows are not extra operands. */
export function observeRecognitionPhysicalFlow(rows:readonly OperationRow[],range:Range,direction:Direction,budget:RecognitionWorkBudget){
 const ids=new Set<string>();let sum=0n;
 for(const row of rows){
  budget.tick();
  const day=operationDay(row.date);
  if(day<range.from||day>range.through)continue;
  const gross=parsePersistedMinor(row.amountMinor);
  if(direction==='credit'?gross<=0n:gross>=0n)continue;
  if(!row.parts.length)return null;
  if(row.parts.every(p=>!p.included))continue;
  if(ids.size>=1000||ids.has(row.id)||row.reviewReasons.includes('possible_duplicate'))return null;
  let terminals=0n;const partIds=new Set<string>();
  for(const p of row.parts){
   budget.tick();const piece=parsePersistedMinor(p.amountMinor);
   if(!p.included||partIds.has(p.id)||(gross<0n?piece>0n:piece<0n))return null;
   terminals+=piece;partIds.add(p.id);
  }
  if(terminals!==gross)return null;
  ids.add(row.id);sum+=gross<0n?-gross:gross;
 }
 return {sum:sum.toString(),operationIds:[...ids].sort()};
}

type ActualOutput=Awaited<ReturnType<typeof import('./analyzer-recognition-execute.ts').executeRecognitionPlan>>['outputs'][number]['outputs'][number];
const object=(x:JsonValue|undefined):x is JsonObject=>!!x&&typeof x==='object'&&!Array.isArray(x);
const unsigned=(x:JsonValue|undefined):x is string=>typeof x==='string'&&x.length<=64&&/^(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(x);
const hash=(x:JsonValue|undefined)=>typeof x==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(x);
export function recognitionPhysicalFlowMetadata(out:ActualOutput):Required<Pick<Answer,'query'|'analysis'>>|null{
 const f=out.fact;
 if(out.key!==recognitionResultKey||f.quality==='unavailable'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible)return null;
 const p=f.provenance;
 const {direction,period}=p;
 if(p.locator!==physicalFlowLocator||p.owner!=='ledger'||p.source!=='workspace_ledger'||p.scope!=='known_workspace_accounts'||
  p.flow!=='physical_flow'||p.metric!=='turnover'||p.unit!=='RUB'||p.amountBasis!=='signed_operation'||
  (direction!=='credit'&&direction!=='debit')||!object(period)||Object.keys(period).length!==2||!object(p.coverage)||
  (p.coverage.status==='reconciled')!==(f.quality==='exact')||![p.queryDigest,p.dependencyDigest,p.fileDigest,p.metricContributorsDigest].every(hash)||
  !object(f.value)||Object.keys(f.value).length!==2)return null;
 const {amountMinor,count}=f.value,{start,end}=period;
 if(!unsigned(amountMinor)||typeof count!=='number'||!Number.isSafeInteger(count)||count<0||count>1000||
    (amountMinor==='0')!==(count===0)||f.quality==='partial'&&amountMinor==='0'||
    typeof start!=='string'||typeof end!=='string'||start>=end)return null;
 try{
  dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});
  const through=new Date(Date.parse(end)-86400000).toISOString().slice(0,10);
  if(p.coverage.from!==start||p.coverage.through!==through)return null;
  const query=physicalQuery({from:start,through},direction);
  if(p.queryDigest!==recognitionDigest(query))return null;
  return {query,analysis:{version:'cashneuro-analysis/1',statistic:'sum',unit:'money',value:amountMinor,sum:amountMinor,count,
    mean:null,median:null,minimum:null,maximum:null,notes:f.quality==='partial'?[physicalFlowCoverageNote]:[]}};
 }catch{return null;}
}
