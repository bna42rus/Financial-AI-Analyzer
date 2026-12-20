import { isDeepStrictEqual } from 'node:util';
import { POSTGRES_BIGINT_MAX } from '../../../packages/finance-core/src/money.ts';
import { RecognitionWorkLimit, type RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { isIssuedRecognitionExtractionSource, type RecognitionExtractionSource, type RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { readRecognitionLedgerComparisonPeriod } from './analyzer-recognition-ledger-binding.ts';
import { recognitionIssuedRubleThreshold } from './analyzer-recognition-literal.ts';
import type { VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest, recognitionWire, type JsonObject,
  type JsonValue, type RecognitionSemantic } from './analyzer-recognition-wire.ts';

/** Explicit offline adapter, not an amendment to the frozen v11 registry. */
export const recognitionPurchaseAmountVersion='cashneuro-recognition-purchase-amount/1';
type Op='eq'|'gt'|'gte'|'lt'|'lte';
type Span={start:number;end:number};
type Period={start:string;end:string};
export type RecognitionPurchaseAmountView='purchase_list'|'purchase_sum';
type Filter={kind:'purchase';amountBasis:'absolute_operation';amountFrom?:string;amountThrough?:string};
type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Atom=Coverage['claims'][number]['atom'];
type Obligation=Coverage['obligations'][number];
export type RecognitionPurchaseAmountProof=Readonly<{status:'proven';mode:'purchase_amount';frame:RecognitionSourceFrame;
  expectedTask:JsonObject;semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[];
  period:Period;op:Op;minor:string;filter:Filter;view:RecognitionPurchaseAmountView;grouping:'operation'|'none'}>;
const issued=new WeakMap<RecognitionPurchaseAmountProof,RecognitionExtractionSource>();
const nodeId='ledger-purchase-amount';
const sig={action:'compute',subject:'report',operation:'sum'} as const;
const refuse=(reason:string)=>({status:'unresolved' as const,reason});
const ws=/[ \t\u00a0\u202f]/u;
const trim=(text:string,start:number,end:number):Span=>{
  while(start<end&&ws.test(text[start]!))start++;
  while(start<end&&ws.test(text[end-1]!))end--;
  return {start,end};
};
const extent=(start:number,end:number):Span=>({start,end});
const surface=(s:string)=>s.toLocaleLowerCase('ru').replace(/[ \t\u00a0\u202f]+/gu,' ');
const fold=(s:string)=>surface(s).trim();
const ops=new Set<Op>(['eq','gt','gte','lt','lte']);
const hard={schema:'pass',registry:'pass',roles:'pass',access:'pass',logic:'pass',calendar:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
const checks=(source:RecognitionExtractionSource,basis:JsonObject)=>isIssuedRecognitionExtractionSource(source)&&
  source.frame.basisDigest===recognitionDigest(basis)&&basis.purchaseAmountAdapter===recognitionPurchaseAmountVersion&&
  basis.registryVersion===recognitionWire.registry.version&&basis.registryHash===recognitionWire.registryHash&&
  recognitionHasUnfilteredLedgerScope(basis);
export function isIssuedRecognitionPurchaseAmount(p:RecognitionPurchaseAmountProof|undefined|null,source:RecognitionExtractionSource,basis:JsonObject){
  return !!p&&issued.get(p)===source&&checks(source,basis);
}
function filterFor(op:Op,minor:string):Filter|null{
  const n=BigInt(minor), f:Filter={kind:'purchase',amountBasis:'absolute_operation'};
  if(op==='eq'||op==='gte'||op==='gt'){
    const from=n+BigInt(op==='gt');
    if(from>POSTGRES_BIGINT_MAX)return null;
    f.amountFrom=String(from);
  }
  if(op==='eq'||op==='lte'||op==='lt'){
    const through=n-BigInt(op==='lt');
    if(through<0n)return null;
    f.amountThrough=String(through);
  }
  return f;
}
const rows=(p:Period,op:Op,value:JsonObject):JsonObject=>({rows:{and:[
  {field:'period',op:'eq',value:p},{field:'kind',op:'eq',value:'purchase'},
  {field:'operationAmount',op,value:{basis:'absolute_operation',unit:'RUB',...value}}]}});
const atom=(id:string,kind:Atom['kind'],path:Atom['path'],normalized:JsonValue,unit:string|null=null):Atom=>({
  branch:nodeId,owner:'ledger',role:id,kind,path,normalized,unit,polarity:'positive',scope:'known_workspace_accounts'});
const listCommands=new Set(['покажи','покажите','выведи','выведите','отобрази','отобразите','покажи мне','выведи мне']);
const listNouns=new Set(['список']);
const sumActions=new Set(['посчитай','посчитайте','подсчитай','рассчитай','рассчитайте','вычисли']);
type Core={span:Span;purchase:Span;presentation:Span;view:RecognitionPurchaseAmountView;grouping:'operation'|'none'};
function cores(source:RecognitionExtractionSource,budget:RecognitionWorkBudget):Core[]{
  const {text,lexical}=source.evidence, out:Core[]=[];
  const words=(s:Span)=>fold(text.slice(s.start,s.end));
  const purchases=lexical.filter(x=>x.kind==='subject'&&x.key==='purchase'&&!x.quoted&&
    ['покупка','покупки','оплата товара'].includes(words(x)));
  // Registered "покупки" alone denotes a list, never a count/total or a bank category.
  for(const p of purchases)out.push({span:extent(p.start,p.end),purchase:p,presentation:p,view:'purchase_list',grouping:'operation'});
  // Bind the exact genitive only after an independently proved sum or list
  // noun. It is not a generic purchase term or a merchant/category alias.
  const genitives=Array.from(text.matchAll(/(?<![\p{L}\p{M}\p{N}_])покупок(?![\p{L}\p{M}\p{N}_])/giu),
    x=>extent(x.index,x.index+x[0].length));
  const actions=lexical.filter(x=>!x.quoted&&x.kind==='action'&&
    (x.key==='read'&&listCommands.has(words(x))||x.key==='compute'&&sumActions.has(words(x))));
  const lists=lexical.filter(x=>!x.quoted&&x.kind==='action'&&x.key==='read'&&listNouns.has(words(x)));
  const sums=lexical.filter(x=>!x.quoted&&x.kind==='operation'&&x.key==='sum'&&['сумму','общая сумма','сумма'].includes(words(x)));
  for(const s of sums) for(const p of genitives){
    budget.tick();
    if(s.end>p.start||fold(text.slice(s.end,p.start))!=='')continue;
    out.push({span:extent(s.start,p.end),purchase:p,presentation:s,view:'purchase_sum',grouping:'none'});
    for(const a of actions){
      budget.tick();
      if(a.end<=s.start&&!fold(text.slice(a.end,s.start)))out.push({span:extent(a.start,p.end),purchase:p,presentation:s,view:'purchase_sum',grouping:'none'});
    }
  }
  for(const list of lists)for(const p of genitives){
    budget.tick();
    if(list.end>=p.start||!ws.test(text[list.end]??'')||fold(text.slice(list.end,p.start))!=='')continue;
    out.push({span:extent(list.start,p.end),purchase:p,presentation:list,view:'purchase_list',grouping:'operation'});
    for(const a of actions){
      budget.tick();
      if(a.key!=='read'||a.end>=list.start||!ws.test(text[a.end]??'')||fold(text.slice(a.end,list.start)))continue;
      out.push({span:extent(a.start,p.end),purchase:p,presentation:list,view:'purchase_list',grouping:'operation'});
    }
  }
  for(const a of [...actions,...lists])for(const p of purchases){
    budget.tick();
    if(a.end>p.start||a.key!=='read')continue;
    const between=fold(text.slice(a.end,p.start));
    if(between===''||between==='только')out.push({span:extent(a.start,p.end),purchase:p,presentation:a,view:'purchase_list',grouping:'operation'});
  }
  return out;
}
type Match={core:Core;period:Period;periodSpan:Span;op:Op;opSpan:Span;rhs:Span;minor:string;unit:Span;number:Span;filter:Filter};
function interpretations(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  const {text,lexical}=source.evidence;
  let end=trim(text,0,text.length).end;
  if(/[.?!]/u.test(text[end-1]??'')&&!lexical.some(x=>x.kind==='unit'&&x.key==='RUB'&&x.end===end))end--;
  const out=new Map<string,Match>();
  const moneyUnits=lexical.filter(x=>x.kind==='unit'&&x.key==='RUB'&&!x.quoted&&x.end<=end);
  const roles=cores(source,budget);
  if(!roles.length||roles.length>32||moneyUnits.length>4)return out;
  for(const marker of lexical){
    budget.tick();
    if(marker.kind!=='marker'||marker.quoted)continue;
    const spelling=fold(text.slice(marker.start,marker.end));
    const op=marker.key==='range'&&spelling==='от'?'gte':ops.has(marker.key as Op)?marker.key as Op:null;
    if(!op)continue;
    for(const unit of moneyUnits){
      budget.tick();
      if(unit.start<=marker.end||moneyUnits.some(other=>other.start===unit.start&&other.end>unit.end))continue;
      const rhs=trim(text,marker.end,unit.end);
      const value=recognitionIssuedRubleThreshold(source,rhs,budget),filter=value&&filterFor(op,value.minor);
      if(!value||!filter)continue;
      const before=text.slice(0,marker.start);
      // The strict intensifier may prefix a strict comparison only. The optional
      // relative clause must directly describe the purchase, not unrelated data.
      const strict=(op==='gt'||op==='lt')&&!spelling.startsWith('строго ')?/(?<![\p{L}\p{N}_])строго[ \t\u00a0\u202f]+$/iu.exec(before):null;
      const opStart=strict?.index??marker.start;
      const relative=/[ \t\u00a0\u202f]*,[ \t\u00a0\u202f]*которые[ \t\u00a0\u202f]+$/iu.exec(text.slice(0,opStart));
      const condStart=relative?.index??opStart;
      for(const core of roles){
        budget.tick();
        if(core.span.end>condStart)continue;
        // Exact full-text partition: just one remaining nonempty interval, and
        // it MUST independently prove a complete historical calendar period.
        const gaps=[trim(text,0,core.span.start),trim(text,core.span.end,condStart),trim(text,unit.end,end)]
          .filter(x=>x.start<x.end);
        if(gaps.length!==1)continue;
        const s=gaps[0]!,calendar=readRecognitionLedgerComparisonPeriod(source,basis,{id:nodeId,...s},budget);
        if(calendar.status!=='proved_period'||calendar.span.start!==s.start||calendar.span.end!==s.end)continue;
        const m={core,period:calendar.period,periodSpan:s,op,opSpan:extent(opStart,marker.end),rhs,minor:value.minor,
          unit:value.unit,number:extent(value.value.start,value.scale?.end??value.value.end),filter};
        out.set(JSON.stringify([core.view,core.grouping,calendar.period,op,value.minor,rhs]),m);
      }
    }
  }
  return out;
}
function makeObligations(m:Match,text:string):Obligation[]{
  const leaf=['conditions','rows','and',2],fact=(id:string,at:Span,v:Atom):Obligation=>({id,start:at.start,end:at.end,atom:v});
  return [
    fact('intent',m.core.presentation,atom('intent','intent',['action'],'compute')),
    fact('subject',m.core.purchase,atom('subject','subject',['subject'],'report')),
    fact('aggregation',m.core.presentation,atom('aggregation','operation',['operation'],'sum')),
    fact('metric',m.core.purchase,atom('metric','parameter',['parameters','analysis.metric'],'expenses')),
    fact('view',m.core.presentation,atom('view','presentation',['result','view'],m.core.view)),
    fact('grouping',m.core.presentation,atom('grouping','presentation',['parameters','analysis.grouping'],m.core.grouping)),
    fact('period',m.periodSpan,atom('period','condition',['conditions','rows','and',0],m.period)),
    fact('kind',m.core.purchase,atom('kind','condition',['conditions','rows','and',1],'purchase')),
    fact('basis',m.core.purchase,atom('basis','condition',[...leaf,'value','basis'],'absolute_operation')),
    fact('operator',m.opSpan,atom('operator','condition',[...leaf,'op'],m.op)),
    fact('literal',m.rhs,atom('literal','condition',[...leaf,'value','source'],text.slice(m.rhs.start,m.rhs.end))),
    fact('minor',m.number,atom('minor','condition',[...leaf,'value','minor'],m.minor,'RUB')),
    fact('currency',m.unit,atom('currency','condition',[...leaf,'value','unit'],'RUB','RUB')),
  ];
}
export function bindRecognitionPurchaseAmount(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!checks(source,basis))return refuse('unavailable_purchase_amount_basis');
  const {evidence}=source,{text}=evidence;
  if(text.length>1024||evidence.incomplete.length||evidence.syntax.length||evidence.lexical.some(x=>x.kind==='entity')||
      /[\r\n\v\f\p{Cf}]/u.test(text))return refuse('unproved_purchase_amount_source');
  try{
    budget.tick(text.length);
    const matches=interpretations(source,basis,budget);
    if(matches.size!==1)return refuse('unproved_purchase_amount_source');
    const m=matches.values().next().value!, {period,op,minor,filter,core:{grouping,view}}=m;
    const parameters:JsonObject={'analysis.metric':'expenses'};
    if(grouping==='operation')parameters['analysis.grouping']='operation';
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id:nodeId,...sig,parameters,
      conditions:rows(period,op,{source:text.slice(m.rhs.start,m.rhs.end)})}]}));
    const node:VerifiedRecognitionNode={id:nodeId,...sig,parameters,conditions:rows(period,op,{minor}),
      visible:true,proof:'true',requestedOutputs:[recognitionResultKey]};
    const p:RecognitionPurchaseAmountProof=freezeRecognitionValue({status:'proven',mode:'purchase_amount',
      frame:source.frame,expectedTask:semantic.tasks[0]!,semantic,node,obligations:makeObligations(m,text),period,op,minor,filter,grouping,view});
    issued.set(p,source);
    if(verifyRecognitionPurchaseAmountCandidate(p,p.expectedTask,budget))return p;
    issued.delete(p);return refuse('incomplete_purchase_amount_coverage');
  }catch(error){if(error instanceof RecognitionWorkLimit)return refuse('work_limit');throw error;}
}
export function verifyRecognitionPurchaseAmountCandidate(p:RecognitionPurchaseAmountProof,candidate:JsonObject,budget:RecognitionWorkBudget){
  const source=issued.get(p);
  if(!source||!isIssuedRecognitionExtractionSource(source))return false;
  try{
    const raw=JSON.stringify({tasks:[candidate]});budget.tick(raw.length);
    const task=decodeRecognitionSemantic(raw).tasks[0]!;
    if(!isDeepStrictEqual(task,p.expectedTask))return false;
    const conditions=task.conditions as JsonObject,clauses=(conditions.rows as JsonObject).and as JsonObject[],
      leaf=clauses[2]!,val=leaf.value as JsonObject,params=task.parameters as JsonObject;
    const normalized:Record<string,JsonValue>={intent:task.action!,subject:task.subject!,aggregation:task.operation!,metric:params['analysis.metric']!,
      // The public Semantic wire has no view field. View authority is the separate,
      // not serializable receipt, never inferred from candidate grouping, action or numeric boundary.
      view:p.view,grouping:params['analysis.grouping']??'none',period:clauses[0]!.value!,kind:clauses[1]!.value!,basis:val.basis!,operator:leaf.op!,
      literal:val.source!,minor:p.minor,currency:val.unit!};
    return compareRecognitionCoverage({original:source.evidence.text,obligations:p.obligations,
      claims:p.obligations.map(o=>({occurrence:o.id,atom:{...o.atom,normalized:normalized[o.id]!},sourceObligations:[o.id]})),
      origins:[],issues:[],hard,grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof==='true';
  }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return false;throw e;}
}
