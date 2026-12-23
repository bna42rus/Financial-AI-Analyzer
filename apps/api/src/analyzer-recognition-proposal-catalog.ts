/** A local proof of *declared* catalogue roles. Never accepts a model's JSON,
 * a prior utterance, an arbitrary identifier or any selection of transactions. */
import type {PoolClient} from 'pg';
import {ChangeError,compileAssistantChange,parseAssistantChange,type AssistantChange,type ChangeCatalog} from '../../../packages/analyzer/src/assistant-changes.ts';
import {parseNextChange} from '../../../packages/analyzer/src/next/change.ts';
import type {BudgetLimitChange} from '../../../packages/analyzer/src/next/budget-decisions.ts';
import {budgetLimitProposal} from './analyzer-next-budget-decisions.ts';
import {calendarDay,parseBudgetDefinition,budgetWindow,limitMinor} from '../../../packages/finance-core/src/budgets.ts';
import type {Budget} from '../../../packages/finance-core/src/budgets.ts';
import {parseBudgetIntent} from './budgets.ts';
import {recognitionBudgetDecisionPreview,recognitionPreviewStep,recognitionCatalogueDraftOutput,recognitionTermsDraftOutput} from './analyzer-recognition-read-contract.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionProposalPolicy} from './analyzer-recognition-proposal-policy.ts';
import {recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
type Supported=Extract<AssistantChange,{kind:'account'|'category'|'counterparty'|'create_category'|'create_counterparty'|'rule'|'analytics'|'create_rule'|'create_budget'|'budget_limit'}>|BudgetLimitChange;
const label='«([^«»\\r\\n]{1,160})»';
const grammar=(s:string)=>new RegExp('^'+s+'[.!]?$(?![\\s\\S])','iu');
const rename=grammar('(?:переименуй|переименовать) (сч[её]т|категорию|контрагента) '+label+' в '+label),
 category=grammar('(?:создай|создать|добавь|добавить) (?:новую )?категорию (расходов и доходов|доходов и расходов|расходов|доходов) '+label+'(?: в категории '+label+')?'),
 party=grammar('(?:создай|создать|добавь|добавить) (?:нового )?контрагента '+label),
 rule=grammar('(включи|включить|выключи|выключить|отключи|отключить) правило '+label),
 mode=grammar('(?:установи(?:ть)?|задай|задать) (?:общую модель уч[её]та|общий режим уч[её]та) кредитов(?: +|: +)«(денежный поток|экономический смысл)»');
const numeral='((?:0|[1-9][0-9]{0,15}|[1-9][0-9]{0,2}(?:[ \\u00a0\\u202f][0-9]{3})+)(?:[,.][0-9]{1,2})?)',
 rubles=' +(?:₽|RUB|руб(?:ля|лей|ль)?\\.?)',
 period='(неделю|месяц|квартал|год)',moment='с (текущего|следующего) периода',
 rank={неделю:'week',месяц:'month',квартал:'quarter',год:'year'} as const,
 budget=grammar('(?:создай|создать|добавь|добавить) бюджет '+label+'(?: с лимитом|:) '+numeral+rubles+' (?:на|за) '+period+
  ',? (за вычетом возвратов|без вычета возвратов),? '+moment),
 limit=grammar('(?:задай|задать|установи(?:ть)?) лимит бюджета '+label+'(?: на|:) '+numeral+rubles+',? '+moment),
 newRule=grammar('(?:создай|создать|добавь|добавить) правило '+label+'(?:[:,] | )если (магазин равен|магазин содержит|описание содержит) '+label+
  ',? (?:то )?(?:назначь|назначить|укажи|указать) (категорию|контрагента|название магазина) '+label);
const reduction=grammar('(?:уменьши(?:ть)?|снизь|снизить) лимит бюджета '+label+' до '+numeral+rubles+'(?:,)? '+moment),
 transfer=grammar('(?:перенеси|перенести|перераспредели|перераспределить) '+numeral+rubles+' (?:лимита )?из бюджета '+label+' в бюджет '+label+',? '+moment);
const key=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е');
export function explicitRecognitionCatalogueChange(text:string):Supported|null{
 if(text.length>1000||/[\u0000-\u001f\u007f]/u.test(text))return null;
 let m,raw:Supported;
 if((m=rename.exec(text))){const kind=key(m[1]!)==='счет'?'account':key(m[1]!)==='категорию'?'category':'counterparty';raw={kind,name:m[2]!,patch:{name:m[3]!}};}
 else if((m=category.exec(text))){const r=key(m[1]!);raw={kind:'create_category',role:r==='расходов'?'expense':r==='доходов'?'income':'both',name:m[2]!,...(m[3]?{parentName:m[3]}:{})};}
 else if((m=party.exec(text)))raw={kind:'create_counterparty',name:m[1]!};
 else if((m=rule.exec(text)))raw={kind:'rule',name:m[2]!,enabled:key(m[1]!).startsWith('включ')};
 else if((m=mode.exec(text)))raw={kind:'analytics',loanMode:key(m[1]!)==='денежный поток'?'cashflow':'economic'};
 else if((m=budget.exec(text)))raw={kind:'create_budget',name:m[1]!,amountRubles:m[2]!,period:rank[key(m[3]!) as keyof typeof rank],basis:key(m[4]!)==='за вычетом возвратов'?'net':'gross',applyFrom:key(m[5]!)==='текущего'?'current':'next'};
 else if((m=limit.exec(text)))raw={kind:'budget_limit',name:m[1]!,amountRubles:m[2]!,applyFrom:key(m[3]!)==='текущего'?'current':'next'};
 else if((m=reduction.exec(text))){try{raw={kind:'reduce_budget_limit',name:m[1]!,amountMinor:calculatorRublesMinor(m[2]!),applyFrom:key(m[3]!)==='текущего'?'current':'next'};}catch{return null;}}
 else if((m=transfer.exec(text))){try{raw={kind:'transfer_budget_limit',amountMinor:calculatorRublesMinor(m[1]!),fromName:m[2]!,toName:m[3]!,applyFrom:key(m[4]!)==='текущего'?'current':'next'};}catch{return null;}}
 else if((m=newRule.exec(text))){
  const ck=key(m[2]!)==='магазин равен'?'merchantEquals':key(m[2]!)==='магазин содержит'?'merchantContains':'descriptionContains',
   ak=key(m[4]!)==='категорию'?'categoryName':key(m[4]!)==='контрагента'?'counterpartyName':'merchant';
  raw={kind:'create_rule',name:m[1]!,conditions:{[ck]:m[3]!},assignments:{[ak]:m[5]!}};
 }else return null;
 if('amountRubles' in raw)try{calculatorRublesMinor(raw.amountRubles);}catch{return null;}
 if(!recognitionProposalPolicy(raw.kind)||recognitionProposalPolicy(raw.kind)!.fixedSelectionRequired)return null;
 try{return parseNextChange(raw) as Supported;}catch(e){if(e instanceof TypeError)return null;throw e;}
}
export const cataloguePreviewVersion=(c:Supported):typeof recognitionCatalogueDraftOutput|typeof recognitionTermsDraftOutput|typeof recognitionBudgetDecisionPreview=>c.kind==='reduce_budget_limit'||c.kind==='transfer_budget_limit'?recognitionBudgetDecisionPreview:c.kind==='create_budget'||c.kind==='budget_limit'||c.kind==='create_rule'?recognitionTermsDraftOutput:recognitionCatalogueDraftOutput;
export function recognitionCataloguePreviewNode(text:string){
 const c=explicitRecognitionCatalogueChange(text);if(!c)return null;
 const inputs:JsonObject={};
 for(const [k,v] of Object.entries(c))if(k!=='kind')inputs['change.'+k]=k==='amountRubles'?calculatorRublesMinor(v as string):k==='patch'||k==='conditions'||k==='assignments'?Object.fromEntries(Object.entries(v).map(([field,val])=>['change.'+k+'.'+field,val])):v;
 return {id:recognitionPreviewStep(cataloguePreviewVersion(c)),action:'propose_change',subject:'change',operation:c.kind,visible:true,proof:'true' as const,parameters:inputs,requestedOutputs:[recognitionResultKey]};
}
const fold=(s:string)=>key(s.normalize('NFKC')).replace(/\s+/gu,' ').trim();
/** The caller already obtained the authenticated actor's current, locked workspace.
 * Privately compile a non-applicable proposal. Read ONLY the proved entity role;
 * no operation selection, new financial ID allocation, action or write. */
export async function resolveCataloguePreview(db:PoolClient,owner:string,requestId:string,c:Supported,timezone:string,asOf:string){
 if((await db.query("SELECT 1 WHERE current_user='finance_api' AND current_setting('app.user_id',true)=$1",[owner])).rowCount!==1)return null;
 if(c.kind==='reduce_budget_limit'||c.kind==='transfer_budget_limit'){
  const budgets=(await db.query<Budget>('SELECT id,name,definition,limits,enabled,dependency_status AS "dependencyStatus",revision FROM finance.budget WHERE user_id=$1 ORDER BY id LIMIT 101 FOR SHARE',[owner])).rows;
  if(budgets.length>100)return null;
  const now=new Date((await db.query<{now:Date}>('SELECT clock_timestamp() AS now')).rows[0]!.now);
  const recorded=new Date(asOf);if(!Number.isFinite(+recorded)||!Number.isFinite(+now))return null;
  try{
   const relevant=budgets.filter(b=>[...(c.kind==='reduce_budget_limit'?[c.name]:[c.fromName,c.toName])].some(n=>fold(n)===fold(b.name)));
   if(relevant.length!==(c.kind==='reduce_budget_limit'?1:2))return null;
   // Same financial period at the signed input and at actual recheck, including
   // independent budget calendars. No monetary fact outside the stored plan.
   for(const b of relevant){
    const definition=parseBudgetDefinition(b.definition);
    const earlier=budgetWindow(definition.period,calendarDay(recorded,definition.timezone)),current=budgetWindow(definition.period,calendarDay(now,definition.timezone));
    if(earlier.from!==current.from||earlier.through!==current.through||earlier.next!==current.next)return null;
    if(!b.limits.length||b.limits.some(l=>limitMinor(l.limitMinor)!==l.limitMinor))return null;
   }
   const p=budgetLimitProposal(c,relevant,undefined,recorded,requestId);
   if(p.sourceAnswerId!==null)return null;
   const items=p.intent.kind==='compound'?p.intent.items:[p.intent];
   if(!Array.isArray(items)||items.length!==relevant.length)return null;
   for(const item of items)if(parseBudgetIntent(item).kind!=='set_budget_limit')return null;
   return {proposal:p,bindingDigest:recognitionDigest({kind:c.kind,plan:relevant,intent:p.intent})};
  }catch(e){if(e instanceof TypeError)return null;throw e;}
 }
 const catalog:ChangeCatalog={accounts:[],categories:[],counterparties:[],rules:[],budgets:[]};
 if(c.kind==='account')catalog.accounts=(await db.query('SELECT id,display_name AS name FROM finance.account WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(c.kind==='category'||c.kind==='create_category'||c.kind==='create_rule'&&c.assignments.categoryName)catalog.categories=(await db.query('SELECT id,name,parent_id AS "parentId",role,hidden FROM finance.category WHERE user_id=$1 ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(c.kind==='counterparty'||c.kind==='create_counterparty'||c.kind==='create_rule'&&c.assignments.counterpartyName)catalog.counterparties=(await db.query('SELECT id,name FROM finance.counterparty WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(c.kind==='budget_limit'||c.kind==='create_budget')catalog.budgets=(await db.query('SELECT id,name,dependency_status FROM finance.budget WHERE user_id=$1 ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(c.kind==='rule'||c.kind==='create_rule')catalog.rules=(await db.query("SELECT id,name,enabled,priority,conditions,assignments,dependency_status FROM finance.rule WHERE user_id=$1 ORDER BY id LIMIT 1001 FOR SHARE",[owner])).rows;
 if(Object.values(catalog).some(rows=>rows.length>1000))return null;
 try{
  const p=compileAssistantChange(c,catalog,{newId:requestId,sourceAnswerId:null,parseRubles:calculatorRublesMinor,timezone});
  if(p.sourceAnswerId!==null)return null;
  if(c.kind==='account'||c.kind==='category'||c.kind==='counterparty'){
   const rows=c.kind==='account'?catalog.accounts:c.kind==='category'?catalog.categories:catalog.counterparties,entity=rows.find(r=>r.id===p.intent.id);
   if(!entity||!c.patch.name||'hidden' in entity&&entity.hidden||fold(entity.name)===fold(c.patch.name)||
    rows.some(r=>r.id!==entity.id&&fold(r.name)===fold(c.patch.name!)&&(c.kind!=='category'||'parentId' in r&&'parentId' in entity&&r.parentId===entity.parentId)))return null;
  }
  if(c.kind==='rule'&&!catalog.rules.some(r=>r.id===p.intent.id&&'dependency_status' in r&&r.dependency_status==='ready'&&r.enabled!==c.enabled))return null;
  if(c.kind==='create_budget'||c.kind==='budget_limit'){
   if(c.kind==='budget_limit'&&!catalog.budgets.some(b=>b.id===p.intent.id&&'dependency_status' in b&&b.dependency_status==='ready'))return null;
   // Native budget definition, limit scale and period validation with an existing
   // ID. Never construct an action, reserve funds or call the persistence layer.
   const typed=parseBudgetIntent(p.intent);if(!('limitMinor' in typed)||typed.limitMinor!==calculatorRublesMinor(c.amountRubles))return null;
  }
  return {proposal:p,bindingDigest:recognitionDigest({kind:c.kind,intent:p.intent})};
 }catch(e){if(e instanceof ChangeError)return null;throw e;}
}
