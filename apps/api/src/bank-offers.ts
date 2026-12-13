import {validSourceDay} from '../../../packages/analyzer/src/financial-sources.ts';
import {bankOfferDirectory,bankOfferPage} from '../../../packages/analyzer/src/bank-offer-directory.ts';
import type {BankOfferRequest,PublishedBankTerms,VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
import {parseMoneyRange} from '../../../packages/analyzer/src/money-literals.ts';
type Product=BankOfferRequest['product'];
type Bank=BankOfferRequest['banks'][number];
const titles:Record<Product,string>={deposit:'вклады',cash_credit:'кредиты наличными',secondary_mortgage:'ипотека на вторичное жильё',savings_account:'накопительные счета',credit_refinance:'рефинансирование кредитов',mortgage_refinance:'рефинансирование ипотеки',family_mortgage:'семейная ипотека',it_mortgage:'ИТ-ипотека'};
function bankTitle(bank:Bank,product:Product){return bankOfferDirectory[bank].name+' — '+titles[product];}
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
 const tables=[...opening.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/giu)];
 const matches=tables.filter(table=>/^действующие тарифы$|^тарифы по продукту$/iu.test(clean(/<caption\b[^>]*>([\s\S]*?)<\/caption>/iu.exec(table[1]!)?.[1]??'')));
 if(matches.length!==1)return [];
 const table=matches[0]![0];
 if(table.includes(hiddenMarker))return [];
 if(/\b(?:hidden|rowspan|colspan|footnote|aria-hidden)\b|<\s*(?:sup|details|template|table\b[^>]*>[\s\S]*?<table)/iu.test(table))return [];
 const rows=[...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/giu)];
 if(rows.length<2||rows.length>30)return [];
 const cells=(row:string,tag:'th'|'td')=>[...row.matchAll(new RegExp('<'+tag+'\\b[^>]*>([\\s\\S]*?)<\\/'+tag+'>','giu'))].map(cell=>clean(cell[1]!).toLocaleLowerCase('ru-RU').replaceAll('ё','е'));
 return parsePublishedBankRows(product,cells(rows[0]![1]!,'th'),rows.slice(1).map(row=>cells(row[1]!,'td')));
}

/** Strict normalized tariff table shared by HTML extraction and offline
 * reviewed-document diagnostics. This function does not verify provenance. */
export function parsePublishedBankRows(product:Product,header:readonly string[],rows:readonly (readonly string[])[]):PublishedBankTerms[]{
 if(rows.length<1||rows.length>29||header.length<1||header.length>20||new Set(header).size!==header.length)return [];
 const mortgage=product==='secondary_mortgage'||product==='mortgage_refinance'||product==='family_mortgage'||product==='it_mortgage';
 const baseHeadings=['сумма, ₽','срок, мес.','ставка, % годовых',product==='deposit'||product==='savings_account'?'капитализация':'тип платежа','условия','действует с','действует по'];
 const promotionHeadings=['повышенный период, дней','повышенный период, календарных месяцев','повышенный период, месяцев от открытия'] as const;
 const promotion=promotionHeadings.filter(h=>header.includes(h));
 if(product==='savings_account'&&promotion.length!==1)return [];
 const savingsHeadings=['остаток','база дней','округление','выплата','лимит начисления, ₽','ставка сверх лимита, % годовых','повышенная ставка, % годовых',promotion[0]!];
 const headings=product==='savings_account'?[...baseHeadings,...savingsHeadings]:mortgage?[...baseHeadings,'максимальная доля кредита в стоимости залога, %']:baseHeadings;
 const order=headings.map(heading=>header.indexOf(heading));
 if(header.length!==headings.length||order.some(index=>index<0))return [];
 const result:PublishedBankTerms[]=[];
 for(const entries of rows){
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
  }else if(product==='savings_account'){
   // An exact contract requires every convention, including treatment of
   // partial months, limit and excess rate. Do not infer introductory
   // eligibility from an advertisement or a general account description.
   const [, , , , , , ,balance,basis,rounding,credit,limit,excess,intro,introDays]=order.map(i=>entries[i]!);
   const convention=/^для всех клиентов; без комиссий и иных ограничений; пополнение и снятие разрешены; день открытия (включен|исключен), день закрытия (включен|исключен); движения до начисления; неполный месяц пропорционально дням$/u.exec(conditions!);
   if(!convention||
      !['нет','ежемесячная'].includes(schedule!)||!['ежедневный','минимальный за календарный месяц'].includes(balance!)||
      !['act/365','act/act'].includes(basis!)||!['ежедневно','при выплате'].includes(rounding!)||!['ежемесячно','в конце периода'].includes(credit!)||
      (schedule==='ежемесячная'&&credit!=='ежемесячно'))return [];
   const exactRate=(value:string)=>/^\d{1,3}(?:[.,]\d{1,2})?$/u.test(value)&&valid(value,100);
   let limitMinor:string|null=null,excessRatePercent:string|null=null;
   if(limit==='без лимита'){if(excess!=='нет')return [];}
   else{
    if(!/^\d+(?:[.,]\d{1,2})?$/u.test(limit!)||!exactRate(excess!))return [];
    try{limitMinor=parseMoneyRange(limit!,limit!).from;}catch{return [];}
    if(BigInt(limitMinor)<=0n)return [];
    excessRatePercent=normalize(excess!);
   }
   const introductoryUnit=promotion[0]===promotionHeadings[0]?'days':promotion[0]===promotionHeadings[1]?'calendar_months':'months_from_opening';
   if(!/^\d{1,4}$/u.test(introDays!)||Number(introDays)>(introductoryUnit==='days'?3660:120))return [];
   if(Number(introDays)===0?intro!=='нет':!exactRate(intro!)||Number(normalize(intro!))<=Number(normalize(rate!)))return [];
   result.push({...common,product,capitalization:schedule==='нет'?'none':'monthly',
    balanceBasis:balance==='ежедневный'?'daily':'monthly_minimum',dayBasis:basis==='act/365'?'act365':'actact',
    accrualStart:convention[1]==='включен'?'opening':'following_day',accrualEnd:convention[2]==='включен'?'closing':'before_closing',
    rounding:rounding==='ежедневно'?'daily':'at_credit',creditPeriod:credit==='ежемесячно'?'monthly':'end',
    limitMinor,excessRatePercent,introductoryLength:Number(introDays),introductoryUnit,introductoryRatePercent:Number(introDays)?normalize(intro!):null});
  }else{
   if(!['аннуитетный','дифференцированный'].includes(schedule!))return [];
   const payment=schedule==='аннуитетный'?'annuity':'differentiated';
   if(product==='cash_credit'){
    if(conditions!=='без комиссий, страхования и обязательных услуг')return [];
    result.push({...common,product,payment});
   }else{
    const expected='фиксированная ставка на весь срок; без комиссий, страхования и обязательных услуг; при соответствии '+(product==='family_mortgage'||product==='it_mortgage'?'условиям программы':'требованиям банка');
    if(conditions!==expected)return [];
    if(product==='credit_refinance')result.push({...common,product,payment});
    else{
     const ltv=entries[order[7]!]!;
     if(!/^\d{1,3}(?:[.,]\d{1,2})?$/u.test(ltv)||!valid(ltv,100)||Number(normalize(ltv))<=0)return [];
     result.push({...common,product,payment,maxLtvPercent:normalize(ltv)});
    }
   }
  }
 }
 return result;
}
// Explicitly hidden ancestors must not turn an inactive tariff or title
// into visible evidence. This does not pretend to evaluate external CSS.
const hiddenMarker='<!--cashneuro-hidden-content-->';
const voidTags=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
export function suppressExplicitlyHidden(html:string){
 const tokens=[...html.matchAll(/<\/?([A-Za-z][A-Za-z0-9:_-]*)(?=[\s/>])(?:[^"'<>]|"[^"]*"|'[^']*')*>/gu)];
 const pieces:string[]=[];let cursor=0;
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i]!,tag=token[1]!.toLowerCase(),raw=token[0];
  if(raw.startsWith('</'))continue;
  const attributes=new Map<string,string>();
  for(const a of raw.slice(token[1]!.length+1,-1).matchAll(/(?:^|\s)([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/gu))
   attributes.set(a[1]!.toLowerCase(),(a[2]??a[3]??a[4]??'').trim().toLowerCase());
  const style=attributes.get('style')??'';
  const hidden=attributes.has('hidden')||attributes.get('aria-hidden')==='true'||
   /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\s*(?:!important\s*)?(?:;|$)/u.test(style)||
   (tag==='details'||tag==='dialog')&&!attributes.has('open');
  if(!hidden)continue;
  let end=token.index!+raw.length;
  if(!voidTags.has(tag)&&!raw.endsWith('/>')){
   let depth=1;end=html.length;
   for(let j=i+1;j<tokens.length;j++){
    const next=tokens[j]!;
    if(next[1]!.toLowerCase()!==tag)continue;
    if(next[0].startsWith('</'))depth--;else if(!next[0].endsWith('/>'))depth++;
    if(depth===0){end=next.index!+next[0].length;i=j;break;}
   }
   if(depth!==0)i=tokens.length;
  }
  pieces.push(html.slice(cursor,token.index!),hiddenMarker);cursor=end;
 }
 pieces.push(html.slice(cursor));return pieces.join('');
}
// Observed DOM.RF pages use labelled cards, not tariff tables.
// Extract only an adjacent, unambiguous three-field group before the
// program description. These are advertised bounds, not contractual terms.
function domrfMortgageBounds(product:Product,section:string):VerifiedSource['facts']{
 if(!['secondary_mortgage','family_mortgage','it_mortgage'].includes(product))return [];
 const fragments=section.split(hiddenMarker).map(clean);
 const found:RegExpMatchArray[]=[];
 for(const text of fragments){
  const before=text.split(/(?:^|\s)О программе(?:\s|$)/iu)[0]!;
  found.push(...before.matchAll(/(?:^|\s)Сумма кредита\s+до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*млн\s*₽\s+Срок кредитования\s+до\s+(\d{1,2})\s+лет\s+Первоначальный взнос\s+от\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%(?=\s|$)/giu));
 }
 if(found.length!==1)return [];
 const [,amount,years,down]=found[0]!;
 if(!valid(amount!,1000)||Number(normalize(amount!))<=0||!valid(years!,50)||Number(years!)<=0||
    !valid(down!,100)||Number(normalize(down!))<=0)return [];
 // Check separately for extra/conflicting labels even when a second group
 // is incomplete. Do not select one of several different advertised offers.
 const labels=fragments.map(x=>x.split(/(?:^|\s)О программе(?:\s|$)/iu)[0]!).join(' ');
 if(['Сумма кредита','Срок кредитования','Первоначальный взнос'].some(label=>[...labels.matchAll(new RegExp(label,'giu'))].length!==1))return [];
 return [
  {label:'Рекламный максимальный размер кредита',value:'до '+normalize(amount!)+' млн ₽',unit:'text'},
  {label:'Рекламный максимальный срок кредита',value:'до '+years+' лет',unit:'text'},
  {label:'Рекламный минимальный первоначальный взнос',value:'от '+normalize(down!)+'%',unit:'text'},
 ];
}
/** Only the visible opening product section, not SEO title, scripts,
 * calculators, FAQs, archived promotions or cross-sold products. */
export function parseBankOfferPage(bank:Bank,product:Product,html:string,retrievedAt:string,index:number):VerifiedSource{
 const page=bankOfferPage(bank,product);
 if(!page)throw new TypeError('FINANCIAL_SOURCE_FORMAT_CHANGED');
 // Ignore hidden scripts/styles/comments before checking the heading.
 const visible=suppressExplicitlyHidden(html.replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>|<!--[^]*?-->/giu,' '));
 // Sber's observed HTTP 200 certificate/browser error is not a product.
 if(bank==='sber'&&html.length<=20000){
  const text=clean(visible);
  if(/возникла проблема при открытии сайта Сбербанка/iu.test(text)&&/сертификат\p{L}* Национального УЦ/iu.test(text))
   throw new TypeError('BANK_PUBLIC_ACCESS_PAGE');
 }
 const heads=[...visible.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/giu)];
 const names=[...new Set(heads.map(h=>clean(h[1]!)))];
 if(names.length!==1||!page.heading.test(names[0]!))throw new TypeError('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const h=heads[0]!;
 if(/\b(?:hidden|aria-hidden\s*=\s*["']?true)\b/iu.test(h[0].split('>',1)[0]!))throw new TypeError('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const after=visible.slice(h.index!+h[0].length);
 // Stop at the next section heading; bounded opening text only.
 const stop=/<h[1-3]\b/iu.exec(after),firstSection=after.slice(0,Math.min(stop?.index??after.length,28000)),opening=clean(firstSection).slice(0,1200);
 const hero=(names[0]+' '+opening).trim();
 if(/(?:архивный вклад|вклад не открывается|кредит не предоставляется|прием заявок прекращен|приём заявок прекращён)/iu.test(hero))throw new TypeError('FINANCIAL_SOURCE_FORMAT_CHANGED');
 if(page.kind==='catalog')return {id:'s'+(index+1),title:bankTitle(bank,product),url:page.url,retrievedAt,
  facts:[{label:'Проверенный заголовок каталога',value:names[0]!.slice(0,180),unit:'text'}],
  notice:'Подтверждена страница каталога. Наличие конкретного продукта, применимая ставка и условия не подтверждены.'};
 const facts:VerifiedSource['facts']=[{label:'Проверенный заголовок продукта',value:names[0]!.slice(0,180),unit:'text'}];
 if(bank==='domrf'){
  // Cards can be split by H2/H3 headings, so use the bounded region up to
  // the first "О программе" label, never the navigation before the H1.
  const region=after.slice(0,28000);
  const boundary=/(?:^|>)\s*О программе\s*(?:<|$)/iu.exec(region);
  const scope=boundary?region.slice(0,boundary.index):firstSection;
  facts.push(...domrfMortgageBounds(product,scope));
 }
 if(product==='savings_account'){
  // Do not turn a variable/promotional rate into a fixed deposit yield.
  // Only an explicitly qualified advertised maximum in the heading is evidence.
  const rate=/(?<!\p{L})до\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s*годовых/iu.exec(names[0]!);
  if(rate&&valid(rate[1]!,100)&&Number(normalize(rate[1]!))>0)
   facts.push({label:'Рекламный верхний предел переменной ставки',value:'до '+normalize(rate[1]!)+'% годовых',unit:'percent'});
 }else if(product==='deposit'){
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
 const notice='Получена текущая версия публичной страницы, дата обновления условий не подтверждена. '+(facts.some(f=>f.label==='Рекламный максимальный размер кредита')?'Ограничения из карточек являются рекламными границами, не единой гарантированно совместимой комбинацией параметров. ':'')+(facts.length===1?'Числовые условия не удалось однозначно извлечь из заголовка/начального блока. Ставка не подставлена. ':'Показаны только однозначно обозначенные рекламные числа, без гарантии доступности. ')+(product==='deposit'||product==='savings_account'?'Верхний предел не является минимальной гарантированной ставкой, индивидуальной ставкой или сопоставимой доходностью. Проверьте сумму, срок, пополнение, снятие, капитализацию, «новые деньги» и статус клиента.':'ПСК и номинальная ставка не взаимозаменяемы. Проверьте полные условия, комиссии, страхование, обязательные услуги, сумму и срок; индивидуальное решение банка не подтверждено.')+' Это не полный обзор рынка и не рейтинг банков.';
 const terms=publishedTerms(product,firstSection);
 const productNotice=product==='savings_account'?' Накопительный счёт: ставка может изменяться, минимальный и ежедневный остаток различаются. Уточните период надбавки, лимит суммы, базовую ставку и порядок выплаты. '+(terms.length?'Получен полный условный расчётный тариф; применимость к конкретному сценарию проверяется отдельно.':'Автоматический расчёт по банковскому тарифу не подтверждён.'):product==='family_mortgage'||product==='it_mortgage'?' Право на льготную программу, регион, объект, первоначальный взнос и все ограничения проверяются отдельно.':product==='credit_refinance'||product==='mortgage_refinance'?' Сравнение рефинансирования требует остатка старого долга, нового срока, всех расходов и условий погашения.':'';
 return {id:'s'+(index+1),title:bankTitle(bank,product),url:page.url,retrievedAt,facts,notice:notice+productNotice,...(terms.length?{publishedBankTerms:terms}:{})};
}
/** An unavailable or unlisted product never carries rate evidence. */
export function unavailableBankOffer(bank:Bank,product:Product,retrievedAt:string,index:number,accessPage=false):VerifiedSource{
 const page=bankOfferPage(bank,product);
 return {id:'s'+(index+1),title:bankTitle(bank,product),url:page?.url??bankOfferDirectory[bank].site,retrievedAt,
  facts:[{label:'Статус проверки',value:accessPage?'Банк вернул страницу ошибки доступа вместо продукта (HTTP 200)':page?'Не удалось подтвердить содержимое страницы':'Проверяемая страница для этого продукта отсутствует в реестре',unit:'text'}],
  notice:'Ставка и наличие продукта не подтверждены. Проверьте условия напрямую у банка.'};
}
