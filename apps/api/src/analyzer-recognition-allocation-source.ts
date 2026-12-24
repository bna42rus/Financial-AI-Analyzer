import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionIndependentExtent,type RecognitionIndependentSegment} from './analyzer-recognition-branch-isolation.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isRecognitionCatalogFlowCategory} from './analyzer-recognition-entity-source.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
type Owner='income_allocation'|'salary_allocation'|'priority_allocation';
const family='budget_distribution',income='budget.monthlyIncome',expense='budget.monthlyExpenses',targets='budget.allocationTargets';
const fixed=new Map([['взнос в резерв','budget.reserveTarget'],['взнос на цель','budget.goalTarget'],['сумма на досуг','budget.leisure']]);
const trim=(t:string,a:number,b:number):Span=>{while(a<b&&/[ \t\u00a0\u202f]/u.test(t[a]!))a++;while(a<b&&/[ \t\u00a0\u202f]/u.test(t[b-1]!))b--;return {start:a,end:b};};
const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/[ \t\u00a0\u202f]+/gu,' ').trim();
const same=(a:Span,b:Span)=>a.start===b.start&&a.end===b.end;

/** A single hypothetical period and explicitly ordered desired amounts. Names
 * in quoted target roles remain literal labels; they do not bind catalog IDs,
 * data, transfers, or an unlimited list. A balance is not a monthly target. */
export function proveRecognitionAllocationSource(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,segment?:RecognitionIndependentSegment,frame?:FlatTermsFrame|null){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const view=segment?readRecognitionIndependentExtent(source,segment,budget):source.evidence;
 if(!view)return null;
 const {text:t,incomplete}=source.evidence,{lexical,syntax}=view,extent=segment??{start:0,end:t.length,id:'calculator'};
 if(t.length>4096||incomplete.length||/[\p{Cf}\p{Cs}\x00-\x08\x0a-\x1f\x7f\u2028\u2029]/u.test(t.slice(extent.start,extent.end)))return null;
 const firstColon=t.indexOf(':',extent.start);if(firstColon<=extent.start||firstColon>=extent.end||firstColon-extent.start>115)return null;
 const originalHead=trim(t,extent.start,firstColon),heading=fold(t.slice(originalHead.start,originalHead.end));
 const scoped=!segment&&frame&&hasFlatTermsFrame(source,frame)&&frame.colon===firstColon&&
  (frame.owner==='income_allocation'||frame.owner==='salary_allocation'||frame.owner==='priority_allocation')?frame:null;
 if(!scoped&&!/распредел/u.test(heading))return null;
 try{
  budget.tick(t.length+lexical.length);
  const title=heading.replace(/^(?:рассчитай|посчитай|вычисли) /u,'').replace(/ за (?:один )?месяц$/u,'');
  const opTokens=lexical.filter(l=>!l.quoted&&l.kind==='operation'&&
    (l.key==='priority_allocation'||l.key==='income_allocation'||l.key==='salary_allocation')&&
    fold(t.slice(l.start,l.end))===title&&l.start>=originalHead.start&&l.end<=originalHead.end);
  const owner:Owner|undefined=scoped?scoped.owner as Owner:title==='распределение по приоритетам'?'priority_allocation':
    opTokens.length===1?opTokens[0]!.key as Owner:undefined;
  if(!owner)return null;
  const cap=recognitionNativeCalculator(owner);
  if(!cap||cap.surface.operation!==family||cap.leaf.subject!=='budget'||!cap.displayOnly)return null;
  const parameters:JsonObject={},obligations:Item[]=[],labels:Span[]=[];
  let incomeSpan:Span|undefined,order:Span|undefined;
  function note(path:(string|number)[],v:JsonValue,span:Span,role:string,unit:string|null,kind:Item['atom']['kind']='parameter'){
   budget.tick();obligations.push({id:extent.id+':allocation:'+obligations.length,...span,atom:{branch:extent.id,owner:cap!.owner,
    kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});
  }
  note(['action'],'compute',scoped?.intent??originalHead,'complete_monthly_allocation',null,'intent');
  note(['subject'],'budget',scoped?.operation??originalHead,'typed_subject',null,'subject');
  note(['operation'],family,scoped?.operation??originalHead,'registry_operation',null,'operation');
  const pieces=(s:Span,delimiter:string,max:number):Span[]=>{
    const a:Span[]=[];let last=s.start;
    for(let i=s.start;i<s.end;i++)if(t[i]===delimiter){if(a.length+1>=max)return [];a.push(trim(t,last,i));last=i+1;}
    a.push(trim(t,last,s.end));return a.every(x=>x.start<x.end)?a:[];
  };
  const clauses=pieces(trim(t,firstColon+1,extent.end),';',8);if(!clauses.length)return null;
  function scalar(path:(string|number)[],valueSpan:Span,unit:'RUB'|'money_per_month'){
    const l=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap!.key,variant:'registered',mode:'hypothesis',
     path,allowAbbreviatedMoneyScale:true},budget,valueSpan);
    if(l.status!=='scalar_proposal'||l.sourceUnit!==unit)return null;
    const role=String(path.at(-1)),full=['parameters',...path];
    note(full,l.normalizedValue,l.spans.value,role,unit);note(full,l.normalizedValue,l.spans.unit,role,unit);return l.normalizedValue;
  }
  for(const field of clauses){
   const colon=t.indexOf(':',field.start);if(colon<=field.start||colon>=field.end)return null;
   const label=trim(t,field.start,colon),name=fold(t.slice(label.start,label.end)),v=trim(t,colon+1,field.end);if(v.start>=v.end)return null;
   if(name==='порядок за месяц'){
    if(order||owner==='priority_allocation')return null;
    const wanted=owner==='salary_allocation'?'обязательные расходы, резерв, цель, досуг':'обязательные расходы, резерв, цель';
    if(fold(t.slice(v.start,v.end))!==wanted)return null;
    order=v;note(['action'],'compute',v,'stated_monthly_cash_priority_order',null,'intent');continue;
   }
   if(['цели распределения','приоритеты','суммы распределения'].includes(name)){
    if(owner!=='priority_allocation'||Object.hasOwn(parameters,targets))return null;
    const entries=pieces(v,'|',20);if(!entries.length)return null;const rows:JsonObject[]=[];
    for(const entry of entries){
     const key=rows.length,l=syntax.find(q=>q.kind==='quote'&&q.start===entry.start&&q.end<entry.end);
     if(!l)return null;
     const raw=t.slice(l.start+1,l.end-1);
     if(!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} -]{0,119}$/u.test(raw)||raw.trim()!==raw)return null;
     const offset=trim(t,l.end,entry.end).start;if(t[offset]!=='=')return null;
     const amount=scalar([targets,key,targets+'.amount'],trim(t,offset+1,entry.end),'RUB');if(amount===null)return null;
     labels.push(l);note(['parameters',targets,key,targets+'.label'],raw,l,'stated_allocation_label',null);
     rows.push({[targets+'.label']:raw,[targets+'.amount']:amount});
    }
    parameters[targets]=rows;note(['parameters',targets],rows,label,'ordered_manual_monthly_targets',null);continue;
   }
   const role=['чистый доход','доход на руки','зарплата нетто'].includes(name)?income:
     ['обязательные расходы','расходы на жизнь'].includes(name)?expense:fixed.get(name);
   if(!role||Object.hasOwn(parameters,role)||owner==='priority_allocation'&&role!==income&&role!==expense||
     owner!=='salary_allocation'&&role==='budget.leisure')return null;
   if(role===income)incomeSpan=label;
   const unit=role===income||role===expense?'money_per_month':'RUB',amount=scalar([role],v,unit);if(amount===null)return null;
   parameters[role]=amount;note(['parameters',role],amount,label,role,unit);
  }
  if((owner!=='priority_allocation'&&!order)||!incomeSpan||syntax.length!==labels.length||
    syntax.some(q=>!labels.some(x=>same(x,q))))return null;
  // Only an authored, quoted literal list label (never a ledger selector) or a
  // net-qualified salary token can collide with names. Never capture entity IDs.
  for(const e of lexical)if(e.kind==='entity'){
   if(e.quoted&&labels.some(x=>e.start>x.start&&e.end<x.end))continue;
   if(e.start===incomeSpan.start&&e.end<incomeSpan.end&&fold(t.slice(e.end,incomeSpan.end))==='нетто'&&
      isRecognitionCatalogFlowCategory(source,e,budget,'income'))continue;
   return null;
  }
  validateRecognitionStandaloneCalculatorInput(cap.key,'registered',parameters,budget);
  return {owner,parameters,obligations};
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError&&['CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID',
   'TASK_WIRE_INVALID'].includes(e.message))return null;throw e;}
}
