import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { validateRecognitionStandaloneCalculatorInput } from './analyzer-recognition-calculators.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource as Source } from './analyzer-recognition-extraction-source.ts';
import { proposeRecognitionScalarAt } from './analyzer-recognition-literal.ts';
import type { RecognitionLiteralNormalization } from './analyzer-recognition-literal-normalization.ts';
import { recognitionNativeCalculator } from './analyzer-recognition-native-calculators.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
type Unit='RUB'|'month'|'percent_per_year'|'money_per_month';
type Claim=Readonly<{role:string;unit:Unit;value:string;span:Span;normalization?:RecognitionLiteralNormalization}>;
type Field=Readonly<{role:string;unit:Unit;label:Span;rhs:Span;qualification?:Span}>;
const owner='goal_budget_gap';
const target='savings.target',months='savings.months',initial='savings.initialCapital',rate='savings.annualRate';
const income='budget.monthlyIncome',spend='budget.monthlyExpenses',extra='budget.monthlyOtherCommitments';
const lead=/^(?:(?:хочу|планирую|намерен|намерена) накопить|моя цель\s*[:—-]\s*накопить) /u;
const question=/^(?:хватит ли (?:денег|средств|бюджета)(?: на (?:эту )?цель| (?:для|до достижения) (?:этой )?цели| на накопления)|(?:сравни(?:те)? (?:этот план |сумму взноса )?с (?:моим )?бюджетом)|(?:(?:помещается|впишется) ли (?:нужный |ежемесячный )?взнос в (?:мой )?бюджет))[?.]?$/u;
const labels:readonly [string,Unit,RegExp][]=[
 [initial,'RUB',/^(?:уже накоплено|уже накопил(?:а)?|сейчас (?:уже )?есть|начальны[ей] (?:накопления|капитал)|имеющиеся накопления)(?:\s*:\s*| )/u],
 [rate,'percent_per_year',/^(?:доходность накоплений|ставка накоплений|номинальная ставка|годовая ставка|ставка)(?:\s*:\s*| )/u],
 [income,'money_per_month',/^(?:(?:получаю|зарабатываю|зарплата|(?:месячный )?доход) (?:на руки|нетто|чистыми))(?:\s*:\s*| )/u],
 [spend,'money_per_month',/^(?:трачу|ежемесячно трачу|ежемесячные расходы|обычные расходы|траты в месяц|расходы на жизнь)(?:\s*:\s*| )/u],
 [extra,'money_per_month',/^(?:дополнительно плачу|еще плачу|прочие обязательства в месяц|дополнительные обязательные платежи|прочие обязательные платежи)(?:\s*:\s*| )/u],
];
const separate=/ (?:отдельно от|помимо|сверх) (?:этих |указанных |названных )?(?:расходов|трат)$/u;
const separateLead=/^(?:отдельно от|помимо|сверх) (?:этих |указанных |названных )?(?:расходов|трат) /u;
const combined=/ и (?=(?:еще плачу|дополнительно плачу) )/gu;
function clauses(source:Source,budget:RecognitionWorkBudget){
 const t=source.evidence.text,parts:Span[]=[];
 const unitEnds=new Set(source.evidence.lexical.filter(x=>x.kind==='unit').map(x=>x.end));
 let start=t.length-t.trimStart().length;
 const end=t.trimEnd().length;
 for(let i=start;i<end;i++){
  budget.tick();
  const c=t[i],decimal=/[0-9]/u.test(t[i-1]??'')&&/[0-9]/u.test(t[i+1]??'');
  if(c!==';'&&c!=='\n'&&(c!==','||decimal)&&(c!=='.'||decimal||i===end-1||unitEnds.has(i+1)))continue;
  if(parts.length>=7)return [];
  parts.push({start,end:i});start=i+1;
 }
 parts.push({start,end});
 return parts;
}
const material=(source:Source,start:number,end:number)=>{
 const folded=foldRecognitionText(source.evidence.text.slice(start,end));
 return {value:folded.value,span:(a:number,b:number):Span=>({start:start+folded.spans[a]!.start,end:start+folded.spans[b-1]!.end})};
};

/** A complete hypothetical budget decision, not a restored pending target.
 * The clauses independently own roles, source units and source spans; they
 * can be reordered without letting one amount serve two expenses. */
export function proveRecognitionNaturalGoalBudgetSource(source:Source,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>800||syntax.length||incomplete.length||/[\p{Cf}\u0000-\u0008\u000b-\u000c\u000e-\u001f]/u.test(text))return null;
 budget.tick(Math.min(text.length,72));
 if(!lead.test(foldRecognitionText(text.slice(0,72)).value))return null;
 budget.tick(text.length+lexical.length);
 if(lexical.some(x=>x.kind==='entity'||x.quoted))return null;
 const cap=recognitionNativeCalculator(owner);
 if(!cap?.displayOnly||cap.variant!=='registered')return null;

 const parts=clauses(source,budget);
 if(parts.length<6||parts.length>7)return null;
 const [opening,...rest]=parts;
 const ending=rest.pop()!;
 const goal=material(source,opening!.start,opening!.end),ask=material(source,ending.start,ending.end);
 const goalLead=lead.exec(goal.value);
 if(!goalLead||!question.test(ask.value))return null;
 const start=goalLead[0].length;
 const duration=[...goal.value.slice(start).matchAll(/ (за|в течение) /gu)];
 if(duration.length!==1)return null;
 const at=start+duration[0]!.index!,termStart=at+duration[0]![0].length;
 if(at<=start||termStart>=goal.value.length)return null;
 const goalRole=goal.span(0,start-1);
 const fields:Field[]=[
  {role:target,unit:'RUB',label:goalRole,rhs:goal.span(start,at)},
  {role:months,unit:'month',label:goal.span(at+1,termStart-1),rhs:goal.span(termStart,goal.value.length)},
 ];
 for(const raw of rest){
  const clause=material(source,raw.start,raw.end),splits=[...clause.value.matchAll(combined)];
  if(splits.length>1)return null;
  const pieces=splits.length?[[0,splits[0]!.index!],[splits[0]!.index!+splits[0]![0].length,clause.value.length]]:[[0,clause.value.length]];
  for(const [lo,hi] of pieces){
   if(lo===undefined||hi===undefined||lo>=hi)return null;
   const body=clause.value.slice(lo,hi),disjointLead=separateLead.exec(body),offset=disjointLead?.[0].length??0;
   const hits=labels.flatMap(([role,unit,rx])=>{const m=rx.exec(body.slice(offset));return m?[{role,unit,length:m[0].length}]:[];});
   if(hits.length!==1)return null;
   const pick=hits[0]!,suffix=pick.role===extra?separate.exec(body):null;
   if(pick.role===extra?Number(!!disjointLead)+Number(!!suffix)!==1:!!disjointLead)return null;
   const labelEnd=offset+pick.length,rhsEnd=suffix?.index??body.length;
   if(labelEnd>=rhsEnd)return null;
   const label=clause.span(lo+offset,lo+labelEnd);
   let qualification:Span|undefined;
   if(pick.role===extra)qualification=suffix?clause.span(lo+rhsEnd+1,hi):clause.span(lo,lo+offset-1);
   if(pick.role===income){
    // Accept the immediately attached net qualifier only when it exists as
    // the same independent dictionary evidence, not from a guessed suffix.
    budget.tick(lexical.length);
    const net=lexical.filter(x=>x.kind==='enum'&&x.key==='budget.incomeBasis.net'&&x.start>=label.start&&x.end<=label.end);
    if(net.length!==1)return null;
    qualification={start:net[0]!.start,end:net[0]!.end};
   }
   fields.push({role:pick.role,unit:pick.unit,label,rhs:clause.span(lo+labelEnd,lo+rhsEnd),qualification});
  }
 }
 if(fields.length!==7||new Set(fields.map(f=>f.role)).size!==7)return null;
 const claims:Claim[]=[],parameters:JsonObject={};
 for(const f of fields){
  const exact=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:cap.variant,path:[f.role],
   mode:'hypothesis',allowAbbreviatedMoneyScale:true},budget,f.rhs);
  if(exact.status!=='scalar_proposal'||exact.sourceUnit!==f.unit||typeof exact.normalizedValue!=='string'||
   exact.normalizedValue.startsWith('-'))return null;
  const p={role:f.role,unit:f.unit,value:exact.normalizedValue,...(exact.normalization?{normalization:exact.normalization}:{})};
  parameters[f.role]=p.value;
  claims.push({...p,span:f.label},{...p,span:exact.spans.value},{...p,span:exact.spans.unit});
  if(exact.spans.scale)claims.push({...p,span:exact.spans.scale});
  if(f.qualification)claims.push({...p,span:f.qualification});
 }
 validateRecognitionStandaloneCalculatorInput(cap.key,cap.variant,parameters,budget);
 return {owner,parameters,intent:ask.span(0,ask.value.length),operation:goalRole,claims};
}
