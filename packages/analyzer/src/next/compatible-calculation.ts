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
type Pair={from:GeneralCalculatorKind;to:GeneralCalculatorKind;fields:readonly string[];omit:readonly string[];withoutContributions?:true};
const savings=['targetRubles','initialRubles','annualRatePercent'] as const;
const deposit=['principalRubles','annualRatePercent','months','capitalization'] as const;
const depositWithContributions=[...deposit,'monthlyAdditionRubles'] as const;
const earlyFields=['elapsedMonths','earlyRatePercent','earlyCapitalization','feesRubles'] as const;
const loan=['annualRatePercent','monthlyPaymentRubles'] as const;
/** Each edge declares the old independent variable and other deliberately
 * discarded conditions. No shared field-name inference and no loss of an
 * unlisted condition (e.g. a variable-rate schedule). */
export const compatibleCalculationPairs:readonly Pair[]=[
 {from:'savings_goal',to:'goal_term',fields:savings,omit:['months']},
 {from:'goal_term',to:'savings_goal',fields:savings,omit:['monthlyAdditionRubles']},
 {from:'deposit',to:'deposit_net',fields:depositWithContributions,omit:[]},
 {from:'deposit_net',to:'deposit',fields:depositWithContributions,omit:['taxRubles','feesRubles']},
 {from:'deposit',to:'deposit_early_close',fields:deposit,omit:['monthlyAdditionRubles'],withoutContributions:true},
 {from:'deposit_net',to:'deposit_early_close',fields:deposit,omit:['monthlyAdditionRubles','taxRubles','feesRubles'],withoutContributions:true},
 {from:'deposit_early_close',to:'deposit',fields:deposit,omit:earlyFields},
 {from:'deposit_early_close',to:'deposit_net',fields:deposit,omit:earlyFields},
 {from:'loan_term',to:'loan_capacity',fields:loan,omit:['principalRubles']},
 {from:'loan_capacity',to:'loan_term',fields:loan,omit:['months']},
];
const targets:Record<string,GeneralCalculatorKind>={
 'срок накопления':'goal_term','срок достижения цели':'goal_term','ежемесячный взнос на цель':'savings_goal','взнос к цели':'savings_goal',
 'чистый доход по вкладу':'deposit_net','доход по вкладу после налогов и комиссий':'deposit_net','вклад после налога и комиссий':'deposit_net','вклад после налогов и комиссий':'deposit_net',
 'вклад до налогов и комиссий':'deposit','вклад':'deposit','валовой доход по вкладу':'deposit',
 'досрочное закрытие вклада':'deposit_early_close','досрочное расторжение вклада':'deposit_early_close','закрытие вклада раньше срока':'deposit_early_close',
 'доступная сумма кредита':'loan_capacity','доступную сумму кредита':'loan_capacity','сумма кредита по платежу':'loan_capacity','сумму кредита по платежу':'loan_capacity','кредит под заданный платеж':'loan_capacity',
 'срок погашения кредита':'loan_term','срок кредита':'loan_term',
};
export function compatibleSwitchRequest(question:string){
 const q=foldSource(question).replace(/^без ии[.!?;,:]\s*/u,'').replace(/[.!?]+$/u,'');
 const prefix=/^(?:(?:а )?теперь[, ]+)?(?:с теми же условиями|при тех же условиях|на тех же условиях|сохрани(?:те)? общие условия)(?:[,;]?\s+и)?[,;]?\s+(?:посчитай(?:те)?|рассчитай(?:те)?)\s+([^:;]+?)(?:\s*:\s*(.+))?$/u.exec(q);
 const suffix=/^(?:(?:а )?теперь[, ]+)?(?:посчитай(?:те)?|рассчитай(?:те)?)\s+([^:;]+?)\s+(?:с теми же условиями|при тех же условиях|на тех же условиях|сохраняя общие условия)(?:\s*:\s*(.+))?$/u.exec(q);
 const match=prefix??suffix;
 if(!match)return null;
 const label=match[1]!.trim();
 const target=Object.hasOwn(targets,label)?targets[label]:undefined;
 // Other financial tasks with pinned conditions still use their ordinary
 // report/semantic route. The compiler independently disallows incompatible
 // calculation continuation; this recognizer is not a universal task parser.
 return target?{target,body:match[2]?.trim()??''}:null;
}
function preservesSourceConditions(pair:Pair,input:Readonly<Record<string,unknown>>){
 const accounted=new Set([...pair.fields,...pair.omit]);
 if(Object.entries(input).some(([field,value])=>value!==undefined&&!accounted.has(field)))return false;
 if(pair.withoutContributions){
  // The early-close formula cannot represent positive contributions.
  // Only an explicit zero or the ordinary deposit's defined zero default
  // is equivalent; a missing required field of deposit_net is not.
  const contributions=input.monthlyAdditionRubles;
  if(contributions===undefined)return pair.from==='deposit';
  if(!sameScalar('monthlyAdditionRubles',contributions,'0'))return false;
 }
 return true;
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
 if(!pair||!preservesSourceConditions(pair,source.input))return null;
 const input:Record<string,unknown>={};
 for(const field of pair.fields)if(source.input[field]!==undefined)input[field]=structuredClone(source.input[field]);
 // Zero default is the established deposit formula, not a copied fee or tax.
 if(pair.fields.includes('monthlyAdditionRubles')&&pair.from==='deposit'&&input.monthlyAdditionRubles===undefined||
    pair.from==='deposit_early_close'&&(pair.to==='deposit'||pair.to==='deposit_net'))
  input.monthlyAdditionRubles=defaultDepositMonthlyAdditionRubles;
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
 if(new Set(intent.parameters.edits.map(edit=>edit.field)).size!==intent.parameters.edits.length||
    intent.parameters.edits.some(edit=>edit.op!=='set'||!plan.fields.includes(edit.field)))return false;
 if(plan.resolution.kind==='resolved')return plan.resolution.edits.length===intent.parameters.edits.length&&plan.resolution.edits.every(a=>intent.parameters.edits.some(e=>e.op==='set'&&e.field===a.field&&sameScalar(a.field,a.value,e.value)));
 // Free wording still needs reviewed evidence. Do not copy the whole old
 // context as new evidence, or accept a literal from the tool's name.
 const body=compatibleSwitchRequest(question)?.body;
 return !!body&&intent.parameters.edits.length>0&&fullSwitchEvidence(body,intent.parameters.edits.map(e=>e.op==='set'?e.quote:''));
}

/** Unrecognized wording can be interpreted by the reviewed semantic route,
 * but the evidence must cover the whole new-condition clause, not merely
 * a convenient literal. No overlap, duplicated positions or ignored action. */
export function fullSwitchEvidence(body:string,quotes:readonly string[]){
 const source=foldSource(body);
 const unique=[...new Set(quotes.map(foldSource))];
 if(!source||!unique.length||unique.length>8||unique.some(q=>!q))return false;
 const spans=unique.map(q=>sourceOccurrences(q,source));
 if(spans.some(s=>s.length!==1))return false;
 const ordered=spans.map(s=>s[0]!).sort((a,b)=>a.start-b.start);
 let cursor=0;
 for(const span of ordered){
  if(span.start<cursor)return false;
  const gap=source.slice(cursor,span.start);
  if(cursor===0?gap.trim()!=='':!/^(?:\s+|[,;]\s*)(?:и\s+)?$/u.test(gap))return false;
  if(cursor>0&&/^\d/u.test(source.slice(span.start))&&/\d$/u.test(source.slice(0,cursor))&&/^,\s*$/u.test(gap))return false;
  cursor=span.end;
 }
 return /^[\s.!?]*$/u.test(source.slice(cursor));
}
