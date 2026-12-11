import {officialBankProducts,validSourceDay} from '../../../packages/analyzer/src/financial-sources.ts';
import type {BankOfferRequest,PublishedBankTerms,VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
import {parseMoneyRange} from '../../../packages/analyzer/src/money-literals.ts';
type Product=BankOfferRequest['product'];
type Bank=BankOfferRequest['banks'][number];
type Page={title:string;heading:RegExp;depositHeading?:RegExp};
const banks:Record<Bank,Record<Product,Page>>={
 sber:{
  deposit:{title:'Сбер — СберВклад',heading:/^СберВклад(?:\s|$)/iu,depositHeading:/^СберВклад\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+годовых(?=\s|$)/iu},
  cash_credit:{title:'Сбер — кредит наличными',heading:/^Кредит наличными(?:\s|$)/iu},
  secondary_mortgage:{title:'Сбер — ипотека на вторичное жильё',heading:/^Ипотека на вторичное жиль[её](?:\s|$)/iu}
 },
 vtb:{
  deposit:{title:'ВТБ — ВТБ-Вклад в рублях',heading:/^ВТБ[-–—]Вклад в рублях(?:\s|$)/iu,depositHeading:/^ВТБ[-–—]Вклад в рублях\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+годовых(?=\s|$)/iu},
  cash_credit:{title:'ВТБ — кредит наличными',heading:/^Кредит наличными(?:\s|$)/iu},
  secondary_mortgage:{title:'ВТБ — ипотека на вторичное жильё',heading:/^Ипотека на вторичное жиль[её](?:\s|$)/iu}
 },
 domrf:{
  deposit:{title:'Банк ДОМ.РФ — каталог вкладов',heading:/^Вклады(?:\s|$)/iu,depositHeading:/^Вклады\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+годовых(?=\s|$)/iu},
  cash_credit:{title:'Банк ДОМ.РФ — кредит наличными',heading:/^Кредит наличными(?:\s|$)/iu},
  secondary_mortgage:{title:'Банк ДОМ.РФ — ипотека на готовое жильё',heading:/^Ипотека на готовое жиль[её](?:\s|$)/iu}
 }
};
const clean=(s:string)=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<!--[^]*?-->/giu,' ').replace(/<[^>]*>/gu,' ').replace(/&nbsp;|&#160;|&#xA0;|&#8239;/giu,' ').replace(/&#37;|&#x25;/giu,'%').replace(/&laquo;/giu,'«').replace(/&raquo;/giu,'»').replace(/&ndash;/giu,'–').replace(/&mdash;/giu,'—').replace(/\s+/gu,' ').trim();
const p='(\\d{1,3}(?:[.,]\\d{1,3})?)';
const range=p+'\\s*%\\s*[-–—]\\s*'+p+'\\s*%\\s*годовых';
const valid=(s:string,max=1000)=>{const n=Number(s.replace(',','.'));return Number.isFinite(n)&&n>=0&&n<=max;};
const normalize=(s:string)=>s.replace(',','.');
function oneRange(matches:RegExpMatchArray[],max=1000){
 const values=[...new Set(matches.filter(m=>valid(m[1]!,max)&&valid(m[2]!,max)&&Number(normalize(m[1]!))<=Number(normalize(m[2]!))).map(m=>normalize(m[1]!)+'–'+normalize(m[2]!)+'% годовых'))];
 return matches.length>0&&values.length===1&&matches.every(m=>valid(m[1]!,max)&&valid(m[2]!,max)&&Number(normalize(m[1]!))<=Number(normalize(m[2]!)))?values[0]:undefined;
}
/** A published range is evidence for one scenario only when the source
 * joins amount, whole term, exact nominal rate, schedule and applicability
 * in the same tariff row. Unknown columns or restrictions fail closed. */
function publishedTerms(product:Product,opening:string):PublishedBankTerms[]{
 if(product==='secondary_mortgage')return [];
 const tables=[...opening.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/giu)];
 const matches=tables.filter(table=>/^действующие тарифы$|^тарифы по продукту$/iu.test(clean(/<caption\b[^>]*>([\s\S]*?)<\/caption>/iu.exec(table[1]!)?.[1]??'')));
 if(matches.length!==1)return [];
 const table=matches[0]![0];
 if(/\b(?:hidden|rowspan|colspan|footnote|aria-hidden)\b|<\s*(?:sup|details|template|table\b[^>]*>[\s\S]*?<table)/iu.test(table))return [];
 const rows=[...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/giu)];
 if(rows.length<2||rows.length>30)return [];
 const headings=['сумма, ₽','срок, мес.','ставка, % годовых',product==='deposit'?'капитализация':'тип платежа','условия','действует с','действует по'];
 const cells=(row:string,tag:'th'|'td')=>[...row.matchAll(new RegExp('<'+tag+'\\b[^>]*>([\\s\\S]*?)<\\/'+tag+'>','giu'))].map(cell=>clean(cell[1]!).toLocaleLowerCase('ru-RU').replaceAll('ё','е'));
 const header=cells(rows[0]![1]!,'th');
 const order=headings.map(heading=>header.indexOf(heading));
 if(header.length!==headings.length||order.some(index=>index<0))return [];
 const result:PublishedBankTerms[]=[];
 for(const row of rows.slice(1)){
  const entries=cells(row[1]!,'td');
  if(entries.length!==header.length)return [];
  const [amount,term,rate,schedule,conditions,validFrom,validThrough]=order.map(i=>entries[i]!);
  const bounds=/^от (.+?) до (.+)$/u.exec(amount!);
  if(!bounds||!/^\d{1,3}$/u.test(term!)||Number(term)<1||Number(term)>600||!/^\d{1,3}(?:[.,]\d{1,2})?$/u.test(rate!)||!valid(rate!,100)||
     !validSourceDay(validFrom!)||!validSourceDay(validThrough!)||validFrom!>validThrough!)return [];
  let range:ReturnType<typeof parseMoneyRange>;
  try{range=parseMoneyRange(bounds[1],bounds[2]);}catch{return [];}
  if(BigInt(range.from)<=0n||BigInt(range.from)>BigInt(range.through))return [];
  const common={fromMinor:range.from,throughMinor:range.through,months:Number(term),annualRatePercent:normalize(rate!),validFrom:validFrom!,validThrough:validThrough!,termsQuote:conditions!};
  if(product==='deposit'){
   if(conditions!=='для всех клиентов; без комиссий, пополнения и частичного снятия'||!['нет','ежемесячная'].includes(schedule!))return [];
   result.push({...common,product,capitalization:schedule==='нет'?'none':'monthly'});
  }else{
   if(conditions!=='без комиссий, страхования и обязательных услуг'||!['аннуитетный','дифференцированный'].includes(schedule!))return [];
   result.push({...common,product,payment:schedule==='аннуитетный'?'annuity':'differentiated'});
  }
 }
 return result;
}
/** Only the visible opening product section, not SEO title, scripts,
 * calculators, FAQs, archived promotions or cross-sold products. */
export function parseBankOfferPage(bank:Bank,product:Product,html:string,retrievedAt:string,index:number):VerifiedSource{
 const page=banks[bank][product];
 // Ignore hidden scripts/styles/comments before checking the heading.
 const visible=html.replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>|<!--[^]*?-->/giu,' ');
 const heads=[...visible.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/giu)];
 const names=[...new Set(heads.map(h=>clean(h[1]!)))];
 if(names.length!==1||!page.heading.test(names[0]!))throw new TypeError('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const h=heads[0]!,after=visible.slice(h.index!+h[0].length);
 // Stop at the next section heading; bounded opening text only.
 const stop=/<h[1-3]\b/iu.exec(after),firstSection=after.slice(0,Math.min(stop?.index??after.length,28000)),opening=clean(firstSection).slice(0,1200);
 const hero=(names[0]+' '+opening).trim();
 if(/(?:архивный вклад|вклад не открывается|кредит не предоставляется|прием заявок прекращен|приём заявок прекращён)/iu.test(hero))throw new TypeError('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const facts:VerifiedSource['facts']=[{label:'Проверенный заголовок продукта',value:names[0]!.slice(0,180),unit:'text'}];
 if(product==='deposit'){
  const rate=page.depositHeading?.exec(hero);
  if(rate&&valid(rate[1]!,100)&&Number(normalize(rate[1]!))>0)facts.push({label:'Рекламный верхний предел на странице',value:'до '+normalize(rate[1]!)+'% годовых',unit:'percent'});
 }else{
  const psk=oneRange([...hero.matchAll(new RegExp('Полная стоимость кредита\\s*\\(ПСК\\)\\s*[-–—:]?\\s*'+range,'giu'))]);
  if(psk)facts.push({label:'Опубликованный диапазон ПСК',value:psk,unit:'percent'});
  // Preserve the attached service condition. Do not select unrelated
  // nominal-rate advertisements or an unlabelled percentage.
  const nominalMatches=[...hero.matchAll(new RegExp('(?:^|[,.;]\\s*|\\s)ставка\\s+'+range+'\\s*(с\\s+услугой\\s+«[^»]{1,60}»(?:\\s*\\([^)]{1,12}\\))?|без\\s+страхования|при\\s+страховании)(?=[.,;\\s]|$)','giu'))];
  const nominal=oneRange(nominalMatches);
  const qualifiers=[...new Set(nominalMatches.map(m=>m[3]))];
  if(nominal&&qualifiers.length===1)facts.push({label:'Опубликованный диапазон ставки ('+qualifiers[0]+')',value:nominal,unit:'percent'});
 }
 const notice='Получена текущая версия публичной страницы, дата обновления условий не подтверждена. '+(facts.length===1?'Числовые условия не удалось однозначно извлечь из заголовка/начального блока. Ставка не подставлена. ':'Показаны только однозначно обозначенные рекламные числа, без гарантии доступности. ')+(product==='deposit'?'Верхний предел не является минимальной гарантированной ставкой, индивидуальной ставкой или сопоставимой доходностью. Проверьте сумму, срок, пополнение, снятие, капитализацию, «новые деньги» и статус клиента.':'ПСК и номинальная ставка не взаимозаменяемы. Проверьте полные условия, комиссии, страхование, обязательные услуги, сумму и срок; индивидуальное решение банка не подтверждено.')+' Это не полный обзор рынка и не рейтинг банков.';
 const terms=publishedTerms(product,firstSection);
 return {id:'s'+(index+1),title:page.title,url:bankOfferUrl(bank,product),retrievedAt,facts,notice,...(terms.length?{publishedBankTerms:terms}:{})};
}
export function bankOfferUrl(bank:Bank,product:Product){return officialBankProducts[bank][product];}
/** Unavailable pages are explicitly represented as status, never as verified
 * rates. This also keeps official links available during an outage. */
export function unavailableBankOffer(bank:Bank,product:Product,retrievedAt:string,index:number):VerifiedSource{
 const page=banks[bank][product];
 return {id:'s'+(index+1),title:page.title,url:bankOfferUrl(bank,product),retrievedAt,facts:[{label:'Статус проверки',value:'Не удалось подтвердить содержимое страницы',unit:'text'}],notice:'Ссылка на официальный продукт из каталога источников. Страница или формат не подтверждены, ставки и доступность не заявлены. Проверьте условия напрямую у банка.'};
}
