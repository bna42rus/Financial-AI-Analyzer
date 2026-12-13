/** Bank-specific supplemental references; deliberately not PublishedBankTerms.
 * Observed public layouts include a nominal range, a different PСК range,
 * conditional services and blank deposit rates. No missing field is inferred. */
import {bankOfferDirectory,bankTariffReference} from '../../../packages/analyzer/src/bank-offer-directory.ts';
import type {BankOfferRequest,VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
import {suppressExplicitlyHidden} from './bank-offers.ts';
type Bank=BankOfferRequest['banks'][number];
type Product=BankOfferRequest['product'];
type Fact=VerifiedSource['facts'][number];
const plain=(html:string)=>html.replace(/<[^>]*>/gu,' ').replace(/&nbsp;|&#160;|&#xA0;|&#8239;/giu,' ').replace(/&ndash;|&#8211;/giu,'–').replace(/&mdash;|&#8212;/giu,'—').replace(/&#37;|&#x25;/giu,'%').replace(/\s+/gu,' ').trim();
const inert=(html:string)=>suppressExplicitlyHidden(html.replace(/<(script|style|template|noscript|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1>|<!--[^]*?-->/giu,' '));
const number='(\\d{1,3}(?:[.,]\\d{1,3})?)';
const range=number+'\\s*%\\s*[-–—]\\s*'+number+'\\s*%\\s*годовых';
const normalize=(s:string)=>s.replace(',','.');
function singleRange(text:string,label:string,max:number):string|undefined{
 const labels=[...text.matchAll(new RegExp('(?<!\\p{L})'+label+'(?!\\p{L})','giu'))];
 const matches=[...text.matchAll(new RegExp('(?<!\\p{L})'+label+'\\s+'+range+'(?=\\s|$)','giu'))];
 if(labels.length!==1||matches.length!==1)return;
 const [a,b]=matches[0]!.slice(1).map(normalize);
 if(a===undefined||b===undefined||Number(a)<0||Number(b)>max||Number(a)>Number(b))return;
 return a+'–'+b+'% годовых';
}
function section(html:string,start:string,end:string):string|undefined{
 // Keep marker before stripping markup to reject a hidden fragment in the
 // actual section, rather than silently joining two unrelated numbers.
 const marked=html.replaceAll('<!--cashneuro-hidden-content-->',' CASHNEURO_HIDDEN_CONTENT ');
 const text=plain(marked),a=[...text.matchAll(new RegExp(start,'giu'))];
 if(a.length!==1)return;
 const rest=text.slice(a[0]!.index!+a[0]![0].length),b=[...rest.matchAll(new RegExp(end,'giu'))];
 if(b.length!==1)return;
 const block=rest.slice(0,b[0]!.index!);
 if(block.length>12000||block.includes('CASHNEURO_HIDDEN_CONTENT'))return;
 return block;
}
const fact=(label:string,value:string):Fact=>({label,value,unit:'text'});
export function parseBankTariffReference(bank:Bank,product:Product,html:string,retrievedAt:string,index=0):VerifiedSource|undefined{
 const ref=bankTariffReference(bank,product);if(!ref)return;
 const visible=inert(html),facts:Fact[]=[];
 if(bank==='tbank'&&product==='cash_credit'){
  const block=section(visible,'Условия по кредиту без залога','Использование кредита');if(block===undefined)return;
  const nominal=singleRange(block,'Процентная ставка',100),psk=singleRange(block,'Полная стоимость кредита',1000);
  if(nominal)facts.push(fact('Публичный диапазон номинальной ставки',nominal));
  if(psk)facts.push(fact('Публичный диапазон ПСК (не номинальная ставка)',psk));
  const amount=[...block.matchAll(/Максимальная сумма кредита\s+(\d{1,3}(?: \d{3}){1,3})\s*₽(?=\s|$)/giu)];
  if(amount.length===1&&[...block.matchAll(/Максимальная сумма кредита/giu)].length===1)facts.push(fact('Публичная максимальная сумма кредита',amount[0]![1]!+' ₽'));
 }else if(bank==='tbank'&&product==='deposit'){
  const block=section(visible,'Тип вклада','Дополнительные документы');if(block===undefined)return;
  const type=[...block.matchAll(/Пополняемый вклад с ежемесячной капитализацией(?=\s|$)/giu)];
  if(type.length===1)facts.push(fact('Опубликованный вариант вклада','Пополняемый; ежемесячная капитализация'));
  const minimum=[...block.matchAll(/Минимальная сумма вклада\s+(\d{1,3}(?: \d{3}){1,3})\s*₽(?=\s|$)/giu)];
  if(minimum.length===1&&[...block.matchAll(/Минимальная сумма вклада/giu)].length===1)facts.push(fact('Публичная минимальная сумма вклада',minimum[0]![1]!+' ₽'));
  const withdrawal=[...block.matchAll(/Частичное изъятие вклада\s+Допускается не ранее чем через (\d{1,3}) дней после открытия вклада/giu)];
  if(withdrawal.length===1)facts.push(fact('Опубликованное ограничение частичного снятия','Не ранее '+withdrawal[0]![1]!+' дней'));
 }
 if(!facts.length)return;
 return {id:'s'+(index+1),url:ref.url,title:bankOfferDirectory[bank].name+' — официальный раздел тарифов',retrievedAt,facts,
  notice:'Получены отдельные сведения из официального раздела тарифов. Дата вступления полного тарифа в силу, совместимость условий и индивидуальная ставка не подтверждены. Диапазон ПСК не является номинальной ставкой. Автоматический расчёт по этим сведениям не выполняется.'};
}
/** Inert link inventory only. Nothing here authorizes a network request.
 * Same-origin direct PDF links, without query/fragment/credentials, are
 * candidates for separate operator review. External and non-PDF links are
 * deliberately not fetched or represented as a tariff. */
export function bankPdfCandidates(html:string,sourceUrl:string):{url:string;label:string}[]{
 const base=new URL(sourceUrl),visible=inert(html),found=new Map<string,string>();
 if(base.protocol!=='https:'||base.port||base.username||base.password)return [];
 for(const link of visible.matchAll(/<a\b([^>]{0,3000})>([\s\S]{0,3000}?)<\/a>/giu)){
  const attrs=link[1]!,hrefs=[...attrs.matchAll(/(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)')/giu)];
  if(hrefs.length!==1)continue;
  const raw=hrefs[0]![1]??hrefs[0]![2]!;
  if(raw.length>1500||/[\u0000-\u0020\\]/u.test(raw)||/&/u.test(raw))continue;
  let url:URL;
  try{url=new URL(raw,base);}catch{continue;}
  if(url.origin!==base.origin||url.username||url.password||url.search||url.hash||!url.pathname.toLowerCase().endsWith('.pdf'))continue;
  const label=plain(link[2]!).slice(0,180);
  if(!label||!/тариф|услови|договор|паспорт продукта/iu.test(label))continue;
  if(!found.has(url.href))found.set(url.href,label);
  if(found.size>=30)break;
 }
 return [...found].map(([url,label])=>({url,label}));
}
