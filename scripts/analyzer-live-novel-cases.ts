import {catalogueA14toA19Cases,catalogueA20toA24Cases,extendedCases} from './analyzer-live-cases.ts';
import type {LiveCase,LiveChat} from './analyzer-live-cases.ts';

type NovelCase=LiveCase&{route?:'model'|'local'};
const deposit=(capitalization:boolean,interest:string,ending:string)=>(a:any)=>{
 const c=a?.calculation;
 return c?.kind==='deposit'&&c.input.months===3&&c.input.capitalization===capitalization&&
  c.endingMinor===ending&&c.contributedMinor==='5750000'&&c.interestMinor===interest&&
  c.rows.length===3&&c.rows.every((row:any,i:number)=>row.month===i+1&&row.additionMinor==='250000');
};
const metrics=(kind:string,fields:Record<number,string>)=>(a:any)=>{
 const c=a?.calculation;
 return c?.kind===kind&&Object.entries(fields).every(([i,value])=>c.metrics?.[Number(i)]?.value===value);
};
const range=(a:any,group:string,from:string,through:string)=>
 a?.query?.metric==='expenses'&&a.query.grouping===group&&a.query.filter.from===from&&a.query.filter.through===through;
const chart=(a:any,type:'line'|'bar',group:string,from:string,through:string)=>{
 if(!range(a,group,from,through)||a.presentation?.format!=='chart'||a.result?.chart!==type||
    !Array.isArray(a.result.points)||typeof a.result.totals?.expenses!=='string')return false;
 const points=a.result.points;
 if(a.result.operationCount===0)return a.result.totals.expenses==='0'&&points.every((p:any)=>p.values.expenses==='0');
 if(!Number.isInteger(a.result.operationCount)||a.result.operationCount<1||!points.length)return false;
 return points.every((p:any,i:number)=>p.label&&typeof p.values.expenses==='string'&&
  p.filter.from>=from&&p.filter.through<=through&&(group!=='time'||i===0||points[i-1].filter.through<p.filter.from))&&
  (a.result.groupCount>points.length||points.reduce((sum:bigint,p:any)=>sum+BigInt(p.values.expenses),0n)===BigInt(a.result.totals.expenses));
};

export async function novelCases(create:(title:string)=>Promise<LiveChat>,includeCatalogue=true):Promise<NovelCase[]>{
 const capital=await create('Автопроверка: новый вклад и контекст');
 const money=await create('Автопроверка: новые условия вклада');
 const overview=await create('Автопроверка: графики и фильтры');
 const loan=await create('Автопроверка: график платежей');
 const context=await create('Автопроверка: новая цепочка контекста');
 const edge=await create('Автопроверка: неоднозначность и границы');
 const fresh:NovelCase[]=[
  {name:'new-deposit-topup',chat:capital,route:'model',text:'В коробку для накоплений кладу 50 000 ₽. Банк каждый месяц начисляет одну двенадцатую от 12% годовых и оставляет проценты внутри, после начисления я докладываю 2 500 ₽. Какой итог после трёх таких месяцев и сколько из него начислил банк?',check:deposit(true,'159030','5909030')},
  {name:'new-deposit-payout-continuation',chat:capital,text:'Теперь считай, что эти же проценты банк выплачивает отдельно и на них проценты не идут. Больше ничего в расчёте не меняй. Сколько процентов и сколько всего денег получу?',check:deposit(false,'157500','5907500')},
  {name:'new-deposit-negative-net',chat:money,independent:true,text:'Чистый доход по вкладу: сумма 10000 рублей; ставка 12%; срок 2 месяца; капитализация нет; ежемесячное пополнение 0 рублей; комиссии 350 рублей; налог 0 рублей.',check:metrics('deposit_net',{0:'20000',3:'-15000',4:'985000'})},
  {name:'new-deposit-early-close',chat:money,independent:true,text:'Досрочное закрытие вклада: сумма 100000 рублей; ставка 12%; срок 12 месяцев; капитализация нет; прошло 3 месяца; ставка при закрытии 0,1%; капитализация при закрытии нет; комиссии 30 рублей.',check:metrics('deposit_early_close',{0:'1200000',1:'300000',2:'2499',4:'9999499'})},
  {name:'new-deposit-month-middle',chat:money,independent:true,route:'local',text:'Внесу 70 000 ₽ на три месяца под 11% годовых с капитализацией. Ещё по 2 000 ₽ добавлю ровно в середине каждого месяца. Банк считает по дням, но формулу и даты я пока не знаю. Можешь точно посчитать, сколько получу?',check:a=>a?.mode==='clarification'&&!a.calculation&&!a.report&&/дат|уточн|дн|правил|пополн/iu.test(a.text)},
  {name:'new-deposit-vs-bonds',chat:money,independent:true,text:'Сравни вклад и облигации: сумма 50000 рублей; срок 10 месяцев; выплаты по вкладу 54200 рублей; расходы по вкладу 300 рублей; выплаты по облигациям 55100 рублей; расходы по облигациям 1700 рублей.',check:metrics('deposit_bond',{2:'390000',3:'340000',4:'-50000'})},
  {name:'new-chart-expenses-time',chat:overview,independent:true,text:'Покажи линейный график расходов по месяцам с 1 января по 31 декабря 2025 года.',check:a=>chart(a,'line','time','2025-01-01','2025-12-31')},
  {name:'new-chart-expenses-category',chat:overview,independent:true,text:'Покажи расходы по категориям за октябрь 2026 года столбчатым графиком.',check:a=>chart(a,'bar','category','2026-10-01','2026-10-31')},
  {name:'new-chart-single-value',chat:overview,independent:true,text:'Сколько я потратил за сентябрь 2025 года? Ответь одним числом.',check:a=>range(a,'none','2025-09-01','2025-09-30')&&a.presentation?.format==='number'&&typeof a.result?.totals?.expenses==='string'},
  {name:'new-loan-chart-seed',chat:loan,text:'Аннуитетный кредит 36000 рублей на 6 месяцев под 0% годовых. Сколько платить каждый месяц?',check:a=>a?.calculation?.kind==='loan'&&a.calculation.interestMinor==='0'&&a.calculation.regularPaymentMinor==='600000'},
  {name:'new-loan-chart-parts',chat:loan,text:'Покажи график платежей и процентов, сумму и срок не трогай.',check:a=>a?.presentation?.format==='chart'&&a.calculation?.kind==='loan'&&a.calculation.rows.length===6&&
   a.calculation.rows.every((p:any,i:number)=>p.month===i+1&&p.paymentMinor==='600000'&&p.principalMinor==='600000'&&p.interestMinor==='0')&&a.calculation.rows.at(-1)?.closingMinor==='0'},
  {name:'new-context-threshold',chat:context,route:'local',text:'За ноябрь 2025 меня интересуют только покупки, которые строго дороже 777 рублей. Чтобы не потеряться, собери итог отдельно по категориям.',check:a=>range(a,'category','2025-11-01','2025-11-30')&&a.query.filter.amountFrom==='77701'},
  {name:'new-context-month',chat:context,text:'И за октябрь того же года. Группировка и порог прежние.',check:a=>range(a,'category','2025-10-01','2025-10-31')&&a.query.filter.amountFrom==='77701'},
  {name:'new-context-interruption',chat:context,text:'Отвлекусь: чем скворец отличается от дрозда?',check:a=>a?.mode==='redirect'&&!a.query&&!a.calculation},
  {name:'new-context-resume',chat:context,route:'local',text:'Возвращаюсь к расходам: возьми ровно тот же октябрь и только сними порог в рублях. Категории оставь.',check:a=>range(a,'category','2025-10-01','2025-10-31')&&a.query.filter.amountFrom===undefined&&a.query.filter.amountThrough===undefined},
  {name:'new-ambiguous-rate',chat:edge,independent:true,route:'model',text:'Откладываю 84 тысячи на четыре месяца. В одном банке доходность выше, в другом чаще начисляют проценты. Сколько рублей получится во втором, если я ещё не знаю процент?',check:a=>a?.mode==='clarification'&&!a.calculation&&!a.report&&/ставк|процент|уточн/iu.test(a.text)},
  {name:'new-unrelated',chat:edge,independent:true,text:'Придумай три клички для рыжей кошки.',check:a=>a?.mode==='redirect'&&!a.query&&!a.calculation&&!a.proposal},
  {name:'new-finance-explanation',chat:edge,independent:true,route:'model',text:'У двух условных вкладов одинаковая доходность за срок, но на одном деньги заперты на весь срок. Объясни своими словами, какие вопросы про ликвидность стоило бы задать банку, до выбора любого из них.',check:a=>a?.mode==='ai'&&!a.calculation&&!a.query&&/ликвид|досроч|сняти/iu.test(a.text)},
 ];
 const expanded=[...fresh,...await extendedCases(create)];
 return includeCatalogue?[...expanded,...await catalogueA14toA19Cases(create),...await catalogueA20toA24Cases(create)]:expanded;
}
