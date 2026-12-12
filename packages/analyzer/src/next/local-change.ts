import {intentVersion} from './intent.ts';
import type {Binding,SimpleIntent} from './intent.ts';
import type {NextChange} from './change.ts';
import type {State} from './tasks.ts';
import type {Catalog} from '../yandex-contract.ts';
import {foldSource} from './source-literals.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {parseBudgetLimitChange} from './budget-decisions.ts';
import {similarPurchaseCategoryRequest} from './similar-category.ts';
import type {PurchaseAnalyticsRequest,PurchaseExecution} from './purchase-analytics.ts';

function propose(parameters:NextChange,binding:Binding={mode:'new'}):SimpleIntent{
 return {version:intentVersion,action:'propose',binding,parameters,presentation:{format:'auto',detail:'normal'}};
}
export function selectedCounterpartyRegistration(question:string){
 const match=/^создай контрагента «([^«»\r\n]{1,120})»,? привяжи (?:выбранные|эти) переводы(?: из отч[её]та (t[1-9]\d*))? и запомни получателя для будущих переводов[.!]?$/iu.exec(question.trim());
 return match?{name:match[1]!,handle:match[2]?.toLowerCase()}:null;
}
export function sourceDraftProposal(question:string,state:State):SimpleIntent|null{
 if(state.running||state.pending||state.failure)return null;
 const source=question.trim();
 const budget=/^подготовь черновик бюджета «([^«»\r\n]{1,160})» по категории «([^«»\r\n]{1,160})»: (\d{1,12}(?:[.,]\d{1,2})?) рубл(?:ь|я|ей) в месяц (с уч[её]том возвратов|без вычета возвратов),? начиная со следующего (?:периода|месяца)\. сохраню сам(?:а)? позже[.!]?$/iu.exec(source);
 if(budget&&BigInt(parseMoneyLiteral(budget[3]!+' рублей'))>0n)return propose({kind:'create_budget',name:budget[1]!,categoryName:budget[2]!,
  amountRubles:budget[3]!.replace(',','.'),period:'month',basis:foldSource(budget[4]!)==='с учетом возвратов'?'net':'gross',applyFrom:'next'});
 const active=state.history.find(task=>task.handle===state.active);
 if(active?.kind!=='read')return null;
 const comment=/^в (?:том|этом|предыдущем) списке у каждой операции хочу комментарий «([^«»\r\n]{1,160})»\. пока только подготовь изменение,? без сохранения[.!]?$/iu.exec(source);
 return comment?propose({kind:'answer_operations',patch:{comment:comment[1]!}},{mode:'continue',conditions:'pin'}):null;
}
export type ChangeInspection=PurchaseAnalyticsRequest|PurchaseExecution|{kind:'rules';names:string[]}|{kind:'category_overlap'}|{kind:'category_removal';name:string}|{kind:'recurring_selection';names:string[];estimate:boolean}|{kind:'proposal_impact'}|{kind:'transport_purchase';priceMinor:string;monthlyMinor:string;months:number;historyPeriod?:string}|{kind:'rule_candidates';name:string}|{kind:'own_account_transfers';name:string}|{kind:'counterparty_evidence';name:string};
export function changeInspection(question:string):ChangeInspection|null{
 const text=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const failure=/^почему (?:это )?правило «([^«»\r\n]{1,160})» не сработало(?: для этой операции)?$/iu.exec(text);
 if(failure)return {kind:'rules',names:[failure[1]!]};
 const collision=/^почему одновременно подходят (?:два )?правила «([^«»\r\n]{1,160})» и «([^«»\r\n]{1,160})»(?: для этой операции)?$/iu.exec(text);
 if(collision)return {kind:'rules',names:[collision[1]!,collision[2]!]};
 const history=/^(?:покажи старые операции,? к которым можно применить правило «([^«»\r\n]{1,160})»|сколько операций (?:реально )?изменится,? если применить правило «([^«»\r\n]{1,160})» к истории|покажи,? сколько старых операций изменит правило «([^«»\r\n]{1,160})»)$/iu.exec(text);
 if(history)return {kind:'rule_candidates',name:(history[1]??history[2]??history[3])!};
 const recurring=/^(составь список для проверки отмены сервисов|покажи список для самостоятельной проверки отмены сервисов|сколько освободится,? если я отменю платежи сервисам|сколько денег освободится,? если я перестану платить сервисам|оцени экономию,? если я отменю платежи сервисам) (.+)$/iu.exec(text);
 if(recurring&&/^«[^«»\r\n]{1,160}»(?:(?:, | и )«[^«»\r\n]{1,160}»){0,9}$/u.test(recurring[2]!)){
  const names=[...recurring[2]!.matchAll(/«([^«»]+)»/gu)].map(match=>match[1]!);
  return {kind:'recurring_selection',names,estimate:/^(?:сколько|оцени)/u.test(foldSource(recurring[1]!))};
 }
 if(/^(?:какие мои категории пересекаются по смыслу|проверь,? какие категории у меня дублируют друг друга по смыслу|найди смысловые пересечения моих категорий|покажи пересекающиеся по смыслу категории)$/iu.test(text))return {kind:'category_overlap'};
 if(/^покажи,? какие операции изменятся,? прежде чем сохранять$/iu.test(text))return {kind:'proposal_impact'};
 const account=/^(?:это мой сч[её]т «([^«»\r\n]{1,160})»: как это повлияет на переводы|какие переводы можно пересмотреть по моему сч[её]ту «([^«»\r\n]{1,160})»)$/iu.exec(text);
 if(account)return {kind:'own_account_transfers',name:account[1]??account[2]!};
 const party=/^почему двум людям присвоен один контрагент «([^«»\r\n]{1,160})»$/iu.exec(text);
 if(party)return {kind:'counterparty_evidence',name:party[1]!};
 const car=/^сравни покупку машины за (.+?) и мои нынешние расходы на транспорт за (\d{1,2}) (?:месяц|месяца|месяцев)(?:,|;) расходы на машину в месяц (.+?)(?:; (?:история|период истории) (.+))?$/iu.exec(text);
 if(car){
  try{
   const priceMinor=parseMoneyLiteral(car[1]!),monthlyMinor=parseMoneyLiteral(car[3]!),months=Number(car[2]);
   if(months>=1&&months<=60&&BigInt(priceMinor)>0n&&BigInt(monthlyMinor)>=0n)return {kind:'transport_purchase',priceMinor,monthlyMinor,months,...(car[4]?{historyPeriod:car[4]}:{})};
  }catch{return null;}
 }
 const category=/^какие операции потеряют (?:категорию|подкатегорию) при удалении (?:категории|подкатегории) «([^«»\r\n]{1,160})»$/iu.exec(text);
 return category?{kind:'category_removal',name:category[1]!}:null;
}
/** Only explicit, single proposals. Names and comments retain their spelling.
 * The ordinary proposal adapter still validates scope and requires confirmation. */
export function localChangeIntent(question:string,state:State,catalog:Catalog):SimpleIntent|null{
 if(state.running||state.pending)return null;
 const source=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const phrase=foldSource(source);
 const budgetDecision=parseBudgetLimitChange(question);if(budgetDecision)return propose(budgetDecision);
 if(/^отмени последнее подтвержденное изменение(?: в этом чате)?$/u.test(phrase))return propose({kind:'undo_chat_change'});
 if(/^(?:раздели ошибочно объединенного контрагента|отмени последнее объединение контрагентов в этом чате)$/u.test(phrase))
  return propose({kind:'undo_chat_counterparty_merge'});
 const party=/^создай контрагента (?:«([^«»\r\n]{1,160})»|([\p{L}][\p{L}-]{0,79}))$/iu.exec(source);
 if(party)return propose({kind:'create_counterparty',name:party[1]??party[2]!});
 const merge=/^(?:подготовь объединение|объедини) контрагента «([^«»\r\n]{1,160})» (?:с контрагентом|в контрагента) «([^«»\r\n]{1,160})»(?: и покажи затронутые операции)?$/iu.exec(source);
 if(merge)return propose({kind:'manage',entity:'counterparty',action:'merge',name:merge[2]!,sourceNames:[merge[1]!]});
 const category=/^создай (расходную|доходную) категорию «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(category)return propose({kind:'create_category',name:category[2]!,role:foldSource(category[1]!)==='расходную'?'expense':'income'});
 const restaurants=/^привяжи (?:распознаваемые )?рестораны к (?:моей )?категории «([^«»\r\n]{1,160})»(?: после подтверждения)?$/iu.exec(source);
 if(restaurants)return propose({kind:'category_binding',targetKey:'cafe',categoryName:restaurants[1]!});
 const child=/^(?:создай|добавь) подкатегорию «([^«»\r\n]{1,160})» в категори[ию] «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(child){
  const parents=catalog.categories.filter(c=>c.parentId===null&&foldSource(c.name)===foldSource(child[2]!));
  const role=parents[0]?.role;
  if(parents.length===1&&(role==='expense'||role==='income'||role==='both'))return propose({kind:'create_category',name:child[1]!,parentName:child[2]!,role});
  return null;
 }
 const move=/^перенеси подкатегорию «([^«»\r\n]{1,160})» в категорию «([^«»\r\n]{1,160})»(?: и покажи последствия)?$/iu.exec(source);
 const hide=/^покажи,? что изменится,? если скрыть подкатегорию «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(move||hide){
  const name=(move??hide)![1]!;
  const matches=catalog.categories.filter(c=>foldSource(c.name)===foldSource(name)||c.parentId!==null&&
   catalog.categories.some(parent=>parent.id===c.parentId&&foldSource(parent.name+' / '+c.name)===foldSource(name)));
  if(matches.length!==1||matches[0]!.parentId===null)return null;
  return move?propose({kind:'manage',entity:'category',action:'move',name,parentName:move[2]!}):propose({kind:'category',name,patch:{hidden:true}});
 }
 const rename=/^переименуй (категорию|контрагента|сч[её]т) «([^«»\r\n]{1,160})» в «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(rename){
  const target=foldSource(rename[1]!);
  return propose({kind:target==='категорию'?'category':target==='контрагента'?'counterparty':'account',name:rename[2]!,patch:{name:rename[3]!}});
 }
 const rule=/^(включи|отключи) правило «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(rule)return propose({kind:'rule',name:rule[2]!,enabled:foldSource(rule[1]!)==='включи'});
 const futureRule=/^создай правило «([^«»\r\n]{1,160})»: все будущие покупки в магазине «([^«»\r\n]{1,160})» относить к категории «([^«»\r\n]{1,160})»(?:[.,] но сначала объясни его простым языком)?$/iu.exec(source);
 if(futureRule)return propose({kind:'create_rule',name:futureRule[1]!,conditions:{merchantEquals:futureRule[2]!,kind:'purchase'},assignments:{categoryName:futureRule[3]!}});
 const rentRule=/^создай правило «([^«»\r\n]{1,160})»: исходящие переводы контрагенту «([^«»\r\n]{1,160})» с описанием,? содержащим «([^«»\r\n]{1,160})»,? относить к категории «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(rentRule)return propose({kind:'create_rule',name:rentRule[1]!,conditions:{counterpartyName:rentRule[2]!,descriptionContains:rentRule[3]!,direction:'out',kind:'transfer_out'},assignments:{categoryName:rentRule[4]!}});
 const revise=/^измени правило «([^«»\r\n]{1,160})»: магазин равен «([^«»\r\n]{1,160})»(?: и покажи новые совпадения)?$/iu.exec(source);
 if(revise)return propose({kind:'revise_rule_merchant',name:revise[1]!,merchant:revise[2]!});
 const budget=/^(?:создай|подготовь) месячный бюджет «([^«»\r\n]{1,160})» на категорию «([^«»\r\n]{1,160})» с лимитом (.+?) со следующего месяца (с уч[её]том возвратов|без вычета возвратов)$/iu.exec(source);
 if(budget){
  try{
   const minor=BigInt(parseMoneyLiteral(budget[3]!));
   if(minor<=0n)return null;
   const amountRubles=(minor/100n)+'.'+String(minor%100n).padStart(2,'0');
   return propose({kind:'create_budget',name:budget[1]!,categoryName:budget[2]!,period:'month',amountRubles,applyFrom:'next',
    basis:foldSource(budget[4]!)==='с учетом возвратов'?'net':'gross'});
  }catch{return null;}
 }
 // Standalone proposals can start a new task after an error. A proposal that
 // refers to selected operations must not inherit context from a failed turn.
 if(state.failure)return null;
 const active=state.history.find(task=>task.handle===state.active);
 const binding:Binding=active?.kind==='read'?{mode:'reference',handle:active.handle,conditions:'pin'}:{mode:'new'};
 const transferBinding:Binding=active?.kind==='read'&&['transfers','transfers_in','transfers_out','own_transfers'].includes(active.node.query.metric)?binding:{mode:'new'};
 const register=selectedCounterpartyRegistration(source);
 if(register){
  const reference=register.handle?state.history.find(task=>task.handle===register.handle):active;
  if(reference?.kind!=='read'||!['transfers','transfers_in','transfers_out','unresolved'].includes(reference.node.query.metric))return null;
  return propose({kind:'register_selected_counterparty',name:register.name},{mode:'reference',handle:reference.handle,conditions:'pin'});
 }
 const attach=/^привяжи (?:эти|выбранные) переводы к контрагенту «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(attach)return propose({kind:'answer_operations',patch:{counterpartyName:attach[1]!}},transferBinding);
 const remember=/^запомни этого получателя как контрагента «([^«»\r\n]{1,120})» для будущих переводов$/iu.exec(source);
 if(remember)return propose({kind:'remember_answer',name:'Переводы: '+remember[1]!,assignments:{counterpartyName:remember[1]!}},transferBinding);
 const selectedShop=/^все будущие покупки в этом магазине относить к категории «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(selectedShop)return propose({kind:'selected_shop_rule',category:selectedShop[1]!},binding);
 const split=/^раздели (?:эту )?покупку: (.+)$/iu.exec(source);
 if(split){
  const parts=split[1]!.split(/\s*;\s*/u).map(part=>/^«([^«»\r\n]{1,160})»\s+[—–-]\s+(.+)$/u.exec(part));
  if(parts.length>=2&&parts.length<=20&&parts.every(part=>part!==null)){
   try{
    const parsed=parts.map(part=>({category:part![1]!,amountMinor:parseMoneyLiteral(part![2]!)}));
    if(parsed.every(part=>/^[1-9][0-9]{0,15}$/u.test(part.amountMinor)))return propose({kind:'split_purchase',parts:parsed},binding);
   }catch{return null;}
  }
 }
 const refund=/^свяжи этот возврат с выбранной покупкой(?: на сумму (.+))?$/iu.exec(source);
 if(refund){
  try{
   const amountMinor=refund[1]?parseMoneyLiteral(refund[1]):null;
   if(amountMinor===null||/^[1-9][0-9]{0,15}$/u.test(amountMinor))return propose({kind:'link_refund',amountMinor},binding);
  }catch{return null;}
 }
 const own=/^запомни (?:эти )?переводы по этим собственным реквизитам в обоих направлениях(?: как правило)? «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(own)return propose({kind:'remember_answer',name:own[1]!,assignments:{kind:'own_transfer',role:'neutral'}},binding);
 if(active?.kind!=='read')return null;
 if(similarPurchaseCategoryRequest(question))return propose({kind:'similar_purchase_category'},binding);
 const comment=/^добавь (?:этим|выбранным) операциям комментарий «([^«»\r\n]{1,1000})»$/iu.exec(source);
 if(comment)return propose({kind:'answer_operations',patch:{comment:comment[1]!}},binding);
 const assign=/^назначь этим операциям (категорию|контрагента) «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(assign)return propose({kind:'answer_operations',patch:foldSource(assign[1]!)==='категорию'?{categoryName:assign[2]!}:{counterpartyName:assign[2]!}},binding);
 const chosenCategory=/^этим покупкам поставь категорию (?:«([^«»\r\n]{1,160})»|([^«»\r\n]{1,160}))$/iu.exec(source);
 if(chosenCategory){
  const matches=catalog.categories.filter(category=>foldSource(category.name)===foldSource(chosenCategory[1]??chosenCategory[2]!));
  if(matches.length!==1)return null;
  const category=matches[0]!,parent=catalog.categories.find(entry=>entry.id===category.parentId);
  return propose({kind:'categorize_purchases',category:parent?.name??category.name,subcategory:parent?category.name:null},binding);
 }
 const apply=/^примени правило «([^«»\r\n]{1,160})» к этим операциям$/iu.exec(source)
  ?? /^покажи,? на какие из этих операций сработает правило «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(apply)return propose({kind:'apply_rule',name:apply[1]!},binding);
 if(/^пометь (?:эти|найденные) операции для проверки$/u.test(phrase))return propose({kind:'answer_operations',patch:{reviewRequested:true}},binding);
 if(/^этот перевод был себе(?:: подготовь исправление)?$/u.test(phrase)&&active.result.operationCount===1&&
    ['transfers','transfers_in','transfers_out','own_transfers'].includes(active.node.query.metric))
  return propose({kind:'answer_operations',patch:{kind:'own_transfer',role:'neutral'}},binding);
 if(/^(?:исключи эти операции из аналитики|исключи из аналитики только операции этого ответа)$/u.test(phrase))return propose({kind:'answer_operations',patch:{inclusion:'exclude'}},binding);
 if(/^(?:включи эти операции|верни (?:эти операции|их)) в аналитику$/u.test(phrase))return propose({kind:'answer_operations',patch:{inclusion:'include'}},binding);
 if(phrase==='сними исключение с этих операций')return propose({kind:'answer_operations',patch:{inclusion:'default'}},binding);
 return null;
}
