import {provedSavedComparison} from '../../../packages/analyzer/src/next/saved-scenario-comparison.ts';
import {independentlyBoundGoal,goalConditions} from '../../../packages/analyzer/src/next/goal-condition-proof.ts';
import {isDeepStrictEqual} from 'node:util';
import {calculatorFieldLabel} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {registeredScalarValue,sameScalar} from '../../../packages/analyzer/src/next/clarification-scalars.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import type {Understanding} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompiledTask,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
export type ReviewRisk='dependent_graph'|'alternative_assignment'|'formula_semantics'|'scope_comparison'|'proposal_effect'|'source_terms'|'source_role_collision'|'referenced_scope'|'concept_explanation'|'compound_scope'|'grouping_vs_filter'|'exclusion_scope'|'compounding_vs_contribution'|'terminal_scope_conflict';
type Decision={kind:'proved';rule:'source_goal_roles_v1'|'source_calculator_edits_v1'|'saved_pair_metric_v1'|'fresh_operand_terms_v1'}|{kind:'review';reason:ReviewRisk}|{kind:'clarify';field:'reference'|'task'|'dependency'|'unit';quote:string|null};
// The interpreter may choose the active calculator and segment named changes.
 // Check each unit-bearing literal with its registered parser, and independently
 // verify ALL unedited state fields against the active same-scope parent.
export function pinnedScalarChanges(q:string,s:State,i:Intent|null,t:Extract<NonNullable<CompiledTask['preparation']>,{status:'ready'}>['task']|null){
 if(!t||t.kind!=='calculation'||i?.action!=='calculate'||i.binding.mode!=='continue'||i.binding.conditions!=='pin'||s.pending||s.running||s.failure
  ||i.presentation.format!=='auto'||i.presentation.detail!=='normal'||t.parent!==s.active||i.parameters.calculator!==t.input.kind)return false;
 const a=s.history.find(x=>x.handle===s.active);if(a?.kind!=='calculation'||a.calculator!==t.input.kind||a.goal||a.obligationSource||a.unresolvedFields?.length)return false;
 const lead=/^(?:в (?:прежнем|предыдущем|этом) расчете|для (?:прошлого|предыдущего|этого) расчета)[:,]?\s+/u;
 const original=foldSource(q).replace(/[.!?]+$/u,'');if(!lead.test(original))return false;
 const phrases=original.replace(lead,'').split(/;\s*|,\s+(?:и )?/u),es=i.parameters.edits;
 if(!es.length||phrases.length!==es.length||new Set(es.map(e=>e.field)).size!==es.length)return false;
 const values={...a.result.input} as Record<string,unknown>,result=t.input as Record<string,unknown>;
 for(const edit of es){
  if(edit.op!=='set'||typeof edit.value==='object')return false;
  const label=calculatorFieldLabel(a.calculator,edit.field);if(!label)return false;
  const index=phrases.findIndex(x=>x.startsWith(label+' ')||x.startsWith(label+':')||x.startsWith(label+'='));
  if(index<0)return false;const clause=phrases.splice(index,1)[0]!;
  const literal=clause.slice(label.length).replace(/^[ :=]+/u,'').replace(/^(?:будет|составит) /u,'');
  if(![literal,clause].includes(foldSource(edit.quote)))return false;
  const v=registeredScalarValue(a.calculator,edit.field,literal,true);
  if(v===null||!sameScalar(edit.field,v,edit.value)||!sameScalar(edit.field,v,result[edit.field]))return false;
  values[edit.field]=result[edit.field];
 }
 return !phrases.length&&isDeepStrictEqual(values,result);
}
/** Owner-visible rule: no implicit !verified => paid model. Compilation and
 * access are prior gates, not semantic proof. The code controls eligible risks. */
export function conditionRoute(q:string,s:State,r:Understanding,c:CompiledTask|null):Decision{
 const i=r.intent,p=c?.preparation,t=p?.status==='ready'?p.task:null;
 const text=foldSource(q),review=(reason:ReviewRisk):Decision=>({kind:'review',reason});
 if(pinnedScalarChanges(q,s,i,t))return {kind:'proved',rule:'source_calculator_edits_v1'};
 if(i?.action==='goal'&&i.binding.mode==='new'&&!s.pending&&!s.running&&i.presentation.format==='auto'&&i.presentation.detail==='normal'
  &&independentlyBoundGoal(q,i.parameters)){
  const draft=t?.kind==='calculation'?t.goal?.draft:p?.status==='waiting'&&p.state.pending?.draft.kind==='goal'?p.state.pending.draft:null;
  const facts=goalConditions(q)?.facts;
  if(draft&&facts?.length&&Object.keys(draft.values).length===facts.length&&facts.every(f=>{
   const v=draft.values[f.field];return f.field==='months'||f.field==='incomeBasis'?v===f.value:
    typeof v==='string'&&typeof f.value==='string'&&calculatorRublesMinor(v)===calculatorRublesMinor(f.value);
  })&&draft.purpose===(i.parameters.purpose??'накопления')&&(!t||t.parent===null))return {kind:'proved',rule:'source_goal_roles_v1'};
 }
 if(!i&&r.relevance==='ambiguous'&&/(?:вклад|кредит)/u.test(text)&&/\d/u.test(text)&&/%/u.test(text)&&/месяц|лет|год/u.test(text))return review('terminal_scope_conflict');
 if(i?.action==='calculate'&&/капитализац/u.test(text)&&/пополнени[яй]|пополня/u.test(text))return review('compounding_vs_contribution');
 // A pending multi-section graph can bind an answer to a downstream result,
 // even when the new utterance quotes only the missing monetary fact.
 if(s.pending?.draft.kind==='composed_report'&&i?.binding.mode==='answer'&&i.binding.clarification===s.pending.handle)return review('dependent_graph');
 if(i?.action==='calculate'&&p?.status==='waiting'&&i.parameters.edits.filter(e=>e.field.endsWith('Rubles')).length>1&&
  /(?:цен[ау]|стоимость)/u.test(text)&&/(?:первоначальн|собственн).*взнос/u.test(text))return review('source_role_collision');
 const pairedSource=i?.action==='report'?i.parameters.steps.map(step=>foldSource(step.sourceQuote??'')).filter(Boolean):[];
 const disjoint=pairedSource.length>=2&&new Set(pairedSource).size===pairedSource.length&&pairedSource.every(v=>text.includes(v)&&text.indexOf(v)===text.lastIndexOf(v)&&pairedSource.every(w=>w===v||!w.includes(v)));
 const graphSignal=disjoint||/(?:затем|потом|после|вариант|сценари|результат|шаг|отдельн|раздел|а также|пересчита|сравни|сопоставь| и |, а |либо| или )/u.test(text);
 if(graphSignal&&i?.action==='report'&&(i.parameters.steps.some(st=>st.after.length||st.bindings.length)||i.parameters.revision))return review('dependent_graph');
 if(graphSignal&&i?.action==='report'&&i.parameters.steps.length>1)return review('alternative_assignment');
 if(i?.action==='calculate'&&i.parameters.calculator==='financial_expression'&&/(?:формул|процент|дол[яию]|округл|раздели|умнож|вычти|[+*/×÷−=%]|минус|плюс|разниц)/u.test(text))return review('formula_semantics');
 if(i?.action==='compare'){
  if(provedSavedComparison(q,s,i,t))return {kind:'proved',rule:'saved_pair_metric_v1'};
  const ids=i.parameters.scenarios;
  if(ids.length>1&&new Set(ids).size===ids.length&&s.history.some(x=>x.kind==='read'&&ids.includes(x.handle))&&/(?:категори|счет|расход|доход|период|эти|предыдущ)/u.test(text))return review('scope_comparison');
  // A results-only comparison of references to a single saved report and its
  // children can require a semantic scope decision; numbers alone are not risk.
  if(ids.length>=2&&new Set(ids).size===ids.length&&p?.status==='ready'&&
   ids.every(h=>/^(t[1-9]\d*)_v[1-9]\d*$/u.test(h)&&s.history.some(a=>a.handle===h.split('_')[0]&&a.kind==='composed_report'))&&
   /(?:вариант|сценари|результат)/u.test(text))return review('referenced_scope');
  return {kind:'clarify',field:'reference',quote:null};
 }
 if(i?.action==='read'&&(i.parameters.groupFilter||i.parameters.rowSelection||i.parameters.comparison&&i.parameters.comparison!=='none'))return review('scope_comparison');
 if(i?.action==='propose'&&/(?:добав|измен|исправ|переимен|объедин|постав|назнач|установ|убер|исключ|комментар|созда|предлож|замени)/u.test(text))return review('proposal_effect');
 if((i?.action==='source'||i?.action==='contract')&&/(?:ставк|услови|тариф|договор|курс|инфляц|источник|рыночн|ипотек|облигаци)/u.test(text))return review('source_terms');
 if(i?.action==='goal'&&/(?:ипотек|первоначальн|цен[ау] (?:квартиры|покупки)|до налогов)/u.test(text))return review('source_role_collision');
 if(i?.action==='explain'&&p?.status==='explanation')return review(p.subject.kind==='concept'?'concept_explanation':'referenced_scope');
 if((i?.binding.mode==='continue'||i?.binding.mode==='answer'||i?.binding.mode==='reference')&&
  ((s.pending||s.history.length>1)&&/(?:прежн|предыдущ|остальн|этот|этом|тот же|того же|об[ае]|вариант|сравни|вместо|снова|вернись)/u.test(text)
   ||i.action==='report'&&i.parameters.revision&&graphSignal))return review('referenced_scope');
 if(/(?:отдельно|одновременно|при условии|если|сравни|сопоставь|но не|за исключением|кроме|затем|а также|и объясни|и поясни)/u.test(text))return review('compound_scope');
 if(i?.action==='read'&&/(?:^|\s)(?:без|исключая|не считая)(?=\s)/u.test(text))return review('exclusion_scope');
 if(i?.action==='read'&&i.parameters.grouping&&i.parameters.grouping!=='none'&&/(?:групп|по категори|по магазин|по счет|по банк|по дням)/u.test(text))return review('grouping_vs_filter');
 if(i?.action==='read'&&i.parameters.conditions.length>1){
  const roles=new Set(i.parameters.conditions.map(c=>c.field));if(roles.has('bank')&&(roles.has('categories')||roles.has('merchant')))return review('source_role_collision');
 }
 const field=p?.status==='waiting'&&p.missing.some(v=>/months|rate|amount|principal|unit/i.test(v))?'unit':s.pending?'reference':'task';
 const remaining=i?.action==='goal'?goalConditions(q)?.residual.find(x=>x.length>2):undefined;
 const ix=remaining?q.toLocaleLowerCase('ru').indexOf(remaining):-1;
 return {kind:'clarify',field:ix>=0?'dependency':field,quote:ix>=0&&remaining?q.slice(ix,ix+remaining.length).slice(0,120):null};
}
