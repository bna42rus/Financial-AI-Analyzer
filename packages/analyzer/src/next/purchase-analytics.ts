import {isExactPeriodLiteral,periodExpression} from './period.ts';

export type PurchasePeriod={from:string;through:string};
export type PurchaseAnalyticsRequest=
 |{kind:'purchase_analysis';analysis:'above_median'|'without_top_three';period:PurchasePeriod}
 |{kind:'purchase_analysis';analysis:'frequency_change'|'merchant_increase';before:PurchasePeriod;after:PurchasePeriod};

/** Whole-question local grammar. Neither an unqualified "ordinary check"
 * nor arbitrary additional clauses get silently translated to this route. */
export function purchaseAnalyticsRequest(question:string,date:string):PurchaseAnalyticsRequest|null{
 const text=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const median=/^(?:какие покупки (?:дороже|выше) медианного чека|покажи покупки (?:дороже|выше) медианной суммы покупки|найди покупки строго дороже медианного чека|покажи покупки дороже медианы покупок) ((?:за|с|в) .+)$/iu.exec(text);
 const top=/^(?:сколько (?:я )?потратил(?:[а])? бы без трех крупнейших покупок|сколько потратил бы без трёх крупнейших покупок|посчитай расходы без трех самых дорогих покупок|посчитай расходы без трёх самых дорогих покупок|покажи чистые расходы без трех крупнейших покупок|покажи чистые расходы без трёх крупнейших покупок|исключи из расчета три крупнейшие покупки|исключи из расчёта три крупнейшие покупки) ((?:за|с|в) .+)$/iu.exec(text);
 const frequency=/^(?:расходы на покупки выросли из-за частоты или среднего чека|сравни влияние количества покупок и среднего чека на расходы|разложи изменение расходов на покупки на частоту и средний чек|почему изменилась сумма покупок: частота или средний чек)[:?]? ((?:за|с|в) .+?) и ((?:за|с|в) .+)$/iu.exec(text);
 const merchant=/^(?:в каких магазинах траты выросли, а покупок стало меньше|какие магазины: расходы выросли, число покупок снизилось|найди магазины с ростом чистых расходов и снижением количества покупок|где покупаю реже, но трачу больше)[:?]? ((?:за|с|в) .+?) и ((?:за|с|в) .+)$/iu.exec(text);
 const period=(quote:string):PurchasePeriod|null=>{
  if(!isExactPeriodLiteral(quote,date))return null;
  try{const p=periodExpression(quote,quote,date);return p.from&&p.through?{from:p.from,through:p.through}:null;}catch{return null;}
 };
 if(median||top){const p=period((median??top)![1]!);return p?{kind:'purchase_analysis',analysis:median?'above_median':'without_top_three',period:p}:null;}
 const pair=frequency??merchant;
 if(!pair)return null;
 const a=period(pair[1]!),b=period(pair[2]!);
 if(!a||!b)return null;
 // Only disjoint, chronological comparison periods. Overlap changes the
 // meaning of the causal decomposition and must not be hidden.
 const [before,after]=a.from<b.from?[a,b]:[b,a];
 if(before.through>=after.from)return null;
 return {kind:'purchase_analysis',analysis:frequency?'frequency_change':'merchant_increase',before,after};
}
