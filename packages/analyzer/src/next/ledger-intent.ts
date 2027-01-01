import type {Intent,SimpleIntent,ConditionEdit} from './intent.ts';
import type {Environment} from './tasks.ts';
import {foldSource,sourceNameIndex,sourceOccurrences} from './source-literals.ts';
import {monthHalfPeriods,historicalReadPeriodExpression as periodExpression,periodFacts} from './period.ts';
import {hasExplicitComparisonBase} from './comparison-periods.ts';
import {literalReadFilter} from './read-filters.ts';

type Read=Extract<SimpleIntent,{action:'read'}>;
type Set=Extract<ConditionEdit,{op:'set'}>;
const set=(field:Set['field'],expression:string):Set=>({field,op:'set',expression});

type TransferRequirement={metric:'transfers_in'|'transfers_out';partyQuote:string};

/** Derive only a single directional transfer selection from the source.
 * A named party, by itself, does not change the meaning of an income query. */
function explicitTransferRequirement(question:string):TransferRequirement|null{
 const text=foldSource(question);
 if(!/(?:сколько|покажи|выведи|посчитай|сумм|итог|оставь|отбери)/u.test(text))return null;
 const relationship=/(?<!\p{L})перевод(?:ы|ов|а|ом|ами)?\s+(?:(?:пришедшие|поступившие|отправленные)\s+)?(от|к|в адрес)\s+(?:контрагент[ауе]?\s+)?("[^"\n]{1,160}")/gu;
 const matches=[...text.matchAll(relationship)];
 if(matches.length!==1)return null;
 const match=matches[0]!;
 const preceding=text.slice(0,match.index);
 const following=text.slice(match.index!+match[0].length);
 const limited=/(?:^|\s)только(?:\s+(?:входящие|исходящие))?\s*$/u.test(preceding);
 if (/(?<!\p{L})(?:не|без|кроме|исключи|включая|помимо|вместе с)(?:\s+\p{L}+){0,3}\s*$/u.test(preceding)||
     /(?:доход|расход|поступлен)\p{L}*\s+(?:и|а также)\s/u.test(preceding)||
     /(?:и|затем|потом|а также)\s+(?:(?:отдельно|еще)\s+)?(?:доход|расход|поступлен|иного получателя)/u.test(following)||
     !limited&&/(?:доход|расход|поступлен)/u.test(preceding)||
     /(?:^|[,.;]\s*)\s*(?:сначала|потом|затем|а также)/u.test(preceding))return null;
 const metric=match[1]==='от'?'transfers_in':'transfers_out';
 const adjective=/(?<!\p{L})(входящ|исходящ)(?:ие|их)\s*$/u.exec(preceding)?.[1];
 if(adjective&&(adjective==='входящ')!==(metric==='transfers_in'))throw new TypeError('TASK_TRANSFER_SCOPE_CONFLICT');
 return {metric,partyQuote:match[2]!};
}

function groundNamedTransfer(intent:Read,env:Environment):Read{
 const requirement=explicitTransferRequirement(env.question);
 if(!requirement)return intent;
 const {metric,partyQuote}=requirement;
 const {parameters:p}=intent;
 const names=env.catalog.counterparties.map(c=>c.name);
 const requested=sourceNameIndex('counterparties',partyQuote,env.question,names);
 const party=p.conditions.find(edit=>edit.field==='counterparties');
 // A directional contradiction or different party needs resolution before
 // review or execution. Interpreting a broad scalar as a subset is safe
 // only when the source explicitly supplies the exact selection.
 if(p.metric&&p.metric!==metric&&p.metric!=='transfers'&&p.metric!=='income'&&p.metric!=='expenses'&&p.metric!=='turnover')
  throw new TypeError('TASK_TRANSFER_SCOPE_CONFLICT');
 if(party&&(party.op!=='set'||literalReadFilter('counterparties',party.expression)?.noCounterparty||
    sourceNameIndex('counterparties',party.expression,env.question,names)!==requested))
  throw new TypeError('TASK_TRANSFER_SCOPE_CONFLICT');
 return p.metric===metric&&party?intent:{...intent,parameters:{...p,metric,
  conditions:party?p.conditions:[...p.conditions,set('counterparties',partyQuote)]}};
}

function categorySections(intent:Read,env:Environment):Intent|null{
 const {conditions,metric,grouping}=intent.parameters;
 if(!metric||grouping!=='category'||!/(?:отдельн|раздельн|двумя\s+суммами|по\s+каждой)/u.test(foldSource(env.question)))return null;
 const filter=conditions.find(e=>e.field==='categories');
 if(filter?.op!=='set'||!sourceOccurrences(filter.expression,env.question).length)return null;
 const names=env.catalog.categories.map(c=>c.name);
 const parts=filter.expression.split(/\s+и\s+|\s*,\s*/u);
 if(parts.length<2||parts.length>5||/^(?:без|кроме|исключая)\s/iu.test(filter.expression))return null;
 try{
  // The same text can be a single real category name. Respect that reading.
  try{sourceNameIndex('categories',filter.expression,env.question,names);return null;}
  catch(error){if(!(error instanceof TypeError)||error.message!=='TASK_ENTITY_MISSING')return null;}
  const indices=parts.map(part=>sourceNameIndex('categories',part,env.question,names));
  if(new Set(indices).size!==indices.length)return null;
 }catch{return null;}
 return {...intent,action:'report',parameters:{steps:parts.map((part,i)=>({key:'s'+(i+1),after:[],bindings:[],
  intent:{...intent,parameters:{...intent.parameters,conditions:conditions.map(e=>e===filter?set('categories',part):e)}}}))}};
}

function purchaseDates(intent:Extract<SimpleIntent,{action:'explain'}>,env:Environment):Intent{
 if(intent.parameters.subject.kind!=='concept')return intent;
 const question=env.question;
 const posted=/(?<!\p{L})банк\s+(?:пров[её]л|обработал|отразил)|(?:дата|даты)\s+проводки/iu.exec(question);
 if(!posted||!/(?:покупк|оплат|купил|списан)/iu.test(question)||!/(?:отч[её]т|отбор|период|обе даты)/iu.test(question))return intent;
 const operation=question.slice(0,posted.index);
 const explicitlyDated=periodFacts(operation,env.date).filter(({period})=>period.from&&period.from===period.through);
 const amounts=[...operation.matchAll(/(?<![\d.,-])(\d[\d ]*(?:[.,]\d{1,2})?)\s*(?:₽|рубл(?:ей|я|ь))/giu)];
 if(explicitlyDated.length!==1||amounts.length!==1)return intent;
 const subject={kind:'operation_dates' as const,dateQuote:explicitlyDated[0]!.source,amountQuote:amounts[0]![0]};
 return {...intent,parameters:{subject}};
}

/** Recover a typed condition only from a proved literal in the question and
 * a compatible read, before either preparing or reviewing the execution. */
export function groundLedgerIntent(intent:Intent,env:Environment):Intent{
 if(intent.binding.mode!=='new')return intent;
 if(intent.action==='explain')return purchaseDates(intent,env);
 if(intent.action!=='read')return intent;
 intent=groundNamedTransfer(intent,env);
 const structured=categorySections(intent,env);
 if(structured)return structured;
 const question=env.question,text=foldSource(question),p=intent.parameters;
 let {metric,grouping,conditions,options}=p;
 const kind=conditions.find(e=>e.field==='kind');
 if((metric==='turnover'||metric==='unresolved')&&kind?.op==='set'&&literalReadFilter('role',kind.expression)?.role==='unresolved'&&
    sourceOccurrences(kind.expression,question).length&&!/оборот|сравни|сопоставь/u.test(text)&&!conditions.some(e=>e.field==='role')){
  metric='unresolved';
  conditions=conditions.filter(e=>e!==kind);
 }
 const party=conditions.find(e=>e.field==='counterparties');
 const external=/(?:другим людям|третьим лицам|чужие исходящие)/u.test(text)&&
  /(?:собственн|(?:свои|мои)).{0,34}(?:не (?:бери|включай|учитывай)|отсеки|исключи)|(?:без|исключая) (?:собственных|своих|моих) переводов/u.test(text)&&
  !/(?:включая|вместе с) (?:моими|своими|собственными)/u.test(text);
 if(['transfers_out','other_transfers_out'].includes(metric??'')&&external&&party?.op==='set'&&
    literalReadFilter('counterparties',party.expression)?.noCounterparty&&sourceOccurrences(party.expression,question).length){
  metric='other_transfers_out';
  if(kind?.op==='set'&&/^исходящ(?:их|ие)$/u.test(foldSource(kind.expression))&&sourceOccurrences(kind.expression,question).length)
   conditions=conditions.filter(e=>e!==kind);
  if((grouping===null||grouping==='none')&&/^(?:покажи|выведи)|(?:вытащи|отбери) (?:те|операции)/u.test(text)&&
     !/(?:сумм|итог|сколько|одним числом)/u.test(text))grouping='operation';
 }
 const account=conditions.find(e=>e.field==='accounts');
 if(account?.op==='set'&&!conditions.some(e=>e.field==='inclusion')){
  const inactive=/по отключ[её]нному(?: от аналитики)?(?=\s+[«"“])/iu.exec(question);
  if(inactive){
   const names=env.catalog.accounts.map(a=>a.name);
   const quoted=question.slice(inactive.index+inactive[0].length).match(/^\s*([«"“][^»"”]{1,160}[»"”])/u)?.[1];
   try{
    const index=sourceNameIndex('accounts',account.expression,question,names);
    if(quoted&&env.catalog.accounts[index]?.analyticsEnabled===false&&sourceNameIndex('accounts',quoted,question,names)===index)
     conditions=[...conditions,set('inclusion',inactive[0])];
   }catch{/* The ordinary account resolver reports the actual ambiguity. */}
  }
 }
 const period=conditions.find(e=>e.field==='period');
 if(p.comparison==='custom'&&period?.op==='set'&&p.options.comparisonPeriod&&!hasExplicitComparisonBase(question)&&
    /(?:сравн|сопостав)/u.test(text)&&!/(?:наоборот|обратном порядке)/u.test(text)){
  const halves=monthHalfPeriods(question);
  if(halves){
   const {from,through}=periodExpression(period.expression,question,env.date);
   const base=p.options.comparisonPeriod;
   if(from===halves.first.from&&through===halves.first.through&&base.from===halves.second.from&&base.through===halves.second.through){
    conditions=conditions.map(e=>e===period?set('period',halves.second.from+'/'+halves.second.through):e);
    options={...options,comparisonPeriod:halves.first};
   }
  }
 }
 return metric===p.metric&&grouping===p.grouping&&conditions===p.conditions&&options===p.options?intent:
  {...intent,parameters:{...p,metric,grouping,conditions,options}};
}
