/** Explicit hypothetical monthly cash flows. This is not a bond pricing,
 * tax-law or market-forecast engine. All amounts/rates are user conditions.
 * Accounting uses exact minor units and separately tracks nominal and
 * purchasing-power amounts; no annualized return from mixed-time deposits. */
export type CouponPayment={month:number;amountRubles:string};
export type PriceShock={month:number;changePercent:string};
export type InvestmentCashflow={instrument:'cash'|'deposit'|'portfolio';taxRatePercent?:string;inflationPercent?:string;couponTreatment?:'cash'|'reinvest';coupons?:CouponPayment[];priceShocks?:PriceShock[];returnBasis?:'price'};
export type CashflowTrajectory={months:number;monthlyAdditionRubles:string;annualFeePercent:string;cashflow?:InvestmentCashflow};
export type CashflowInput={kind:'investment_change';initialRubles:string;changePercent:string;feesRubles:string;trajectory?:CashflowTrajectory};
const fail=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(v:readonly string[])=>({type:'string',enum:v});
const amountSchema={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const signedSchema={...amountSchema,pattern:'^-?(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const month={type:'integer',minimum:1,maximum:600};
export const investmentCashflowSchema=closed({
 instrument:en(['cash','deposit','portfolio']),taxRatePercent:amountSchema,inflationPercent:amountSchema,
 couponTreatment:en(['cash','reinvest']),coupons:{type:'array',maxItems:120,items:closed({month,amountRubles:amountSchema})},
 priceShocks:{type:'array',maxItems:120,items:closed({month,changePercent:signedSchema})},returnBasis:en(['price'])
},['instrument']);
const rounded=(a:bigint,b:bigint)=>a<0n?-((-a+b/2n)/b):(a+b/2n)/b;
const positive=(n:bigint)=>n>0n?n:0n;
export function validateInvestmentCashflow(input:CashflowInput,parseMoney:(v:string)=>string){
 const t=input.trajectory!,c=t.cashflow;
 if(!c)return;
 const money=(s:string)=>BigInt(parseMoney(s)),signed=(s:string)=>money(s.replace(/^-/u,''))*(s.startsWith('-')?-1n:1n);
 for(const rate of [c.taxRatePercent,c.inflationPercent])if(rate!==undefined&&money(rate)>10000n)fail();
 if(c.instrument!=='portfolio'&&(c.couponTreatment!==undefined||c.coupons!==undefined||c.priceShocks!==undefined||c.returnBasis!==undefined||money(t.annualFeePercent)!==0n||signed(input.changePercent)<0n))fail();
 if(c.instrument==='cash'&&(signed(input.changePercent)!==0n||money(input.feesRubles)!==0n||c.taxRatePercent!==undefined))fail();
 if(c.coupons?.length&&(!c.couponTreatment||c.returnBasis!=='price'))fail();
 const months=new Set<number>();
 for(const e of c.coupons??[]){if(e.month>t.months||months.has(e.month)||money(e.amountRubles)===0n)fail();months.add(e.month);}
 months.clear();
 for(const e of c.priceShocks??[]){if(e.month>t.months||months.has(e.month)||signed(e.changePercent)<-10000n||signed(e.changePercent)>10000n)fail();months.add(e.month);}
}
/** Indexes 1..9 preserve the legacy investment_change fact registry. */
export function calculateInvestmentCashflow(input:CashflowInput,parseMoney:(v:string)=>string){
 const t=input.trajectory!,c=t.cashflow!;
 validateInvestmentCashflow(input,parseMoney);
 const money=(s:string)=>BigInt(parseMoney(s)),signed=(s:string)=>money(s.replace(/^-/u,''))*(s.startsWith('-')?-1n:1n);
 const initial=money(input.initialRubles),addition=money(t.monthlyAdditionRubles),exitFee=money(input.feesRubles),rate=signed(input.changePercent),feeRate=money(t.annualFeePercent);
 const coupons=new Map((c.coupons??[]).map(e=>[e.month,money(e.amountRubles)])),shocks=new Map((c.priceShocks??[]).map(e=>[e.month,signed(e.changePercent)]));
 const inflation=c.inflationPercent===undefined?null:money(c.inflationPercent);
 let invested=initial,cash=0n,contributed=initial,priceResult=0n,couponTotal=0n,managementFees=0n,maxShortfall=0n;
 // Price-level index is the exact rational ((120000 + bps)/120000)^m.
 let priceNumerator=1n,priceDenominator=1n,realContributions=initial;
 const real=(n:bigint)=>rounded(n*priceDenominator,priceNumerator);
 const rows:{month:number;amountMinor:string;closingMinor:string}[]=[];
 for(let month=1;month<=t.months;month++){
  const gain=rounded(invested*rate,120000n);invested+=gain;priceResult+=gain;
  const shock=rounded(invested*(shocks.get(month)??0n),10000n);invested+=shock;priceResult+=shock;
  const coupon=coupons.get(month)??0n;couponTotal+=coupon;
  if(c.couponTreatment==='reinvest')invested+=coupon;else cash+=coupon;
  const fee=rounded(invested*feeRate,120000n);invested-=fee;managementFees+=fee;
  invested+=addition;contributed+=addition;
  if(inflation!==null){priceNumerator*=120000n+inflation;priceDenominator*=120000n;realContributions+=real(addition);}
  const total=invested+cash;
  maxShortfall=maxShortfall>contributed-total?maxShortfall:positive(contributed-total);
  rows.push({month,amountMinor:addition.toString(),closingMinor:total.toString()});
 }
 const beforeTax=invested+cash-exitFee;
 const taxable=positive(beforeTax-contributed),tax=c.taxRatePercent===undefined?0n:rounded(taxable*money(c.taxRatePercent),10000n);
 const net=beforeTax-tax;
 maxShortfall=maxShortfall>contributed-net?maxShortfall:positive(contributed-net);
 const metric=(metricId:string|null,label:string,value:bigint,unit:'money'|'percent'='money')=>({...(metricId?{metricId}:{}),label,value:value.toString(),unit});
 const metrics=[
  metric("contributed",'Всего внесено',contributed),
  metric(null,c.returnBasis==='price'?'Условное годовое изменение цены без купонов':'Условная годовая номинальная ставка',rate,'percent'),
  metric(null,'Стоимость до всех издержек (внесено + результат)',contributed+priceResult+couponTotal),
  metric("cost",'Все заданные издержки и налоги',managementFees+exitFee+tax),
  metric("ending",'Итог после заданных издержек и налогов',net),
  metric("net_result",'Финансовый результат',net-contributed),
  metric("management_fees",'Регулярные комиссии',managementFees),
  metric("exit_fee",'Комиссия при выходе',exitFee),
  metric("capital_shortfall",'Максимальный дефицит относительно внесённых средств',maxShortfall),
  metric("coupons",'Выплаты купонов за срок',couponTotal),
  metric(null,'Деньги от купонов вне инвестиций',cash),
  metric(null,'Изменение стоимости или начисленные проценты',priceResult),
  metric("tax",'Расчётный налог',tax),
 ];
 if(inflation!==null)metrics.push(metric("real_ending",'Итог в покупательной способности начала периода',real(net)),metric(null,'Взносы в покупательной способности начала периода',realContributions),metric("real_result",'Реальный финансовый результат',real(net)-realContributions));
 const assumptions=[
  'Условная годовая ставка / 12 применяется к капиталу на начало месяца. Затем заданное изменение цены, купон, комиссия за управление от стоимости после изменения и реинвестирования, взнос в конце месяца. Округление до копейки.',
  c.coupons?.length?'Купоны — заданные абсолютные выплаты по месяцам, не расчёт купонной ставки от рыночной цены. '+(c.couponTreatment==='reinvest'?'Купоны реинвестируются.':'Выплаченные купоны хранятся отдельно без процентов и включены в общий итог.'):'Отдельные купонные выплаты не заданы.',
  'Разовая комиссия и расчётный налог вычитаются в конце. Месячные строки показывают сумму вложений и отдельно сохранённых выплат до окончательных удержаний.',
  c.instrument==='cash'?'Без процентов и иных доходов; налог не моделируется.':c.taxRatePercent===undefined?'Налог не задан и не учтён.':'Условный налог '+c.taxRatePercent+'% от положительного результата после всех заданных комиссий за весь срок. Это не расчёт налога по законодательству, не учтены сроки удержания, льготы и отдельное налогообложение купонов.',
  inflation===null?'Инфляция не задана и не учтена.':'Условная годовая инфляция / 12 с помесячным накоплением индекса цен. Итог и каждый взнос дисконтированы к началу периода; реальный финансовый результат не является годовой доходностью.',
  'Детерминированный сценарий, не прогноз, не оценка вероятности потерь, ликвидности, дефолта или доходности конкретной бумаги. Дефицит относительно взносов не является максимальной просадкой рыночной цены. Отрицательный итог означает непокрытые издержки.',
 ];
 return {version:'cashneuro-scenario/1' as const,kind:input.kind,input,title:c.instrument==='cash'?'Накопления без процентов':c.instrument==='deposit'?'Вклад с заданными издержками':'Инвестиционный сценарий с денежными потоками',metrics,rows,assumptions};
}
