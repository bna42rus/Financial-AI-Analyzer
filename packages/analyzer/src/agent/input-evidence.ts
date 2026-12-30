// Bind literal roles, not whole utterances. No calculator, DB scope, alias
// correction or permission is introduced here. The exact quoted span remains
// attached to the value; hypotheses and unassigned amounts cannot become cash.
import {goalEvidence,foreignGoalUnit} from '../next/goal-context.ts';
import {foldSource} from '../next/source-literals.ts';
import {spokenMoneyLiteral,spokenDurationMonths} from '../next/spoken-numbers.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {calculatorRublesMinor} from '../calculators.ts';
export type Known={field:string;value:string;unit:string;quote:string;conditional?:true;estimate?:true};
const signs=/\b(?:USD|EUR|GBP|CNY)\b|[$€£¥]/iu;
const fields:Record<string,RegExp>={
 targetRubles:/(?:цел(?:ь|евая сумма)|(?:первый|первоначальный|стартовый) взнос|(?:накопить|собрать|скопить|отложить)(?: на [а-я -]{1,32})?)$/u,
 initialRubles:/(?:отложено|отложил[аи]?|накоплено|накопил[аи]?|сбережени[яй]|начальные накопления|стартовый капитал)$/u,
 monthlyIncomeRubles:/(?:получа(?:ю|ем)|зарабатыва(?:ю|ем)|зарплата|чистый доход|доход(?: в месяц)?)$/u,
 monthlyLivingRubles:/(?:трачу|тратим|расходу(?:ю|ем)|расходы(?: в месяц)?|бюджет на жизнь)$/u,
 priceRubles:/(?:цена|стоимость)(?: [а-я]+)?$|(?:квартира|машина|дом|объект|жилье)(?: стоит)?$|на (?:квартиру|машину|дом|жилье) нужно$/u
};
const scale='(?:тыс(?:яч[а-я]*)?\\.?|млн\\.?|миллион[а-я]*|миллиард[а-я]*)',currency='(?:руб(?:лей|ля|ль)?\\.?|₽)',number='(?:\\d{1,3}(?: \\d{3})+|\\d+)(?:[.,]\\d{1,2})?';
const numeral='(?:ноль|нуль|один|одна|одно|два|две|три|четыре|пять|шесть|семь|восемь|девять|десять|[а-я]+(?:надцать|дцать|десят|сот)|сто|двести|триста|четыреста)';
const amount='(?:'+number+'(?:\\s*'+scale+')?|(?:'+numeral+'(?: '+numeral+'){0,2} '+scale+')(?: '+numeral+'){0,3})(?:\\s*'+currency+')?';
const amountPattern=()=>new RegExp('(?<![\\p{L}\\p{N}.,+\\-])'+amount+'(?![\\p{L}\\p{N}+%\\-]|[.,]\\d)','gu');
const neg=/(?:^| )(?:не|кроме|вместо|либо|или)(?: |$)|неизвест|неясн|чуж|у (?:него|нее|них|друзей|родителей|брата|сестры|мамы|папы)|(?:зарплата|доход|расходы|цель|накопления) (?:жены|мужа|брата|сестры|родителей|коллеги|друга)/u;
const cond=/(?:^| )(?:если|допустим|предположим|условно)(?:[ ,:]|$)/u;
const estimate=/(?:^| )(?:примерно|около|приблизительно)(?: |$)/u;
const hypothesis=(s:string)=>cond.test(s.split(/[!?;]|(?<!\d)\.\s+|\.(?!\d)/u).at(-1)?.split(',')[0]??'');
const disjunction=(trailing:string)=>/^\s*(?:или|либо)\s+(?:около |примерно )?(?:\d|[а-я]+ (?:тысяч|миллион))/u.test(trailing);
const qual=(s:string,previous:string):Pick<Known,'conditional'|'estimate'>=>cond.test(s)||hypothesis(previous)?{conditional:true}:estimate.test(s)?{estimate:true}:{};

export function inputEvidence(question:string){
 const src=foldSource(question),known:Known[]=[],unknown:Known[]=[];
 if(src.length>3000||foreignGoalUnit(src)||signs.test(src))return {known,unknown};
 const add=(e:Known)=>{if(!known.some(k=>k.field===e.field&&k.value===e.value&&k.conditional===e.conditional))known.push(e);};
 for(const e of goalEvidence(src)){
  if(typeof e.value!=='number'&&typeof e.value!=='string')continue;
  const before=src.slice(0,e.start).split(/[;.!?,]/u).at(-1)??'';
  if(neg.test(before+' '+e.quote)||disjunction(src.slice(e.end)))continue;
  const unit=e.field==='incomeBasis'?'text':e.field==='months'?'months':e.field==='annualRatePercent'?'percent':'money';
  add({field:e.field,value:unit==='text'?(e.value==='gross'?'До налогов':'На руки'):unit==='months'?String(e.value):calculatorRublesMinor(String(e.value)),unit,quote:e.quote,...qual(before+' '+e.quote,src.slice(0,e.start))});
 }
 const debt=/ипотек|сумм[ауы] (?:займа|кредита)|сумм[уе] (?:кредита|займа)|кредит.*до комисси/u.test(src);
 for(const m of src.matchAll(amountPattern())){
  const literal=m[0],start=m.index!,end=start+literal.length,left=src.slice(0,start).split(/[;.!?,]/u).at(-1)??'',right=src.slice(end).split(/[;.!?]/u)[0]??'';
  if(neg.test(left)||disjunction(right)||/^\s*(?:%|процент|месяц|год|лет|дней|раз[а ]|операци)/u.test(right))continue;

  let v:string;try{v=parseMoneyLiteral(spokenMoneyLiteral(literal,false)??literal);}catch{continue;}
  if(BigInt(v)<0n||BigInt(v)>1000000000000000n)continue;
  const prefix=left.replace(/(?:\s*(?:[—–:=]|это|примерно|около|составляет|составят|уже|на руки|пока|сейчас))*\s*$/u,'');
  let field=Object.keys(fields).find(f=>fields[f]!.test(prefix));
  if(debt&&/(?:^| )(?:взнос|перв(?:ый|оначальный) взнос)$/u.test(prefix))field='downPaymentRubles';
  if((field==='monthlyIncomeRubles'||field==='monthlyLivingRubles')&&/^\s*(?:в|за|на)\s+(?:год|недел|день|сутки)/u.test(right))continue;
  if(field){
   if(field==='downPaymentRubles')for(let i=known.length-1;i>=0;i--)if(known[i]!.field==='targetRubles'&&known[i]!.value===v)known.splice(i,1);
   if(!known.some(k=>k.field===field&&k.value===v))add({field,value:v,unit:'money',quote:src.slice(Math.max(0,start-left.trimStart().length),end),...qual(left,src.slice(0,start))});
   if(field==='monthlyIncomeRubles'&&/^\s*(?:на руки|после налогов)/u.test(right)&&!known.some(k=>k.field==='incomeBasis'))add({field:'incomeBasis',value:'На руки',unit:'text',quote:'на руки'});
  }else if(new RegExp(scale+'|'+currency,'u').test(literal)&&!known.some(k=>k.unit==='money'&&k.value===v))
   unknown.push({field:'unassignedMoney',unit:'money',value:v,quote:literal});
 }
 // A single explicitly role-labelled rate is an input, never a product quote.
 const rates=[...src.matchAll(/(?:ставк[ауеи]|допустим|предположим|например|возьмем|считаем)\s+(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:%|процент(?:а|ов)?)(?!\p{L})/gu)];
 const rateScenario=/(?:условн|пример|допустим|предположим|для (?:расчета|сценария)|считаем|возьмем|примем)/u.test(src);
 const deniedRate=/не (?:говорил|называл|указ|использ|бери|применя)|какие банк|дает ли|дают ли|проверь.*банк/u.test(src);
 if(rates.length===1&&rateScenario&&!deniedRate&&!known.some(k=>k.field==='annualRatePercent')){
  const m=rates[0]!,clause=src.slice(0,m.index).split(/[;.!?,]/u).at(-1)??'';
  const tail=src.slice(m.index!+m[0].length);
  // A hypothetical percent is not necessarily a rate (e.g. cut expenses by 8%).
  const isRate=/^ставк/u.test(m[0])||/^\s*(?:годовых|в год)/u.test(tail);
  if(isRate&&!/^\s*(?:в|за)\s+(?:месяц|день|недел)/u.test(tail)&&!neg.test(clause)&&!disjunction(tail))add({field:'annualRatePercent',unit:'percent',value:calculatorRublesMinor(m[1]!.replace(',','.')),quote:m[0],conditional:true});
 }
 if(!known.some(k=>k.field==='months'))for(const m of src.matchAll(/(?:за|через|на срок|на|горизонт)\s+((?:\d{1,3}|[а-я]+(?: [а-я]+)?)\s+(?:месяц(?:а|ев)?|год(?:а)?|лет))(?!\p{L})/gu)){
  const left=src.slice(0,m.index).split(/[;.!?,]/u).at(-1)??'';
  if(/выписк|истори[ию]|наблюдени|учтенн[а-я]* (?:трат|операци)|договор (?:уже|был)/u.test(left)||disjunction(src.slice(m.index!+m[0].length)))continue;
  const s=m[1]!,n=spokenDurationMonths(s)??(/^\d/u.test(s)?parseInt(s)*(s.includes('месяц')?1:12):NaN);
  if(n>=1&&n<=600&&!neg.test(src.slice(0,m.index).split(/[;.!?,]/u).at(-1)??''))add({field:'months',value:String(n),unit:'months',quote:s});
 }
 return {known,unknown};
}
export function conversationalLink(q:string,memo:{known:Known[];rootQuestion?:string;question:string;field?:string},vals:Known[]){
 const s=foldSource(q),root=foldSource(memo.rootQuestion??memo.question);
 if(/^(?:новый запрос|отмена|забудь|другая тема)|(?:новая|другая) цель/u.test(s))return false;
 const goal=memo.known.some(k=>k.field==='targetRubles')||/цель|накоп|собрать|первый взнос/u.test(root);
 if(/^(?:если|а если) /u.test(s)&&/(?:новый кредит|другой (?:кредит|вклад|дом)|вместо цели|другая квартира|а у [а-я]+)/u.test(s))return false;
 if(goal&&vals.some(k=>['initialRubles','monthlyIncomeRubles','monthlyLivingRubles'].includes(k.field))&&!vals.some(k=>['targetRubles','priceRubles'].includes(k.field)))return true;
 if(goal&&/(?:начальн|первоначальн|накопл|отложен|капитал)/u.test(s)&&/(?:пока нет|пока ноль|с нуля|равн[а-я]* нулю)/u.test(s))return true;
 const connected=/^(?:а (?:если|теперь|почему)|а что если|если|тогда|теперь|сравни (?:их|эти)|продолжи|да(?:[,!. ]|$)|подробнее|тот же|вместо|не выдавай|по профессии|ставку .{0,30}считаем)/u.test(s)&&!(vals.some(k=>k.field==='priceRubles'||k.field==='targetRubles')&&!/(?:вместо|та же|тот же|новая сумма|по этой|по той)/u.test(s));
 if(!connected)return false;
 // A connective alone is not consent to reuse a previous result. Keep
 // established follow-ups (operand, explicit back-reference or shared
 // material subject); otherwise give the model an unbound topic candidate.
 const tokens=(v:string)=>(v.match(/[а-я]{4,}/gu)??[]).filter(w=>!(/^(?:теперь|потом|давай|сравн|покаж|помог|посов|объяс|како|каки|расскаж|почему|можно|будет|если|делать|рубл|этом|этого|вопрос|прошу|надо|хочу|дальше|нужно|тогда)/u.test(w))).map(w=>w.slice(0,Math.min(w.length,5)));
 const old=new Set(tokens(root+' '+foldSource(memo.question)));
 return tokens(s).some(k=>old.has(k))||/(?:прежн|предыдущ|прошл[а-я]* (?:фильтр|выборк|период|услов|расчет)|только что|те же|тот же|эти (?:расход|услов|вариант)|этих|сравни (?:их|эти)|^ставку .{0,30}считаем)/u.test(s)||
 (s.length<42&&/^(?:да[,.! ]|да$|подробнее|продолжи|а почему|тогда[?!. ]*$)/u.test(s));
}
