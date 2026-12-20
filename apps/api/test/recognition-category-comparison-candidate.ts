/** Nonactive D28 preflight. There is deliberately no C10 or public formatter. */
import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionStoreContext} from '../src/analyzer-next-store.ts';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {compareRecognitionCoverage} from '../src/analyzer-recognition-coverage.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import type {RecognitionPlanPorts} from '../src/analyzer-recognition-execute.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {readRecognitionLedgerComparisonPeriod,bindRecognitionLedgerQuery,verifyRecognitionLedgerCandidate} from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionLedgerExecutionPorts} from '../src/analyzer-recognition-ledger-execution.ts';
import {readRecognitionLedgerRows} from '../src/analyzer-recognition-read-contract.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import type {VerifiedRecognitionNode} from '../src/analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from '../src/analyzer-recognition-wire.ts';

type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Ledger=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type Part=Readonly<{period:Period;span:Span}>;
type Candidate=Readonly<{nodes:readonly VerifiedRecognitionNode[];semantic:ReturnType<typeof decodeRecognitionSemantic>}>;
const issued=new WeakMap<Candidate,{source:RecognitionExtractionSource;left:Ledger}>();
const ops=new Set(['сравни','сопоставь','сравнить','сопоставить']);
const ids=['draft-category-comparison-base','draft-category-comparison-current'] as const;
const horizontal=/[ \t\u00a0\u202f]/u;
const trim=(t:string,a:number,b:number)=>{
 while(a<b&&horizontal.test(t[a]!))a++;
 while(b>a&&horizontal.test(t[b-1]!))b--;
 return {start:a,end:b};
};
const disjoint=(a:Period,b:Period)=>a.end<=b.start||b.end<=a.start;
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
 presentation:'pass',effects:'pass'} as const;

/** Both windows come from the same authorized original. Existing registered
 * category / income|expenses semantics repeat across the explicit connector. */
export function proveCategoryComparisonCandidate(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Candidate|null{
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
   basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
 try{
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>512||syntax.length||incomplete.length||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.quoted||x.kind==='entity'))return null;
  const whole=trim(text,0,text.length);
  const verbs=lexical.filter(x=>x.start===whole.start&&x.kind==='operation'&&x.key==='compare'&&
    ops.has(text.slice(x.start,x.end).toLocaleLowerCase('ru-RU'))&&horizontal.test(text[x.end]??''));
  if(verbs.length!==1)return null;
  const verb=verbs[0]!,joins=[...text.matchAll(/[ \t\u00a0\u202f](и|относительно)(?=[ \t\u00a0\u202f])/giu)];
  if(!joins.length||joins.length>16)return null;
  const fits:{left:Ledger;parts:readonly[Part,Part];operator:Span}[]=[];
  for(const join of joins){
   budget.tick();
   const cut=join.index!+1,end=cut+join[1]!.length;
   if(cut<=verb.end)continue;
   const a=trim(text,verb.end,cut),rhs=trim(text,end,whole.end);
   const relative=join[1]!.toLocaleLowerCase('ru-RU')==='относительно';
   const named=relative?/^периода[ \t\u00a0\u202f]+/iu.exec(text.slice(rhs.start,rhs.end)):null;
   const b=trim(text,rhs.start+(named?.[0].length??0),rhs.end);
   if(a.start>=a.end||b.start>=b.end||/[.!?]/u.test(text[a.end-1]!))continue;
   const left=bindRecognitionLedgerQuery(source,basis,budget,{...a,id:'draft-category-metric-source'},'explicit_grouped_comparison');
   if(left.status!=='proven'||left.mode!=='category_groups'||!verifyRecognitionLedgerCandidate(left,left.expectedTask,budget))continue;
   const rows=readRecognitionLedgerRows(left.node.conditions?.rows),metric=left.node.parameters?.['analysis.metric'];
   if(!rows||rows.bank||typeof rows.period.start!=='string'||typeof rows.period.end!=='string'||
      (metric!=='income'&&metric!=='expenses')||!same(left.node.parameters,{'analysis.metric':metric,'analysis.grouping':'category'}))continue;
   const window={start:rows.period.start,end:rows.period.end};
   const leftSpan=left.obligations.find(o=>o.atom.kind==='condition');
   const right=readRecognitionLedgerComparisonPeriod(source,basis,{...b,id:'draft-category-window-source'},budget);
   if(!leftSpan||right.status!=='proved_period'||!disjoint(window,right.period))continue;
   const pieces=[{period:window,span:{start:leftSpan.start,end:leftSpan.end}},{period:right.period,span:right.span}] as const;
   fits.push({left,parts:relative?[pieces[1],pieces[0]]:pieces,operator:{start:cut,end:named?b.start:end}});
  }
  if(fits.length!==1)return null;
  const {left,parts,operator}=fits[0]!;
  const tasks=parts.map(({period},i)=>({id:ids[i]!,action:'compute',subject:'report',operation:'sum',
   parameters:left.node.parameters!,conditions:{rows:{field:'period',op:'eq',value:period}}}));
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks}));
  if(!same(tasks,semantic.tasks))return null;
  const nodes=tasks.map(task=>({...task,visible:true,proof:'true' as const,requestedOutputs:[recognitionResultKey]}));
  const obligations:Coverage['obligations'][number][]=parts.flatMap((part,i)=>{
   const task=tasks[i]!,id=task.id;
   const all=left.obligations.map(o=>{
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
  if(compareRecognitionCoverage({original:text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,
   model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
  const result=freezeRecognitionValue({nodes,semantic});
  issued.set(result,{source,left});return result;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
/** Authenticated private preflight, not an Answer: reuses existing real
 * ledger ports and reauthorizes both exact population witnesses together. */
export async function inspectCandidateCategoryComparison(candidate:Candidate,source:RecognitionExtractionSource,context:Context,
 budget:RecognitionWorkBudget){
 const grant=issued.get(candidate);
 const live=()=>grant?.source===source&&isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(context.basis);
 if(!live()||!context.readExactLedgerCalendar)return null;
 const current=async()=>live()&&await context.within(async()=>true);
 const {envelope}=await compileRecognitionPlan({...source.frame,basis:context.basis,nodes:candidate.nodes,bindings:[]},{current,
  verifyBinding:async()=>false,
  async verifyNode(node,d,frame,work){
   return live()&&frame.requestId===source.frame.requestId&&frame.basisDigest===source.frame.basisDigest&&
    frame.sourceDigest===source.frame.sourceDigest&&d.owner==='ledger'&&candidate.nodes.some(n=>same(n,node))&&
    verifyRecognitionLedgerCandidate(grant!.left,grant!.left.expectedTask,work);
  }},budget);
 if(!envelope)return null;
 const ledger=recognitionLedgerExecutionPorts(context,false,false,undefined,undefined,undefined,undefined,undefined,source);
 const ports:RecognitionPlanPorts={...ledger,current,claimExecution:current,verifyResultBinding:async()=>false,
  materialize:async()=>{throw new TypeError('DRAFT_CATEGORY_PAIR_HAS_NO_REF');},
  validateMaterialized:async(step,d,links,p)=>links.length===0&&p===envelope&&p.plan.steps.some(s=>same(s,step)&&recognitionStepDescriptor(p,s)===d),
  classifyError:async()=> 'global'};
 const execution=await executeRecognitionPlan(envelope,ports,budget);
 return {execution,readVerified:()=>ledger.readVerifiedExactCategoryComparison(envelope,budget)};
}
