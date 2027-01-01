import {repaymentRule,readRuleSection} from './reference-rule.ts';
import {approvedReferencePages} from './reference-directory-spec.ts';
import {X509Certificate} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {request as httpsRequest} from 'node:https';
import {parseFinancialSourceRequest} from '../../../packages/analyzer/src/financial-sources.ts';
import type {FinancialSourcesResult,FinancialSourceRequest,VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {bankOfferPage,bankOfferUrls,bankPageByteLimit,bankTariffReference,bankTariffUrls} from '../../../packages/analyzer/src/bank-offer-directory.ts';
import {parseBankOfferPage,unavailableBankOffer} from './bank-offers.ts';
import {parseBankTariffReference} from './bank-tariff-documents.ts';
import {resolvePinnedBankPdf} from './approved-bank-pdf.ts';
import {PublicSourceCache,publicSourceLimits} from './public-source-cache.ts';
export class FinancialSourceError extends Error{readonly code:string;constructor(code:string){super(code);this.code=code;}}
function error(code='FINANCIAL_SOURCE_UNAVAILABLE'):never{throw new FinancialSourceError(code);}
const day=(s:string)=>{try{dateFact({precision:'day',date:s});}catch{error('FINANCIAL_SOURCE_FORMAT_CHANGED');}return s;};
const iso=(s:string)=>{const m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s);return m?day(`${m[3]}-${m[2]}-${m[1]}`):day(s);};
const decoded=(s:string)=>s.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&amp;','&');
export const visibleHtml=(s:string)=>s.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<!--[\s\S]*?-->/giu,' ');
export const clean=(s:string)=>decoded(visibleHtml(s).replace(/<[^>]*>/gu,' ')).replace(/&nbsp;|&#160;|&#xA0;|&#8239;/giu,' ').replace(/&#37;|&#x25;/giu,'%').replace(/\s+/gu,' ').trim();
const publicCache=new PublicSourceCache<VerifiedSource|VerifiedSource[]>();
const guidance={tax_deposits:{title:'ФНС: налогообложение доходов физических лиц',url:'https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/'},tax_deductions:{title:'ФНС: налоговые вычеты',url:'https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/nalog_vichet/'},deposit_insurance:{title:'АСВ: страхование вкладов',url:'https://www.asv.org.ru/insurance/'},credit_insurance:{title:'Банк России: страхование',url:'https://www.cbr.ru/insurance/'},investment_risks:{title:'Банк России: защита инвесторов',url:'https://www.cbr.ru/protection_rights/'}} as const;
// Extra trust is never installed globally or forwarded to another origin.
const bankCaPath=new URL('./public-bank-trust-root.pem',import.meta.url);
const bankCaFingerprint='D2:6D:2D:02:31:B7:C3:9F:92:CC:73:85:12:BA:54:10:35:19:E4:40:5D:68:B5:BD:70:3E:97:88:CA:8E:CF:31';
// Only exact public product/catalog URLs on the hosts with observed chain
// failures are candidates. A retry trusts ONLY the pinned root and the
// normal TLS hostname verification must succeed before any HTTP request.
const bankCaHosts=new Set([
 'www.sberbank.ru','domrfbank.ru','alfabank.ru','www.bspb.ru','mkb.ru',
 'www.mtsbank.ru','www.psbank.ru','sovcombank.ru','www.tbank.ru',
 'www.uralsib.ru','www.rshb.ru',
]);
// Per-page size budget is shared with the public evidence collector.
export function pinnedBankCertificate(pem:string):string{
 let certificate:X509Certificate;
 try{certificate=new X509Certificate(pem);}catch{error('FINANCIAL_SOURCE_BANK_CA_UNTRUSTED');}
 if(!certificate.ca||certificate.fingerprint256!==bankCaFingerprint)error('FINANCIAL_SOURCE_BANK_CA_UNTRUSTED');
 // Return only the exact pinned certificate, never an appended CA bundle.
 return certificate.toString();
}
function bankChainError(failure:unknown,depth=0):boolean{
 if(depth>4||!failure||typeof failure!=='object')return false;
 if('code' in failure&&['SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','UNABLE_TO_VERIFY_LEAF_SIGNATURE'].includes(String(failure.code)))return true;
 if(failure instanceof AggregateError&&failure.errors.slice(0,8).some(child=>bankChainError(child,depth+1)))return true;
 return 'cause' in failure&&bankChainError(failure.cause,depth+1);
}
function bankCaEligible(input:Parameters<typeof fetch>[0],init?:RequestInit):URL|null{
 if(typeof input!=='string'&&!(input instanceof URL))return null;
 let u:URL;
 try{u=new URL(input);}catch{return null;}
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!bankCaHosts.has(u.hostname)||!(bankOfferUrls.has(u.href)||bankTariffUrls.has(u.href))||
  (init?.method??'GET').toUpperCase()!=='GET'||init?.body!=null||
  !['error','manual'].includes(init?.redirect??'')||init?.credentials==='include')return null;
 const headers=new Headers(init?.headers);
 if(headers.has('authorization')||headers.has('cookie')||headers.has('proxy-authorization'))return null;
 return u;
}
async function requestBankWithPinnedCa(url:URL,init:RequestInit):Promise<Response>{
 // Check the boundary again at the actual extra-CA transport.
 if(!bankCaEligible(url,init))error('FINANCIAL_SOURCE_DENIED');
 const pem=pinnedBankCertificate(await readFile(bankCaPath,'utf8').catch(()=>error('FINANCIAL_SOURCE_BANK_CA_UNAVAILABLE')));
 const signal=AbortSignal.any([AbortSignal.timeout(8000),...(init.signal?[init.signal]:[])]);
 return new Promise<Response>((resolve,reject)=>{
  const req=httpsRequest(url,{method:'GET',agent:false,ca:pem,rejectUnauthorized:true,signal,
   headers:{Accept:'application/xml,text/xml,text/html','Accept-Encoding':'identity'}},res=>{
   const status=res.statusCode??0;
   if(status<200||status>599){res.destroy();reject(new FinancialSourceError('FINANCIAL_SOURCE_FORMAT_CHANGED'));return;}
   const headers=new Headers();
   try{
    for(let i=0;i<res.rawHeaders.length;i+=2)headers.append(res.rawHeaders[i]!,res.rawHeaders[i+1]!);
    if([301,302,303,307,308].includes(status)&&init.redirect==='error')error();
    // Native HTTPS never follows redirects. Error responses need no body.
    if(status<200||status>=300||status===204||status===205){
     const result=new Response(null,{status,headers});res.destroy();resolve(result);return;
    }
    const encoding=headers.get('content-encoding');
    if(encoding&&encoding.toLowerCase()!=='identity')error('FINANCIAL_SOURCE_FORMAT_CHANGED');
   }catch(failure){res.destroy();reject(failure);return;}
   const chunks:Buffer[]=[];let size=0;
   res.on('data',(chunk:Buffer)=>{
    size+=chunk.length;
    if(size>bankPageByteLimit(url.href)){reject(new FinancialSourceError('FINANCIAL_SOURCE_TOO_LARGE'));res.destroy();return;}
    chunks.push(chunk);
   });
   res.on('error',reject);
   res.on('aborted',()=>reject(new FinancialSourceError('FINANCIAL_SOURCE_UNAVAILABLE')));
   res.on('end',()=>{
    try{resolve(new Response(new Uint8Array(Buffer.concat(chunks)),{status,headers}));}catch(failure){reject(failure);}
   });
  });
  req.on('error',reject);req.end();
 });
}
export function createPublicFinancialFetch(normal:typeof fetch,scoped=requestBankWithPinnedCa):typeof fetch{
 return async(input,init)=>{
  try{return await normal(input,init);}
  catch(failure){
   if(!bankChainError(failure)||init?.signal?.aborted)throw failure;
   const url=bankCaEligible(input,init);
   if(!url)throw failure;
   return scoped(url,init??{});
  }
 };
}
const standardPublicFetch:typeof fetch=(input,init)=>fetch(input,init);
export const publicFinancialFetch=process.env.APP_ENV==='staging'?createPublicFinancialFetch(standardPublicFetch):standardPublicFetch;
// Response bytes, HTTP charset and a bounded declaration must agree.
export function decodePublicDocument(bytes:Uint8Array,contentType:string|null):string{
 const prefix=new TextDecoder().decode(bytes.slice(0,1024));
 const charset=(value:string)=>/charset\s*=\s*["']?([a-z0-9_-]+)/iu.exec(value)?.[1];
 const header=charset(contentType??'');
 const xml=/^\s*(?:\uFEFF)?<\?xml\b[^>]*\bencoding\s*=\s*["']([^"']+)["']/iu.exec(prefix)?.[1];
 const metas=[...prefix.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/giu)].flatMap(m=>charset(m[0])??[]);
 const normalize=(raw:string)=>{
  const name=raw.toLowerCase();
  if(name==='utf-8'||name==='utf8')return 'utf-8';
  if(name==='windows-1251'||name==='cp1251')return 'windows-1251';
  return error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 };
 const encodings=[...new Set([header,xml,...metas].filter((v):v is string=>!!v).map(normalize))];
 if(encodings.length>1)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 try{return new TextDecoder(encodings[0]??'utf-8',{fatal:true}).decode(bytes);}
 catch{return error('FINANCIAL_SOURCE_FORMAT_CHANGED');}
}
const programGuidanceUrls=new Set(['https://government.ru/news/52278/','https://xn--h1alcedd.xn--d1aqf.xn--p1ai/instructions/selskaya-ipoteka/','https://xn--2030-43dmm7ajlhyqa8bq7n.xn--p1ai/support-measures/programma-dalnevostocnaia-i-arkticeskaia-ipoteka','https://rosvoenipoteka.ru/kontakti_new/tipovie_voprosi_otveti/priobretenie_kvartiri/?fullsite=1']);
export async function bounded(fetcher:typeof fetch,url:string,init:RequestInit={},format:'xml'|'html'='xml',maxBytes=512000){
 const u=new URL(url);if(u.protocol!=='https:'||!['www.cbr.ru','www.nalog.gov.ru','www.asv.org.ru','domrfbank.ru','www.rosvoenipoteka.ru','rosvoenipoteka.ru','xn--90aivcdt6dxbc.xn--p1ai'].includes(u.hostname)&&!bankOfferUrls.has(url)&&!bankTariffUrls.has(url)&&!programGuidanceUrls.has(url)&&!approvedReferencePages.has(url)||u.username||u.password)error('FINANCIAL_SOURCE_DENIED');
 const response=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/xml,text/xml,text/html',...init.headers}});if(response.status!==200||response.url&&response.url!==url){void response.body?.cancel().catch(()=>{});error();}
 const reader=response.body?.getReader();if(!reader)error();const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const v=await reader.read();if(v.done)break;size+=v.value.length;if(size>maxBytes)error('FINANCIAL_SOURCE_TOO_LARGE');chunks.push(v.value);}}finally{await reader.cancel();}
 const bytes=new Uint8Array(size);let at=0;for(const b of chunks){bytes.set(b,at);at+=b.length;}const text=decodePublicDocument(bytes,response.headers.get('content-type'));
 if(/<!ENTITY/iu.test(text)||format==='xml'&&/<!DOCTYPE/iu.test(text))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 return format==='html'?visibleHtml(text):text.replace(/<!--[\s\S]*?-->/gu,' ');
}
const marketIndex='https://www.cbr.ru/statistics/bank_sector/int_rat/';
// Only these fixed public statistical documents need a larger decoded-body
// budget: real pages contain embedded charts and large historical tables.
const officialStatisticsByteLimit=4*1024*1024;
// Coalesce simultaneous reads of the same CBR page. Large raw HTML is not
// retained in the fact cache; only in-flight promises are shared.
const marketDocumentLoads=new WeakMap<typeof fetch,Map<string,Promise<string>>>();
function marketDocument(fetcher:typeof fetch,url:string):Promise<string>{
 if(url!==marketIndex&&!/^https:\/\/www\.cbr\.ru\/statistics\/bank_sector\/int_rat\/(?:0[1-9]|1[0-2])\d{2}\/$/u.test(url))error('FINANCIAL_SOURCE_DENIED');
 let loads=marketDocumentLoads.get(fetcher);
 if(!loads){loads=new Map();marketDocumentLoads.set(fetcher,loads);}
 const old=loads.get(url);if(old)return old;
 const promise=bounded(fetcher,url,{},'html',officialStatisticsByteLimit);
 loads.set(url,promise);
 const forget=()=>{if(loads.get(url)===promise)loads.delete(url);};
 void promise.then(forget,forget);
 return promise;
}
const monthsRu=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
function monthEnd(year:number,month:number){return new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);}
const nisOrigin='https://rosvoenipoteka.ru';
const nisPrograms=nisOrigin+'/prgramms/kreditnie_programmi/';
const nisContributionUrl=nisOrigin+'/rp/lichnaya_informaciya/ejegodnie_vznosi';
const militaryOffers={
 mortgage_military:[
  {bank:'ВТБ',marker:/Ипотечное кредитование Банк ВТБ/iu,path:'ipotechnoe_kreditovanie/vtb/?fullsite=1'},
  {bank:'ПСБ',marker:/Ипотечное кредитование ПАО «Банк ПСБ»/iu,path:'ipotechnoe_kreditovanie/promsvyazbank/?fullsite=1'}
 ],
 mortgage_military_family:[
  {bank:'ПСБ',marker:/ПАО «Банк ПСБ»/iu,path:'semeynaya_ipoteka/pao_promsvyazbank'},
  {bank:'Банк ДОМ.РФ',marker:/АО «Банк ДОМ\.РФ»/iu,path:'semeynaya_ipoteka/ao_bank_domrf'}
 ]
} as const;
const decimalPercent=(value:string)=>{const m=/^(\d{1,3}(?:[.,]\d{1,2})?)$/u.exec(value);if(!m||Number(m[1]!.replace(',','.'))>100)error('FINANCIAL_SOURCE_FORMAT_CHANGED');return m[1]!.replace(',','.');};
async function militaryReferences(product:keyof typeof militaryOffers,fetcher:typeof fetch,retrievedAt:string,onPartial:()=>void):Promise<VerifiedSource[]>{
 const family=product==='mortgage_military_family';
 const results=await Promise.allSettled(militaryOffers[product].map(async (bank,index):Promise<VerifiedSource>=>{
  const url=nisPrograms+bank.path,html=await bounded(fetcher,url,{},'html'),text=clean(html);
  const title=clean(/<h1\b[^>]*>([\s\S]*?)<\/h1>/iu.exec(html)?.[1]??'');
  if(!bank.marker.test(title)||!text.includes(family?'Семейная ипотека':'Ипотечное кредитование'))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  // Require acquisition section and stop before its details or refinance.
  // Never pick the first percentage on the page, a refinance rate or PСК.
  const blocks=[...text.matchAll(family?/Условия программы:\s*([\s\S]*?)(?=Подробные условия программы|Рефинансирование|Полезная информация)/giu:/Стандартные условия:\s*([\s\S]*?)(?=Подробные условия стандартного кредитования|Рефинансирование|Полезная информация)/giu)];
  if(blocks.length!==1)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  const block=blocks[0]![1]!;
  const rates=[...block.matchAll(/Процентная ставка\s*[–—-]\s*(от\s+)?(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s*годовых/giu)];
  const downs=[...block.matchAll(/Минимальный первоначальный взнос\s*[–—-]\s*(?:от\s+)?(\d{1,3}(?:[.,]\d{1,2})?)\s*%/giu)];
  if(rates.length!==1||downs.length!==1)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  const rate=decimalPercent(rates[0]![2]!),down=decimalPercent(downs[0]![1]!);
  return {id:'s'+(index+1),title:'Росвоенипотека: '+bank.bank+' — '+(family?'семейная военная ипотека':'военная ипотека'),url,retrievedAt,
   facts:[{label:rates[0]![1]?'Заявленная минимальная номинальная ставка':'Заявленная номинальная ставка',value:(rates[0]![1]?'от ':'')+rate+'% годовых',unit:'percent'},{label:'Минимальный первоначальный взнос',value:'от '+down+'%',unit:'percent'}],
   notice:'Условия приобретения жилья, опубликованные на странице Росвоенипотеки; дата обновления не указана. Не ПСК, не подтверждение доступности или права на программу. Условия рефинансирования исключены; веса выдачи отсутствуют, средневзвешенная ставка не рассчитана.'};
 }));
 const sources=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
 if(!sources.length)error('FINANCIAL_SOURCE_UNAVAILABLE');
 if(sources.length!==results.length){
  onPartial();
  for(const source of sources)source.notice+=' Получена только часть запрошенной выборки банков.';
 }
 return sources;
}
export async function nisContribution(date:string,fetcher:typeof fetch,retrievedAt:string,url=nisContributionUrl):Promise<VerifiedSource>{
 const html=await bounded(fetcher,url,{},'html',officialStatisticsByteLimit);
 const tables=[...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/giu)].map(m=>[...m[1]!.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/giu)].map(r=>[...r[1]!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/giu)].map(c=>clean(c[1]!).replace(/\u00a0|\u202f/gu,' '))));
 const selected=tables.filter(rows=>rows.some(r=>r.length===2&&r[0]==='Год'&&/^Сумма взноса,\s*руб\.?$/iu.test(r[1]!)));
 if(selected.length!==1||!/Размер ежегодного накопительного взноса/iu.test(clean(html)))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const year=date.slice(0,4),rows=selected[0]!.filter(r=>r.length===2&&r[0]===year);
 if(rows.length!==1)error('FINANCIAL_SOURCE_UNAVAILABLE');
 const value=/^(\d{1,3}(?: \d{3})*|\d{1,9})(?:[.,](\d{1,2}))?$/u.exec(rows[0]![1]!);
 if(!value)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const minor=BigInt(value[1]!.replaceAll(' ',''))*100n+BigInt((value[2]??'').padEnd(2,'0'));
 if(minor<=0n||minor>1000000000n)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const monthly=(minor+6n)/12n;
 return {id:'s1',title:'Росвоенипотека: ежегодные накопительные взносы НИС',url,retrievedAt,
 facts:[{label:'Год',value:year,unit:'text'},{label:'Ежегодный накопительный взнос НИС',value:money(minor),unit:'money',minor:minor.toString()},{label:'Условный месячный эквивалент (1/12 годового взноса)',value:money(monthly),unit:'money',minor:monthly.toString()}],
 notice:'Годовая сумма по опубликованной таблице, не остаток именного счёта. Месячный эквивалент рассчитан делением на 12 и не является гарантированным платежом по кредиту. Право на НИС, фактическое перечисление, накопления и условия займа не проверены. Дата обновления страницы не указана.'};
}
const familyRuleUrl='https://xn--90aivcdt6dxbc.xn--p1ai/articles/news/v-programmu-semeynaya-ipoteka-vneseny-izmeneniya/';
const familyDurationUrl='https://www.cbr.ru/press/event/?id=32901';
/** The dated public announcement is a rule reference, not an issuance-weighted
 * average or an offer. Reject missing rows and ambiguous geography. */
export async function familyReferences(date:string,fetcher:typeof fetch,retrievedAt:string,onPartial:()=>void,url=familyRuleUrl):Promise<VerifiedSource[]>{
 const html=await bounded(fetcher,url,{},'html'),text=clean(html).replace(/\u00a0|\u202f/gu,' ');
 const publication='2026-09-24',effective='2026-10-01';
 if(date<effective||!/(?:24 сентября 2026|24\.09\.2026)/u.test(text)||!/новые договоры,\s*выданные с 1 октября 2026 года/iu.test(text))error('FINANCIAL_SOURCE_DATE_CHANGED');
 const region=/на всей территории Российской Федерации\s*\(за исключением четырех столичных регионов\)\s*будут действовать следующие условия:\s*([\s\S]*?)Для столичных регионов,\s*включая Москву,\s*Санкт-Петербург,\s*Московскую и Ленинградскую области,\s*устанавливаются такие условия:\s*([\s\S]*?)При этом ставка по льготному кредиту/iu.exec(text);
 if(!region)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const facts:VerifiedSource['facts']=[{label:'Дата начала применения к новым договорам',value:effective,unit:'text'},{label:'Условие шкалы ставок',value:'Хотя бы один ребёнок младше 7 лет на дату договора; приобретение жилья, не все специальные случаи.',unit:'text'}];
 const children=['пятью и более детьми','четырьмя детьми','тремя детьми','двумя детьми','одним ребенком'];
 for(const [index,section] of [region[1]!,region[2]!].entries()){
  const rows=[...section.matchAll(/(\d{1,2})%\s*годовых,\s*(\d{1,2})\s*млн\s*руб\.\s*максимальная сумма кредита\s*[–—-]\s*для семей с (пятью и более детьми|четырьмя детьми|тремя детьми|двумя детьми|одним ребенком),\s*(?:где хотя бы один ребенок не достиг 7 лет|не достигшим 7 лет)\s*на момент заключения договора/giu)];
  if(rows.length!==5||new Set(rows.map(r=>r[3])).size!==5||children.some(c=>!rows.some(r=>r[3]===c)))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  for(const [i,child] of children.entries()){
   const row=rows.find(r=>r[3]===child)!,rate=decimalPercent(row[1]!),cap=BigInt(row[2]!)*100000000n;
   if(cap<=0n||Number(rate)<=0||Number(rate)>30)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
   const label=(index===0?'Другие регионы':'Москва, МО, Санкт-Петербург, ЛО')+', '+(i===0?'5+ детей':(5-i)+' '+(i===4?'ребёнок':'детей'));
   facts.push({label:label+' — номинальная ставка по шкале',value:rate+'% годовых',unit:'percent'},{label:label+' — максимальная льготная сумма',value:money(cap),unit:'money',minor:cap.toString()});
  }
 }
 if(!/ставка по льготному кредиту на строительство частного дома[\s\S]{0,250}останется 6%/iu.test(text)||!/максимальный срок субсидирования льготного ипотечного кредита\s*[–—-]\s*до 15 лет/iu.test(text))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 facts.push({label:'Строительство частного дома по условиям программы',value:'6% годовых',unit:'percent'},{label:'Максимальный срок субсидирования',value:'15 лет',unit:'text'});
 const sources:VerifiedSource[]=[{id:'s1',title:(url===familyRuleUrl?'Объясняем.рф':'Минфин России')+': опубликованные изменения семейной ипотеки',url,retrievedAt,publishedDate:publication,facts,notice:'Датированная публикация о правилах с 01.10.2026, не средневзвешенная ставка, не подтверждение действующих на дату обращения условий или права на льготу. Не охватывает все особые категории, исключения и банковские требования; применимость нужно проверить отдельно.'}];
 // The supplementary announcement did not yet exist on these historical
 // dates. Do not fetch it or mark the dated primary observation as a failure.
 if(date<'2026-10-09'){
  sources[0]!.notice+=' Дополнительное разъяснение Банка России от 09.10.2026 ещё не было опубликовано на запрошенную дату.';
  return sources;
 }
 // Verify the duration guidance separately; it never becomes a future key-rate forecast.
 try{
  const cbr=clean(await bounded(fetcher,familyDurationUrl,{},'html')).replace(/\u00a0|\u202f/gu,' ');
  if(!cbr.includes('9 октября 2026 года')||!/период государственного субсидирования ставки теперь ограничен 15 годами/iu.test(cbr)||!/увеличена не более чем на 4 процентных пункта/iu.test(cbr)||!/ключевой ставки на тот момент плюс 3 процентных пункта/iu.test(cbr))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  sources.push({id:'s2',title:'Банк России: семейная ипотека свыше 15 лет',url:familyDurationUrl,retrievedAt,publishedDate:'2026-10-09',facts:[{label:'Субсидирование',value:'до 15 лет',unit:'text'},{label:'Сценарий изменения ставки после льготного периода',value:'до +4 процентных пунктов, с ограничением по будущей ключевой ставке и условиям договора',unit:'text'}],notice:'Разъяснение от 09.10.2026. Будущая ключевая ставка неизвестна; это не прогноз и не обязательное повышение по конкретному договору.'});
 }catch{onPartial();sources[0]!.notice+=' Дополнительное разъяснение Банка России не удалось подтвердить.';}
 return sources;
}
export async function marketReference(request:Extract<FinancialSourceRequest,{kind:'market_reference'}>,date:string,fetcher:typeof fetch,retrievedAt:string,onPartial:()=>void,forcedPeriod?:{slug:string;year:number;month:number;end:string}):Promise<VerifiedSource|VerifiedSource[]>{
 if(request.product==='nis_contribution')return nisContribution(date,fetcher,retrievedAt);
 if(request.product==='mortgage_family')return familyReferences(date,fetcher,retrievedAt,onPartial);
 if(request.product==='mortgage_military'||request.product==='mortgage_military_family')return militaryReferences(request.product,fetcher,retrievedAt,onPartial);
 // A program cannot inherit a pooled market or retail rate. Until a
 // comparable official weighted dataset is connected, only verified
 // program-specific guidance is returned, never a numeric fallback.
 const programSources={
  mortgage_it:{title:'Банк ДОМ.РФ: ИТ-ипотека',url:'https://domrfbank.ru/mortgage/programs/mortgage-it/'},
  mortgage_far_east_arctic:{title:'Банк ДОМ.РФ: дальневосточная и арктическая ипотека',url:'https://domrfbank.ru/mortgage/programs/far-east/'},

 } as const;
 if(request.product!=='deposit'&&request.product!=='mortgage_market'&&request.product!=='retail_credit'){
  if(request.product==='mortgage_rural')error('FINANCIAL_SOURCE_UNAVAILABLE');
  const program=programSources[request.product];
  const html=await bounded(fetcher,program.url,{},'html');
  const title=clean(/<title[^>]*>([\s\S]*?)<\/title>/iu.exec(html)?.[1]??'');
  if(!title)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  return {id:'s1',evidenceClass:'directory' as const,title:program.title,url:program.url,retrievedAt,facts:[{label:'Проверенная страница источника',value:title.slice(0,240),unit:'text'}],notice:'Средневзвешенная номинальная ставка по выбранной программе пока не подтверждена сопоставимыми данными и весами выдачи. Числовой ориентир не подставлен; рыночная ставка не является заменой. Страница источника не подтверждает индивидуальное право, доступность кредита или ставку договора.'};
 }
 const latest=forcedPeriod??await (async()=>{
 const index=await marketDocument(fetcher,marketIndex);
 // A finite path pattern on an already pinned origin; no arbitrary links.
 const candidates=[...index.matchAll(/href\s*=\s*["'](?:https:\/\/www\.cbr\.ru)?\/statistics\/bank_sector\/int_rat\/((?:0[1-9]|1[0-2])\d{2})\/?["']/giu)].map(m=>m[1]!).map(slug=>({slug,year:2000+Number(slug.slice(2)),month:Number(slug.slice(0,2))})).map(v=>({...v,end:monthEnd(v.year,v.month)})).filter(v=>v.end<=date).sort((a,b)=>b.end.localeCompare(a.end));
 const latest=candidates[0];if(!latest)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 return latest;
 })();
 if(latest.end>date||Date.parse(date)-Date.parse(latest.end)>100*86400000)error('FINANCIAL_SOURCE_STALE');
 const url=marketIndex+latest.slug+'/',html=await marketDocument(fetcher,url),text=clean(html).replace(/\u00a0|\u202f/gu,' ');
 const dates=[...new Set([...text.matchAll(/Дата последнего обновления:\s*(\d{2}\.\d{2}\.\d{4})/giu)].map(m=>iso(m[1]!)))];
 if(dates.length!==1)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const publishedDate=dates[0]!;
 if(publishedDate<latest.end||publishedDate>date)error('FINANCIAL_SOURCE_DATE_CHANGED');
 if(!text.toLocaleLowerCase('ru-RU').includes(monthsRu[latest.month-1]+' '+latest.year+' года')||! /операци(?:ям|ях|й|и|я)\s+в\s+рублях/iu.test(text))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const facts:VerifiedSource['facts']=[{label:'Период наблюдения',value:latest.end.slice(0,7),unit:'text'}];
 const rate=(value:string)=>{const match=/^(\d{1,3}(?:[.,]\d{1,2})?)\s*%$/u.exec(value);if(!match||Number(match[1]!.replace(',','.'))>100)error('FINANCIAL_SOURCE_FORMAT_CHANGED');return match[1]!.replace(',','.');};
 let title:string,notice:string;
 if(request.product==='mortgage_market'){
  // Do not substitute subsidized or blended mortgage rates.
  const matches=[...text.matchAll(/ставка по рыночным рублевым\s+ИЖК\s+(составила|оставалась около|составила около|была около)\s+(\d{1,3}(?:[.,]\d{1,2})?\s*%)/giu)];
  if(matches.length!==1||!/Рыночные ИЖК включают кредиты, ставки по которым не субсидируются/iu.test(text))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  facts.push({label:'Средневзвешенная ставка по рыночным ИЖК',value:rate(matches[0]![2]!)+'% годовых',unit:'percent'});
  title='Банк России: рыночная ипотека в рублях';
  notice=(matches[0]![1]!.includes('около')?'Публикация содержит округлённую оценку («около»), а не точное значение. ':'')+'Статистика выданных рыночных ипотечных кредитов за указанный месяц, без субсидирования из федерального бюджета. Не индивидуальная ставка, не ПСК, не подтверждение права на льготную программу.';
 }else{
  const label=request.product==='deposit'?'Вклады физических лиц':'Кредиты физическим лицам';
  const tables=[...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/giu)].map(t=>[...t[1]!.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/giu)].map(r=>[...r[1]!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/giu)].map(c=>clean(c[1]!).replace(/\u00a0|\u202f/gu,' '))));
  const selected=tables.filter(rows=>rows.some(row=>row[0]===label));
  if(selected.length!==1||!/краткосрочные\s*[–—-]\s*операции на срок до 1 года/iu.test(text)||!/долгосрочные\s*[–—-]\s*операции на срок свыше 1 года/iu.test(text))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  const table=selected[0]!,matching=table.filter(row=>row[0]===label);
  if(matching.length!==1||matching[0]!.length!==9)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  const row=matching[0]!,header=table.slice(0,table.indexOf(row)).map(c=>c.filter(Boolean).map(v=>v.toLocaleLowerCase('ru-RU')));
  const groups=header.filter(c=>c.includes('краткосрочные')||c.includes('долгосрочные'));
  const month=monthsRu[latest.month-1]+' '+latest.year,avg=/^ср\. значение за предыдущие 12 мес\.?$/u;
  const columns=header.filter(c=>c.includes(month));
  // Table 1 groups both terms, and each group contains current month,
  // rolling average, month-on-month and year-on-year change in that order.
  // Never rely solely on row width: a swapped average is still a percent.
  if(groups.length!==1||groups[0]!.join('|')!=='краткосрочные|долгосрочные'||columns.length!==1)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  const cols=columns[0]!;
  if(cols.length!==8||cols[0]!==month||cols[4]!==month||!avg.test(cols[1]!)||!avg.test(cols[5]!)||
     cols[2]!=='м/м'||cols[3]!=='г/г'||cols[6]!=='м/м'||cols[7]!=='г/г')error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  facts.push({label:'Средневзвешенная ставка: до 1 года',value:rate(row[1]!)+'% годовых',unit:'percent'},{label:'Средневзвешенная ставка: свыше 1 года',value:rate(row[5]!)+'% годовых',unit:'percent'});
  title='Банк России: '+(request.product==='deposit'?'рублёвые вклады физических лиц':'рублёвые кредиты физическим лицам');
  notice=request.product==='deposit'?'Исторические средневзвешенные ставки по привлечённым средствам физических лиц, краткосрочная группа включает до востребования. Пополняемость, капитализация, срок и индивидуальные условия неизвестны; не предложение банка и не прогноз доходности.':'Исторические средневзвешенные ставки по всем кредитам физическим лицам соответствующей срочности. Включают разные виды кредита и льготные программы; не средняя ставка исключительно потребительских кредитов, не ПСК и не персональное предложение.';
 }
 return {id:'s1',title,url,retrievedAt,publishedDate,facts,notice};
}

function money(n:bigint){const a=n<0n?-n:n;return (n<0n?'−':'')+(a/100n).toLocaleString('ru-RU')+','+(a%100n).toString().padStart(2,'0')+' ₽';}
export async function readFinancialSources(raw:unknown,currentDate:string,fetcher:typeof fetch=publicFinancialFetch,now=()=>new Date(),freshBankTerms=false,includeTariffReferences=fetcher===publicFinancialFetch):Promise<FinancialSourcesResult>{
 const request=parseFinancialSourceRequest(raw),today=day(currentDate),date='date'in request&&request.date?request.date:today;if(date>today)error('FINANCIAL_SOURCE_FUTURE_DATE');
 const at=now().getTime();
 if(!Number.isFinite(at))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 // Bank observations have independent lifetimes. One incomplete bank must
 // neither freeze its stale conditions nor force all healthy banks to reload.
 if(request.kind==='bank_offers'){
  const retrievedAt=new Date(at).toISOString(),product=request.product;
  const banks=[...request.banks].sort();
  const load=async(bank:typeof banks[number],index:number):Promise<VerifiedSource>=>{
   const page=bankOfferPage(bank,product);
   if(!page)return unavailableBankOffer(bank,product,retrievedAt,index);
   const key=JSON.stringify({kind:'bank_offers',product,bank,date,includeTariffReferences});
   try{
    const fetchOffer=async ()=>{
     let offer:VerifiedSource|undefined,failure:unknown;
     try{
      const html=await bounded(fetcher,page.url,{},'html',bankPageByteLimit(page.url));
      offer=parseBankOfferPage(bank,product,html,retrievedAt,0);
      const reviewed=await resolvePinnedBankPdf(bank,product,date,retrievedAt,html,offer,freshBankTerms,
       url=>bounded(fetcher,url,{},'html',bankPageByteLimit(url)),fetcher);
      if(reviewed)return reviewed;
     }catch(e){failure=e;}
     const reference=includeTariffReferences?bankTariffReference(bank,product):undefined;
     // Keep the entire request within the existing per-bank cache slot.
     // Fetch at most one exact alternate URL. Do not mix facts from two
     // pages or mark the alternate as an executable published tariff.
     if(reference&&!offer?.publishedBankTerms?.length){
      try{
       const html=await bounded(fetcher,reference.url,{},'html',bankPageByteLimit(reference.url));
       const supplemental=parseBankTariffReference(bank,product,html,retrievedAt,0);
       if(supplemental)return supplemental;
      }catch{/* preserve the original source or failure */}
     }
     if(offer)return offer;
     throw failure;
    };
    const result=await publicCache.get(fetcher,freshBankTerms?'fresh:'+key:key,at,freshBankTerms?0:5*60000,async onPartial=>{
     const offer=await fetchOffer();
     if(page.kind==='product'&&offer.facts.filter(fact=>fact.unit==='percent').length<(product==='deposit'?1:2)){
      onPartial();offer.notice+=' Часть числовых условий не подтверждена; при следующем запросе проверка будет выполнена заново.';
     }
     return offer;
    });
    if(Array.isArray(result))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
    return {...structuredClone(result),id:'s'+(index+1)};
   }catch(failure){return unavailableBankOffer(bank,product,retrievedAt,index,failure instanceof TypeError&&failure.message==='BANK_PUBLIC_ACCESS_PAGE');}
  };
  const sources:VerifiedSource[]=[];
  for(let offset=0;offset<banks.length;offset+=publicSourceLimits.activeLoads){
   const batch=banks.slice(offset,offset+publicSourceLimits.activeLoads);
   sources.push(...await Promise.all(batch.map((bank,index)=>load(bank,offset+index))));
  }
  return {version:'cashneuro-financial-sources/1',request,sources};
 }
 // Only public topic/currency/date are keys. User questions, amounts and IDs never leave the process.
 const cacheKey=JSON.stringify(request.kind==='currency'?{kind:request.kind,currency:request.currency,date}:request.kind==='key_rate'?{kind:request.kind,date}:request.kind==='market_reference'?{kind:request.kind,product:request.product,date}:{kind:request.kind,topic:request.topic,date});
 const promise=publicCache.get(fetcher,cacheKey,at,15*60000,async onPartial=>{
   const retrievedAt=new Date(at).toISOString();
   if(request.kind==='market_reference')return marketReference(request,date,fetcher,retrievedAt,onPartial);
   if(request.kind==='official_guidance'){
    if(request.topic===repaymentRule.topic){const body=await bounded(fetcher,repaymentRule.url,{},'html',2_000_000);return readRuleSection(body,retrievedAt,clean)??error('FINANCIAL_SOURCE_RULE_NOT_VERIFIED');}
    const source=guidance[request.topic],html=await bounded(fetcher,source.url,{},'html'),title=clean(/<title[^>]*>([\s\S]*?)<\/title>/iu.exec(html)?.[1]??'');if(!title)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
    return {id:'s1',evidenceClass:'directory' as const,title:source.title,url:source.url,retrievedAt,facts:[{label:'Проверенная официальная страница',value:title.slice(0,240),unit:'text' as const}],notice:'Проверена доступность первичного источника. Сама ссылка не подтверждает применимость конкретной нормы. Для точного налога/страхового покрытия нужны период, статус и условия; числовые правила без проверки документа не подставляются.'};
   }
   if(request.kind==='currency'){
    const url='https://www.cbr.ru/scripts/XML_daily.asp?date_req='+date.split('-').reverse().join('/'),xml=await bounded(fetcher,url);
    const roots=[...xml.matchAll(/<ValCurs\b[^>]*\bDate="([^"]+)"/gu)];
    if(roots.length!==1)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
    const published=iso(roots[0]![1]!);if(published>date)error('FINANCIAL_SOURCE_DATE_CHANGED');
    // A previous working-day quotation is legitimate, but an arbitrarily
    // old record must not be presented as the requested day's rate.
    if(Date.parse(date)-Date.parse(published)>14*86400000)error('FINANCIAL_SOURCE_STALE');
    const blocks=[...xml.matchAll(/<Valute\b[^>]*>([\s\S]*?)<\/Valute>/gu)].map(m=>m[1]!).filter(b=>new RegExp('<CharCode>'+request.currency+'</CharCode>','u').test(b));
    if(!blocks.length)error('FINANCIAL_SOURCE_CURRENCY_UNKNOWN');
    if(blocks.length!==1)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
    const block=blocks[0]!,codes=[...block.matchAll(/<CharCode>([^<]*)<\/CharCode>/gu)],nominals=[...block.matchAll(/<Nominal>([^<]*)<\/Nominal>/gu)],values=[...block.matchAll(/<Value>([^<]*)<\/Value>/gu)];
    const nominal=nominals[0]?.[1],value=values[0]?.[1];
    if(codes.length!==1||nominals.length!==1||values.length!==1||!nominal||!value||!/^\d{1,12}$/u.test(nominal)||!/^\d{1,12}(?:[.,]\d{1,6})?$/u.test(value)||BigInt(nominal)<=0n||Number(value.replace(',','.'))<=0)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
    return {id:'s1',title:'Официальный курс Банка России',url,retrievedAt,publishedDate:published,facts:[{label:nominal+' '+request.currency,value:value.replace('.',',')+' ₽',unit:'text' as const},{label:'Номинал',value:nominal,unit:'text' as const},{label:'Курс в рублях за номинал',value,unit:'text' as const}],notice:'Официальный курс не является курсом покупки/продажи банка. Комиссии и спред обмена не включены.'};
   }
   const start=new Date(date+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-90);
   const url='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx',body='<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><KeyRateXML xmlns="http://web.cbr.ru/"><fromDate>'+start.toISOString()+'</fromDate><ToDate>'+date+'T23:59:59</ToDate></KeyRateXML></soap:Body></soap:Envelope>';
   const xml=decoded(await bounded(fetcher,url,{method:'POST',body,headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:'"http://web.cbr.ru/KeyRateXML"'}}));
   // Published XSD calls rows Item; the live SOAP service emits KR. Both are fixed CBR formats.
   const records=new Map<string,string>();
   for(const m of xml.matchAll(/<(KR|Item)>([\s\S]*?)<\/\1>/gu)){
    const dates=[...m[2]!.matchAll(/<DT>([^<]+)<\/DT>/gu)],rates=[...m[2]!.matchAll(/<Rate>([^<]+)<\/Rate>/gu)],raw=dates[0]?.[1],rate=rates[0]?.[1];
    if(dates.length!==1||rates.length!==1||!raw||!rate||!/^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.0{1,3})?(?:Z|[+-]\d{2}:\d{2})?)?$/u.test(raw)||!/^\d{1,4}(?:[.,]\d{1,4})?$/u.test(rate))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
    const recordDay=day(raw.slice(0,10));
    if(recordDay>date)continue;
    const value=rate.replace(',','.'),previous=records.get(recordDay);
    if(previous!==undefined&&Number(previous)!==Number(value))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
    records.set(recordDay,value);
   }
   const latest=[...records].sort(([a],[b])=>b.localeCompare(a))[0];
   if(!latest)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
   const row={date:latest[0],rate:latest[1]};
   if(row.date<start.toISOString().slice(0,10))error('FINANCIAL_SOURCE_STALE');
   return {id:'s1',title:'Ключевая ставка Банка России',url:'https://www.cbr.ru/hd_base/KeyRate/',retrievedAt,publishedDate:row.date,facts:[{label:'Ключевая ставка',value:row.rate.replace('.',',')+'% годовых',unit:'percent' as const}],notice:'Показана последняя опубликованная запись не позднее запрошенной даты. Это не ставка вашего кредитного договора.'};
 });
 let sources:VerifiedSource[];try{const result=structuredClone(await promise);sources=Array.isArray(result)?result:[result];}catch(failure){if(failure instanceof FinancialSourceError)throw failure;throw new FinancialSourceError('FINANCIAL_SOURCE_UNAVAILABLE');}
 return attachCurrencyAmount(request,sources);
}
export function attachCurrencyAmount(request:FinancialSourceRequest,sources:VerifiedSource[]):FinancialSourcesResult{
 if(request.kind==='currency'&&request.amount!==undefined){const source=sources[0]!;const value=source.facts[2]!.value.replace(',','.'),[whole,fraction='']=value.split('.'),scale=10n**BigInt(fraction.length),rate=BigInt(whole!+fraction),nominal=BigInt(source.facts[1]!.value),[a,b='']=request.amount.replace(',','.').split('.'),amount=BigInt(a!)*100n+BigInt(b.padEnd(2,'0')),den=scale*nominal,minor=(amount*rate+den/2n)/den;source.facts.push({label:request.amount+' '+request.currency+' по официальному курсу',value:money(minor),unit:'money',minor:minor.toString()});}
 return {version:'cashneuro-financial-sources/1',request,sources};
}
export function resetFinancialSourceCacheForTests(){publicCache.clear();}

/** Product scope: only public statistics, legislation and program operators.
 * The legacy commercial bank parser remains available to archived fixtures,
 * never to a user-facing request, even with an old saved source intent. */
export async function readAnalyzerFinancialSources(raw:unknown,currentDate:string,fetcher:typeof fetch=standardPublicFetch,now=()=>new Date()):Promise<FinancialSourcesResult>{
 const request=parseFinancialSourceRequest(raw);
 if(request.kind==='bank_offers')error('FINANCIAL_SOURCE_BANK_PRODUCT_OUT_OF_SCOPE');
 if(request.kind!=='market_reference'||['deposit','mortgage_market','retail_credit','mortgage_family','nis_contribution'].includes(request.product))
  return readFinancialSources(request,currentDate,fetcher,now);
 const date=day(currentDate),at=now();
 if(!Number.isFinite(at.getTime())||at.toISOString().slice(0,10)<date)error('FINANCIAL_SOURCE_FORMAT_CHANGED');
 const military={url:'https://rosvoenipoteka.ru/kontakti_new/tipovie_voprosi_otveti/priobretenie_kvartiri/?fullsite=1',title:'Росвоенипотека: приобретение жилья по НИС',marker:/целев.{0,15}жилищн.{0,15}за[йеё]м/iu};
 const references={
  mortgage_military:military,mortgage_military_family:military,
  mortgage_it:{url:'https://government.ru/news/52278/',title:'Правительство России: программа ИТ-ипотеки',marker:/ипотек/iu},
  mortgage_rural:{url:'https://xn--h1alcedd.xn--d1aqf.xn--p1ai/instructions/selskaya-ipoteka/',title:'ДОМ.РФ: сельская ипотека',marker:/сельск.{0,12}ипотек/iu},
  mortgage_far_east_arctic:{url:'https://xn--2030-43dmm7ajlhyqa8bq7n.xn--p1ai/support-measures/programma-dalnevostocnaia-i-arkticeskaia-ipoteka',title:'Дальневосточная и арктическая ипотека: официальный портал',marker:/дальневосточн.{0,50}ипотек/iu}
 } as const;
 const descriptor=references[request.product as keyof typeof references];
 if(!descriptor)error('FINANCIAL_SOURCE_DENIED');
 try{
  const html=await bounded(fetcher,descriptor.url,{},'html'),visible=clean(html);
  if(!descriptor.marker.test(visible))error('FINANCIAL_SOURCE_FORMAT_CHANGED');
  const source:VerifiedSource={id:'s1',evidenceClass:'directory' as const,title:descriptor.title,url:descriptor.url,retrievedAt:at.toISOString(),facts:[{label:'Проверенная справочная страница',value:descriptor.title,unit:'text'}],notice:'Справочный материал, не персональное предложение. Актуальная числовая ставка и право на льготу не подтверждены этим адаптером. Уточните условия программы и сообщите ставку для расчёта. Для семейной военной ипотеки общая справка НИС не подтверждает специальные семейные условия.'};
  return {version:'cashneuro-financial-sources/1',request,sources:[source]};
 }catch(e){if(e instanceof FinancialSourceError)throw e;error('FINANCIAL_SOURCE_UNAVAILABLE');}
}
