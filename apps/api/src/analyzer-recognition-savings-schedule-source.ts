import {isDeepStrictEqual as same} from 'node:util';
import {calculatorRateBasisPoints,calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionLeafSignature,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {recognitionCalculatorSlot} from './analyzer-recognition-calculators.ts';
import {foldRecognitionText,recognitionUnambiguousDecimalSpelling} from './analyzer-recognition-extraction.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionFiniteRubleAmountAt,proposeRecognitionScalarAt,proposeRecognitionScheduleMonthIndexAt} from './analyzer-recognition-literal.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue,RecognitionSemantic} from './analyzer-recognition-wire.ts';

const leaf=recognitionLeafSignature('savings_schedule'),executionKey=recognitionExecutionKey(leaf),variant='registered';
const titles=/^(?:(?<verb>рассчитай(?:те)?|посчитай(?:те)?) )?(?<owner>график накоплений|накопления с нерегулярными взносами|накопления с пополнениями) *: */du;
const fieldRoles={
 'savings.initialCapital': ['начальная сумма','начальный капитал','имеющиеся накопления','уже накоплено'],
 'savings.annualRate': ['ставка накоплений','доходность накоплений','номинальная ставка','ставка'],
 'savings.months': ['срок накопления','горизонт накопления','срок'],
 'savings.target': ['цель накопления','целевая сумма','цель'],
 'savings.additions': ['пополнения в конце месяца','взносы в конце месяца','пополнения в конце месяцев','взносы в конце месяцев'],
} as const;
type Role=keyof typeof fieldRoles;
const fields=Object.entries(fieldRoles).flatMap(([role,labels])=>labels.map(label=>({role:role as Role,label})))
 .sort((a,b)=>b.label.length-a.label.length);
const fieldBoundary=/^(?: *[:=] *| +)/u;
const item=/^(?<index>\d{1,3}) *: *(?<amount>.+)$/du;
type Span=Readonly<{start:number;end:number}>;
type Literal=Extract<ReturnType<typeof proposeRecognitionScalarAt>,{status:'scalar_proposal'}>;
type CompactAmount=Readonly<{normalizedValue:string;sourceUnit:'RUB';path:readonly (string|number)[];
 spans:Readonly<{value:Span;unit:Span}>}>;
type Row=Readonly<{month:{span:Span;path:readonly (string|number)[];value:string};amount:Literal|CompactAmount;
 compoundEnvelope?:Span}>;
type Assigned=Readonly<{label:Span;literal:Literal}>;
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
export type RecognitionSavingsScheduleSource=Readonly<{
 frame:RecognitionSourceFrame;mode:'hypothetical_savings_schedule';expectedTask:JsonObject;semantic:RecognitionSemantic;
 node:VerifiedRecognitionNode;obligations:readonly Obligation[];source:Readonly<{intent:Span;owner:Span;initial:Assigned;rate:Assigned;term:Assigned;
  target?:Assigned;additions:{label:Span;timing:'end_of_model_month';rows:readonly Row[]}}>;
}>;
const issued=new WeakMap<RecognitionSavingsScheduleSource,RecognitionExtractionSource>();
const minor=(x:unknown):x is string=>typeof x==='string'&&x.length<=16&&/^(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(x);

/** R19: this is a parse of the entire maximum compact cell, not a way to
 * make its children free scalars. A surviving clock, ratio, fraction or
 * other alternative is not erased; that form can use spaces around ':'.
 * The caller alone proves the end-of-month field, position and delimiters. */
function compactCell(source:RecognitionExtractionSource,index:Span,amount:Span,position:number,budget:RecognitionWorkBudget){
 const {text,lexical,numbers,wordNumbers}=source.evidence;
 budget.tick(lexical.length+numbers.length+wordNumbers.length+amount.end-index.start);
 if(index.end+1!==amount.start||text[index.end]!==':')return null;
 const envelopes=numbers.filter(n=>n.start<amount.end&&n.end>index.start),n=envelopes[0];
 if(envelopes.length!==1||!n||n.start!==index.start||n.end<=amount.start||n.end>=amount.end||n.quoted||
   n.alternatives.length||n.wordNumberSpan||wordNumbers.some(x=>x.start<amount.end&&x.end>index.start))return null;
 let unitStart=n.end;
 while(unitStart<amount.end&&/[ \t\u00a0\u202f]/u.test(text[unitStart]!))unitStart++;
 const unit={start:unitStart,end:amount.end};
 if(unitStart===amount.end)return null;
 const units=new Set(lexical.filter(x=>x.kind==='unit'&&!x.quoted&&x.start===unit.start&&x.end===unit.end).map(x=>x.key));
 if(units.size!==1||!units.has('RUB'))return null;
 const month=text.slice(index.start,index.end),value={start:amount.start,end:n.end};
 if(!/^[1-9][0-9]{0,2}$/u.test(month))return null;
 const decimal=recognitionUnambiguousDecimalSpelling(text.slice(value.start,value.end));
 if(decimal===null)return null;
 const monthPath=['savings.additions',position,'savings.additions.month'] as const;
 const amountPath=['savings.additions',position,'savings.additions.amount'] as const;
 const idx=recognitionCalculatorSlot(executionKey,variant,monthPath,budget),cash=recognitionCalculatorSlot(executionKey,variant,amountPath,budget);
 if(idx?.slot.unit!=='schedule_month_index'||cash?.slot.type!=='money'||cash.slot.unit!=='RUB')return null;
 const nativeMonth=idx.decode(month),minorValue=calculatorRublesMinor(decimal);
 if(typeof nativeMonth!=='number'||!minor(minorValue))return null;
 cash.decode(minorValue);
 return {month:nativeMonth,row:{month:{span:index,path:monthPath,value:month},compoundEnvelope:{start:n.start,end:n.end},
  amount:{normalizedValue:minorValue,sourceUnit:'RUB',path:amountPath,spans:{value,unit}}} satisfies Row};
}

/** Validate exactly the supplied list inside its already-proved end-of-month field. */
export function parseRecognitionSavingsScheduleAdditions(source:RecognitionExtractionSource,
 {value,spans}:ReturnType<typeof foldRecognitionText>,range:Span,horizon:number,budget:RecognitionWorkBudget){
  const physical=(a:number,b:number):Span=>({start:spans[a]!.start,end:spans[b-1]!.end});
  const trim=(start:number,end:number):Span=>{
   while(start<end&&value[start]===' ')start++;
   while(start<end&&value[end-1]===' ')end--;
   return {start,end};
  };
  const seen=new Set<number>(),rows:Row[]=[],additions:JsonObject[]=[];
  let at=range.start;
  function event(a:number,b:number){
   budget.tick();
   const {start,end}=trim(a,b),m=item.exec(value.slice(start,end));
   if(!m?.indices?.groups||rows.length>=120)return false;
   const where=(key:'index'|'amount')=>{const [l,r]=m.indices!.groups![key]!;return physical(start+l,start+r);};
   const index=where('index'),rhs=where('amount'),position=rows.length;
   const ordinal=proposeRecognitionScheduleMonthIndexAt(source,position,budget,index);
   let result:{month:number;row:Row}|null;
   if(ordinal){
    const amount=proposeRecognitionFiniteRubleAmountAt(source,{executionKey,
      path:['savings.additions',position,'savings.additions.amount']},budget,rhs);
    if(!amount||!minor(amount.normalizedValue))return false;
    result={month:ordinal.month,row:{month:{span:ordinal.span,path:ordinal.path,value:ordinal.v},amount}};
   }else result=compactCell(source,index,rhs,position,budget);
   if(!result||result.month>horizon||seen.has(result.month))return false;
   seen.add(result.month);rows.push(result.row);
   additions.push({'savings.additions.month':result.row.month.value,'savings.additions.amount':result.row.amount.normalizedValue});

   return true;
  }
  for(const s of value.slice(at,range.end).matchAll(/\//gu)){
   const cut=range.start+s.index!;
   if(!event(at,cut))return null;
   at=cut+1;
  }
  if(!event(at,range.end))return null;
  return {rows,additions};
}

/** Whole closed hypothetical task, no lookup, current account, actual
 * settlement, Ref, omitted opening balance or assumed recurring additions.
 * Only explicit unique month positions inherit the end-of-month header. */
export function proveRecognitionSavingsScheduleSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,
 extent?:Span&{id:string}){
 if(!isIssuedRecognitionExtractionSource(source)||basis.registryVersion!==recognitionWire.registry.version||
   basis.registryHash!==recognitionWire.registryHash||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
   source.frame.basisDigest!==recognitionDigest(basis))return null;
 try{
  const {text,syntax,lexical,incomplete}=source.evidence;
  const {start,end:extentEnd,id}=extent??{start:0,end:text.length,id:'calculator'};
  if(incomplete.length||!Number.isSafeInteger(start)||!Number.isSafeInteger(extentEnd)||start<0||extentEnd>text.length||extentEnd<=start)return null;
  const overlaps=(span:Span)=>span.start<extentEnd&&span.end>start;
  const clause=text.slice(start,extentEnd);
  budget.tick(clause.length+syntax.length+lexical.length);
  if(syntax.some(overlaps)||/[\p{Cf}\p{Cs}\x00-\x08\x0a-\x1f\x7f\u2028\u2029]/u.test(clause)||
    lexical.some(x=>overlaps(x)&&(x.quoted||x.kind==='entity'||x.entityRef!==undefined)))return null;
  const folded=foldRecognitionText(clause),{value}=folded,head=titles.exec(value);
  if(!head?.indices?.groups)return null;
  const spans=start===0?folded.spans:folded.spans.map(span=>({start:start+span.start,end:start+span.end}));
  const physical=(a:number,b:number):Span=>({start:spans[a]!.start,end:spans[b-1]!.end});
  const owner=physical(...head.indices.groups.owner!);
  if(!lexical.some(x=>x.kind==='operation'&&x.key===leaf.operation&&x.start===owner.start&&x.end===owner.end))return null;
  const trim=(start:number,end:number):Span=>{
   while(start<end&&value[start]===' ')start++;
   while(start<end&&value[end-1]===' ')end--;
   return {start,end};
  };
  let end=value.length;
  if(/[!?]$/u.test(value)||value.endsWith('.')&&!lexical.some(x=>x.kind==='unit'&&x.end===spans[end-1]!.end))end=trim(0,end-1).end;
  if(end<=head[0].length)return null;
  const by=new Map<Role,{label:Span;rhs:Span}>();
  function field(a:number,b:number){
   const {start,end}=trim(a,b),raw=value.slice(start,end);
   const name=fields.find(x=>raw.startsWith(x.label)&&fieldBoundary.test(raw.slice(x.label.length)));
   if(!name||by.has(name.role))return false;
   const startRhs=start+name.label.length+fieldBoundary.exec(raw.slice(name.label.length))![0].length;
   if(startRhs>=end)return false;
   by.set(name.role,{label:physical(start,start+name.label.length),rhs:{start:startRhs,end}});
   return true;
  }
  let at=head[0].length;
  for(const s of value.slice(at,end).matchAll(/;|, +/gu)){
   const cut=head[0].length+s.index!;
   if(!field(at,cut))return null;
   at=cut+s[0].length;
  }
  if(!field(at,end))return null;
  function assignment(key:Role):Assigned|null{
   const f=by.get(key);if(!f)return null;
   const rhs=physical(f.rhs.start,f.rhs.end);
   if(key==='savings.initialCapital'||key==='savings.target'){
    const literal=proposeRecognitionFiniteRubleAmountAt(source,{executionKey,path:[key]},budget,rhs);
    return literal?{label:f.label,literal}:null;
   }
   const literal=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey,variant,path:[key],mode:'hypothesis',
    ...(key==='savings.annualRate'?{normalizationScope:'complete_nominal_fixed_product' as const}:{})},budget,rhs);
   return literal.status==='scalar_proposal'?{label:f.label,literal}:null;
  }
  const initial=assignment('savings.initialCapital'),term=assignment('savings.months'),rate=assignment('savings.annualRate'),
   target=assignment('savings.target'),schedule=by.get('savings.additions');
  if(!initial||!term||!rate||!schedule||by.has('savings.target')&&!target||
    !minor(initial.literal.normalizedValue)||target&&!minor(target.literal.normalizedValue)||
    typeof rate.literal.normalizedValue!=='string'||typeof term.literal.legacyValue!=='number')return null;
  calculatorRateBasisPoints(rate.literal.normalizedValue); // Native domain; no inferred nonzero cadence.
  const horizon=term.literal.legacyValue;
  const parsed=parseRecognitionSavingsScheduleAdditions(source,{value,spans},schedule.rhs,horizon,budget);
  if(!parsed)return null;
  const {rows,additions}=parsed;
  const parameters:JsonObject={'savings.initialCapital':initial.literal.normalizedValue,'savings.annualRate':rate.literal.normalizedValue,
    'savings.months':term.literal.normalizedValue,...(target?{'savings.target':target.literal.normalizedValue}:{}),'savings.additions':additions};
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id,...leaf,parameters}]}));
  const node:VerifiedRecognitionNode={id,...leaf,visible:true,variant,proof:'true',parameters,requestedOutputs:[recognitionResultKey]};
  const intent=head.indices.groups.verb?physical(...head.indices.groups.verb):owner;
  const obligations:Obligation[]=[];
  const add=(path:readonly (string|number)[],normalized:JsonValue,span:Span,role:string,unit:string|null=null,
    kind:Obligation['atom']['kind']='parameter',normalization?:Literal['normalization'])=>{
   budget.tick();
   obligations.push({id:node.id+':'+obligations.length,...span,atom:{branch:node.id,owner:leaf.operation!,kind,path,normalized,
    role,unit,polarity:'positive',scope:'hypothetical',...(normalization?{normalization}:{})}});
  };
  add(['action'],leaf.action,intent,'complete_hypothetical_savings_schedule',null,'intent');
  add(['subject'],leaf.subject,owner,'typed_subject',null,'subject');
  add(['operation'],leaf.operation!,owner,'registry_operation',null,'operation');
  const required=[['savings.initialCapital',initial],['savings.annualRate',rate],['savings.months',term]] as const;
  const assignments=target?[...required,['savings.target',target] as const]:required;
  for(const [role,{label,literal}] of assignments){
   for(const span of [label,literal.spans.value,...(literal.spans.scale?[literal.spans.scale]:[]),literal.spans.unit])
    add(['parameters',role],literal.normalizedValue,span,role,literal.sourceUnit,'parameter',literal.normalization);
  }
  add(['parameters','savings.additions'],additions,schedule.label,'end_of_model_month');
  for(const {month,amount} of rows){
   add(['parameters',...month.path],month.value,month.span,'savings.additions.month','schedule_month_index');
   const scale='scale' in amount.spans?amount.spans.scale:undefined;
   for(const span of [amount.spans.value,...(scale?[scale]:[]),amount.spans.unit])
    add(['parameters',...amount.path],amount.normalizedValue,span,'savings.additions.amount','RUB','parameter',
     'normalization' in amount?amount.normalization:undefined);
  }
  const proof:RecognitionSavingsScheduleSource=freezeRecognitionValue({frame:source.frame,mode:'hypothetical_savings_schedule',
    node,semantic,expectedTask:semantic.tasks[0]!,obligations,source:{intent,owner,initial,term,rate,...(target?{target}:{}),
     additions:{label:schedule.label,timing:'end_of_model_month',rows}}});
  issued.set(proof,source);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

export function verifyRecognitionSavingsScheduleSource(proof:RecognitionSavingsScheduleSource,source:RecognitionExtractionSource,
 basis:JsonObject,task:JsonObject){
 return issued.get(proof)===source&&isIssuedRecognitionExtractionSource(source)&&proof.frame.basisDigest===recognitionDigest(basis)&&
  same(proof.expectedTask,task);
}
