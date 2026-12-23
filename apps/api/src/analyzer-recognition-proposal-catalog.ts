/** A local proof of *declared* catalogue roles. Never accepts a model's JSON,
 * a prior utterance, an arbitrary identifier or any selection of transactions. */
import type {PoolClient} from 'pg';
import {ChangeError,compileAssistantChange,parseAssistantChange,type AssistantChange,type ChangeCatalog} from '../../../packages/analyzer/src/assistant-changes.ts';
import {activityDefinitions,categoryTargets} from '../../../packages/finance-core/src/catalog/generated/activity-v1.ts';
import {resolveOwnCategory} from '../../../packages/finance-core/src/category-resolution.ts';
import {selectedCategoryDefinitions,selectedCategoryOptions} from '../../../packages/finance-core/src/selected-categories.ts';
import type {Category} from '../../../packages/finance-core/src/model.ts';
import {validateRule} from '../../../packages/finance-core/src/rules.ts';
import {parseIntent} from './finance.ts';
import type {LocalChange} from '../../../packages/analyzer/src/next/change.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import {parseNextChange} from '../../../packages/analyzer/src/next/change.ts';
import type {BudgetLimitChange} from '../../../packages/analyzer/src/next/budget-decisions.ts';
import {budgetLimitProposal} from './analyzer-next-budget-decisions.ts';
import {calendarDay,parseBudgetDefinition,budgetWindow,limitMinor} from '../../../packages/finance-core/src/budgets.ts';
import type {Budget} from '../../../packages/finance-core/src/budgets.ts';
import {parseBudgetIntent} from './budgets.ts';
import {recognitionStructuredCataloguePreview,recognitionManagementPreview,recognitionBudgetDecisionPreview,recognitionPreviewStep,recognitionCatalogueDraftOutput,recognitionTermsDraftOutput} from './analyzer-recognition-read-contract.ts';
import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionProposalPolicy} from './analyzer-recognition-proposal-policy.ts';
import {recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionCatalogQuotedRoot} from './analyzer-recognition-entity-source.ts';
type Supported=Extract<AssistantChange,{kind:'account'|'category'|'counterparty'|'create_category'|'create_counterparty'|'rule'|'analytics'|'create_rule'|'create_budget'|'budget_limit'|'manage'|'category_binding'|'add_catalog_categories'}>|BudgetLimitChange|Extract<LocalChange,{kind:'undo_chat_change'|'undo_chat_counterparty_merge'|'revise_rule_merchant'}>;
const label='«([^«»\\r\\n]{1,160})»';
const grammar=(s:string)=>new RegExp('^'+s+'[.!]?$(?![\\s\\S])','iu');
const rename=grammar('(?:переименуй|переименовать) (сч[её]т|категорию|контрагента) '+label+' в '+label),
 category=grammar('(?:создай|создать|добавь|добавить) (?:новую )?категорию (расходов и доходов|доходов и расходов|расходов|доходов) '+label+'(?: в категории '+label+')?'),
 party=grammar('(?:создай|создать|добавь|добавить) (?:нового )?контрагента '+label),
 rule=grammar('(включи|включить|выключи|выключить|отключи|отключить) правило '+label),
 mode=grammar('(?:установи(?:ть)?|задай|задать) (?:общую модель уч[её]та|общий режим уч[её]та) кредитов(?: +|: +)«(денежный поток|экономический смысл)»');
const numeral='((?:0|[1-9][0-9]{0,15}|[1-9][0-9]{0,2}(?:[ \\u00a0\\u202f][0-9]{3})+)(?:[,.][0-9]{1,2})?)',
 rubles=' +(?:₽|RUB|руб(?:ля|лей|ль)?\\.?)',
 period='(неделю|месяц|квартал|год)',moment='(?:с|со) (текущего|следующего) периода',
 rank={неделю:'week',месяц:'month',квартал:'quarter',год:'year'} as const,
 budget=grammar('(?:создай|создать|добавь|добавить) бюджет '+label+'(?: с лимитом|:) '+numeral+rubles+' (?:на|за) '+period+
  ',? (за вычетом возвратов|без вычета возвратов),? '+moment),
 limit=grammar('(?:задай|задать|установи(?:ть)?) лимит бюджета '+label+'(?: на|:) '+numeral+rubles+',? '+moment),
 newRule=grammar('(?:создай|создать|добавь|добавить) правило '+label+'(?:[:,] | )если (магазин равен|магазин содержит|описание содержит) '+label+
  ',? (?:то )?(?:назначь|назначить|укажи|указать) (категорию|контрагента|название магазина) '+label);
const reduction=grammar('(?:уменьши(?:ть)?|снизь|снизить) лимит бюджета '+label+' до '+numeral+rubles+'(?:,)? '+moment),
 transfer=grammar('(?:перенеси|перенести|перераспредели|перераспределить) '+numeral+rubles+' (?:лимита )?из бюджета '+label+' в бюджет '+label+',? '+moment);
const merge=grammar('(?:объедини|объединить|подготовь объединение) (контрагента|категорию) '+label+' (с контрагентом|в контрагента|с категорией|в категорию) '+label),
 move=grammar('(?:перенеси|перенести) подкатегорию '+label+' в категорию '+label),
 del=grammar('(?:удали|удалить) (контрагента|правило|бюджет) '+label),
 delCategory=grammar('(?:удали|удалить) категорию '+label+' (?:с заменой на категорию '+label+'|со снятием назначений)'),
 revise=grammar('(?:замени|заменить|измени|изменить) условие магазина в правиле '+label+' на '+label),
 binding=grammar('(?:привяжи|привязать) распознаваемую категорию '+label+' к категории '+label+'(?: и подкатегории '+label+')?'),
 addSelected=grammar('(?:добавь|добавить) категории из справочника: (.+?)'),
 undo=grammar('(?:отмени|отменить) последнее подтвержд[её]нное изменение в этом чате'),
 undoMerge=grammar('(?:отмени|отменить) последнее объединение контрагентов в этом чате');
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
 }else if((m=merge.exec(text))){
  // The target role is a separate slot, not guessed from a label. Reject
  // mixed category/counterparty wording even if the labels happen to match.
  const entity=key(m[1]!)==='категорию'?'category':'counterparty';
  const phrase=key(m[3]!);
  if(entity==='category'?!/категори/u.test(phrase):!/контрагент/u.test(phrase))return null;
  raw={kind:'manage',entity,action:'merge',name:m[4]!,sourceNames:[m[2]!]};
 }else if((m=move.exec(text)))raw={kind:'manage',entity:'category',action:'move',name:m[1]!,parentName:m[2]!};
 else if((m=delCategory.exec(text)))raw={kind:'manage',entity:'category',action:'delete',name:m[1]!,replacementName:m[2]??null};
 else if((m=del.exec(text)))raw={kind:'manage',entity:key(m[1]!)==='контрагента'?'counterparty':key(m[1]!)==='правило'?'rule':'budget',action:'delete',name:m[2]!};
 else if((m=revise.exec(text)))raw={kind:'revise_rule_merchant',name:m[1]!,merchant:m[2]!};
 else if((m=binding.exec(text))){
  const targets=categoryTargets.filter(d=>fold(d.path.join(' / '))===fold(m![1]!)||d.labels.some(l=>fold(l)===fold(m![1]!)));
  if(targets.length!==1)return null;raw={kind:'category_binding',targetKey:targets[0]!.key,categoryName:m[2]!,...(m[3]?{subcategoryName:m[3]}:{})};
 }else if((m=addSelected.exec(text))){
  const body=m[1]!,keys:string[]=[];let at=0;const q=new RegExp(label,'yu');
  while(at<body.length){
   q.lastIndex=at;const t=q.exec(body);if(!t)return null;
   const targets=selectedCategoryDefinitions.filter(d=>fold(d.path.join(' / '))===fold(t[1]!)||d.labels.some(l=>fold(l)===fold(t[1]!)));
   if(targets.length!==1||keys.includes(targets[0]!.key))return null;keys.push(targets[0]!.key);
   at=q.lastIndex;if(at===body.length)break;const sep=/ *, *| +и +/yu;sep.lastIndex=at;if(!sep.test(body)||sep.lastIndex===body.length)return null;at=sep.lastIndex;
  }
  raw={kind:'add_catalog_categories',keys};
 }else if(undoMerge.test(text))raw={kind:'undo_chat_counterparty_merge'};
 else if(undo.test(text))raw={kind:'undo_chat_change'};
 else return null;
 if('amountRubles' in raw)try{calculatorRublesMinor(raw.amountRubles);}catch{return null;}
 if(!recognitionProposalPolicy(raw.kind)||recognitionProposalPolicy(raw.kind)!.fixedSelectionRequired)return null;
 try{return parseNextChange(raw) as Supported;}catch(e){if(e instanceof TypeError)return null;throw e;}
}
export const cataloguePreviewVersion=(c:Supported):typeof recognitionCatalogueDraftOutput|typeof recognitionTermsDraftOutput|typeof recognitionBudgetDecisionPreview|typeof recognitionManagementPreview=>
 c.kind==='manage'||c.kind==='category_binding'||c.kind==='add_catalog_categories'||c.kind==='revise_rule_merchant'||c.kind==='undo_chat_change'||c.kind==='undo_chat_counterparty_merge'?recognitionManagementPreview:c.kind==='reduce_budget_limit'||c.kind==='transfer_budget_limit'?recognitionBudgetDecisionPreview:c.kind==='create_budget'||c.kind==='budget_limit'||c.kind==='create_rule'?recognitionTermsDraftOutput:recognitionCatalogueDraftOutput;
export function standaloneStructuredCatalogueChange(c:Supported):boolean{
 // Explicit catalogue operations only; an undo must prove historical lineage
 // and a budget-decision/selection must prove its own extra source contract.
 return c.kind!=='undo_chat_change'&&c.kind!=='undo_chat_counterparty_merge';
}
// The existing inert grammar and its signed node remain unchanged. The
// separately admitted native preview accepts explicit grammatical variants
// and source-bound parent roles, never example-specific labels or guessed IDs.
type ParentRoleCandidate={kind:'category_parent_role';name:string;parentName:string;parentStart:number;parentEnd:number};
type StructuredCandidate=Supported|ParentRoleCandidate;
const createVerb='(?:создай|создать|добавь|добавить|подготовь|подготовить)',
 adjectiveCategory=grammar(createVerb+' (?:новую )?(расходную|доходную|расходно-доходную|доходно-расходную) категорию '+label+'(?: в категории '+label+')?'),
 childCategory=grammar(createVerb+' подкатегорию '+label+' в категори[ию] '+label),
 hideChild=grammar('(?:скрой|скрыть|покажи,? что изменится,? если скрыть) подкатегорию '+label),
 partyLiteral=grammar(createVerb+' (?:нового )?контрагента ([\\p{Lu}][\\p{L}-]{1,79})'),
 futurePurchaseRule=grammar(createVerb+' правило '+label+'(?:[:,] | )(?:(?:все|любые) )?будущие покупки в магазине '+label+' (?:относить|назначать) к категории '+label),
 transferRule=grammar(createVerb+' правило '+label+'(?:[:,] | )(входящие|исходящие) переводы контрагенту '+label+' с описанием,? содержащим '+label+',? (?:относить|назначать) к категории '+label),
 reviseEquals=grammar('(?:измени|изменить|обнови|обновить) правило '+label+'(?:[:,] | )магазин равен '+label),
 namedBudget=grammar(createVerb+' (недельный|месячный|квартальный|годовой) бюджет '+label+' на категорию '+label+' с лимитом '+numeral+rubles+' (?:с|со) (текущего|следующего) (периода|месяца|квартала|года|недели) (с уч[её]том возвратов|без вычета возвратов|за вычетом возвратов)'),
 explicitActivity=grammar('(?:привяжи|привязать) (?:распознаваемые )?([\\p{L}][\\p{L} -]{0,80}) к (?:моей )?категории '+label+'(?: и подкатегории '+label+')?');
// A qualifier is only an explicit request to preview/explain; do not strip
// confirmation, execution or other content. The entire remaining source must
// match one closed intent. The original source itself remains signed.
const deltaQualifier=/(?:,? +(?:и |но )?(?:сначала )?(?:покажи|посчитай|подсчитай) (?:новые совпадения|(?:число|количество) новых совпадений)(?: (?:среди|в) сохран[её]нных операци(?:й|ях))?)[.!]?$/iu;
const previewSuffix=/(?:,? +(?:и |но )?(?:сначала )?покажи (?:последствия|результат|затронутые операции|новые совпадения)|,? +(?:и |но )?сначала объясни (?:его|её) простым языком|,? +с предпросмотром|,? +после (?:показа последствий|подтверждения))[.!]?$/iu;
const periodAdjective={недельный:'week',месячный:'month',квартальный:'quarter',годовой:'year'} as const;
const periodNoun={недели:'week',месяца:'month',квартала:'quarter',года:'year'} as const;
function structuredCandidate(text:string):StructuredCandidate|null{
 if(text.length>1000||/[\u0000-\u001f\u007f]/u.test(text))return null;
 const original=explicitRecognitionCatalogueChange(text);if(original)return standaloneStructuredCatalogueChange(original)?original:null;
 const main=deltaQualifier.test(text)?text.replace(deltaQualifier,''):text.replace(previewSuffix,'');
 const ordinary=explicitRecognitionCatalogueChange(main);if(ordinary)return standaloneStructuredCatalogueChange(ordinary)?ordinary:null;
 let m,raw:Supported;
 if((m=adjectiveCategory.exec(main))){const r=key(m[1]!);raw={kind:'create_category',name:m[2]!,role:r==='расходную'?'expense':r==='доходную'?'income':'both',...(m[3]?{parentName:m[3]}:{})};}
 else if((m=childCategory.exec(main))){const parentName=m[2]!,parentStart=main.lastIndexOf('«'+parentName+'»')+1;return {kind:'category_parent_role',name:m[1]!,parentName,parentStart,parentEnd:parentStart+parentName.length};}
 else if((m=hideChild.exec(main)))raw={kind:'category',name:m[1]!,patch:{hidden:true}};
 else if((m=partyLiteral.exec(main))&&/^\p{Lu}[\p{L}-]+$/u.test(m[1]!))raw={kind:'create_counterparty',name:m[1]!};
 else if((m=futurePurchaseRule.exec(main)))raw={kind:'create_rule',name:m[1]!,conditions:{merchantEquals:m[2]!,kind:'purchase'},assignments:{categoryName:m[3]!}};
 else if((m=transferRule.exec(main))){const direction=key(m[2]!)==='входящие'?'in':'out';raw={kind:'create_rule',name:m[1]!,conditions:{counterpartyName:m[3]!,descriptionContains:m[4]!,direction,kind:direction==='in'?'transfer_in':'transfer_out'},assignments:{categoryName:m[5]!}};}
 else if((m=reviseEquals.exec(main)))raw={kind:'revise_rule_merchant',name:m[1]!,merchant:m[2]!};
 else if((m=namedBudget.exec(main))){const period=periodAdjective[key(m[1]!) as keyof typeof periodAdjective],noun=key(m[6]!);if(!period||noun!=='периода'&&periodNoun[noun as keyof typeof periodNoun]!==period)return null;
  raw={kind:'create_budget',name:m[2]!,categoryName:m[3]!,amountRubles:m[4]!,period,applyFrom:key(m[5]!)==='текущего'?'current':'next',basis:key(m[7]!)==='без вычета возвратов'?'gross':'net'};}
 else if((m=explicitActivity.exec(main))){const literal=fold(m[1]!);const matches=new Set([...categoryTargets.filter(d=>fold(d.path.join(' / '))===literal||d.labels.some(l=>fold(l)===literal)).map(d=>d.key),...activityDefinitions.filter(d=>d.mode==='SEMANTIC_TARGET'&&d.forms.some(l=>fold(l)===literal)).map(d=>d.key)]);
  if(matches.size!==1)return null;const targetKey=[...matches][0]!;if(!categoryTargets.some(t=>t.key===targetKey))return null;raw={kind:'category_binding',targetKey,categoryName:m[2]!,...(m[3]?{subcategoryName:m[3]}:{})};}
 else return null;
 if('amountRubles' in raw)try{calculatorRublesMinor(raw.amountRubles);}catch{return null;}
 if(!recognitionProposalPolicy(raw.kind)||recognitionProposalPolicy(raw.kind)!.fixedSelectionRequired)return null;
 try{return parseNextChange(raw) as Supported;}catch(e){if(e instanceof TypeError)return null;throw e;}
}
export function explicitlyRequestsRuleMatchPopulation(text:string){
 const c=structuredCandidate(text);return c?.kind==='revise_rule_merchant'&&deltaQualifier.test(text);
}
export function recognitionStandaloneCatalogueCandidate(text:string){return structuredCandidate(text);}
export function resolveRecognitionStandaloneCatalogueChange(text:string,source?:RecognitionExtractionSource,budget?:RecognitionWorkBudget):Supported|null{
 const c=structuredCandidate(text);if(!c||c.kind!=='category_parent_role')return c;
 if(!source||!budget||source.evidence.text!==text)return null;
 const occurrences=source.evidence.lexical.filter(x=>x.start===c.parentStart&&x.end===c.parentEnd&&x.kind==='entity'&&x.key==='category'&&x.quoted);
 if(occurrences.length!==1)return null;
 const roles=['expense','income'] as const,matched=roles.filter(r=>recognitionCatalogQuotedRoot(source,occurrences[0]!,r,budget));if(matched.length!==1)return null;
 try{return parseNextChange({kind:'create_category',name:c.name,parentName:c.parentName,role:matched[0]!}) as Supported;}catch(e){if(e instanceof TypeError)return null;throw e;}
}
function catalogueNode(c:Supported,id=recognitionPreviewStep(cataloguePreviewVersion(c))){
 const inputs:JsonObject={};
 for(const [k,v] of Object.entries(c))if(k!=='kind')inputs['change.'+k]=k==='amountRubles'?calculatorRublesMinor(v as string):k==='patch'||k==='conditions'||k==='assignments'?Object.fromEntries(Object.entries(v).map(([field,val])=>['change.'+k+'.'+field,val])):v;
 return {id,action:'propose_change',subject:'change',operation:c.kind,visible:true,proof:'true' as const,parameters:inputs,requestedOutputs:[recognitionResultKey]};
}
export function recognitionStructuredCatalogueNode(text:string,source?:RecognitionExtractionSource,budget?:RecognitionWorkBudget){
 const c=resolveRecognitionStandaloneCatalogueChange(text,source,budget);return c?catalogueNode(c,recognitionPreviewStep(recognitionStructuredCataloguePreview)):null;
}
export function recognitionCataloguePreviewNode(text:string){const c=explicitRecognitionCatalogueChange(text);return c?catalogueNode(c):null;}

const sameKeys=(o:object,ks:string[])=>Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const fold=(s:string)=>key(s.normalize('NFKC')).replace(/\s+/gu,' ').trim();
/** The caller already obtained the authenticated actor's current, locked workspace.
 * Privately compile a non-applicable proposal. Read ONLY the proved entity role;
 * no operation selection, new financial ID allocation, action or write. */
export async function resolveCataloguePreview(db:PoolClient,owner:string,requestId:string,c:Supported,timezone:string,asOf:string,context:{chatId:string;generation:string;dataRevision:string;structured?:true;ruleMatchBudget?:RecognitionWorkBudget}){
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
 if(c.kind==='undo_chat_change'||c.kind==='undo_chat_counterparty_merge'){
  // Authenticate the latest committed, reversible action from precisely this
  // chat and generation, without reading its undo payload or executing it.
  const action=(await db.query(`SELECT a.id,a.undone,a.undo_patch IS NOT NULL AS reversible,a.intent->'canonical'->>'kind' AS kind,
    a.committed_revision::text AS revision,a.committed_at>clock_timestamp()-interval '30 days' AS recent FROM finance.action a JOIN finance.analyzer_message m ON (m.user_id,m.action_id)=(a.user_id,a.id)
    WHERE a.user_id=$1 AND m.chat_id=$2 AND a.generation=$3 AND a.status='committed' AND m.created_at<=$4::timestamptz
     AND a.committed_revision<=$5::bigint AND a.intent->'canonical'->>'kind' NOT IN ('undo','restore_history')
    ORDER BY a.committed_revision DESC,a.id LIMIT 1 FOR SHARE OF a,m`,[owner,context.chatId,context.generation,asOf,context.dataRevision])).rows[0];
  if(!action?.reversible||!action.recent||action.revision!==context.dataRevision||action.undone||c.kind==='undo_chat_counterparty_merge'&&action.kind!=='merge_counterparties')return null;
  const p:AssistantProposal={version:'cashneuro-change-proposal/1',intent:{kind:'undo',id:requestId,value:action.id},sourceAnswerId:null,
   title:c.kind==='undo_chat_counterparty_merge'?'Отменить последнее объединение контрагентов':'Отменить последнее изменение в этом чате',
   description:['Найдена обратимая запись именно этого чата. Последствия отмены не проверены и отмена не выполнена.']};
  parseIntent(p.intent);return {proposal:p,bindingDigest:recognitionDigest({kind:c.kind,action})};
 }
 const catalog:ChangeCatalog={accounts:[],categories:[],counterparties:[],rules:[],budgets:[]};
 if(c.kind==='account'||c.kind==='create_rule'&&c.conditions.accountName||c.kind==='create_budget'&&c.accountName)catalog.accounts=(await db.query('SELECT id,display_name AS name FROM finance.account WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(c.kind==='category'||c.kind==='create_category'||c.kind==='create_rule'&&c.assignments.categoryName||c.kind==='manage'&&c.entity==='category'||c.kind==='category_binding'||c.kind==='add_catalog_categories'||c.kind==='create_budget'&&c.categoryName)catalog.categories=(await db.query('SELECT id,name,parent_id AS "parentId",role,hidden FROM finance.category WHERE user_id=$1 ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(c.kind==='counterparty'||c.kind==='create_counterparty'||c.kind==='create_rule'&&(c.assignments.counterpartyName||c.conditions.counterpartyName)||c.kind==='manage'&&c.entity==='counterparty')catalog.counterparties=(await db.query('SELECT id,name FROM finance.counterparty WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(c.kind==='budget_limit'||c.kind==='create_budget'||c.kind==='manage'&&c.entity==='budget')catalog.budgets=(await db.query('SELECT id,name,dependency_status FROM finance.budget WHERE user_id=$1 ORDER BY id LIMIT 1001 FOR SHARE',[owner])).rows;
 if(c.kind==='rule'||c.kind==='create_rule'||c.kind==='manage'&&c.entity==='rule'||c.kind==='revise_rule_merchant')catalog.rules=(await db.query("SELECT id,name,enabled,priority,conditions,assignments,dependency_status FROM finance.rule WHERE user_id=$1 ORDER BY id LIMIT 1001 FOR SHARE",[owner])).rows;
 if(Object.values(catalog).some(rows=>rows.length>1000))return null;
 try{
  if(c.kind==='revise_rule_merchant'){
   const matches=catalog.rules.filter(r=>fold(r.name)===fold(c.name));if(matches.length!==1)return null;
   const old=matches[0]!,before=validateRule({name:old.name,priority:old.priority,enabled:old.enabled,conditions:old.conditions,assignments:old.assignments});
   if(!before.conditions.merchantEquals||before.conditions.merchantContains!==undefined||fold(before.conditions.merchantEquals)===fold(c.merchant))return null;
   const patch=validateRule({...before,conditions:{...before.conditions,merchantEquals:c.merchant}});
   const p:AssistantProposal={version:'cashneuro-change-proposal/1',intent:{kind:'rule',id:old.id,patch},sourceAnswerId:null,title:'Изменить условие правила «'+old.name+'»',
    description:['Магазин: «'+before.conditions.merchantEquals+'» → «'+c.merchant+'». Остальные условия и назначения сохраняются. Совпадения по истории не подсчитаны.']};
   parseIntent(p.intent);
   if(context.structured&&context.ruleMatchBudget){
    if(!('dependency_status' in old)||old.dependency_status!=='ready')return null;
    const {savedRuleMatchPopulation}=await import('./analyzer-recognition-rule-match-population.ts');
    const matches=await savedRuleMatchPopulation(db,owner,{...before,id:old.id},{...patch,id:old.id},context.ruleMatchBudget);if(!matches)return null;
    p.description=['Магазин: «'+before.conditions.merchantEquals+'» → «'+c.merchant+'». Остальные условия и назначения сохраняются.',
     `Новых совпадений в сохранённых операциях — ${matches.count}.`+(matches.dates.length?' Даты первых совпадений — '+matches.dates.join(', ')+'.':''),
     ...(patch.enabled?[]:['Правило выключено.']),'Только по сохранённым операциям; это не подтверждает полноту банковской выписки. Операции не изменены.'];
    return {proposal:p,dependencies:matches.dependencies,bindingDigest:recognitionDigest({kind:c.kind,before,intent:p.intent,population:matches.populationDigest})};
   }
   return {proposal:p,bindingDigest:recognitionDigest({kind:c.kind,before,intent:p.intent})};
  }
  const p=compileAssistantChange(c,catalog,{newId:requestId,sourceAnswerId:null,parseRubles:calculatorRublesMinor,timezone});
  if(p.sourceAnswerId!==null)return null;
  if(c.kind==='account'||c.kind==='category'||c.kind==='counterparty'){
   const rows=c.kind==='account'?catalog.accounts:c.kind==='category'?catalog.categories:catalog.counterparties,entity=rows.find(r=>r.id===p.intent.id);
   if(c.kind==='category'&&context.structured&&sameKeys(c.patch,['hidden'])&&c.patch.hidden===true){
    if(!entity||!('parentId' in entity)||entity.parentId===null||'hidden' in entity&&entity.hidden)return null;
   }else if(!entity||!c.patch.name||'hidden' in entity&&entity.hidden||fold(entity.name)===fold(c.patch.name)||
    rows.some(r=>r.id!==entity.id&&fold(r.name)===fold(c.patch.name!)&&(c.kind!=='category'||'parentId' in r&&'parentId' in entity&&r.parentId===entity.parentId)))return null;
  }
  if(context.structured&&c.kind==='create_category'&&c.parentName){const parent=catalog.categories.find(x=>x.id===(p.intent.patch as {parentId?:string})?.parentId);if(!parent||parent.parentId!==null||parent.hidden||parent.role!=='both'&&parent.role!==c.role)return null;}
  if(c.kind==='rule'&&!catalog.rules.some(r=>r.id===p.intent.id&&'dependency_status' in r&&r.dependency_status==='ready'&&(context.structured||r.enabled!==c.enabled)))return null;
  if(c.kind==='create_budget'||c.kind==='budget_limit'){
   if(c.kind==='budget_limit'&&!catalog.budgets.some(b=>b.id===p.intent.id&&'dependency_status' in b&&b.dependency_status==='ready'))return null;
   // Native budget definition, limit scale and period validation with an existing
   // ID. Never construct an action, reserve funds or call the persistence layer.
   const typed=parseBudgetIntent(p.intent);if(!('limitMinor' in typed)||typed.limitMinor!==calculatorRublesMinor(c.amountRubles))return null;
  }
  if(c.kind==='manage'||c.kind==='category_binding'||c.kind==='add_catalog_categories'){
   parseIntent(p.intent);
   const categories=catalog.categories.map(row=>({...row,hidden:row.hidden??false})) as Category[];
   if(c.kind==='category_binding'){
    const resolution=resolveOwnCategory(c.targetKey,categories,'expense',{bindings:{[c.targetKey]:{categoryId:p.intent.categoryId as string,subcategoryId:(p.intent.subcategoryId??null) as string|null}}});
    if(resolution.status!=='resolved')return null;
   }else if(c.kind==='add_catalog_categories'){
    const decisions=selectedCategoryOptions(categories).filter(d=>c.keys.includes(d.key));
    if(decisions.length!==c.keys.length||decisions.some(d=>d.status==='hidden'||d.status==='ambiguous'))return null;
    p.description=decisions.map(d=>d.label+': '+(d.status==='present'?'уже есть':'предлагается добавить'));
   }else if(c.entity==='category'){
    const target=categories.find(x=>x.id===p.intent.id);
    if(!target||target.hidden)return null;
    if(c.action==='move'){
     const parent=categories.find(x=>x.id===p.intent.parentId);
     if(!target.parentId||!parent||parent.parentId!==null||parent.id===target.id||parent.hidden||parent.id===target.parentId||parent.role!=='both'&&target.role!==parent.role)return null;
    }else if(c.action==='merge'){
     const ids=p.intent.sourceIds;if(!Array.isArray(ids)||ids.some(id=>!categories.some(x=>x.id===id&&!x.hidden&&x.parentId===target.parentId&&x.role===target.role)))return null;
    }else if(p.intent.replacementId!==null&&!categories.some(x=>x.id===p.intent.replacementId&&!x.hidden&&x.role===target.role&&x.parentId===target.parentId))return null;
   }
   if(c.kind==='manage')p.description=[
    ...(c.action==='merge'?['Источник: '+c.sourceNames!.join(', ')+'; цель: '+c.name]:c.action==='move'?['В категорию «'+c.parentName+'»']:
      c.entity==='category'?[c.replacementName?'Замена на категорию «'+c.replacementName+'»':'Снять назначения удаляемой категории, не удалять операции']:[]),
    'Объекты разрешены по именам текущего владельца. Точные последствия не подсчитаны.'];
  }
  return {proposal:p,bindingDigest:recognitionDigest({kind:c.kind,intent:p.intent})};
 }catch(e){if(e instanceof TypeError)return null;throw e;}
}
