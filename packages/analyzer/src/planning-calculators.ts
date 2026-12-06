import {assertClosedSchema} from './closed-schema.ts';
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(v:readonly string[])=>({type:'string',enum:v}),money={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'},month={type:'integer',minimum:1,maximum:600};
export const planningSchemas=[
 closed({kind:en(['investment_change']),initialRubles:money,changePercent:{...money,pattern:'^-?(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'},feesRubles:money}),
 closed({kind:en(['tax_by_rules']),incomeRubles:money,exemptionRubles:money,rounding:en(['kopeck','ruble']),bands:{type:'array',minItems:1,maxItems:20,items:closed({upToRubles:{anyOf:[money,{type:'null'}]},ratePercent:money})}}),
 closed({kind:en(['insurance_case']),premiumRubles:money,insuredLimitRubles:money,deductibleRubles:money,deductibleKind:en(['conditional','unconditional']),lossRubles:money}),
 closed({kind:en(['savings_schedule']),initialRubles:money,annualRatePercent:money,months:month,targetRubles:money,additions:{type:'array',maxItems:120,items:closed({month,amountRubles:money})}},['kind','initialRubles','annualRatePercent','months','additions']),
];
export type InvestmentTrajectory={months:number;monthlyAdditionRubles:string;annualFeePercent:string};
export type PlanningInput={kind:'investment_change';initialRubles:string;changePercent:string;feesRubles:string;trajectory?:InvestmentTrajectory}|{kind:'tax_by_rules';incomeRubles:string;exemptionRubles:string;rounding:'kopeck'|'ruble';bands:{upToRubles:string|null;ratePercent:string}[]}|{kind:'insurance_case';premiumRubles:string;insuredLimitRubles:string;deductibleRubles:string;deductibleKind:'conditional'|'unconditional';lossRubles:string}|{kind:'savings_schedule';initialRubles:string;annualRatePercent:string;months:number;targetRubles?:string;additions:{month:number;amountRubles:string}[]};
const trajectorySchema=closed({kind:en(['investment_change']),initialRubles:money,changePercent:{...money,pattern:'^-?(0|[1-9][0-9]*)([.,][0-9]{1,2})?{version:'cashneuro-scenario/1';kind:PlanningInput['kind'];input:PlanningInput;title:string;metrics:{label:string;value:string;unit:'money'|'count'|'percent'}[];rows:{month:number;amountMinor:string;closingMinor:string}[];assumptions:string[]};
const round=(a:bigint,b:bigint)=>(a+b/2n)/b;
function fail(code='CALCULATOR_INPUT_INVALID'):never{throw new TypeError(code);}
export function parseInvestmentTrajectory(raw:unknown,parseMoney:(v:string)=>string):Extract<PlanningInput,{kind:'investment_change'}>{
 assertClosedSchema(raw,trajectorySchema);
 const input=structuredClone(raw) as Extract<PlanningInput,{kind:'investment_change'}>;
 const t=input.trajectory!,change=BigInt(parseMoney(input.changePercent.replace(/^-/u,''))),fee=BigInt(parseMoney(t.annualFeePercent));
 if(change>10000n||fee>10000n)fail();
 parseMoney(input.initialRubles);parseMoney(input.feesRubles);parseMoney(t.monthlyAdditionRubles);
 return input;
}
export function calculateInvestmentTrajectory(raw:unknown,parseMoney:(v:string)=>string):PlanningResult{
 const input=parseInvestmentTrajectory(raw,parseMoney),t=input.trajectory!;
 const amount=(s:string)=>BigInt(parseMoney(s)),initial=amount(input.initialRubles),addition=amount(t.monthlyAdditionRubles),exitFee=amount(input.feesRubles);
 const bps=amount(input.changePercent.replace(/^-/u,''))*(input.changePercent.startsWith('-')?-1n:1n),feeBps=amount(t.annualFeePercent);
 let balance=initial,contributed=initial,returns=0n,managementFees=0n,maxShortfall=0n;
 const rows:PlanningResult['rows']=[];
 for(let month=1;month<=t.months;month++){
  const gain=(bps<0n?-1n:1n)*round(balance*(bps<0n?-bps:bps),120000n);
  balance+=gain;returns+=gain;
  const fee=round(balance*feeBps,120000n);balance-=fee;managementFees+=fee;
  balance+=addition;contributed+=addition;
  if(balance<contributed&&contributed-balance>maxShortfall)maxShortfall=contributed-balance;
  rows.push({month,amountMinor:addition.toString(),closingMinor:balance.toString()});
 }
 const net=balance-exitFee;
 if(net<contributed&&contributed-net>maxShortfall)maxShortfall=contributed-net;
 const metric=(label:string,value:bigint,unit:'money'|'percent'='money')=>({label,value:value.toString(),unit});
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Инвестиционный сценарий с ежемесячными взносами',rows,metrics:[
 metric('Всего внесено',contributed),metric('Условная годовая номинальная доходность',bps,'percent'),
 metric('Стоимость до всех издержек (внесено + результат)',contributed+returns),metric('Все издержки',managementFees+exitFee),
 metric('Чистая стоимость после издержек',net),metric('Финансовый результат',net-contributed),
 metric('Регулярные комиссии',managementFees),metric('Комиссия при выходе',exitFee),metric('Максимальный дефицит относительно внесённых средств',maxShortfall)
 ],assumptions:['Условная номинальная годовая доходность / 12 применяется к капиталу на начало месяца; результат реинвестируется. Затем комиссия за управление (годовой процент / 12 от стоимости после изменения), потом взнос в конце месяца. Округление до копейки.','Разовая комиссия при выходе вычитается после последнего взноса; месячные строки показывают стоимость до неё. Отрицательный итог означает непокрытые внешними средствами издержки.','Это детерминированная траектория, не прогноз, не оценка вероятности убытков и не модель конкретной ценной бумаги. Налоги, инфляция и ликвидность не включены.']};
}
export function calculatePlanning(raw:PlanningInput,parseMoney:(v:string)=>string):PlanningResult{
 assertClosedSchema(raw,{anyOf:planningSchemas});const input=structuredClone(raw),amount=(s:string)=>BigInt(parseMoney(s)),rate=(s:string,max=100000n)=>{const n=amount(s);if(n>max)fail();return n;};
 const r:PlanningResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Финансовый сценарий',metrics:[],rows:[],assumptions:['Использованы введённые условия. Применимость договора, льготы или налоговой нормы к пользователю этим арифметическим расчётом не подтверждается.']},add=(label:string,value:bigint,unit:'money'|'percent'='money')=>r.metrics.push({label,value:value.toString(),unit});
 if(input.kind==='investment_change'){
  const initial=amount(input.initialRubles),change=(input.changePercent.startsWith('-')?-1n:1n)*rate(input.changePercent.replace(/^-/u,'')),fees=amount(input.feesRubles);if(change< -10000n)fail();const gross=round(initial*(10000n+change),10000n),net=gross-fees;
  r.title='Сценарий изменения стоимости';add('Начальная сумма',initial);add('Изменение стоимости',change,'percent');add('Стоимость до комиссий',gross);add('Комиссии',fees);add('Чистая стоимость после издержек',net);add('Финансовый результат',net-initial);r.assumptions.push('Процент задан за весь рассматриваемый сценарий, не объявляется годовой доходностью. Рост и падение — условия модели, не прогноз. Налоги не включены. Если комиссии превышают стоимость, разницу потребуется покрыть другими деньгами.');
 }else if(input.kind==='tax_by_rules'){
  const income=amount(input.incomeRubles),exemption=amount(input.exemptionRubles),base=income>exemption?income-exemption:0n;let previous=0n,remaining=base,tax=0n;
  for(const [i,band]of input.bands.entries()){
   const upper=band.upToRubles===null?null:amount(band.upToRubles);if(upper!==null&&upper<=previous||upper===null&&i!==input.bands.length-1)fail('CALCULATOR_TAX_BANDS_INVALID');const bps=rate(band.ratePercent,10000n),size=upper===null?remaining:upper-previous,used=remaining<size?remaining:size;tax+=round(used*bps,10000n);remaining-=used;if(upper!==null)previous=upper;
  }
  if(remaining)fail('CALCULATOR_TAX_BANDS_INCOMPLETE');if(input.rounding==='ruble')tax=round(tax,100n)*100n;r.title='Налог по заданным правилам';add('Доход',income);add('Заданная необлагаемая сумма',exemption);add('Расчётная база',base);add('Налог',tax);r.assumptions.push('Пороги ступеней относятся к базе после вычитания заданной необлагаемой суммы. Каждая ступень округляется до копейки; итог '+(input.rounding==='ruble'?'до целого рубля.':'до копейки.')+' Правила, период, статус и право на освобождение должны быть проверены отдельно.');
 }else if(input.kind==='insurance_case'){
  const premium=amount(input.premiumRubles),limit=amount(input.insuredLimitRubles),deductible=amount(input.deductibleRubles),loss=amount(input.lossRubles),eligible=input.deductibleKind==='conditional'?(loss>deductible?loss:0n):(loss>deductible?loss-deductible:0n),payout=eligible<limit?eligible:limit;r.title='Страховой сценарий по условиям';add('Убыток в сценарии',loss);add('Расчётная выплата',payout);add('Непокрытая часть убытка',loss-payout);add('Страховая премия',premium);add('Общие расходы пользователя',premium+loss-payout);r.assumptions.push('Сценарий предполагает, что событие признано страховым и иных исключений нет. Условная франшиза: при превышении порога франшиза не вычитается. Безусловная — вычитается из каждого убытка. Это не обещание выплаты страховщиком.');
 }else{
  let balance=amount(input.initialRubles),interestTotal=0n,contributed=balance;const bps=rate(input.annualRatePercent),events=new Map<number,bigint>();for(const e of input.additions){if(e.month>input.months||events.has(e.month))fail('CALCULATOR_SCHEDULE_INVALID');events.set(e.month,amount(e.amountRubles));}
  for(let m=1;m<=input.months;m++){const interest=round(balance*bps,120000n),addition=events.get(m)??0n;balance+=interest+addition;contributed+=addition;interestTotal+=interest;r.rows.push({month:m,amountMinor:addition.toString(),closingMinor:balance.toString()});}r.title='Накопления с нерегулярными взносами';add('Всего внесено',contributed);add('Проценты',interestTotal);add('Итог накоплений',balance);if(input.targetRubles!==undefined){const target=amount(input.targetRubles);add('Осталось до цели',target>balance?target-balance:0n);}r.assumptions.push('Указаны только перечисленные взносы; в остальные месяцы пополнение равно нулю. Проценты начисляются до взноса, годовая ставка / 12, капитализация ежемесячно, округление до копейки. Доходность не гарантируется, налоги и комиссии не включены.');
 }
 return r;
}
},feesRubles:money,trajectory:closed({months:month,monthlyAdditionRubles:money,annualFeePercent:money})});
export type PlanningResult={version:'cashneuro-scenario/1';kind:PlanningInput['kind'];input:PlanningInput;title:string;metrics:{label:string;value:string;unit:'money'|'count'|'percent'}[];rows:{month:number;amountMinor:string;closingMinor:string}[];assumptions:string[]};
const round=(a:bigint,b:bigint)=>(a+b/2n)/b;
function fail(code='CALCULATOR_INPUT_INVALID'):never{throw new TypeError(code);}
export function calculatePlanning(raw:PlanningInput,parseMoney:(v:string)=>string):PlanningResult{
 assertClosedSchema(raw,{anyOf:planningSchemas});const input=structuredClone(raw),amount=(s:string)=>BigInt(parseMoney(s)),rate=(s:string,max=100000n)=>{const n=amount(s);if(n>max)fail();return n;};
 const r:PlanningResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Финансовый сценарий',metrics:[],rows:[],assumptions:['Использованы введённые условия. Применимость договора, льготы или налоговой нормы к пользователю этим арифметическим расчётом не подтверждается.']},add=(label:string,value:bigint,unit:'money'|'percent'='money')=>r.metrics.push({label,value:value.toString(),unit});
 if(input.kind==='investment_change'){
  const initial=amount(input.initialRubles),change=(input.changePercent.startsWith('-')?-1n:1n)*rate(input.changePercent.replace(/^-/u,'')),fees=amount(input.feesRubles);if(change< -10000n)fail();const gross=round(initial*(10000n+change),10000n),net=gross-fees;
  r.title='Сценарий изменения стоимости';add('Начальная сумма',initial);add('Изменение стоимости',change,'percent');add('Стоимость до комиссий',gross);add('Комиссии',fees);add('Чистая стоимость после издержек',net);add('Финансовый результат',net-initial);r.assumptions.push('Процент задан за весь рассматриваемый сценарий, не объявляется годовой доходностью. Рост и падение — условия модели, не прогноз. Налоги не включены. Если комиссии превышают стоимость, разницу потребуется покрыть другими деньгами.');
 }else if(input.kind==='tax_by_rules'){
  const income=amount(input.incomeRubles),exemption=amount(input.exemptionRubles),base=income>exemption?income-exemption:0n;let previous=0n,remaining=base,tax=0n;
  for(const [i,band]of input.bands.entries()){
   const upper=band.upToRubles===null?null:amount(band.upToRubles);if(upper!==null&&upper<=previous||upper===null&&i!==input.bands.length-1)fail('CALCULATOR_TAX_BANDS_INVALID');const bps=rate(band.ratePercent,10000n),size=upper===null?remaining:upper-previous,used=remaining<size?remaining:size;tax+=round(used*bps,10000n);remaining-=used;if(upper!==null)previous=upper;
  }
  if(remaining)fail('CALCULATOR_TAX_BANDS_INCOMPLETE');if(input.rounding==='ruble')tax=round(tax,100n)*100n;r.title='Налог по заданным правилам';add('Доход',income);add('Заданная необлагаемая сумма',exemption);add('Расчётная база',base);add('Налог',tax);r.assumptions.push('Пороги ступеней относятся к базе после вычитания заданной необлагаемой суммы. Каждая ступень округляется до копейки; итог '+(input.rounding==='ruble'?'до целого рубля.':'до копейки.')+' Правила, период, статус и право на освобождение должны быть проверены отдельно.');
 }else if(input.kind==='insurance_case'){
  const premium=amount(input.premiumRubles),limit=amount(input.insuredLimitRubles),deductible=amount(input.deductibleRubles),loss=amount(input.lossRubles),eligible=input.deductibleKind==='conditional'?(loss>deductible?loss:0n):(loss>deductible?loss-deductible:0n),payout=eligible<limit?eligible:limit;r.title='Страховой сценарий по условиям';add('Убыток в сценарии',loss);add('Расчётная выплата',payout);add('Непокрытая часть убытка',loss-payout);add('Страховая премия',premium);add('Общие расходы пользователя',premium+loss-payout);r.assumptions.push('Сценарий предполагает, что событие признано страховым и иных исключений нет. Условная франшиза: при превышении порога франшиза не вычитается. Безусловная — вычитается из каждого убытка. Это не обещание выплаты страховщиком.');
 }else{
  let balance=amount(input.initialRubles),interestTotal=0n,contributed=balance;const bps=rate(input.annualRatePercent),events=new Map<number,bigint>();for(const e of input.additions){if(e.month>input.months||events.has(e.month))fail('CALCULATOR_SCHEDULE_INVALID');events.set(e.month,amount(e.amountRubles));}
  for(let m=1;m<=input.months;m++){const interest=round(balance*bps,120000n),addition=events.get(m)??0n;balance+=interest+addition;contributed+=addition;interestTotal+=interest;r.rows.push({month:m,amountMinor:addition.toString(),closingMinor:balance.toString()});}r.title='Накопления с нерегулярными взносами';add('Всего внесено',contributed);add('Проценты',interestTotal);add('Итог накоплений',balance);if(input.targetRubles!==undefined){const target=amount(input.targetRubles);add('Осталось до цели',target>balance?target-balance:0n);}r.assumptions.push('Указаны только перечисленные взносы; в остальные месяцы пополнение равно нулю. Проценты начисляются до взноса, годовая ставка / 12, капитализация ежемесячно, округление до копейки. Доходность не гарантируется, налоги и комиссии не включены.');
 }
 return r;
}
