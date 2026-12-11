/** Shared spending decision engine. Read canonical terminal portions once;
 * temporary classifications are disjoint, and recurring reductions are
 * hypothetical, never changes to the ledger or promises of future savings. */
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {createOperationSelector,operationPartMatches,temporalInformationKnown} from '../../../packages/finance-core/src/operations.ts';
import type {OperationsCatalog,OperationRow,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {metricAmount} from '../../../packages/finance-core/src/metrics.ts';
import {fullCalendarMonths} from '../../../packages/finance-core/src/monthly-flow-evidence.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {calculateFinancial} from '../../../packages/analyzer/src/calculators.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import type {SpendingPlan} from '../../../packages/analyzer/src/next/spending-plans.ts';
import type {SpecializedResult} from '../../../packages/analyzer/src/next/specialized-read.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
const money=(n:bigint)=>factDisplay(n.toString(),'money');
const sum=(values:Iterable<bigint>)=>[...values].reduce((a,b)=>a+b,0n);
const max=(a:bigint,b:bigint)=>a>b?a:b;
const min=(a:bigint,b:bigint)=>a<b?a:b;
const cmp=(a:bigint,b:bigint)=>a>b?-1:a<b?1:0;
const note=' Расчёт по сохранённой истории; полнота выписок не подтверждена. Никаких изменений не сделано.';
const say=(text:string,ids:Iterable<string>=[],scopedContextAccepted?:true,values?:SpecializedResult['values']):SpecializedResult&{dependencyIds:string[];scopedContextAccepted?:true}=>({text,dependencyIds:[...new Set(ids)],...(scopedContextAccepted?{scopedContextAccepted}:{}),...(values?{values}:{})});
const span=(p:{from:string;through:string})=>p.from+' — '+p.through;
const uncertainty=new Set(['possible_duplicate','category_conflict','conflicting_rules','low_category_confidence','category_not_defined','unresolved_role','dependency_conflict','component_conflict']);
const protectedKind=new Set(['loan_payment','credit_card_repayment','interest','fee','insurance']);
const moneyMean=(sum:bigint,count:number)=>count?money((sum+BigInt(count)/2n)/BigInt(count)):'не определён';
export function spendingPlan(input:SpendingPlan,env:Environment,dataset:{catalog:OperationsCatalog;rows:OperationRow[]}){
 const global=env.global.filter,p=input.period;
 if(global.metric&&global.metric!=='expenses'||global.calendarBasis==='posted'||global.postedFrom||global.postedThrough)
  return say('Для этого расчёта нужны чистые расходы по датам операций; текущие фильтры не изменены.');
 if(input.mode!=='spending_partition'&&(global.includeExcluded||global.inclusion==='excluded'))
  return say('Для финансовых сценариев нужны включённые расходы; исключённые операции не считаю доступной экономией.');
 if(p.from>env.date)return say('Запрошенный период ещё не наступил.'+note);
 const categories=new Map(dataset.catalog.categories.map(c=>[c.id,c]));
 const label=(id:string)=>sanitizeText(categories.get(id)?.name??'Категория');
 const select=createOperationSelector(dataset.rows,dataset.catalog);
 const periodFilter=(period:{from:string;through:string}):OperationsFilter=>({...global,...period,through:period.through>env.date?env.date:period.through,metric:'expenses'});
 const uncertainClock=(period:{from:string;through:string})=>{
  const filter=periodFilter(period),{weekdays,timeFrom,timeThrough,...withoutClock}=filter;
  return !!(weekdays?.length||timeFrom||timeThrough)&&select(withoutClock).some(row=>!temporalInformationKnown(row,filter));
 };
 const read=(period:{from:string;through:string})=>{
  const filter=periodFilter(period);
  const rows=select(filter).filter(row=>temporalInformationKnown(row,filter));
  return rows.flatMap(row=>row.parts.filter(part=>operationPartMatches(part,row,filter)&&(part.included||filter.includeExcluded)&&part.role==='expense').map(part=>({row,part,amount:metricAmount('expenses',part,row)})));
 };
 type Entry=ReturnType<typeof read>[number];
 const belongs=(e:Entry,ids:string[])=>ids.some(id=>e.part.categoryId===id||e.part.subcategoryId===id);
 const dubious=(e:Entry)=>e.row.reviewReasons.some(r=>uncertainty.has(r));
 if(input.mode==='spending_partition'){
  const records=read(p),groups=[0n,0n,0n],gross=[0n,0n,0n],reductions=[0n,0n,0n],selected:Entry[][]=[[],[],[]];
  const overrides=new Map((input.overrides??[]).map(o=>[o.categoryId,o.group]));
  for(const e of records){
   const first=belongs(e,input.groups.first),second=belongs(e,input.groups.second);
   // A parent-level warning or unmatched category stays unknown; never
   // force a purchase purpose from a merchant name.
   // A selected subcategory has precedence over its parent. Warnings
   // remain unknown even if the category has a user-chosen group.
   const override=overrides.get(e.part.subcategoryId??'')??overrides.get(e.part.categoryId??'');
   const i=dubious(e)?2:override?override==='first'?0:override==='second'?1:2:first===second?2:first?0:1;
   selected[i]!.push(e);groups[i]!+=e.amount;
   gross[i]!+=max(0n,e.amount);reductions[i]!+=max(0n,-e.amount);
  }
  const total=sum(records.map(e=>e.amount));
  if(sum(groups)!==total)throw new TypeError('LEDGER_PARTITION_MISMATCH');
  const captions=input.partition==='purpose'?['Рабочие по заданному критерию','Личные по заданному критерию','Назначение не подтверждено']:['Условно обязательные','Условно необязательные','Неопределённые'];
  const first=input.groups.first.map(label).join(', ')||'нет выбранных категорий',second=input.groups.second.map(label).join(', ')||'нет выбранных категорий';
  const lines=groups.map((amount,i)=>captions[i]+': '+money(amount)+' (до возвратов '+money(gross[i]!)+', уменьшения '+money(reductions[i]!)+').');
  const overrideText=(input.overrides??[]).map(o=>label(o.categoryId)+' — '+captions[o.group==='first'?0:o.group==='second'?1:2]).join('; ');
  if(input.view){
   const i=input.view==='first'?0:input.view==='second'?1:2,entries=selected[i]!;
   return say(span(p)+'. '+lines[i]+' Операций в выбранной группе: '+new Set(entries.map(e=>e.row.id)).size+'. Выборка ограничена выбранной группой; категории не изменены. '+(overrideText?'Уточнения временного критерия: '+overrideText+'. ':'')+note,entries.map(e=>e.row.id),true);
  }
  return say(span(p)+'. '+(input.method==='mixed'?'Часть критерия задана вами; остальные группы условные. ':input.method==='illustrative'?'Условный критерий по категориям, а не установленные личные обязательства. ':input.method==='explicit'?'Критерий задан вами; это временный разрез, а не подтверждение назначения каждой покупки. ':'Рабочую или личную цель по выписке установить нельзя. Укажите категории или подтверждённые операции для каждой группы. ')+
   'Первая группа: '+first+'. Вторая группа: '+second+'. '+(overrideText?'Уточнения временного критерия: '+overrideText+'. ':'')+lines.join(' ')+' Всего чистых расходов: '+money(total)+'. Каждая выбранная часть учтена один раз. Группы и неопределённый остаток в сумме равны итогу.'+
   (input.partition==='purpose'?' Постоянные группы такого типа не сохраняю: сначала нужен согласованный критерий и поддерживаемый механизм сохранения. Категории и правила не созданы.':' Необходимость отдельного платежа зависит от ваших обстоятельств; кредитные обязательства не отменяются.')+
   (p.through>env.date?' Будущие даты не включены.':'')+note,records.map(e=>e.row.id),true,
   uncertainClock(p)?undefined:Object.fromEntries(['first_group_expenses','second_group_expenses','unassigned_expenses'].flatMap((key,i)=>selected[i]!.length?[[key,groups[i]!.toString()]]:[])));
 }
 if(input.mode==='spending_comparison'){
  const a=input.previous,b=p,days=(x:{from:string;through:string})=>Math.round((Date.parse(x.through)-Date.parse(x.from))/86400000)+1;
  if(b.through>env.date||a.through>=b.from)return say('Выберите два завершённых непересекающихся периода.'+note);
  const aggregate=(period:{from:string;through:string})=>{
   const records=read(period).filter(e=>belongs(e,input.categories));
   const totals=new Map<string,{row:OperationRow;amount:bigint}>(),merchants=new Map<string,{name:string;amount:bigint;count:number}>();
   for(const e of records){
    if(e.row.classification.kind.value!=='purchase'||e.amount<=0n)continue;
    const item=totals.get(e.row.id)??{row:e.row,amount:0n};item.amount+=e.amount;totals.set(e.row.id,item);
   }
   for(const {row,amount} of totals.values()){
    const key=row.classification.merchant.value.trim()||'Без названия';
    const current=merchants.get(key)??{name:sanitizeText(key),amount:0n,count:0};
    current.amount+=amount;current.count++;merchants.set(key,current);
   }
   const gross=sum([...totals.values()].map(e=>e.amount)),net=sum(records.map(e=>e.amount));
   return {records,net,gross,count:totals.size,merchants:[...merchants.values()].sort((x,y)=>cmp(x.amount,y.amount)||x.name.localeCompare(y.name,'ru'))};
  };
  const x=aggregate(a),y=aggregate(b),delta=y.net-x.net;
  const full=(period:{from:string;through:string},r:typeof x)=>span(period)+': чистые расходы '+money(r.net)+', покупки '+r.count+', валовая сумма покупок '+money(r.gross)+', средний чек '+moneyMean(r.gross,r.count)+'. '+(r.merchants.length?'Получатели: '+r.merchants.slice(0,10).map(m=>m.name+' — '+money(m.amount)+' ('+m.count+' покупок)').join('; ')+'. ':'');
  const noData=!x.records.length||!y.records.length;
  const comparable=days(a)===days(b)||(fullCalendarMonths(a)!==null&&fullCalendarMonths(a)===fullCalendarMonths(b));
  return say('Категория: '+input.categories.map(label).join(', ')+'. '+full(a,x)+full(b,y)+'Разница сохранённых чистых расходов: '+money(delta)+'. '+(!comparable?'Длительность периодов различается; сравнивайте также расходы за день. ':'')+
   (noData?'В одном из периодов нет наблюдений: отсутствие операций не доказывает нулевые расходы. ':'')+
   'По выписке можно сопоставить сумму, количество покупок, средний чек и получателей. Без состава корзины нельзя установить изменение цены конкретного товара; нельзя выводить диагноз, состояние здоровья, причины покупки или личные мотивы. Назначения не меняю.'+note,[...x.records,...y.records].map(e=>e.row.id),undefined,{
    ...(x.records.length&&!uncertainClock(a)?{earlier_category_expenses:x.net.toString()}:{}),
    ...(y.records.length&&!uncertainClock(b)?{later_category_expenses:y.net.toString()}:{}),
   });
 }
 const months=fullCalendarMonths(p);
 if(months===null||months<1||months>24||p.through>=env.date)
  return say('Для ежемесячной экономии выберите от одного до 24 завершённых календарных месяцев; неполные и будущие месяцы не экстраполируются.'+note);
 // Every category must have an observed positive net amount in each
 // complete month. Unknown or absent months are never imputed as zero.
 const records=read(p),monthKeys=Array.from({length:months},(_,i)=>{const d=new Date(p.from+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+i);return d.toISOString().slice(0,7);});
 const baseFor=(ids:string[])=>{
  const chosen=records.filter(e=>belongs(e,ids));
  if(!ids.length||!chosen.length)return {base:null,reason:'нет наблюдений или однозначной категории',ids:chosen.map(e=>e.row.id)};
  if(chosen.some(e=>protectedKind.has(e.row.classification.kind.value)||dubious(e)))
   return {base:null,reason:'есть кредитные, защищённые или сомнительные операции',ids:chosen.map(e=>e.row.id)};
  const values=monthKeys.map(m=>sum(chosen.filter(e=>operationDay(e.row.date).slice(0,7)===m).map(e=>e.amount)));
  if(values.some(v=>v<=0n))return {base:null,reason:'нет положительной подтверждённой выборки в каждом месяце',ids:chosen.map(e=>e.row.id)};
  return {base:values.reduce(min),reason:null,ids:chosen.map(e=>e.row.id)};
 };
 const basisNote=' Осторожная база — минимальная наблюдаемая чистая сумма за выбранные месяцы. Это условная экономия, не обещание и не подтверждение необязательности покупок. '+(months<3?'Мало наблюдений (менее трёх месяцев). ':'')+'Кредитные и сомнительные платежи не сокращаются этим расчётом.';
 if(input.mode==='spending_target'){
  const bases=input.groups.map(id=>({id,...baseFor([id])}));
  const known=bases.filter((b):b is typeof b&{base:bigint}=>b.base!==null).sort((a,b)=>cmp(a.base,b.base)||label(a.id).localeCompare(label(b.id),'ru'));
  const target=BigInt(input.targetMinor),capacity=sum(known.map(b=>b.base/5n));let remaining=target;
  const plan=known.map(b=>{const amount=min(remaining,b.base/5n);remaining-=amount;return label(b.id)+': база '+money(b.base)+'/мес., предлагается '+money(amount)+'/мес.';});
  const skipped=bases.filter(b=>b.base===null).map(b=>label(b.id)+' ('+b.reason+')');
  const total=target-remaining;
  return say(span(p)+'. Цель экономии: '+money(target)+'/мес. Условный сценарий: не более 20% каждой выбранной категории. '+(plan.length?plan.join('; ')+'. ':'Нет категорий с достаточной наблюдаемой базой. ')+
   'Доступно в сценарии: '+money(capacity)+'/мес. Предлагаемая экономия: '+money(total)+'/мес. Не покрыто: '+money(remaining)+'/мес. '+(remaining?'Цель не подтверждена выбранным сценарием; оставшийся разрыв не скрываю. ':'Арифметически цель достигается в условном сценарии; проверьте выполнимость сокращений. ')+
   (skipped.length?'Не включены: '+skipped.join('; ')+'.':'')+basisNote+note,bases.flatMap(b=>b.ids),true,
   known.length&&!uncertainClock(p)?{projected_monthly_saving:total.toString()}:undefined);
 }
 const a=baseFor(input.groups.first),b=baseFor(input.groups.second),names=input.labels,percents=input.percents;
 const amount=(x:typeof a,i:number)=>x.base===null?null:x.base*BigInt(Math.round(percents[i]!*100))/10000n;
 const av=amount(a,0),bv=amount(b,1);
 const line=(x:typeof a,i:number,v:bigint|null)=>sanitizeText(names[i]!)+': '+(x.base===null?'база не определена ('+x.reason+')':'база '+money(x.base)+'/мес., сокращение '+percents[i]+'%, условная экономия '+money(v!)+'/мес.')+'. ';
 const decision=av===null||bv===null?'Данных недостаточно для числового сравнения обеих альтернатив.':av===bv?'Условные варианты дают одинаковую экономию.':'При заданных сокращениях больше экономия: '+sanitizeText(names[av>bv?0:1])+'; разница '+money(av>bv?av-bv:bv-av)+'/мес.';
 // Compare overlapping scenarios separately. Only a proven disjoint scope
 // can be treated as simultaneous monthly savings; never add a parent and
 // child category or two matches of the same terminal portion.
 const overlaps=input.groups.first.some(x=>input.groups.second.some(y=>x===y||categories.get(x)?.parentId===y||categories.get(y)?.parentId===x))
  ||records.some(e=>belongs(e,input.groups.first)&&belongs(e,input.groups.second));
 const combined=input.combine&&av!==null&&bv!==null&&!overlaps?av+bv:null;
 let extra=input.combine?(overlaps?' Области сокращения пересекаются; общая экономия не рассчитана, чтобы не учитывать расходы дважды.':combined===null?' Не хватает подтверждённой базы обеих альтернатив; общая экономия не рассчитана.':' Общая условная экономия без пересечения: '+money(combined)+'/мес.'):' Альтернативы не складываются.';
 if(input.goal){
  if(combined===null)extra+=' Расчёт вклада этой экономии в цель невозможен без однозначной общей суммы.';
  else{
   const projection=calculateFinancial({kind:'bonus_goal',...input.goal});
   if(projection.kind!=='bonus_goal')throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
   const required=projection.metrics.find(m=>m.metricId==='monthly_addition');
   if(!required)throw new TypeError('TASK_SCOPED_UNION_CONFLICT');
   const regular=BigInt(required.value),gap=max(0n,regular-combined),used=min(regular,combined),surplus=combined-used;
   extra+=' Цель накоплений: '+money(BigInt(projection.metrics.find(m=>m.metricId==='target')!.value))+'. Минимальный регулярный взнос: '+money(regular)+'/мес. Из условной экономии: '+money(used)+'/мес. Дополнительно к экономии нужно откладывать: '+money(gap)+'/мес. '+(surplus?'Не требуемый для цели остаток экономии: '+money(surplus)+'/мес. ':'')+'Премии: '+(input.goal.additions.length?'учтены в заданные месяцы':'не учитываются')+'. Экономия не добавляется к уже рассчитанному взносу повторно; текущие свободные деньги не подтверждены. Ставка задана пользователем, налоги и комиссии не включены.';
  }
 }
 return say(span(p)+'. '+line(a,0,av)+line(b,1,bv)+decision+extra+' Если хотите сравнить число поездок или заказов, нужны их стоимость и частота, а также стоимость замены.'+basisNote+note,[...a.ids,...b.ids],true,
  uncertainClock(p)?undefined:{...(av===null?{}:{first_projected_saving:av.toString()}),...(bv===null?{}:{second_projected_saving:bv.toString()})});
}
