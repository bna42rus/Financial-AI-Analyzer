import type {PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {reconcile} from '../../../packages/finance-core/src/graph.ts';
import {effective,operationDay} from '../../../packages/finance-core/src/model.ts';
import {applyRules,ruleMatches,validateRule} from '../../../packages/finance-core/src/rules.ts';
import type {Rule} from '../../../packages/finance-core/src/rules.ts';
import {categoryTargets} from '../../../packages/finance-core/src/catalog/generated/activity-v1.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {ChangeError} from '../../../packages/analyzer/src/assistant-changes.ts';
import type {ChangeInspection} from '../../../packages/analyzer/src/next/local-change.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {fullCalendarMonths} from '../../../packages/finance-core/src/monthly-flow-evidence.ts';
import {isExactPeriodLiteral,periodExpression} from '../../../packages/analyzer/src/next/period.ts';
import {periodLiteral} from '../../../packages/analyzer/src/task-literals.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {loadFinance,prepareFinance,previewFinance} from './finance.ts';
import {currentAssistantAnswer,currentAssistantSelection} from './assistant-changes.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {historicalRuleCandidates} from './finance-rules.ts';
import {operationsDataset} from './operations.ts';
import {purchaseAnalytics} from './analyzer-next-purchase-analysis.ts';
import {readStatementCoverage} from './import-statement-coverage.ts';
import {maxStatementCoverageDays} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {LedgerAdditionalEvidence} from './analyzer-next-extended-ledger.ts';
import {readNativePurchaseEvidence} from './analyzer-native-evidence.ts';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations.ts';

const labels:Record<keyof Rule['conditions'],string>={merchantEquals:'магазин',merchantContains:'фрагмент названия магазина',descriptionContains:'описание платежа',accountId:'счёт',bankId:'банк',counterpartyId:'контрагент',bankCounterpartyId:'банковская привязка',counterpartyBankIdentity:'банковское соответствие',direction:'направление платежа',kind:'тип операции',amountFromMinor:'нижняя граница суммы',amountThroughMinor:'верхняя граница суммы',currency:'валюта'};

function operationSample(ids:string[],{graph,categoryOperations}:Awaited<ReturnType<typeof loadFinance>>){
 const byId=new Map(graph.operations.map(operation=>[operation.id,operation]));
 const names=new Map(categoryOperations.map(op=>[op.id,op.merchant]));
 return ids.slice(0,8).map(id=>{
  const op=byId.get(id);
  if(!op)return 'операция';
  const fact=effective(op);
  return `${operationDay(fact.operationDate)}, ${names.get(op.id)||'операция'}, ${factDisplay(fact.amountMinor,'money')}`;
 }).join('. ');
}

export async function inspectAnalyzerChange(db:PoolClient,userId:string,inspection:ChangeInspection,sourceAnswerId:string|null,calendar:{now:Date;timezone:string;currentDate:string},global:OperationsFilter={}){
 if(inspection.kind==='purchase_analysis'){
  const dataset=await operationsDataset(db,userId);
  const scope='scopeFilter'in inspection?inspection.scopeFilter:global;
  const evidence:LedgerAdditionalEvidence={asOf:calendar.currentDate};
  if(inspection.analysis==='native_currency')evidence.native=await readNativePurchaseEvidence(db,userId);
  if(inspection.analysis==='loan_modes'){
   const {graph}=await loadFinance(db,userId);
   const projection=(mode:'cashflow'|'economic')=>{
    const hypothetical={...graph,loanMode:mode,accounts:graph.accounts.map(a=>({...a,loanMode:mode}))};
    const projected=reconcile(hypothetical),byId=new Map(projected.operations.map(p=>[p.id,p]));
    const active=new Set(projected.links.filter(l=>l.active).map(l=>l.id)),activeLinks=graph.links.filter(l=>active.has(l.id)),kinds=new Map(activeLinks.map(l=>[l.id,l.kind])),linked=new Set(activeLinks.flatMap(l=>[l.sourceId,l.targetId]));
    const types=new Map(graph.components.map(c=>[c.id,c.type]));
    return dataset.operations.map(row=>{const p=byId.get(row.id)!;return {...row,...p,componentTypes:Object.fromEntries(p.parts.flatMap(part=>part.componentId?[[part.componentId,types.get(part.componentId)!]]:[])),allocationKinds:Object.fromEntries(p.parts.flatMap(part=>part.basis).filter(id=>kinds.has(id)).map(id=>[id,kinds.get(id)!])),linked:linked.has(row.id)};});
   };
   evidence.loanModes={cashflow:projection('cashflow'),economic:projection('economic')};
  }
  if(['statement_gaps','income_stability','income_floor','quarter_coverage','abnormal_categories','result_reliability'].includes(inspection.analysis)&&'period'in inspection){
   const periods=[inspection.period,...(inspection.comparison?[inspection.comparison]:[])];
   let from=periods.map(p=>p.from).sort()[0]!;const through=periods.map(p=>p.through).sort().at(-1)!;
   if(inspection.analysis==='abnormal_categories'){
    const d=new Date(from.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-3);from=d.toISOString().slice(0,10);
   }
   const end=through>calendar.currentDate?calendar.currentDate:through;
   const days=(Date.parse(end)-Date.parse(from))/86400000+1;
   if(days>=1&&days<=maxStatementCoverageDays)evidence.coverage=await readStatementCoverage(db,userId,dataset,{from,through:end},scope.calendarBasis??'operation');
  }
  if('before'in inspection&&inspection.coveredComparison&&inspection.after.through<=calendar.currentDate){
   const from=inspection.before.from,through=inspection.after.through;
   if((Date.parse(through)-Date.parse(from))/86400000+1<=maxStatementCoverageDays)evidence.coverage=await readStatementCoverage(db,userId,dataset,{from,through});
  }
  return purchaseAnalytics(inspection,scope,{catalog:dataset.state,rows:dataset.operations,links:dataset.links,activeLinkIds:new Set(dataset.state.links.filter(link=>link.active).map(link=>link.id)),evidence});
 }
 const state=await prepareFinance(db,userId);
 if(inspection.kind==='recurring_selection'){
  const answer=await currentAssistantAnswer(db,userId,sourceAnswerId,state);
  if(answer.query.options?.purpose!=='recurring'||!answer.analysis?.recurring)throw new ChangeError('ASSISTANT_RECURRING_SCOPE_REQUIRED');
  const entries=inspection.names.map(name=>{
   const matches=answer.analysis!.recurring!.filter(entry=>foldSource(entry.merchant)===foldSource(name));
   if(matches.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
   return matches[0]!;
  });
  if(new Set(entries.map(entry=>entry.merchant)).size!==entries.length)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const money=(minor:string|bigint)=>factDisplay(String(minor),'money');
  const list=entries.map(entry=>`${entry.merchant} — ${entry.estimate?money(entry.estimate.monthlyMinor)+' в месяц по истории':'для оценки суммы пока мало данных'}`).join('. ');
  const months=entries.reduce((sum,entry)=>sum+BigInt(entry.estimate?.monthlyMinor??'0'),0n),years=entries.reduce((sum,entry)=>sum+BigInt(entry.estimate?.yearlyMinor??'0'),0n);
  const summary=entries.some(entry=>!entry.estimate)?'Общую экономию пока нельзя надёжно оценить.':`Если эти платежи прекратятся, расчетная экономия — ${money(months)} в месяц и ${money(years)} в год.`;
  const deps=await db.query<{transaction_id:string}>('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[userId,sourceAnswerId]);
  return {text:(inspection.estimate?summary+' ':'Для самостоятельной проверки — ')+list+'. Проверьте действующие условия в самом сервисе.',dependencyIds:deps.rows.map(row=>row.transaction_id)};
 }
 if(inspection.kind==='proposal_impact'){
  if(!sourceAnswerId)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const row=(await db.query('SELECT answer FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[userId,sourceAnswerId])).rows[0],answer=row?.answer as Answer|undefined;
  if(!answer?.proposal||answer.generation!==state.generation||answer.revision!==state.revision)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  await db.query('SAVEPOINT analyzer_explain_impact');
  let ids:string[];
  try{
   const preview=await previewFinance(db,userId,{actionId:randomUUID(),generation:state.generation,revision:state.revision,intent:answer.proposal.intent});
   ids=preview.impact.affectedOperationIds as string[];
  }finally{
   await db.query('ROLLBACK TO SAVEPOINT analyzer_explain_impact');
   await db.query('RELEASE SAVEPOINT analyzer_explain_impact');
  }
  const sample=ids.length?' '+(ids.length>8?'Первые восемь — ':'Операции — ')+operationSample(ids,await loadFinance(db,userId))+'.':'';
  return {text:`По предпросмотру изменение затронет ${ids.length} операций.`+sample,dependencyIds:ids};
 }
 const selection=inspection.kind==='rules'?await currentAssistantSelection(db,userId,sourceAnswerId,state):[];
 if(inspection.kind==='rules'&&selection.length!==1)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
 const finance=await loadFinance(db,userId),{graph,rules}=finance;
 if(inspection.kind==='own_account_transfers'){
  const choices=graph.accounts.filter(account=>!account.mergedIntoId&&foldSource(account.name)===foldSource(inspection.name));
  if(choices.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const account=choices[0]!;
  const ids=graph.operations.filter(op=>op.bankOwnAccountId===account.id&&effective(op).accountId!==account.id&&
   ['transfer_in','transfer_out'].includes(op.semantics.kind.value)).map(op=>op.id);
  const sample=ids.length?' '+operationSample(ids,finance)+'.':'';
  return {text:`По счёту «${account.name}» найдено переводов для проверки по банковским соответствиям: ${ids.length}.`+sample+
   ' Подтверждённый перевод между своими счетами учитывается отдельно от доходов и расходов.',dependencyIds:ids};
 }
 if(inspection.kind==='counterparty_evidence'){
  const choices=finance.parties.filter(party=>!party.mergedIntoId&&foldSource(party.name)===foldSource(inspection.name));
  if(choices.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const party=choices[0]!,assigned=graph.operations.filter(op=>op.semantics.counterparty.value===party.id);
  const banks=new Set(assigned.flatMap(op=>op.bankCounterpartyId?[op.bankCounterpartyId]:[]));
  const labels={user:'ручное назначение',personal_rule:'личное правило',deterministic_system_rule:'системное назначение',global_rule:'системное правило',ai:'предложение ИИ',bank:'данные банка'};
  const counts=new Map<string,number>();
  for(const op of assigned){const label=labels[op.semantics.counterparty.source];counts.set(label,(counts.get(label)??0)+1);}
  const breakdown=[...counts].map(([label,count])=>`${label} — ${count}`).join(', ');
  return {text:`К карточке «${party.name}» отнесено операций: ${assigned.length}. Различимых банковских соответствий: ${banks.size}.`+
   (breakdown?' Источники назначений: '+breakdown+'.':'')+' Для вывода о конкретных людях сверьте нужные операции и привязки в карточке.',dependencyIds:assigned.map(op=>op.id)};
 }
 const path=(category:typeof graph.categories[number])=>category.parentId?(graph.categories.find(parent=>parent.id===category.parentId)?.name??'')+' / '+category.name:category.name;
 if(inspection.kind==='rule_candidates'){
  const named:(Rule&{dependencyStatus:string})[]=rules.filter(rule=>foldSource(rule.name)===foldSource(inspection.name));
  if(sourceAnswerId){
   const row=(await db.query<{answer:Answer}>('SELECT answer FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[userId,sourceAnswerId])).rows[0];
   const answer=row?.answer,intent=answer?.proposal?.intent;
   if(answer&&intent?.kind==='rule'&&intent.create&&typeof intent.id==='string'){
    const patch=validateRule(intent.patch);
    if(foldSource(patch.name)===foldSource(inspection.name)&&!named.some(rule=>rule.id===intent.id)){
     if(named.length)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
     if(answer.generation!==state.generation||answer.revision!==state.revision)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
     named.push({id:intent.id,...patch,dependencyStatus:'ready'});
    }
   }
  }
  if(named.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const rule=named[0]!,candidates=historicalRuleCandidates({ruleId:rule.id},graph,rules.some(saved=>saved.id===rule.id)?rules:[...rules,rule]),sample=operationSample(candidates.operationIds,finance);
  const status=rule.enabled&&rule.dependencyStatus==='ready'?'Изменились бы назначения в '+candidates.total+' операциях.':'Правило выключено или требует настройки.';
  return {text:status+(sample?' '+(candidates.total>8?'Первые восемь — ':'Операции — ')+sample+'.':'')+' История пока сохранена без правок.',dependencyIds:candidates.operationIds};
 }
 if(inspection.kind==='transport_purchase'){
  const categories=graph.categories.filter(category=>category.parentId===null&&!category.hidden&&foldSource(category.name)==='транспорт');
  if(categories.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const period=inspection.historyPeriod??'последние 3 полных месяца';
  const car=BigInt(inspection.priceMinor)+BigInt(inspection.monthlyMinor)*BigInt(inspection.months),money=(amount:bigint)=>factDisplay(String(amount),'money');
  const costs='Цена покупки: '+money(BigInt(inspection.priceMinor))+'. Указанные расходы в месяц: '+money(BigInt(inspection.monthlyMinor))+'. Покупка и указанные расходы на машину за '+inspection.months+' мес. составят '+money(car)+'. ';
  const limitations='Это сценарий денежных затрат, не полная стоимость владения: неуказанные налоги, страховка, ремонт, проценты по кредиту, парковка и остаточная стоимость не оценены. Без подтверждения полноты истории прогноз условный; незагруженные операции не считаю нулём.';
  let range:ReturnType<typeof periodExpression>;
  try{
   if(inspection.historyPeriod&&!isExactPeriodLiteral(period,calendar.currentDate))throw Error('PERIOD_REQUIRED');
   range=inspection.historyPeriod?periodExpression(period,period,calendar.currentDate):periodLiteral(period,period,calendar.currentDate);
  }catch{return {text:costs+'Для сравнения укажите точный период из полных завершённых календарных месяцев. '+limitations,dependencyIds:[]};}
  const historicalMonths=range.from&&range.through&&range.through<calendar.currentDate?fullCalendarMonths({from:range.from,through:range.through}):null;
  if(!historicalMonths)return {text:costs+'Для сравнения укажите точный период из полных завершённых календарных месяцев. '+limitations,dependencyIds:[]};
  const read=await calculateAnalyzerQuery(db,userId,{name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',filter:{...range,categoryIds:[categories[0]!.id]}},calendar.now,{mode:'deterministic',periodFromQuestion:!!inspection.historyPeriod,followUp:false,timezone:calendar.timezone});
  const actual=BigInt(read.answer.result?.totals.expenses??'0'),denominator=BigInt(historicalMonths);
  const projected=actual*BigInt(inspection.months),rounded=projected>=0n?(projected+denominator/2n)/denominator:-((-projected+denominator/2n)/denominator);
  const text=costs+(read.answer.result?.operationCount?('По категории «Транспорт» за '+range.from+' — '+range.through+' учтено '+money(actual)+'. При сохранении этого темпа за тот же горизонт получится '+money(rounded)+'. Разница денежных затрат (машина минус текущий транспорт): '+money(car-rounded)+'. '):'В выбранном периоде нет операций категории «Транспорт» для сравнения. ') + limitations;
  return {text,dependencyIds:read.dependencyIds};
 }
 if(inspection.kind==='category_overlap'){
  const groups=new Map<string,Set<string>>();
  const names=new Map<string,string>();
  for(const category of graph.categories.filter(category=>!category.hidden)){
   const key=foldSource(category.name),synonyms=categoryTargets.filter(target=>[...target.labels,target.path.at(-1)!].some(label=>foldSource(label)===key));
   names.set(category.id,path(category));
   for(const label of [key,...synonyms.map(target=>foldSource(target.path.at(-1)!))]){
    const group=groups.get(label)??new Set<string>();group.add(category.id);groups.set(label,group);
   }
  }
  const overlaps=[...new Set([...groups.values()].filter(group=>group.size>1).map(group=>[...group].map(id=>names.get(id)!).sort().join(' и ')))];
  return {text:overlaps.length?'По названиям и словарю пересекаются '+overlaps.slice(0,8).join('. ')+'.':'По названиям и известным синонимам явных совпадений не найдено.',dependencyIds:[]};
 }
 if(inspection.kind==='category_removal'){
  const candidates=graph.categories.filter(category=>[category.name,path(category)].some(name=>foldSource(name)===foldSource(inspection.name)));
  if(candidates.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const category=candidates[0]!,isAffected=(root:string|null,leaf:string|null)=>category.parentId?leaf===category.id:root===category.id;
  const components=new Set(graph.components.filter(component=>isAffected(component.category.value,component.subcategory.value)).map(component=>component.transactionId));
  const affected=graph.operations.filter(op=>components.has(op.id)||isAffected(op.semantics.category.value,op.semantics.subcategory.value));
  const ids=affected.map(op=>op.id),sample=operationSample(ids,finance);
  const text=`Если удалить «${path(category)}» без замены, изменятся назначения в ${affected.length} операциях.`+
   (sample?` ${affected.length>8?'Первые примеры':'Операции'} — ${sample}.`:'');
  return {text,dependencyIds:ids};
 }
 const op=graph.operations.find(operation=>operation.id===selection[0]);
 const account=op&&graph.accounts.find(candidate=>candidate.id===effective(op).accountId);
 if(!op||!account)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
 const named=inspection.names.map(name=>{
  const matches=rules.filter(rule=>foldSource(rule.name)===foldSource(name));
  if(matches.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  return matches[0]!;
 });
 if(new Set(named.map(rule=>rule.id)).size!==named.length)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const active=rules.filter(rule=>rule.enabled&&rule.dependencyStatus==='ready');
 const lines=named.map(rule=>{
  const prefix=`«${rule.name}» — `;
  if(!rule.enabled)return prefix+'правило выключено.';
  if(rule.dependencyStatus!=='ready')return prefix+'нужно восстановить настройки правила.';
  if(!ruleMatches(op,account,rule)){
   const failed=Object.entries(rule.conditions).filter(([key,value])=>!ruleMatches(op,account,{...rule,conditions:{[key]:value}}));
   return prefix+'условия не совпадают'+(failed.length?' ('+failed.map(([key])=>labels[key as keyof Rule['conditions']]).join(', ')+')':'')+'.';
  }
  const proposed=applyRules(op,account,active,rule.id,graph.categories);
  return prefix+`условия совпадают. Условий ${Object.keys(rule.conditions).length}, приоритет ${rule.priority}.`+
   (proposed.reviewReasons.includes('conflicting_rules')?' Подходящие правила конфликтуют по назначению.':'');
 });
 const text=lines.join(' ')+' Проверены текущие условия. При выборе назначения учитываются ручные правки, число условий правила и затем приоритет. Новое правило само по себе не меняет сохранённые операции.';
 return {text,dependencyIds:[op.id]};
}
