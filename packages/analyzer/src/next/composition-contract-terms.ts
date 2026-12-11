import {parseCalculatorInput} from '../calculators.ts';
import type {LoanInput} from '../calculators.ts';
import type {DepositContractInput} from '../deposit-contract-calculator.ts';
import {foldSource} from './source-literals.ts';
import {canonicalFinancial} from './financial-equality.ts';
import {goalRequestSignal} from './goal-context.ts';
import {compositionReference,explicitFinancialAction,runtimeReportClauses,sourceDependentCompositionSignal} from './independent-composition.ts';
import type {Fact} from '../report.ts';

export type ContractTerms=LoanInput|DepositContractInput;
export const contractFact='verified_contract_terms';
export const contractField='contract';
export const contractLabel='Проверенные условия договора';
export function contractEvidenceSignal(question:string){
 const source=foldSource(question);
 return /договор|договорн\p{L}* услови|услови\p{L}* вклада|кредитн\p{L}* соглашен/u.test(source);
}
export function compositionPlanRequirements(question:string){
 const clauses=runtimeReportClauses(question);
 if(!clauses&&!sourceDependentCompositionSignal(question))return null;
 const goal=goalRequestSignal(question),contract=contractEvidenceSignal(question)&&/услови|проверь|используй|из раздела/iu.test(question);
 if(!goal&&!contract)return null;
 const actions=clauses?.filter(clause=>{
  const text=foldSource(clause);
  if(compositionReference(clause))return true;
  // A question about the contribution or horizon of the same goal can
  // follow its budget details in a separate sentence.
  if(goal&&/^(?:(?:а|и|тогда) )?(?:(?:сколько|как) (?:мне |нужно )?(?:откладывать|копить)(?: в месяц| ежемесячно| на эту цель)?|(?:за какой срок|когда) (?:смогу |удастся )?накопить)[.!?]*$/u.test(text))return false;
  return explicitFinancialAction(clause)||goal&&/^(?:хочу|как|сколько)\s+накоп/u.test(text)||
   contract&&/^(?:проверь|подтверди|зафиксируй)\s+услови/u.test(text);
 })??[];
 return actions.length>=2||sourceDependentCompositionSignal(question)?{goal,contract}:null;
}
export function isContractTerms(input:{kind:string}):input is ContractTerms{
 return input.kind==='loan'||input.kind==='deposit_contract_daily'||input.kind==='deposit_contract_monthly';
}
export function contractScenarioField(terms:ContractTerms){
 return terms.kind==='deposit_contract_daily'?'closingDate':terms.kind==='deposit_contract_monthly'?'elapsedMonths':null;
}
export function contractScenarioMatches(terms:ContractTerms,input:ContractTerms){
 if(terms.kind!==input.kind)return false;
 const field=contractScenarioField(terms);
 const fixed=(value:ContractTerms)=>Object.fromEntries(Object.entries(value).filter(([key])=>key!==field));
 return canonicalFinancial(fixed(terms))===canonicalFinancial(fixed(input));
}
export function validContractTerms(terms:ContractTerms){
 try{return isContractTerms(terms)&&canonicalFinancial(parseCalculatorInput(terms))===canonicalFinancial(terms);}
 catch{return false;}
}
export function contractTermsFact(index:number):Fact{
 return {ref:'s'+index+'.'+contractFact,label:contractLabel,value:'Условия из запроса',display:'Условия из запроса',unit:'text'};
}
