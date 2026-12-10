/** A deterministic reader only proves fully consumed, supported contracts.
 * The compiler re-reads the exact source and current authenticated history.
 * No generated edits or quotes purport to be previously supplied conditions. */
import {advancedDepositRequest} from './advanced-deposit-close.ts';
import {parseCalculatorInput} from '../calculators.ts';
import {isDepositContractKind} from '../deposit-contract-calculator.ts';
import {foldSource} from './source-literals.ts';
import {localOnlyQuestion} from './local-only.ts';
import {explicitNewTaskBody} from './independent-composition.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent,Binding} from './intent.ts';
import type {State} from './tasks.ts';
const decimal=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
export function localDepositContractProof(question:string,state:State){
 if(state.running)return null;
 const text=localOnlyQuestion(question)??question;
 const fresh=explicitNewTaskBody(text),source=fresh??text;
 const prior=/^(?:рассчитай|посчитай) досрочное закрытие (?:предыдущего|сохраненного) вклада по месячной модели:/u.test(foldSource(source));
 if(prior&&(fresh!==null||state.pending||state.failure||!state.active)||!fresh&&state.pending)return null;
 const request=advancedDepositRequest(source,state);
 if(!request||request.kind==='missing')return null;
 const p=request.input;
 const common={principalRubles:decimal(p.principalMinor),closePolicy:p.early.kind,paidInterestRubles:decimal(p.paidMinor),feesRubles:decimal(p.feesMinor),taxRubles:decimal(p.taxMinor)};
 try{
  const raw=request.kind==='ready'?{
   ...common,kind:'deposit_contract_monthly',months:request.input.months,elapsedMonths:request.input.elapsedMonths,
   capitalizationType:request.input.capitalization?'monthly':'none',
   rateSchedule:request.input.rates.map(e=>({month:e.month,annualRatePercent:decimal(e.annualRateBps)})),
   contributionSchedule:request.input.additions.map(e=>({month:e.month,amountRubles:decimal(e.minor)})),
   ...(request.input.early.kind==='recalculate'?{closeRatePercent:decimal(request.input.early.annualRateBps),closeCapitalization:request.input.early.capitalization?'monthly':'none'}:{}),
  }:{
   ...common,kind:'deposit_contract_daily',openingDate:request.input.opening,maturityDate:request.input.maturity,closingDate:request.input.closing,
   dayBasis:request.input.basis,accrualRounding:request.input.rounding,capitalizationType:request.input.capitalization,
   rateSchedule:request.input.rates.map(e=>({date:e.date,annualRatePercent:decimal(e.annualRateBps)})),
   contributionSchedule:request.input.additions.map(e=>({date:e.date,amountRubles:decimal(e.minor)})),
   withdrawalSchedule:request.input.withdrawals.map(e=>({date:e.date,amountRubles:decimal(e.minor)})),
   ...(request.input.early.kind==='recalculate'?{closeRatePercent:decimal(request.input.early.annualRateBps),closeCapitalization:request.input.early.capitalization}:{}),
  };
  const input=parseCalculatorInput(raw);
  if(!isDepositContractKind(input.kind))return null;
  const parent=prior?state.active:null;
  const binding:Binding=parent?{mode:'reference',handle:parent,conditions:'pin'}:{mode:'new'};
  const intent:SimpleIntent={version:intentVersion,action:'calculate',binding,parameters:{calculator:input.kind,edits:[]},presentation:{format:'auto',detail:'normal'}};
  return {input,intent,parent};
 }catch{return null;}
}
