import type {BankOfferRequest,VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
type Product=BankOfferRequest['product'];
type Bank=BankOfferRequest['banks'][number];
type Page={title:string;url:string;heading:RegExp;depositHeading?:RegExp};
const banks:Record<Bank,Record<Product,Page>>={
 sber:{
  deposit:{title:'Сбер — СберВклад',url:'https://www.sberbank.ru/ru/person/contributions/deposits/vklad',heading:/^СберВклад(?:\s|$)/iu,depositHeading:/^СберВклад\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+годовых(?=\s|$)/iu},
  cash_credit:{title:'Сбер — кредит наличными',url:'https://www.sberbank.ru/ru/person/credits/money/consumer_unsecured',heading:/^Кредит наличными(?:\s|$)/iu},
  secondary_mortgage:{title:'Сбер — ипотека на вторичное жильё',url:'https://www.sberbank.ru/ru/person/credits/home/buying_complete_house?id=199',heading:/^Ипотека на вторичное жиль[её](?:\s|$)/iu}
 },
 vtb:{
  deposit:{title:'ВТБ — ВТБ-Вклад в рублях',url:'https://www.vtb.ru/personal/vklady-i-scheta/vtb-vklad-r/',heading:/^ВТБ[-–—]Вклад в рублях(?:\s|$)/iu,depositHeading:/^ВТБ[-–—]Вклад в рублях\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+годовых(?=\s|$)/iu},
  cash_credit:{title:'ВТБ — кредит наличными',url:'https://www.vtb.ru/personal/kredit/nalichnymi/',heading:/^Кредит наличными(?:\s|$)/iu},
  secondary_mortgage:{title:'ВТБ — ипотека на вторичное жильё',url:'https://www.vtb.ru/personal/ipoteka/vtorichnoe-zhile/',heading:/^Ипотека на вторичное жиль[её](?:\s|$)/iu}
 },
 domrf:{
  deposit:{title:'Банк ДОМ.РФ — каталог вкладов',url:'https://domrfbank.ru/deposits/',heading:/^Вклады(?:\s|$)/iu,depositHeading:/^Вклады\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s+годовых(?=\s|$)/iu},
  cash_credit:{title:'Банк ДОМ.РФ — кредит наличными',url:'https://domrfbank.ru/loans/credit/',heading:/^Кредит наличными(?:\s|$)/iu},
  secondary_mortgage:{title:'Банк ДОМ.РФ — ипотека на готовое жильё',url:'https://domrfbank.ru/mortgage/programs/gotovoe-zhile/',heading:/^Ипотека на готовое жиль[её](?:\s|$)/iu}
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
/** Only the visible opening product section, not SEO title, scripts,
 * calculators, FAQs, archived promotions or cross-sold products. */
export function parseBankOfferPage(bank:Bank,product:Product,html:string,retrievedAt:string,index:number):VerifiedSource{
 const page=banks[bank][product];
 // Ignore hidden scripts/styles/comments before checking the heading.
 const visible=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<!--[^]*?-->/giu,' ');
 const heads=[...visible.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/giu)];
 const names=[...new Set(heads.map(h=>clean(h[1]!)))];
 if(names.length!==1||!page.heading.test(names[0]!))throw new TypeError('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const h=heads[0]!,after=visible.slice(h.index!+h[0].length);
 // Stop at the next section heading; bounded opening text only.
 const stop=/<h[1-3]\b/iu.exec(after),opening=clean(after.slice(0,stop?.index??after.length)).slice(0,1200);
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
 return {id:'s'+(index+1),title:page.title,url:page.url,retrievedAt,facts,notice};
}
export function bankOfferUrl(bank:Bank,product:Product){return banks[bank][product].url;}
/** Unavailable pages are explicitly represented as status, never as verified
 * rates. This also keeps official links available during an outage. */
export function unavailableBankOffer(bank:Bank,product:Product,retrievedAt:string,index:number):VerifiedSource{
 const page=banks[bank][product];
 return {id:'s'+(index+1),title:page.title,url:page.url,retrievedAt,facts:[{label:'Статус проверки',value:'Не удалось подтвердить содержимое страницы',unit:'text'}],notice:'Ссылка на официальный продукт из каталога источников. Страница или формат не подтверждены, ставки и доступность не заявлены. Проверьте условия напрямую у банка.'};
}
