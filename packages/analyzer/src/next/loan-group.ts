/** A group of hypothetical loan variants with common terms. All money
 * and rate changes must be explicitly present in the current reply.
 * The compiler independently reconstructs this bounded plan from trusted state. */
import type {LoanInput} from '../calculators.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {localLoanRate} from '../loan-rate-literal.ts';
import {intentVersion} from './intent.ts';
import type {Intent,SimpleIntent,Binding,CalculationParameters} from './intent.ts';
import type {State} from './tasks.ts';
import {contextualRate} from './contextual-rate.ts';
import {foldSource} from './source-literals.ts';

type LoanDraft=Partial<Omit<LoanInput,'kind'>>;
type Edit=Extract<CalculationParameters,{calculator:'loan'}>['edits'][number];
const presentation={format:'auto',detail:'normal'} as const;
const rate=String.raw`\d+(?:[.,]\d{1,2})?\s*(?:%|процент(?:а|ов)?)(?: годовых)?`;
const rateFirst=new RegExp('^(?:ставка\\s+)?('+rate+')[,; ]+сумм(?:а|ы|у)[: ]+(.+)$','u');
const amountFirst=new RegExp('^сумм(?:а|ы|у)[: ]+(.+?)[,; ]+(?:ставка |под )('+rate+')$','u');
const amountOnly=/^(?:сумм(?:а|ы|у)[: ]+)?(.+)$/u;
function amount(literal:string){
 // A short k is a thousand only in an explicitly monetary list, not in
 // dates, account names, quantities or an unlabelled single number.
 const text=literal.trim();
 if(!/^\d[\d ]*(?:[.,]\d{1,2})?\s*(?:[кk]|тыс(?:яч[а-я]*)?\.?|млн\.?|миллион[а-я]*|руб(?:лей|ля|ль)?\.?|₽)$/u.test(text))return null;
 try{
  const minor=BigInt(parseMoneyLiteral(text.replace(/(?<=\d)\s*[кk]$/u,' тыс')));
  return minor>0n&&minor<=1_000_000_000_000_000n?(minor/100n).toString()+'.'+(minor%100n).toString().padStart(2,'0'):null;
 }catch{return null;}
}
function activeGroup(state:State){
 const active=state.history.find(task=>task.handle===state.active);
 return active?.kind==='composed_report'?active.loanGroups??null:null;
}
export function sharedLoanGroupRate(state:State):string|null{
 if(state.pending||state.running||state.failure)return null;
 const groups=activeGroup(state);
 if(!groups||groups.length<2||groups.some(group=>!group.length))return null;
 const inputs=groups.flat(),first=inputs[0]!;
 if(inputs.some(input=>input.prepayments?.length||input.rateChanges?.length||calculatorRublesMinor(input.annualRatePercent)!==calculatorRublesMinor(first.annualRatePercent)))return null;
 return first.annualRatePercent;
}
export function localLoanGroupPlan(question:string,state:State):{intent:Extract<Intent,{action:'report'}>;drafts:LoanDraft[][];parent:string|null}|null{
 if(state.running||state.failure)return null;
 const quote=question.trim(),text=foldSource(quote).replace(/[.!?]+$/u,'').trim();
 if(!text||text.length>1000)return null;
 const make=(binding:Binding,edits:Edit[][],drafts:LoanDraft[][],parent:string|null)=>{
  const intent:Extract<Intent,{action:'report'}>={version:intentVersion,action:'report',binding,presentation,parameters:{steps:edits.map((edits,index)=>({
   key:'s'+(index+1),after:[],bindings:[],intent:{version:intentVersion,action:'calculate',binding:{mode:'new'},parameters:{calculator:'loan',edits},presentation} as SimpleIntent
  }))}};
  return {intent,drafts,parent};
 };
 const pending=state.pending;
 if(pending){
  if(pending.draft.kind!=='loan'||pending.draft.unresolvedFields?.length||pending.draft.input.principalRubles!==undefined||pending.draft.input.months===undefined)return null;
  const prior=pending.draft.input;
  if(prior.prepayments?.length||prior.rateChanges?.length)return null;
  const first=rateFirst.exec(text),last=amountFirst.exec(text);
  const supplied=first?localLoanRate(first[1]!):last?localLoanRate(last[2]!):null;
  if((first||last)&&supplied===null)return null;
  if(supplied!==null&&prior.annualRatePercent!==undefined&&calculatorRublesMinor(supplied)!==calculatorRublesMinor(prior.annualRatePercent))return null;
  const annual=prior.annualRatePercent??supplied;
  if(annual===null||annual===undefined)return null;
  const amounts=first?.[2]??last?.[1]??(prior.annualRatePercent!==undefined?amountOnly.exec(text)?.[1]:undefined);
  if(!amounts)return null;
  const values=amounts.split(/\s+и\s+|,\s+/u).map(amount);
  if(values.length<2||values.length>(prior.payment?5:2)||values.some(v=>v===null)||new Set(values).size!==values.length)return null;
  const edits=values.map(value=>[
   {field:'principalRubles',op:'set',value:value!,quote} as Edit,
   ...(prior.annualRatePercent===undefined?[{field:'annualRatePercent',op:'set',value:annual,quote} as Edit]:[])
  ]);
  return make({mode:'answer',clarification:pending.handle,option:null},edits,
   values.map(value=>[{...structuredClone(prior),principalRubles:value!,annualRatePercent:annual}]),pending.parent);
 }
 const groups=activeGroup(state),previous=sharedLoanGroupRate(state);
 if(!groups||previous===null)return null;
 const next=contextualRate(quote,previous);
 if(next?.kind!=='set')return null;
 return make({mode:'continue',conditions:'pin'},groups.map(()=>[{field:'annualRatePercent',op:'set',value:next.value,quote}]),
  groups.map(group=>group.map(({kind,...input})=>({...input,annualRatePercent:next.value}))),state.active);
}
export function localLoanGroupIntent(question:string,state:State):Intent|null{return localLoanGroupPlan(question,state)?.intent??null;}
