import {fundingOperand} from './funding-operand.ts';
/** Explicit independent alternatives, including a new empty chat. The
 * header, common conditions and numbered spans are separately checked.
 * A semicolon within a field is not a new variant. No generated source spans. */
import {sourceQuotedClauses} from './independent-composition.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {calculatorCapabilities} from '../calculators.ts';
import {resolveScalarClarification,sameScalar} from './clarification-scalars.ts';
import {localCalculatorIntent} from './local-calculators.ts';
import {localLoanIntent} from './local-loan.ts';
import {intentVersion} from './intent.ts';
import type {Intent,SimpleIntent,CalculationParameters} from './intent.ts';
import type {State} from './tasks.ts';
export const scenarioCriteria=['ending','net_result','gross_income','interest_cost','total_paid','goal_months','goal_contribution','real_result','capital_shortfall','liquidity_gap','liquid_reserve','loan_months','peak_payment'] as const;
export type ScenarioCriterion=typeof scenarioCriteria[number];
// A single criterion retains its historical representation and fingerprints.
export type ScenarioCriterionSelection=ScenarioCriterion|ScenarioCriterion[];
const criterionWords:Record<string,ScenarioCriterion>={
 'по итоговой сумме':'ending','по чистому доходу':'net_result','по начисленным процентам':'gross_income',
 'по переплате':'interest_cost','по общей сумме выплат':'total_paid',
 'по сроку достижения цели':'goal_months','по ежемесячному взносу':'goal_contribution',
 'по реальному финансовому результату':'real_result','по результату с учетом инфляции':'real_result',
 'по дефициту относительно взносов':'capital_shortfall','по максимальному дефициту капитала':'capital_shortfall',
 'по дефициту ликвидности':'liquidity_gap','по свободным средствам':'liquid_reserve',
 'по сроку погашения':'loan_months','по максимальному платежу':'peak_payment'
};
export function scenarioCriterionFromPhrase(phrase:string):ScenarioCriterion|null{
 const key=foldSource(phrase);return Object.hasOwn(criterionWords,key)?criterionWords[key]!:null;
}
export function scenarioCriteriaFromPhrase(phrase:string):ScenarioCriterionSelection|null{
 const exact=scenarioCriterionFromPhrase(phrase);
 if(exact)return exact;
 const parts=foldSource(phrase).split(/\s*,\s*|\s+и\s+/u);
 if(parts.length<2||parts.length>5)return null;
 const parsed=parts.map(p=>scenarioCriterionFromPhrase(p.startsWith('по ')?p:'по '+p));
 return parsed.every((p):p is ScenarioCriterion=>p!==null)&&new Set(parsed).size===parsed.length?parsed:null;
}
export function selectedScenarioCriteria(selection:ScenarioCriterionSelection):ScenarioCriterion[]{
 return Array.isArray(selection)?[...selection]:[selection];
}
const header=/^(?:без ии[.!?;,:]\s*)?(?:сравни(?:те)?|рассчитай(?:те)?|посчитай(?:те)?)\s+(?:новые|самостоятельные)\s+(?:варианты|сценарии)(?:\s+(по [^:]+))?\s*:\s*/iu;
export function freshScenarioSignal(question:string){
 const q=question.trim(),head=header.exec(q);
 if(!head)return !!unlabelledScenarioFrame(q)||explicitUnlabelledHeader(q);
 // Keep the existing scalar branch grammar for unnumbered changes to a
 // current calculation. A self-contained fresh request has explicit spans.
 return /самостоятельные/iu.test(head[0])||!!head[1]||/^(?:общие условия\s*:|(?:вариант|сценарий)\s+\d+\s*:)/iu.test(q.slice(head[0].length))||!!unlabelledScenarioFrame(q);
}
export type FreshScenarioRequest={parts:{quote:string;body:string}[];common?:string;criterion?:ScenarioCriterionSelection};
export function freshScenarioRequest(question:string):FreshScenarioRequest|null{
 const q=question.trim(),head=header.exec(q);
 if(!head||q.length>2000)return null;
 const criterion=head[1]?scenarioCriteriaFromPhrase(head[1]):undefined;
 if(head[1]&&!criterion)return null;
 let body=q.slice(head[0].length),common:string|undefined;
 const shared=/^общие условия\s*:\s*/iu.exec(body);
 if(shared){
  const first=/;\s*(?=(?:вариант|сценарий)\s+1\s*:)/iu.exec(body);
  if(!first||first.index<shared[0].length)return null;
  common=body.slice(shared[0].length,first.index).trim();
  if(!common||common.length>500)return null;
  body=body.slice(first.index+first[0].length);
 }
 const labels=[...body.matchAll(/(?:^|;\s*)(?:вариант|сценарий)\s+(\d+)\s*:\s*/giu)];
 if(labels.length<2||labels.length>5||labels[0]!.index!==0||labels.some((m,i)=>Number(m[1])!==i+1))return null;
 const parts=labels.map((m,i)=>{
  const at=m.index!+m[0].length,next=labels[i+1]?.index??body.length;
  const text=body.slice(at,next).trim();
  const marker=m[0].replace(/^;\s*/u,'');
  return {quote:(marker+text).trim(),body:text};
 });
 if(parts.some(p=>!p.body||p.quote.length>1000)||!sourceQuotedClauses(body,parts.map(p=>({sourceQuote:p.quote}))))return null;
 // Validate the shared span as a complete top-level clause too: a marker
 // within quoted text or an unclosed bracket must never split the request.
 if(common&&!sourceQuotedClauses('Общие условия: '+common+'; '+body,[{sourceQuote:'Общие условия: '+common},...parts.map(p=>({sourceQuote:p.quote}))])&&parts.length<5)return null;
 // Five variants plus a common clause exceed the old source-span helper's
 // five-element limit; validate that common is balanced separately.
 if(common&&parts.length===5&&!sourceQuotedClauses('Общие условия: '+common+'; '+parts[0]!.quote,[{sourceQuote:'Общие условия: '+common},{sourceQuote:parts[0]!.quote}]))return null;
 return {parts,...(common?{common}:{}),...(criterion?{criterion}:{})};
}
/** Unnumbered alternatives are accepted as source spans, not inferred
 * positions. A model may find the boundaries but cannot omit any condition.
 * Restrict the new route to an explicit comparison affordance; generic
 * historical reports and the existing scalar branch keep their own routes. */
const freeHeader=/^(?:без ии[.!?;,:]\s*)?(?:(?:сравни(?:те)?|рассчитай(?:те)?|посчитай(?:те)?)\s+(?:(?:новые|самостоятельные)\s+(?:варианты|сценарии)|финансовые (?:решения|стратегии))|что выгоднее)(?:\s+(по [^:]+))?\s*:\s*/iu;
// An explicit strategy request with an invalid/unsupported criterion must
// clarify, not fall back to a generic action that drops that criterion.
function explicitUnlabelledHeader(question:string){
 const head=freeHeader.exec(question);
 return !!head&&/финансовые|что выгоднее|самостоятельные/iu.test(head[0]);
}
// In ordinary language, keep a bare comparison of named tools on its
// established specialized route. Only a disjunction of independently
// stated terms (each with its own quantity) gets the new colonless frame.
function directScenarioBody(question:string):string|null{
 const match=/^(?:без ии[.!?;,:]\s*)?сравни(?:те)?\s+(.+)$/iu.exec(question);
 if(!match)return null;
 const body=match[1]!,tool=/^(?:вклад|депозит|кредит|ипотека|срок накопления|ежемесячный взнос на цель|накопить к сроку|график накоплений|чистый доход по вкладу|инвестиционный сценарий|календарь денежных потоков)(?=$|[\s:])/iu;
 const parts=body.split(/\s+(?:или|либо|против|и)\s+/iu);
 return parts.length>=2&&parts.length<=5&&parts.every(p=>tool.test(p.trim())&&/\d/u.test(p))?body:null;
}
export type ScenarioFrame={body:string;common?:string;criterion?:ScenarioCriterionSelection};
export function unlabelledScenarioFrame(question:string):ScenarioFrame|null{
 const q=question.trim(),head=freeHeader.exec(q);
 if(q.length>2000)return null;
 if(!head){const body=directScenarioBody(q);return body?{body}:null;}
 const criterion=head[1]?scenarioCriteriaFromPhrase(head[1]):null;
 if(head[1]&&!criterion)return null;
 let body=q.slice(head[0].length),common:string|undefined;
 // Unnumbered common conditions have an explicit boundary, never inferred
 // from a money literal in one of the alternatives.
 const shared=/^общие условия\s*:\s*(.+?);\s*(?:сравни|варианты|сценарии)\s*:\s*/iu.exec(body);
 if(shared){
  common=shared[1]!.trim();body=body.slice(shared[0].length);
  if(!common||common.length>500||!sourceQuotedClauses('Общие условия: '+common+'; варианты',[{sourceQuote:'Общие условия: '+common},{sourceQuote:'варианты'}]))return null;
 }
 if(/^(?:общие условия\s*:|(?:вариант|сценарий)\s+\d+\s*:)/iu.test(body)||!body.trim())return null;
 // Preserve "Сравни новые варианты: ставка 12%; ставка 15%" as the
 // previous contextual command. Self-contained hypotheses need their own
 // financial-tool language or an explicit independent/comparison header.
 const tools=/^(?:вклад|депозит|накоплен\p{L}*|кредит|ипотек\p{L}*|облигац\p{L}*|портфел\p{L}*|инвестици\p{L}*|резерв|рефинансирован\p{L}*|страхован\p{L}*|срок (?:погашения|накопления)|долг|капитал|бюджет|график накоплений|чистый доход|ежемесячный взнос на цель|положу|отложу|вложу|возьму|накопить)(?=$|[\s:])/iu;
 if(!/самостоятельные|финансовые|что выгоднее/iu.test(head[0])&&!criterion&&!tools.test(body))return null;
 if(!/(?:;|\s(?:или|либо|против|и)\s|[.!?]\s)/iu.test(body))return null;
 return {body,...(common?{common}:{}),...(criterion?{criterion}:{})};
}
export function freshScenarioCandidate(question:string,steps:readonly {sourceQuote?:string}[]):FreshScenarioRequest|null{
 const labelled=freshScenarioRequest(question);
 if(labelled)return labelled;
 const frame=unlabelledScenarioFrame(question);
 if(!frame)return null;
 const quotes=sourceQuotedClauses(frame.body,steps,'alternatives');
 return quotes?{parts:quotes.map(quote=>({quote,body:quote})),...(frame.common?{common:frame.common}:{}),...(frame.criterion?{criterion:frame.criterion}:{})}:null;
}
/** Try only exact complete local parses; any uncertain boundary is sent to
 * the reviewed semantic contract. No approximate split is executed. */
function localUnlabelledParts(state:State,question:string):FreshScenarioRequest|null{
 const frame=unlabelledScenarioFrame(question);
 if(!frame)return null;
 // Try the existing explicit clause boundaries first, then disjunctions.
 // sourceQuotedClauses also checks nesting, quoted names and exact coverage.
 const candidates=[frame.body.split(/\s*;\s*/u),frame.body.split(/\s+(?:или|либо|против)\s+/iu),frame.body.split(/\s+и\s+/iu)];
 for(const clauses of candidates){
  const parts=clauses.map(quote=>({quote:quote.trim(),body:quote.trim()}));
  if(!sourceQuotedClauses(frame.body,parts.map(p=>({sourceQuote:p.quote})),'alternatives'))continue;
  if(parts.every(p=>localFreshChild(state,p.body)))return {...frame,parts};
 }
 return null;
}
export function localFreshChild(state:State,body:string):Extract<SimpleIntent,{action:'calculate'}>|null{
 // No inherited state, financial operations or goals are available here.
 const isolated:State={...state,history:[],active:null,pending:null,running:null,failure:null};
 const child=fundingOperand(body)?.intent??localLoanIntent(body,isolated)??localCalculatorIntent(body,isolated);
 return child?.action==='calculate'&&child.binding.mode==='new'?child:null;
}
export function consistentFreshReferences(parts:FreshScenarioRequest['parts']){
 const facts=parts.map(p=>fundingOperand(p.body));return facts.every((f,i)=>!f?.repeated||i>0&&f.initial!==null&&facts[i-1]?.initial===f.initial);
}
export function localFreshScenarioIntent(state:State,question:string):Intent|null{
 const req=freshScenarioRequest(question)??localUnlabelledParts(state,question);
 if(!req||state.pending||state.running||!consistentFreshReferences(req.parts))return null;
 const children=req.parts.map(p=>localFreshChild(state,p.body));
 if(children.some(c=>!c))return null;
 return {version:intentVersion,action:'report',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},
  parameters:{steps:req.parts.map((p,i)=>({key:'v'+(i+1),sourceQuote:p.quote,after:[],bindings:[],intent:children[i]!}))}};
}
const fundingKinds=new Set(['deposit','deposit_net','savings_schedule','savings_goal','goal_term','portfolio_cashflow','investment_change']);
/** Shared conditions must have a proven role in every child. Initial
 * capital of savings and a loan principal are not the same role.
 * Unknown/contradictory common conditions are not filled by a model. */
export function freshCommonEdits(kind:string,common:string|undefined){
 if(!common)return [];
 if(!fundingKinds.has(kind))return null;
 const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===kind)?.schema.properties??{}).filter(f=>['initialRubles','principalRubles','months','monthlyAdditionRubles','targetRubles'].includes(f));
 const proof=resolveScalarClarification(common,fields,fields,{},kind);
 if(proof.kind!=='resolved')return null;
 return proof.edits.map(e=>({...e,quote:common}));
}
export function freshChildParameters(child:Extract<SimpleIntent,{action:'calculate'}>,part:string,common:string|undefined):CalculationParameters|null{
 const params=child.parameters;
 if(params.edits.some(e=>e.op!=='set'||e.field==='registrySelection'||!sourceOccurrences(e.quote,part).length))return null;
 const shared=freshCommonEdits(params.calculator,common);
 if(!shared)return null;
 for(const e of shared){
  const other=params.edits.find(edit=>edit.field===e.field);
  if(other&&(other.op!=='set'||!sameScalar(e.field,other.value,e.value)))return null;
 }
 return {...params,edits:[...params.edits,...shared.filter(e=>!params.edits.some(other=>other.field===e.field))]} as CalculationParameters;
}
