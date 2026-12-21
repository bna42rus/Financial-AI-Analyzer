import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {isIssuedRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerQuery,readRecognitionLedgerComparisonPeriod,verifyRecognitionLedgerCandidate} from './analyzer-recognition-ledger-binding.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {pgRevision,readRecognitionLedgerRows,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue,RecognitionSemantic} from './analyzer-recognition-wire.ts';

export const exactCategoryComparisonSourceVersion='cashneuro-recognition-exact-category-comparison-source/1' as const;
type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Ledger=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Lexeme=RecognitionExtractionSource['evidence']['lexical'][number];
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type Metric='income'|'expenses';
type Part=Readonly<{period:Period;span:Span;extent:Span}>;
type Operand=Part&Readonly<{native:Ledger}>;
type Partition=Readonly<{
 operands:readonly[Operand,Operand];operator:Span;verb:Span;roleSharing:'shared_prefix'|'repeated';
}>;
export type RecognitionExactCategoryComparisonSource=Readonly<{
 version:typeof exactCategoryComparisonSourceVersion;frame:RecognitionSourceFrame;metric:Metric;
 operator:Span;verb:Span;roleSharing:Partition['roleSharing'];operands:readonly[Part,Part];partitionDigest:string;
 nodes:readonly VerifiedRecognitionNode[];semantic:RecognitionSemantic;
}>;
const issued=new WeakMap<RecognitionExactCategoryComparisonSource,{source:RecognitionExtractionSource;parts:Partition['operands']}>();
const ops=new Set(['сравни','сопоставь','сравнить','сопоставить']);
const ids=['draft-category-comparison-base','draft-category-comparison-current'] as const;
const horizontal=/[ \t\u00a0\u202f]/u;
const connectors=/[ \t\u00a0\u202f](и|относительно|по[ \t\u00a0\u202f]+сравнению[ \t\u00a0\u202f]+с)(?=[ \t\u00a0\u202f])/giu;
const trim=(t:string,a:number,b:number)=>{
 while(a<b&&horizontal.test(t[a]!))a++;
 while(b>a&&horizontal.test(t[b-1]!))b--;
 return {start:a,end:b};
};
const extent=({start,end}:Span):Span=>({start,end});
const inside=(parent:Span,child:Span)=>parent.start<=child.start&&parent.end>=child.end;
const disjoint=(a:Period,b:Period)=>a.end<=b.start||b.end<=a.start;
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
 presentation:'pass',effects:'pass'} as const;
const basisMatches=(source:RecognitionExtractionSource,basis:JsonObject)=>isIssuedRecognitionCatalogSource(source)&&
 source.frame.basisDigest===recognitionDigest(basis)&&
 [basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation].every(x=>typeof x==='string'&&x.length>0)&&
 [basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision)&&
 basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&basis.checkpointHead===null&&basis.checkpointMac===null;

function grouped(source:RecognitionExtractionSource,basis:JsonObject,part:Span,id:string,budget:RecognitionWorkBudget):Operand|null{
 const native=bindRecognitionLedgerQuery(source,basis,budget,{...part,id},'explicit_grouped_comparison');
 if(native.status!=='proven'||native.mode!=='category_groups'||!verifyRecognitionLedgerCandidate(native,native.expectedTask,budget))return null;
 const rows=readRecognitionLedgerRows(native.node.conditions?.rows),metric=native.node.parameters?.['analysis.metric'];
 if(!rows||rows.bank||typeof rows.period.start!=='string'||typeof rows.period.end!=='string'||
    (metric!=='income'&&metric!=='expenses')||!same(native.node.parameters,{'analysis.metric':metric,'analysis.grouping':'category'}))return null;
 const spans=native.obligations.filter(o=>o.atom.kind==='condition');
 if(spans.length!==1||!inside(part,spans[0]!))return null;
 return {native,period:{start:rows.period.start,end:rows.period.end},span:extent(spans[0]!),extent:part};
}
const explicitAnchor=(source:RecognitionExtractionSource,span:Span,budget:RecognitionWorkBudget)=>
 source.evidence.numbers.some(number=>{
  budget.tick();
  return inside(span,number)&&(/^[0-9]{4}$/u.test(number.raw)||
    number.alternatives.some(a=>a.kind==='date'&&typeof a.value==='string'));
 });
function partition(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Partition|null{
 const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence;
 if(text.length>512||syntax.length||incomplete.length||/[\p{Cc}\p{Cf}]/u.test(text.replaceAll('\t','')))return null;
 budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length);
 if(lexical.some(x=>x.quoted||x.kind==='entity'))return null;
 const whole=trim(text,0,text.length);
 const verbs=lexical.filter(x=>x.start===whole.start&&x.kind==='operation'&&x.key==='compare'&&
  ops.has(text.slice(x.start,x.end).toLocaleLowerCase('ru-RU'))&&horizontal.test(text[x.end]??''));
 if(verbs.length!==1)return null;
 const verb=verbs[0]!,joins=[...text.matchAll(connectors)];
 if(!joins.length||joins.length>16)return null;
 let exact:Partition|null=null;
 for(const join of joins){
  budget.tick();
  const cut=join.index!+1,end=cut+join[1]!.length;
  if(cut<=verb.end)continue;
  const left=trim(text,verb.end,cut),rhs=trim(text,end,whole.end);
  const connector=join[1]!.toLocaleLowerCase('ru-RU').replace(/[ \t\u00a0\u202f]+/gu,' ');
  const relative=connector!=='и';
  // This optional typed calendar noun is part of the comparator, not an
  // invitation to grab a named group, persisted history, or arbitrary suffix.
  const named=relative?/^периода[ \t\u00a0\u202f]+/iu.exec(text.slice(rhs.start,rhs.end)):null;
  const right=trim(text,rhs.start+(named?.[0].length??0),rhs.end);
  const operator={start:cut,end:named?trim(text,rhs.start,right.start).end:end};
  if(left.start>=left.end||right.start>=right.end||/[.!?]/u.test(text[left.end-1]!))continue;
  const connectorToken=(x:Lexeme)=>x.start===cut&&x.end===end&&
   (connector==='и'&&x.kind==='marker'&&x.key==='and'||
    connector==='по сравнению с'&&x.kind==='operation'&&x.key==='compare');
  if(connector!=='относительно'&&!lexical.some(connectorToken))continue;
  const commandToken=(x:Lexeme)=>x===verb||x.kind==='action'&&x.key==='compute'&&x.start===verb.start&&x.end===verb.end;
  if(lexical.some(x=>!commandToken(x)&&!inside(left,x)&&!inside(right,x)&&!connectorToken(x)&&
      !(named&&x.start>=rhs.start&&inside(operator,x)&&x.kind==='unit')))continue;
  const first=grouped(source,basis,left,'draft-category-metric-source',budget);
  if(!first||!explicitAnchor(source,first.span,budget))continue;
  const repeated=grouped(source,basis,right,'draft-category-other-metric-source',budget);
  let second:Operand;
  if(repeated){
   if(named||!same(first.native.node.parameters,repeated.native.node.parameters))continue;
   second=repeated;
  }else{
   const p=readRecognitionLedgerComparisonPeriod(source,basis,{...right,id:'draft-category-window-source'},budget);
   if(p.status!=='proved_period')continue;
   second={native:first.native,period:p.period,span:p.span,extent:right};
  }
  if(!inside(right,second.span)||!explicitAnchor(source,second.span,budget)||!disjoint(first.period,second.period)||
    [...numbers,...wordNumbers].some(n=>!inside(first.span,n)&&!inside(second.span,n)))continue;
  if(exact)return null;
  exact={operands:relative?[second,first]:[first,second],operator,verb:extent(verb),roleSharing:repeated?'repeated':'shared_prefix'};
 }
 return exact;
}

/** Whole-text, unmounted C04 proof. The first physical operand explicitly binds
 * the registered ledger metric/grouping; the second either repeats the same
 * roles or is solely an independently dated period under that shared prefix.
 * Neither typed node establishes statement completeness, calculation, lease,
 * output persistence or any right to read a financial record. */
export function proveRecognitionExactCategoryComparisonSource(source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget):RecognitionExactCategoryComparisonSource|null{
 if(!basisMatches(source,basis))return null;
 try{
  const fit=partition(source,basis,budget);
  if(!fit)return null;
  const {operands,operator,verb,roleSharing}=fit;
  const metric=operands[0].native.node.parameters!['analysis.metric'] as Metric;
  const tasks=operands.map(({period,native},i)=>({id:ids[i]!,action:'compute',subject:'report',operation:'sum',
   parameters:native.node.parameters!,conditions:{rows:{field:'period',op:'eq',value:period}}}));
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks}));
  if(!same(tasks,semantic.tasks))return null;
  const obligations:Coverage['obligations'][number][]=operands.flatMap((part,i)=>{
   const task=tasks[i]!,id=task.id;
   const all=part.native.obligations.map(o=>{
    const calendar=o.atom.kind==='condition';
    return {id:id+':'+o.id,start:calendar?part.span.start:o.start,end:calendar?part.span.end:o.end,
     atom:{...o.atom,branch:id,...(calendar?{normalized:task.conditions.rows}:{})}};
   });
   const calendarProof=all.find(o=>o.atom.kind==='condition')!;
   return [...all,{id:id+':slot',...operator,atom:{...calendarProof.atom,role:i===0?'comparison_base_period':'comparison_current_period'}}];
  });
  const taskMap=new Map(semantic.tasks.map(t=>[t.id,t]));
  const claims=obligations.map(o=>({occurrence:o.id,atom:{...o.atom,normalized:o.atom.path.reduce<JsonValue>((current,k)=>
   (current as JsonObject)[String(k)]!,taskMap.get(o.atom.branch)!)},sourceObligations:[o.id]}));
  if(compareRecognitionCoverage({original:source.evidence.text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,
   model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
  const nodes=tasks.map(task=>({...task,visible:true,proof:'true' as const,requestedOutputs:[recognitionResultKey]}));
  const publicPart=({period,span,extent}:Operand)=>({period,span,extent});
  const physical={operator,verb,roleSharing,operands:[publicPart(operands[0]),publicPart(operands[1])] as const};
  const proof=freezeRecognitionValue({version:exactCategoryComparisonSourceVersion,frame:source.frame,metric,...physical,nodes,semantic,
   partitionDigest:recognitionDigest({frame:source.frame,physical,semantic})});
  issued.set(proof,{source,parts:operands});
  return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

export function readRecognitionExactCategoryComparisonSource(proof:RecognitionExactCategoryComparisonSource,source:RecognitionExtractionSource,
 basis:JsonObject,budget:RecognitionWorkBudget):RecognitionExactCategoryComparisonSource|null{
 const owned=issued.get(proof);
 if(owned?.source!==source||proof.frame!==source.frame||!basisMatches(source,basis))return null;
 try{
  const [base,current]=owned.parts;
  return verifyRecognitionLedgerCandidate(base.native,base.native.expectedTask,budget)&&
   (current.native===base.native||verifyRecognitionLedgerCandidate(current.native,current.native.expectedTask,budget))?proof:null;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
