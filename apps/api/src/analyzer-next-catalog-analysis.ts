/** Owner-scoped audit journal and terminal-part usage. No mutations,
 * arbitrary model identifiers or assumptions about a counterparty's identity. */
import type {PoolClient} from 'pg';
import type {CatalogAnalysis} from '../../../packages/analyzer/src/next/catalog-analysis.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationsCatalog,OperationRow,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
type Data={catalog:OperationsCatalog;rows:OperationRow[]};
const say=(text:string,ids:Iterable<string>=[])=>({text,dependencyIds:[...new Set(ids)]});
const money=(n:bigint)=>factDisplay(n.toString(),'money');
const note=' Никаких изменений не сделано. Полнота выписок не подтверждена.';
export async function catalogAnalysis(db:PoolClient,userId:string,input:CatalogAnalysis,env:Environment,data:Data,timezone:string){
 const global=env.global.filter,through=input.period.through??global.through??env.date;
 const filter:OperationsFilter={...global,...input.period,through:through>env.date?env.date:through};
 if(filter.from&&filter.from>filter.through!)return say('Выбранный период ещё не наступил.'+note);
 if(global.calendarBasis==='posted'||global.postedFrom||global.postedThrough)return say('Для этого расчёта выберите даты операций; даты проводки не подменены.'+note);
 if(input.mode==='party_rename_history'){
  if(global.metric&&global.metric!=='transfers_out')return say('Текущий показатель несовместим с исходящими переводами.'+note);
  if(global.counterpartyIds&&!global.counterpartyIds.includes(input.partyId))return say('Контрагент вне текущей выборки.'+note);
  const party=data.catalog.counterparties.find(c=>c.id===input.partyId);
  if(!party)return say('Карточка контрагента не найдена.'+note);
  const history=await db.query<{committed_at:Date;before_name:string;after_name:string}>(`SELECT a.committed_at,c.value->'before'->'values'->>'name' AS before_name,c.value->'after'->'values'->>'name' AS after_name
   FROM finance.action a CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.change_set)='array' THEN a.change_set ELSE '[]'::jsonb END) c(value)
   WHERE a.user_id=$1 AND a.generation=$2 AND a.status='committed' AND NOT a.undone
   AND c.value->>'kind'='counterparty' AND c.value->>'id'=$3
   AND c.value->'before'->'values'->>'name' IS NOT NULL AND c.value->'after'->'values'->>'name' IS NOT NULL
   AND c.value->'before'->'values'->>'name'<>c.value->'after'->'values'->>'name'
   ORDER BY a.committed_revision DESC LIMIT 2`,[userId,env.scope.generation,input.partyId]);
  const event=history.rows[0];
  if(!event||event.after_name!==party.name||!Number.isFinite(event.committed_at.getTime()))
   return say('Подтверждённой даты переименования этой карточки нет. По похожим названиям границу сравнения не определяю. Проверьте доступную историю изменений: старые записи могут быть удалены по правилам хранения.'+note);
  const day=calendarDay(event.committed_at,timezone);
  if(day>env.date)return say('Дата переименования вне доступной истории.'+note);
  const f:OperationsFilter={...filter,metric:'transfers_out',counterpartyIds:[input.partyId]};
  const rows=createOperationSelector(data.rows,data.catalog)(f).filter(row=>temporalInformationKnown(row,f));
  const groups=[{count:0,minor:0n},{count:0,minor:0n},{count:0,minor:0n}],ids:string[]=[];
  for(const row of rows){
   const parts=row.parts.filter(p=>operationPartMatches(p,row,f)&&(p.included||f.includeExcluded));
   if(!parts.length)continue;
   const amount=parts.reduce((n,p)=>n+metricAmount('transfers_out',p,row),0n);
   const date=operationDay(row.date),i=date<day?0:date>day?1:2;
   groups[i]!.minor+=amount;groups[i]!.count++;ids.push(row.id);
  }
  const lines=groups.map((g,i)=>['До даты переименования','После даты переименования','В день переименования (отдельно)'][i]+': '+money(g.minor)+', операций '+g.count+'.');
  const {weekdays,timeFrom,timeThrough,...withoutClock}=f;
  const uncertain=!!(weekdays?.length||timeFrom||timeThrough)&&createOperationSelector(data.rows,data.catalog)(withoutClock).some(row=>!temporalInformationKnown(row,f));
  const values=uncertain?{}:Object.fromEntries(['transfers_before_rename','transfers_after_rename'].flatMap((key,i)=>groups[i]!.count?[[key,groups[i]!.minor.toString()]]:[]));
  return {...say('Карточка «'+sanitizeText(party.name)+'»: подтверждённое переименование «'+sanitizeText(event.before_name)+'» → «'+sanitizeText(event.after_name)+'», дата '+day+'. '+(history.rows.length>1?'Использовано последнее подтверждённое переименование. ':'')+
   'Обе части по одному сохранённому идентификатору контрагента. Период: '+(f.from??'с начала доступной истории')+' — '+f.through+'. '+lines.join(' ')+' Операции в день изменения не отнесены автоматически к периоду до или после. Сравнение не доказывает личное назначение переводов.'+note,ids),values};
 }
 if(global.metric&&global.metric!=='expenses')return say('Для проекта структуры выберите расходы или снимите ограничение показателя.'+note);
 const f:OperationsFilter={...filter,metric:'expenses'};
 const rows=createOperationSelector(data.rows,data.catalog)(f).filter(row=>temporalInformationKnown(row,f));
 const stats=new Map<string,{ids:Set<string>;minor:bigint}>(),unassigned=new Set<string>(),dependencies=new Set<string>();let unknown=0n;
 const add=(id:string,row:string,value:bigint)=>{const entry=stats.get(id)??{ids:new Set<string>(),minor:0n};entry.ids.add(row);entry.minor+=value;stats.set(id,entry);};
 for(const row of rows)for(const p of row.parts){
  if(!operationPartMatches(p,row,f)||!p.included&&!f.includeExcluded)continue;
  const amount=metricAmount('expenses',p,row);dependencies.add(row.id);
  if(!p.categoryId){unassigned.add(row.id);unknown+=amount;continue;}
  add(p.categoryId,row.id,amount);if(p.subcategoryId&&p.subcategoryId!==p.categoryId)add(p.subcategoryId,row.id,amount);
 }
 const active=data.catalog.categories.filter(c=>!c.hidden&&['expense','both'].includes(c.role));
 if(active.length>500)return say('Слишком много категорий для полного проекта; сузьте область. Ничего не изменено.');
 const byId=new Map(active.map(c=>[c.id,c]));
 const path=(c:typeof active[number])=>sanitizeText((c.parentId?((data.catalog.categories.find(p=>p.id===c.parentId)?.name??'Неизвестный родитель')+' / '):'')+c.name);
 const groups=new Map<string,typeof active>();
 for(const c of active){const k=foldSource(c.name),a=groups.get(k)??[];a.push(c);groups.set(k,a);}
 const duplicate=[...groups.values()].filter(g=>g.length>1).map(g=>g.map(path).join(' ↔ '));
 const roots=active.filter(c=>!c.parentId).sort((a,b)=>(stats.get(b.id)?.ids.size??0)-(stats.get(a.id)?.ids.size??0)||a.name.localeCompare(b.name,'ru'));
 const observed=roots.filter(c=>stats.has(c.id)),unused=roots.filter(c=>!stats.has(c.id));
 const outline=observed.slice(0,20).map(c=>{
  const st=stats.get(c.id)!,children=active.filter(x=>x.parentId===c.id&&stats.has(x.id)).slice(0,10).map(x=>sanitizeText(x.name));
  return sanitizeText(c.name)+': '+money(st.minor)+', операций '+st.ids.size+(children.length?' → '+children.join(', '):'');
 });
 return {...say('Проект структуры расходных категорий. Период: '+(f.from??'с начала доступной истории')+' — '+f.through+'. '+
  'Используемые корневые категории: '+observed.length+'. Корневые категории без наблюдений: '+unused.length+'. '+(outline.length?'Оставить в основном дереве: '+outline.join('; ')+'. ':'Нет наблюдаемых корневых категорий. ')+
  (duplicate.length?'Одноимённые категории для ручной проверки (не объединять автоматически): '+duplicate.slice(0,20).join('; ')+'. ':'Одноимённых активных расходных категорий не найдено. ')+
  'Неразмеченные расходные операции: '+unassigned.size+', сумма '+money(unknown)+'. '+(unused.length?'Неиспользованные в выбранном периоде категории оставить для проверки, а не удалять. ':'')+
  'Сохранить существующие идентификаторы и полные пути; суммы родителя уже включают дочерние части и не складываются с ними. Скрытые категории не возвращаю автоматически. Для изменения дерева нужен отдельный согласованный перечень перемещений и подтверждение.'+note,dependencies),
  values:{duplicate_category_groups:String(duplicate.length)}};
}
