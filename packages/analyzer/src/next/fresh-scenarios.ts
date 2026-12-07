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
export const scenarioCriteria=['ending','net_result','gross_income','interest_cost','total_paid','goal_months','goal_contribution'] as const;
export type ScenarioCriterion=typeof scenarioCriteria[number];
const criterionWords:Record<string,ScenarioCriterion>={
 'по итоговой сумме':'ending','по чистому доходу':'net_result','по начисленным процентам':'gross_income',
 'по переплате':'interest_cost','по общей сумме выплат':'total_paid',
 'по сроку достижения цели':'goal_months','по ежемесячному взносу':'goal_contribution'
};
export function scenarioCriterionFromPhrase(phrase:string):ScenarioCriterion|null{
 const key=foldSource(phrase);return Object.hasOwn(criterionWords,key)?criterionWords[key]!:null;
}
const header=/^(?:без ии[.!?;,:]\s*)?(?:сравни(?:те)?|рассчитай(?:те)?|посчитай(?:те)?)\s+(?:новые|самостоятельные)\s+(?:варианты|сценарии)(?:\s+(по [^:]+))?\s*:\s*/iu;
export function freshScenarioSignal(question:string){
 const q=question.trim(),head=header.exec(q);
 if(!head)return false;
 // Keep the existing scalar branch grammar for unnumbered changes to a
 // current calculation. A self-contained fresh request has explicit spans.
 return /самостоятельные/iu.test(head[0])||!!head[1]||/^(?:общие условия\s*:|(?:вариант|сценарий)\s+\d+\s*:)/iu.test(q.slice(head[0].length));
}
export type FreshScenarioRequest={parts:{quote:string;body:string}[];common?:string;criterion?:ScenarioCriterion};
export function freshScenarioRequest(question:string):FreshScenarioRequest|null{
 const q=question.trim(),head=header.exec(q);
 if(!head||q.length>2000)return null;
 const criterion=head[1]?scenarioCriterionFromPhrase(head[1]):undefined;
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
export function localFreshChild(state:State,body:string):Extract<SimpleIntent,{action:'calculate'}>|null{
 // No inherited state, financial operations or goals are available here.
 const isolated:State={...state,history:[],active:null,pending:null,running:null,failure:null};
 const child=localLoanIntent(body,isolated)??localCalculatorIntent(body,isolated);
 return child?.action==='calculate'&&child.binding.mode==='new'?child:null;
}
export function localFreshScenarioIntent(state:State,question:string):Intent|null{
 const req=freshScenarioRequest(question);
 if(!req||state.pending||state.running)return null;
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
