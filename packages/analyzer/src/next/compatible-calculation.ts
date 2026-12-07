/** Explicit change of the unknown within a financial formula family.
 * Identical field names across unrelated calculators are NOT compatibility.
 * Only source inputs, never result metrics or ledger guesses, are inherited. */
import {calculatorCapabilities,defaultDepositMonthlyAdditionRubles} from '../calculators.ts';
import {resolveScalarClarification,sameScalar} from './clarification-scalars.ts';
import type {ScalarResolution} from './clarification-scalars.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {intentVersion} from './intent.ts';
import type {Binding,Intent,CalculationParameters} from './intent.ts';
import type {GeneralCalculatorKind} from './calculation.ts';
import type {State} from './tasks.ts';
type Pair={from:GeneralCalculatorKind;to:GeneralCalculatorKind;fields:readonly string[]};
const savings=['targetRubles','initialRubles','annualRatePercent'] as const;
const deposit=['principalRubles','annualRatePercent','months','capitalization','monthlyAdditionRubles'] as const;
const loan=['annualRatePercent','monthlyPaymentRubles'] as const;
export const compatibleCalculationPairs:readonly Pair[]=[
 {from:'savings_goal',to:'goal_term',fields:savings},{from:'goal_term',to:'savings_goal',fields:savings},
 {from:'deposit',to:'deposit_net',fields:deposit},{from:'deposit_net',to:'deposit',fields:deposit},
 {from:'loan_term',to:'loan_capacity',fields:loan},{from:'loan_capacity',to:'loan_term',fields:loan},
];
const targets:Record<string,GeneralCalculatorKind>={
 'срок накопления':'goal_term','срок достижения цели':'goal_term','ежемесячный взнос на цель':'savings_goal','взнос к цели':'savings_goal',
 'чистый доход по вкладу':'deposit_net','вклад после налога и комиссий':'deposit_net','вклад до налогов и комиссий':'deposit','вклад':'deposit',
 'доступная сумма кредита':'loan_capacity','доступную сумму кредита':'loan_capacity','сумма кредита по платежу':'loan_capacity','сумму кредита по платежу':'loan_capacity','кредит под заданный платеж':'loan_capacity',
 'срок погашения кредита':'loan_term','срок кредита':'loan_term',
};
export function compatibleSwitchRequest(question:string){
 const q=foldSource(question).replace(/^без ии[.!?;,:]\s*/u,'').replace(/[.!?]+$/u,'');
 const prefix=/^(?:с теми же условиями|сохрани общие условия[,;]?)\s+(?:посчитай|рассчитай)\s+([^:;]+?)(?:\s*:\s*(.+))?$/u.exec(q);
 if(!prefix)return null;
 return {target:targets[prefix[1]!.trim()]??null,body:prefix[2]?.trim()??''};
}
export function compatibleSwitchPlan(state:State,question:string){
 const request=compatibleSwitchRequest(question);
 if(!request||!request.target||state.running)return null;
 const active=state.history.find(t=>t.handle===(state.pending?.parent??state.active));
 // Never extract a calculation from a goal, a composed report or a
 // registry-derived scenario. Their semantics need their own continuation.
 const source=state.pending?.draft.kind==='calculation'?state.pending.draft:!state.pending&&active?.kind==='calculation'&&!active.goal&&!active.obligationSource?active:null;
 if(!source||source.input.registrySelection!==undefined||source.unresolvedFields?.length||active?.kind==='calculation'&&(active.goal||active.obligationSource))return null;
 const pair=compatibleCalculationPairs.find(p=>p.from===source.calculator&&p.to===request.target);
 if(!pair)return null;
 const input:Record<string,unknown>={};
 for(const field of pair.fields)if(source.input[field]!==undefined)input[field]=structuredClone(source.input[field]);
 // Zero default is the established deposit formula, not a copied fee or tax.
 if(pair.from==='deposit'&&input.monthlyAdditionRubles===undefined)input.monthlyAdditionRubles=defaultDepositMonthlyAdditionRubles;
 const fields=Object.keys(calculatorCapabilities.find(c=>c.kind===pair.to)?.schema.properties??{}).filter(f=>f!=='kind');
 const missing=calculatorCapabilities.find(c=>c.kind===pair.to)!.requiredFields.filter(f=>input[f]===undefined);
 const resolution:ScalarResolution=request.body?resolveScalarClarification('измени '+request.body,fields,missing,input,pair.to):{kind:'resolved',edits:[]};
 const binding:Binding=state.pending?{mode:'answer',clarification:state.pending.handle,option:null}:{mode:'continue',conditions:'pin'};
 return {calculator:pair.to,input,fields,missing,resolution,binding,parent:active?.kind==='calculation'?active.handle:null};
}
export function localCompatibleSwitch(state:State,question:string):Intent|null{
 const plan=compatibleSwitchPlan(state,question);
 if(!plan||plan.resolution.kind!=='resolved')return null;
 return {version:intentVersion,action:'calculate',binding:plan.binding,presentation:{format:'auto',detail:'normal'},
  parameters:{calculator:plan.calculator,edits:plan.resolution.edits.map(edit=>({...edit,quote:question.trim()}))} as CalculationParameters};
}
export function validatesCompatibleSwitch(plan:NonNullable<ReturnType<typeof compatibleSwitchPlan>>,intent:Extract<Intent,{action:'calculate'}>,question:string){
 const b=intent.binding,wanted=plan.binding;
 const matches=wanted.mode==='answer'?b.mode==='answer'&&b.clarification===wanted.clarification&&b.option===null:b.mode==='continue'&&b.conditions==='pin';
 if(intent.parameters.calculator!==plan.calculator||!matches||plan.resolution.kind==='conflict')return false;
 if(intent.parameters.edits.some(edit=>edit.op!=='set'||!plan.fields.includes(edit.field)))return false;
 if(plan.resolution.kind==='resolved')return plan.resolution.edits.length===intent.parameters.edits.length&&plan.resolution.edits.every(a=>intent.parameters.edits.some(e=>e.op==='set'&&e.field===a.field&&sameScalar(a.field,a.value,e.value)));
 // Free wording still needs reviewed evidence. Do not copy the whole old
 // context as new evidence, or accept a literal from the tool's name.
 const body=compatibleSwitchRequest(question)?.body;
 return !!body&&intent.parameters.edits.length>0&&intent.parameters.edits.every(e=>e.op==='set'&&foldSource(e.quote)!==foldSource(question)&&sourceOccurrences(e.quote,body).length>0);
}
