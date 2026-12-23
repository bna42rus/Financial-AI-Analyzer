import {readOwnedLegacyAnalyzerMessage} from './analyzer-message-protocol.ts';
import {reviewRuleConditions,ruleMatches,validateRule} from '../../../packages/finance-core/src/rules.ts';
import {effective,operationDay} from '../../../packages/finance-core/src/model.ts';
import {reconcile} from '../../../packages/finance-core/src/graph.ts';
import type {Rule} from '../../../packages/finance-core/src/rules.ts';
import {loadFinance} from './finance.ts';
import {createHash} from 'node:crypto';
import {assertReferences} from './operations.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {compileAssistantBatch} from '../../../packages/analyzer/src/assistant-changes.ts';
import {financialTimezone} from './finance-profile.ts';
import type {PoolClient} from 'pg';
import {compileAssistantChange,ChangeError} from '../../../packages/analyzer/src/assistant-changes.ts';
import type {AssistantChange,ChangeCatalog} from '../../../packages/analyzer/src/assistant-changes.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import {changeNeedsSelection} from '../../../packages/analyzer/src/next/change.ts';
import type {NextChange} from '../../../packages/analyzer/src/next/change.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {queryOperations} from '../../../packages/finance-core/src/operations.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {operationsDataset} from './operations.ts';
import {parseIntent,prepareFinance} from './finance.ts';
import {budgetRows} from './budgets.ts';
import {budgetLimitProposal} from './analyzer-next-budget-decisions.ts';

export async function currentAssistantAnswer(db:PoolClient,userId:string,sourceAnswerId:string|null,state:{generation:string;revision:string}){
 if(!sourceAnswerId)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
 const row=await readOwnedLegacyAnalyzerMessage(db,userId,sourceAnswerId),answer=row?.kind==='legacy'?row.answer:undefined;
 if(!answer?.query||answer.query.options?.groupFilter||answer.query.filter.rowSelection||answer.generation!==state.generation||answer.revision!==state.revision)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
 return answer as Answer&{query:Query};
}

export async function currentAssistantSelection(db:PoolClient,userId:string,sourceAnswerId:string|null,state:{generation:string;revision:string}){
 const {query}=await currentAssistantAnswer(db,userId,sourceAnswerId,state),data=await operationsDataset(db,userId);
 return queryOperations(data.operations,data.state,{filter:{...query.filter,metric:query.metric},sort:'date',direction:'asc',group:'none'}).operations.map(o=>o.id);
}

/** Read-only preparation after the positive financial gate. The result is
 * journalled with the answer; actual preview/commit use the ordinary authority. */
export async function prepareAssistantChange(db:PoolClient,userId:string,requestId:string,change:NextChange,sourceAnswerId:string|null,chatId?:string){
 const state=await prepareFinance(db,userId),catalog:ChangeCatalog={
  accounts:(await db.query('SELECT id,display_name AS name FROM finance.account WHERE user_id=$1 AND merged_into_id IS NULL LIMIT 1001',[userId])).rows,
  categories:(await db.query('SELECT id,name,parent_id AS "parentId",role,hidden FROM finance.category WHERE user_id=$1 LIMIT 1001',[userId])).rows,
  counterparties:(await db.query('SELECT id,name FROM finance.counterparty WHERE user_id=$1 AND merged_into_id IS NULL LIMIT 1001',[userId])).rows,
  rules:(await db.query('SELECT id,name,enabled,priority,conditions,assignments FROM finance.rule WHERE user_id=$1 LIMIT 1001',[userId])).rows,
  budgets:(await db.query('SELECT id,name FROM finance.budget WHERE user_id=$1 LIMIT 1001',[userId])).rows,
 };
 if(Object.values(catalog).some(rows=>rows.length>1000))throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const operationIds=changeNeedsSelection(change.kind)?await currentAssistantSelection(db,userId,sourceAnswerId,state):undefined;
 if(changeNeedsSelection(change.kind)){
  if(!sourceAnswerId||!operationIds)return Promise.reject(new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED'));
  return compileOwnedFixedSelectionChange(db,userId,requestId,change,sourceAnswerId,operationIds,catalog);
 }
 let proposal:AssistantProposal;
 if(change.kind==='reduce_budget_limit'||change.kind==='transfer_budget_limit'){
  const data=await operationsDataset(db,userId),budgets=await budgetRows(db,userId),now=(await db.query('SELECT clock_timestamp() AS now')).rows[0].now as Date;
  proposal=budgetLimitProposal(change,budgets,{catalog:data.state,rows:data.operations},now,requestId);
 }else if(change.kind==='undo_chat_change'||change.kind==='undo_chat_counterparty_merge'){
  const mergeOnly=change.kind==='undo_chat_counterparty_merge';
  const unavailable=mergeOnly?'ASSISTANT_COUNTERPARTY_SPLIT_REQUIRED':'ASSISTANT_CHAT_UNDO_UNAVAILABLE';
  if(!chatId)throw new ChangeError(unavailable);
  const action=(await db.query(`SELECT a.id,a.undone,a.undo_patch IS NOT NULL AS reversible,a.intent->'canonical'->>'kind' AS kind
   FROM finance.action a JOIN finance.analyzer_message m ON m.user_id=a.user_id AND m.action_id=a.id
   WHERE a.user_id=$1 AND m.chat_id=$2 AND a.generation=$3 AND a.status='committed'
    AND a.intent->'canonical'->>'kind' NOT IN ('undo','restore_history') ORDER BY a.committed_revision DESC LIMIT 1`,[userId,chatId,state.generation])).rows[0];
  if(!action?.reversible||action.undone||mergeOnly&&action.kind!=='merge_counterparties')throw new ChangeError(unavailable);
  proposal={version:'cashneuro-change-proposal/1',intent:{kind:'undo',id:requestId,value:action.id},sourceAnswerId:null,title:mergeOnly?'Отменить объединение контрагентов':'Отменить последнее изменение в этом чате',description:['Прежде чем отменить изменение, проверьте предпросмотр.']};
 }else if(change.kind==='revise_rule_merchant'){
  const named=catalog.rules.filter(rule=>foldSource(rule.name)===foldSource(change.name));
  if(named.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const rule=named[0]!;
  const before=validateRule({name:rule.name,enabled:rule.enabled,priority:rule.priority,conditions:rule.conditions,assignments:rule.assignments});
  if(before.conditions.merchantEquals===undefined||before.conditions.merchantContains!==undefined)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const patch=validateRule({...before,conditions:{...before.conditions,merchantEquals:change.merchant}});
  const {graph}=await loadFinance(db,userId),accounts=new Map(graph.accounts.map(account=>[account.id,account]));
  let count=0;
  const dates:string[]=[];
  for(const op of graph.operations){
   const account=accounts.get(effective(op).accountId);
   if(account&&ruleMatches(op,account,{...patch,id:rule.id})&&!ruleMatches(op,account,{...before,id:rule.id})){
    count++;
    if(dates.length<5)dates.push(operationDay(effective(op).operationDate));
   }
  }
  proposal={version:'cashneuro-change-proposal/1',intent:{kind:'rule',id:rule.id,patch},sourceAnswerId:null,title:'Изменить условие правила «'+rule.name+'»',description:[
   'Новое условие по магазину — «'+patch.conditions.merchantEquals+'».',
   `Новых совпадений в сохранённых операциях — ${count}.`+(dates.length?' Даты первых совпадений — '+dates.join(', ')+'.':''),
   ...(patch.enabled?[]:['Правило выключено.']),
   'Сохранённые операции останутся прежними.']};
 }else{
  proposal=compileAssistantChange(change,catalog,{newId:requestId,sourceAnswerId,parseRubles:calculatorRublesMinor,timezone:await financialTimezone(db,userId)??undefined});
 }
 parseIntent(proposal.intent);return proposal;
}

/** Pure-within-the-owner-transaction native compiler shared by legacy
 * verified selections and the signed C10 selection. No workspace creation,
 * legacy query resolution, apply/preview service, action or write. The
 * caller supplies a previously authorized exact positive selection. */
export async function compileOwnedFixedSelectionChange(db:PoolClient,userId:string,requestId:string,change:NextChange,
 sourceAnswerId:string,operationIds:string[],catalog:ChangeCatalog){
 if(!changeNeedsSelection(change.kind)||!sourceAnswerId||!operationIds.length||operationIds.length>1000||new Set(operationIds).size!==operationIds.length)
  throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
 let proposal:AssistantProposal;
 if(change.kind==='register_selected_counterparty'){
  if(!operationIds?.length)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  const rule:Extract<AssistantChange,{kind:'remember_answer'}>={kind:'remember_answer',name:'Переводы: '+change.name,assignments:{counterpartyName:change.name}};
  const conditions=await rememberedConditions(db,userId,operationIds,rule);
  if(!conditions.bankCounterpartyId||!conditions.kind||!['transfer_in','transfer_out'].includes(conditions.kind))throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const steps=[
   {change:{kind:'create_counterparty',name:change.name} as const},
   {change:{kind:'answer_operations',patch:{counterpartyName:change.name}} as const,operationIds},
   {change:rule,operationIds,rememberConditions:conditions},
  ];
  proposal=compileAssistantBatch(steps,catalog,{requestId,ids:assistantChangeIds(requestId,steps),sourceAnswerId,parseRubles:calculatorRublesMinor});
 }else if(change.kind==='split_purchase'||change.kind==='link_refund'){
  const count=change.kind==='split_purchase'?1:2;
  if(operationIds?.length!==count)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  const {graph}=await loadFinance(db,userId);
  const selected=graph.operations.filter(op=>operationIds.includes(op.id));
  if(selected.length!==count)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  const purchase=selected.find(op=>op.semantics.kind.value==='purchase'&&op.semantics.role.value==='expense'&&BigInt(effective(op).amountMinor)<0n);
  if(!purchase||purchase.decomposition)throw new ChangeError('ASSISTANT_PURCHASE_REQUIRED');
  const amount=-BigInt(effective(purchase).amountMinor);
  if(change.kind==='split_purchase'){
   if(graph.links.some(link=>link.status==='confirmed'&&(link.sourceId===purchase.id||link.targetId===purchase.id)))throw new ChangeError('ASSISTANT_PURCHASE_REQUIRED');
   if(change.parts.reduce((total,part)=>total+BigInt(part.amountMinor),0n)!==amount)throw new ChangeError('ASSISTANT_SPLIT_SUM_MISMATCH');
   const parts=change.parts.map((part,index)=>{
    const choices=catalog.categories.filter(category=>!category.hidden&&['expense','both'].includes(category.role)&&
     foldSource(category.parentId?`${catalog.categories.find(parent=>parent.id===category.parentId)?.name} / ${category.name}`:category.name)===foldSource(part.category));
    if(choices.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
    const category=choices[0]!,digest=createHash('sha256').update(requestId+':part:'+index).digest('hex');
    return {id:digest.slice(0,8)+'-'+digest.slice(8,12)+'-4'+digest.slice(13,16)+'-8'+digest.slice(17,20)+'-'+digest.slice(20,32),
     type:'other',role:'expense',amountMinor:'-'+part.amountMinor,categoryId:category.parentId??category.id,subcategoryId:category.parentId?category.id:null};
   });
   proposal={version:'cashneuro-change-proposal/1',intent:{kind:'components',id:purchase.id,parts},sourceAnswerId,title:'Разделить покупку',description:['Части будут сохранены после подтверждения. Общая сумма покупки сохраняется.']};
  }else{
   const refund=selected.find(op=>op.semantics.kind.value==='refund'&&!op.decomposition&&BigInt(effective(op).amountMinor)>0n);
   if(!refund)throw new ChangeError('ASSISTANT_REFUND_PAIR_REQUIRED');
   const refundMinor=change.amountMinor??effective(refund).amountMinor;
   const link={kind:'refund' as const,status:'confirmed' as const,sourceId:refund.id,targetId:purchase.id,amountMinor:refundMinor,sourceComponentId:null,targetComponentId:null};
   const candidate={...link,id:requestId,confidence:100,createdBy:'user' as const};
   if(!reconcile({...graph,links:[...graph.links,candidate]}).links.find(item=>item.id===requestId)?.active)throw new ChangeError('ASSISTANT_REFUND_PAIR_REQUIRED');
   proposal={version:'cashneuro-change-proposal/1',intent:{kind:'link',id:requestId,link},sourceAnswerId,title:'Связать возврат с покупкой',description:['Возврат будет связан с выбранной покупкой после подтверждения.']};
  }
 }else if(change.kind==='similar_purchase_category'){
  if(!operationIds?.length||operationIds.length>1000)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  const {graph}=await loadFinance(db,userId),ids=new Set(operationIds),selected=graph.operations.filter(op=>ids.has(op.id));
  const purchases=selected.filter(op=>op.semantics.kind.value==='purchase'&&op.semantics.role.value==='expense'&&BigInt(effective(op).amountMinor)<0n&&!op.decomposition);
  if(selected.length!==ids.size||purchases.length!==selected.length)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const signature=(op:typeof purchases[number])=>JSON.stringify([foldSource(op.semantics.merchant.value),op.semantics.counterparty.value]);
  if(purchases.some(op=>!foldSource(op.semantics.merchant.value))||new Set(purchases.map(signature)).size!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const verified=(field:{source:string;userVerified:boolean})=>field.userVerified||field.source==='user';
  const anchors=purchases.filter(op=>op.semantics.category.value!==null&&verified(op.semantics.category));
  if(!anchors.length||new Set(anchors.map(op=>JSON.stringify([op.semantics.category.value,op.semantics.subcategory.value]))).size!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const sample=anchors[0]!,root=catalog.categories.find(c=>c.id===sample.semantics.category.value&&c.parentId===null&&!c.hidden&&['expense','both'].includes(c.role));
  const leaf=sample.semantics.subcategory.value===null?null:catalog.categories.find(c=>c.id===sample.semantics.subcategory.value&&c.parentId===root?.id&&!c.hidden&&['expense','both'].includes(c.role));
  if(!root||(sample.semantics.subcategory.value!==null&&!leaf))throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const linked=new Set(graph.links.filter(l=>l.status==='confirmed').flatMap(l=>[l.sourceId,l.targetId]));
  const candidates=purchases.filter(op=>!verified(op.semantics.category)&&!verified(op.semantics.subcategory)&&!linked.has(op.id)&&(op.semantics.category.value!==root.id||op.semantics.subcategory.value!==(leaf?.id??null)));
  if(!candidates.length)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  proposal=compileAssistantChange({kind:'answer_operations',patch:{categoryName:root.name,...(leaf?{subcategoryName:leaf.name}:{})}},catalog,{newId:requestId,sourceAnswerId,operationIds:candidates.map(op=>op.id),parseRubles:calculatorRublesMinor});
  proposal.description.push('Только похожие выбранные покупки с совпадающим магазином и контрагентом. Ручные назначения и связанные операции сохраняются. Правило на будущее не создаётся.');
 }else if(change.kind==='categorize_purchases'){
  if(!operationIds?.length||operationIds.length>1000)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  // A command about purchases must not affect refunds, transfers or salary
  // merely because they are part of the preceding mixed expense report.
  const {graph}=await loadFinance(db,userId),ids=new Set(operationIds),selected=graph.operations.filter(op=>ids.has(op.id));
  if(selected.length!==ids.size||selected.some(op=>op.semantics.kind.value!=='purchase'||op.semantics.role.value!=='expense'||BigInt(effective(op).amountMinor)>=0n))
   throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  proposal=compileAssistantChange({kind:'answer_operations',patch:{categoryName:change.category,...(change.subcategory?{subcategoryName:change.subcategory}:{})}},catalog,{newId:requestId,sourceAnswerId,operationIds,parseRubles:calculatorRublesMinor});
 }else if(change.kind==='selected_shop_rule'){
  if(!operationIds?.length||operationIds.length>1000)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  const {graph}=await loadFinance(db,userId),ids=new Set(operationIds),rows=graph.operations.filter(op=>ids.has(op.id));
  const shops=new Set(rows.map(op=>op.semantics.merchant.value.trim()));
  if(rows.length!==ids.size||rows.some(op=>op.semantics.kind.value!=='purchase'||BigInt(effective(op).amountMinor)>=0n)||shops.size!==1||!shops.values().next().value)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const [shop]=shops,category=catalog.categories.find(row=>row.parentId===null&&['expense','both'].includes(row.role)&&!row.hidden&&foldSource(row.name)===foldSource(change.category));
  if(!category||shop!.length>135)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  proposal=compileAssistantChange({kind:'create_rule',name:`Покупки в магазине «${shop}»`,conditions:{merchantEquals:shop,kind:'purchase'},assignments:{categoryName:category.name}},catalog,{newId:requestId,sourceAnswerId,parseRubles:calculatorRublesMinor});
 }else if(change.kind==='apply_rule'){
  if(!operationIds?.length||operationIds.length>1000)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  const named=catalog.rules.filter(rule=>foldSource(rule.name)===foldSource(change.name));
  if(named.length!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
  const {graph,rules}=await loadFinance(db,userId),rule=rules.find(r=>r.id===named[0]!.id);
  if(!rule?.enabled||rule.dependencyStatus!=='ready')throw new ChangeError('ASSISTANT_RULE_UNAVAILABLE');
  const accounts=new Map(graph.accounts.map(account=>[account.id,account])),selected=new Set(operationIds);
  const scope=graph.operations.filter(op=>selected.has(op.id));
  if(scope.length!==selected.size)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
  const matching=scope.filter(op=>{const account=accounts.get(effective(op).accountId);return !!account&&ruleMatches(op,account,rule);}).map(op=>op.id);
  if(!matching.length)throw new ChangeError('ASSISTANT_RULE_NO_MATCH');
  proposal=compileAssistantChange(change,catalog,{newId:requestId,sourceAnswerId,operationIds:matching,parseRubles:calculatorRublesMinor});
  proposal.description.push('Из выбранных '+operationIds.length+' операций условиям правила соответствуют '+matching.length+'. Ручные решения и приоритеты правил сохраняются; фактические изменения определит предпросмотр.');
 }else if(change.kind==='answer_operations'||change.kind==='remember_answer'){
   const rememberConditions=change.kind==='remember_answer'?await rememberedConditions(db,userId,operationIds,change):undefined;
   proposal=compileAssistantChange(change,catalog,{newId:requestId,sourceAnswerId,operationIds,parseRubles:calculatorRublesMinor,rememberConditions});
 }else throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
 parseIntent(proposal.intent);return proposal;
}

function assistantChangeIds(requestId:string,steps:readonly unknown[]){
 return steps.map((_,i)=>{const h=createHash('sha256').update(requestId+':change:'+i).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);});
}
export async function prepareAssistantBatch(db:PoolClient,userId:string,requestId:string,steps:{change:AssistantChange;query?:Query}[]){
 await prepareFinance(db,userId);const data=await operationsDataset(db,userId),catalog:ChangeCatalog={accounts:data.state.accounts,categories:data.state.categories,counterparties:data.state.counterparties,rules:(await db.query('SELECT id,name,enabled,priority,conditions,assignments FROM finance.rule WHERE user_id=$1 LIMIT 1001',[userId])).rows,budgets:(await db.query('SELECT id,name FROM finance.budget WHERE user_id=$1 LIMIT 1001',[userId])).rows};
 if(Object.values(catalog).some(rows=>rows.length>1000))throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const changes=[];for(const s of steps){if(s.query?.options?.groupFilter||s.query?.filter.rowSelection)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');if(s.query)await assertReferences(db,userId,s.query.filter);const operationIds=s.query?queryOperations(data.operations,data.state,{filter:{...s.query.filter,metric:s.query.metric},sort:'date',direction:'asc',group:'none'}).operations.map(o=>o.id):undefined;const rememberConditions=s.change.kind==='remember_answer'?await rememberedConditions(db,userId,operationIds,s.change):undefined;changes.push({change:s.change,operationIds,rememberConditions});}
 const ids=assistantChangeIds(requestId,steps);
 const proposal=compileAssistantBatch(changes,catalog,{requestId,ids,sourceAnswerId:requestId,parseRubles:calculatorRublesMinor,timezone:await financialTimezone(db,userId)??undefined});parseIntent(proposal.intent);return proposal;
}

async function rememberedConditions(db:PoolClient,userId:string,ids:string[]|undefined,change:Extract<AssistantChange,{kind:'remember_answer'}>):Promise<Rule['conditions']>{
 if(!ids?.length||ids.length>1000)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
 if(change.assignments.kind==='own_transfer'&&change.assignments.role!=='neutral')throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const {graph}=await loadFinance(db,userId),selected=graph.operations.filter(o=>ids.includes(o.id));if(selected.length!==ids.length)throw new ChangeError('ASSISTANT_CHANGE_SCOPE_REQUIRED');
 if(change.assignments.kind==='own_transfer'&&selected.some(op=>!['transfer_in','transfer_out','own_transfer'].includes(op.semantics.kind.value)))throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');
 const found=selected.map(o=>reviewRuleConditions(o,{...(change.assignments.kind?{kind:change.assignments.kind}:{})}));
 if(found.some(c=>!c)||new Set(found.map(c=>JSON.stringify(c))).size!==1)throw new ChangeError('ASSISTANT_CHANGE_NEEDS_CHOICE');return found[0]!;
}
