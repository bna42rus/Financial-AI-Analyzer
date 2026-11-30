import {intentVersion} from './intent.ts';
import type {Binding,SimpleIntent} from './intent.ts';
import type {AssistantChange} from '../assistant-changes.ts';
import type {State} from './tasks.ts';
import type {Catalog} from '../yandex-contract.ts';
import {foldSource} from './source-literals.ts';
import {parseMoneyLiteral} from '../money-literals.ts';

function propose(parameters:AssistantChange,binding:Binding={mode:'new'}):SimpleIntent{
 return {version:intentVersion,action:'propose',binding,parameters,presentation:{format:'auto',detail:'normal'}};
}
/** Only explicit, single proposals. Names and comments retain their spelling.
 * The ordinary proposal adapter still validates scope and requires confirmation. */
export function localChangeIntent(question:string,state:State,catalog:Catalog):SimpleIntent|null{
 if(state.running||state.pending||state.failure)return null;
 const source=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const party=/^создай контрагента «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(party)return propose({kind:'create_counterparty',name:party[1]!});
 const category=/^создай (расходную|доходную) категорию «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(category)return propose({kind:'create_category',name:category[2]!,role:foldSource(category[1]!)==='расходную'?'expense':'income'});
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
 const futureRule=/^создай правило «([^«»\r\n]{1,160})»: все будущие покупки в магазине «([^«»\r\n]{1,160})» относить к категории «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(futureRule)return propose({kind:'create_rule',name:futureRule[1]!,conditions:{merchantEquals:futureRule[2]!,kind:'purchase'},assignments:{categoryName:futureRule[3]!}});
 const budget=/^создай месячный бюджет «([^«»\r\n]{1,160})» на категорию «([^«»\r\n]{1,160})» с лимитом (.+?) со следующего месяца (с уч[её]том возвратов|без вычета возвратов)$/iu.exec(source);
 if(budget){
  try{
   const minor=BigInt(parseMoneyLiteral(budget[3]!));
   if(minor<=0n)return null;
   const amountRubles=(minor/100n)+'.'+String(minor%100n).padStart(2,'0');
   return propose({kind:'create_budget',name:budget[1]!,categoryName:budget[2]!,period:'month',amountRubles,applyFrom:'next',
    basis:foldSource(budget[4]!)==='с учетом возвратов'?'net':'gross'});
  }catch{return null;}
 }
 const active=state.history.find(task=>task.handle===state.active);
 if(active?.kind!=='read')return null;
 const binding={mode:'reference',handle:active.handle,conditions:'pin'} as const;
 const comment=/^добавь этим операциям комментарий «([^«»\r\n]{1,1000})»$/iu.exec(source);
 if(comment)return propose({kind:'answer_operations',patch:{comment:comment[1]!}},binding);
 const assign=/^назначь этим операциям (категорию|контрагента) «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(assign)return propose({kind:'answer_operations',patch:foldSource(assign[1]!)==='категорию'?{categoryName:assign[2]!}:{counterpartyName:assign[2]!}},binding);
 const apply=/^примени правило «([^«»\r\n]{1,160})» к этим операциям$/iu.exec(source)
  ?? /^покажи,? на какие из этих операций сработает правило «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(apply)return propose({kind:'apply_rule',name:apply[1]!},binding);
 const phrase=foldSource(source);
 if(/^пометь (?:эти|найденные) операции для проверки$/u.test(phrase))return propose({kind:'answer_operations',patch:{reviewRequested:true}},binding);
 if(/^этот перевод был себе(?:: подготовь исправление)?$/u.test(phrase)&&active.result.operationCount===1&&
    ['transfers','transfers_in','transfers_out','own_transfers'].includes(active.node.query.metric))
  return propose({kind:'answer_operations',patch:{kind:'own_transfer',role:'neutral'}},binding);
 if(phrase==='исключи эти операции из аналитики')return propose({kind:'answer_operations',patch:{inclusion:'exclude'}},binding);
 if(phrase==='включи эти операции в аналитику')return propose({kind:'answer_operations',patch:{inclusion:'include'}},binding);
 if(phrase==='сними исключение с этих операций')return propose({kind:'answer_operations',patch:{inclusion:'default'}},binding);
 return null;
}
