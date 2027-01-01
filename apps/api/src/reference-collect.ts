import {repaymentRule,readRuleSection} from './reference-rule.ts';
import {bounded,clean,FinancialSourceError,marketReference,nisContribution,familyReferences,readAnalyzerFinancialSources} from './financial-sources.ts';
import {itFederalWindow,itFiscalBulletin,programs,type Program,type SourceSpec} from './reference-directory-spec.ts';
import {validSourceDay,type VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
export type ReferenceValues=Record<string,VerifiedSource[]>;
export type Attempt={role:'primary'|'reserve'|'independent';url:string;status:'verified'|'guidance'|'failed'|'not_needed';error?:string;activeProgram?:true};
export type Collected={observed:ReferenceValues|null;quality:'values'|'guidance'|null;healthy:boolean;attempts:Attempt[]};
const invalid=():never=>{throw new FinancialSourceError('FINANCIAL_SOURCE_FORMAT_CHANGED');};
const numeric=(s:string)=>/^\d{1,5}(?:[.,]\d{1,8})?$/u.test(s)&&Number(s.replace(',','.'))>0;
const dayMs=86400000;
function sourceDate(s:string,date:string,age:number){const m=/^(\d\d)\.(\d\d)\.(\d{4})$/u.exec(s);const v=m?m[3]+'-'+m[2]+'-'+m[1]:s;if(!validSourceDay(v)||v>date||Date.parse(date)-Date.parse(v)>age*dayMs)invalid();return v;}
function cells(html:string){return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/giu)].map(t=>[...t[1]!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/giu)].map(t=>clean(t[1]!)));}
function tables(html:string){return [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/giu)].map(t=>cells(t[1]!));}
function amountQuote(code:string,nominal:string,value:string,date:string,url:string,at:string):VerifiedSource{
 if(!/^[A-Z]{3}$/u.test(code)||!/^\d{1,7}$/u.test(nominal)||!Number(nominal)||!numeric(value))invalid();
 return {id:'s1',title:'Официальный курс Банка России',url,retrievedAt:at,publishedDate:date,facts:[{label:nominal+' '+code,value:value.replace('.',',')+' ₽',unit:'text'},{label:'Номинал',value:nominal,unit:'text'},{label:'Курс в рублях за номинал',value,unit:'text'}],notice:'Официальный курс за указанный номинал и дату, не обменный курс банка.'};
}
async function currencies(spec:SourceSpec,secondary:boolean,date:string,fetcher:typeof fetch,at:string){
 const dd=date.split('-').reverse(),url=secondary?spec.reserve+'?UniDbQuery.Posted=True&UniDbQuery.To='+dd.join('.'):spec.primary+'?date_req='+dd.join('/');
 const html=await bounded(fetcher,url,{},secondary?'html':'xml',2_000_000);
 const values:ReferenceValues={};let published:string;
 const put=(code:string,nom:string,v:string)=>{if(Object.hasOwn(values,code))invalid();values[code]=[amountQuote(code,nom,v,published,url,at)];};
 if(!secondary){
  const roots=[...html.matchAll(/<ValCurs\b[^>]*\bDate="([^"]+)"/gu)];if(roots.length!==1||!html.includes('</ValCurs>'))invalid();
  published=sourceDate(roots[0]![1]!,date,14);
  for(const row of html.matchAll(/<Valute\b[^>]*>([\s\S]*?)<\/Valute>/gu)){
   const get=(k:string)=>{const a=[...row[1]!.matchAll(new RegExp('<'+k+'>([^<]+)</'+k+'>','gu'))];if(a.length!==1)invalid();return a[0]![1]!;};
   put(get('CharCode'),get('Nominal'),get('Value'));
  }
 }else{
  const header=['Цифр. код','Букв. код','Единиц','Валюта','Курс'];
  const listing=tables(html).filter(rs=>rs[0]?.join('|')===header.join('|'));if(listing.length!==1)invalid();
  const dates=[...clean(html).matchAll(/(?:с|на)\s+(\d\d\.\d\d\.\d{4})\s*(?:без обязательств|следующие курсы иностранных валют)/giu)];
  if(dates.length!==1)invalid();published=sourceDate(dates[0]![1]!,date,14);
  for(const r of listing[0]!.slice(1)){if(r.length!==5||!/^\d{3}$/u.test(r[0]!))invalid();put(r[1]!,r[2]!,r[4]!);}
 }
 if(!values.USD||!values.EUR||Object.keys(values).length>200)invalid();return values;
}
async function keyFallback(url:string,date:string,at:string,fetcher:typeof fetch):Promise<VerifiedSource>{
 const doc=await bounded(fetcher,url,{},'html',2_000_000);if(!/Ключевая ставка Банка России/iu.test(clean(doc)))invalid();
 const all=tables(doc).filter(rs=>rs[0]?.join('|').match(/^Дата\|Ставка$/iu));if(all.length!==1)invalid();
 const rows=all[0]!.slice(1).map(r=>{if(r.length!==2||!numeric(r[1]!)||Number(r[1]!.replace(',','.'))>100)invalid();return {date:sourceDate(r[0]!,date,36600),v:r[1]!};}).sort((a,b)=>b.date.localeCompare(a.date));
 const first=rows[0];if(!first||first.date<new Date(Date.parse(date)-90*dayMs).toISOString().slice(0,10)||rows[1]?.date===first.date)return invalid();
 return {id:'s1',title:'Ключевая ставка Банка России',url,retrievedAt:at,publishedDate:first.date,facts:[{label:'Ключевая ставка',value:first.v+'% годовых',unit:'percent'}],notice:'Последняя опубликованная запись на дату наблюдения, не ставка договора.'};
}
async function program(id:Program,url:string,at:string,fetcher:typeof fetch){
 const spec=programs[id],body=await bounded(fetcher,url,{},'html',2_000_000),text=clean(body).replace(/\u00a0|\u202f/gu,' ');
 const heads=[...body.matchAll(/<(h1|title)\b[^>]*>([\s\S]*?)<\/\1>/giu)].map(m=>clean(m[2]!));
 const dedicated=heads.some(h=>spec.marker.test(h))||((id==='mortgage_military'||id==='mortgage_military_family')&&url===spec.primary&&heads.some(h=>/приобретени.{0,30}(?:квартир|жил|жиль)/iu.test(h)));
 if(!dedicated||!spec.marker.test(text)||text.length<100)invalid();
 const facts:VerifiedSource['facts']=[{label:'Официальная справка',value:spec.title,unit:'text'}];
 const dateLabel=(label:RegExp)=>{const values=[...new Set([...text.matchAll(label)].map(m=>{const [d,mo,y]=m[1]!.split('.');const v=y+'-'+mo+'-'+d;if(!validSourceDay(v))invalid();return v;}))];if(values.length>1)invalid();return values[0];};
 const start=dateLabel(/(?:Программа действует с|Дата начала действия программы)\s*[:–—]?\s*(\d{2}\.\d{2}\.\d{4})/giu);
 const end=dateLabel(/(?:Программа действует до|Дата окончания действия программы)\s*[:–—]?\s*(\d{2}\.\d{2}\.\d{4})/giu);
 if(start&&end&&start>end)invalid();
 if(start)facts.push({label:'Начало действия программы',value:start,unit:'text'});
 if(end)facts.push({label:'Окончание действия программы',value:end,unit:'text'});
 if((start&&at.slice(0,10)<start)||(end&&at.slice(0,10)>end))throw new FinancialSourceError('FINANCIAL_SOURCE_PROGRAM_INACTIVE');
 if(/статус программы\s*[:–—-]\s*(?:закрыта|завершена|приостановлена|не действует)/iu.test(text))throw new FinancialSourceError('FINANCIAL_SOURCE_PROGRAM_INACTIVE');
 // Resuming a previously withdrawn program needs positive, scoped evidence, not merely a page/rate.
 if(/статус программы\s*[:–—-]\s*(?:действует|активна|возобновлена)(?=[.;!]|$|\s+(?:Процентная ставка|Срок|Программа действует))/iu.test(text))
  facts.push({label:'Подтверждённый статус программы',value:'действует',unit:'text'});
 let notice='Справка не подтверждает право на программу, наличие финансирования или индивидуальную ставку. Укажите условия банка для расчёта.';
 if(id==='mortgage_military_family')notice+=' Общий материал НИС не подтверждает условия семейной военной ипотеки.';
 // An old news release is never a current numeric rule. Use only a present-tense scoped
 // rate/range in a program document, with a single unambiguous bound, never bank ads.
 if(['mortgage_it','mortgage_rural'].includes(id)&&!url.includes('/news/')&&
   !/(?:программа|при[её]м заявок|выдача кредитов)\s+(?:закрыт|прекращ[её]н|приостановлен|заверш[её]н)/iu.test(text)){
  const ratePattern=/(?:Процентная ставка\s*[:–—]?\s*(?:по программе\s*)?|по ставке\s+)(?:от\s+(\d{1,2}(?:[,.]\d{1,2})?)\s*%?\s*)?(?:до|не более)\s*(\d{1,2}(?:[,.]\d{1,2})?)\s*%\s*годовых/giu;
  const sections=[...body.matchAll(/<(h[2-6])\b[^>]*>\s*Процентная ставка(?: по программе)?\s*<\/\1>([\s\S]{1,250}?)(?=<h[2-6]\b|<\/section>|<\/article>)/giu)];
  const intros=[...body.matchAll(/<p\b[^>]*>([\s\S]{1,1100}?)<\/p>/giu)].map(m=>clean(m[1]!)).filter(t=>spec.marker.test(t.slice(0,55))&&/программ/iu.test(t)&&!/(?:например|в отличие|другой программ|было|ранее|банк предлаг)/iu.test(t));
  const evidence=[...sections.map(m=>'Процентная ставка '+clean(m[2]!)),...intros].join('; ');
  const matches=[...evidence.matchAll(ratePattern)];
  const rates=[...new Set(matches.map(m=>(m[1]?m[1].replace('.',',')+'–':'до ')+m[2]!.replace('.',',')+'% годовых'))];
  if(rates.length===1&&matches.every(m=>Number(m[2]!.replace(',','.'))>0&&(!m[1]||Number(m[1].replace(',','.'))<=Number(m[2]!.replace(',','.'))))){
   facts.push({label:'Опубликованная граница ставки программы (не ставка договора)',value:rates[0]!,unit:'percent'});
   if(!start&&!end)notice+=' Даты действия не подтверждены: дата проверки страницы не является датой действия условий.';
   notice+=' Это диапазон или верхняя граница из справочника; не используется как точная ставка заёмщика.';
  }
 }
 return {id:'s1',...(facts.length===1?{evidenceClass:'directory' as const}:{}),title:spec.title+' · '+new URL(url).hostname,url,retrievedAt:at,facts,notice} satisfies VerifiedSource;
}
// A dated official educational bulletin, not a standing rate: match the current-rules
// section, the previous→current rate distinction, and the explicit federal contract deadline.
async function fiscalIt(at:string,fetcher:typeof fetch):Promise<VerifiedSource>{
 const url=itFiscalBulletin,body=await bounded(fetcher,url,{},'html',2_000_000);
 const visible=body.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<!--[\s\S]*?-->/giu,' ');
 const heads=[...visible.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/giu)];
 if(heads.length!==1||!programs.mortgage_it.marker.test(clean(heads[0]![1]!))||!clean(heads[0]![1]!).includes('Федеральная'))invalid();
 const masthead=visible.slice(heads[0]!.index!+heads[0]![0].length,heads[0]!.index!+heads[0]![0].length+1800);
 const datesInHeader=[...masthead.matchAll(/<p\b[^>]*>\s*(\d{1,2}) декабря (\d{4})\s*<\/p>/giu)];
 if(datesInHeader.length!==1)invalid();
 const published=datesInHeader[0]![2]+'-12-'+datesInHeader[0]![1]!.padStart(2,'0');
 if(published!==itFederalWindow.published||published>at.slice(0,10))invalid();
 const sections=[...visible.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2\b|<\/article>|$)/giu)];
 const now=sections.filter(m=>/^Как работает льготная программа сейчас$/iu.test(clean(m[1]!)));
 const future=sections.filter(m=>/^Что жд[её]т айтишников с /iu.test(clean(m[1]!)));
 if(now.length!==1||future.length!==1)invalid();
 const terms=[...now[0]![2]!.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/giu)].map(m=>clean(m[1]!)).filter(t=>/процентная ставка/iu.test(t));
 const dates=[...clean(future[0]![2]!).matchAll(/договор по действующим федеральным условиям можно до (\d{1,2}) декабря (\d{4}) года включительно/giu)];
 if(terms.length!==1||dates.length!==1)invalid();
 const rate=/^максимальная процентная ставка по кредиту (?:выросла|снизилась) с \d+(?:[,.]\d+)? до (\d+(?:[,.]\d+)?)\s*% годовых[.;]?$/iu.exec(terms[0]!);
 const end=dates[0]![2]+'-12-'+dates[0]![1]!.padStart(2,'0');
 if(!rate||!numeric(rate[1]!)||Number(rate[1]!.replace(',','.'))>100||end!==itFederalWindow.through) return invalid();
 if(at.slice(0,10)>end)throw new FinancialSourceError('FINANCIAL_SOURCE_PROGRAM_INACTIVE');
 return {id:'s1',url,title:'НИФИ Минфина России · федеральная ИТ-ипотека',retrievedAt:at,publishedDate:published,
  facts:[{label:'Опубликованная граница ставки программы (не ставка договора)',value:'до '+rate[1]!.replace('.',',')+'% годовых',unit:'percent'},
   {label:'Окончание действия программы',value:end,unit:'text'}],
  notice:'Для новых договоров по федеральной программе до указанного срока. Не индивидуальная ставка, не подтверждение права или условий региональной программы.'};
}
async function candidate(spec:SourceSpec,reserve:boolean,day:string,at:string,fetcher:typeof fetch):Promise<ReferenceValues>{
 const url=reserve?spec.reserve!:spec.primary;
 if(spec.request.kind==='official_guidance'){
  const html=await bounded(fetcher,url,{},'html',2_000_000),text=clean(html),heading=clean(/<h1\b[^>]*>([\s\S]*?)<\/h1>/iu.exec(html)?.[1]??'');
  if(spec.request.topic===repaymentRule.topic){const s=readRuleSection(html,at,clean);if(!s||url!==s.url)throw new FinancialSourceError('FINANCIAL_SOURCE_RULE_NOT_VERIFIED');return {default:[s]};}
  const anchors={tax_deposits:/вклад|процентн.{0,18}доход/iu,tax_deductions:/налогов.{0,12}вычет/iu,deposit_insurance:/страхован.{0,18}вклад/iu,credit_insurance:/страхо[вх]/iu,investment_risks:/инвестор|ценны.{0,8}бумаг/iu};
  if(!heading||!anchors[spec.request.topic].test(text))invalid();
  return {default:[{id:'s1',evidenceClass:'directory',url,title:spec.title,retrievedAt:at,facts:[{label:'Проверенный официальный раздел',value:heading.slice(0,200),unit:'text'}],notice:'Справочный материал. Числовые нормы и их применимость к вашему случаю не проверены.'}]};
 }
 if(spec.id==='currency')return currencies(spec,reserve,day,fetcher,at);
 if(Object.hasOwn(programs,spec.id))return {default:[await program(spec.id as Program,url,at,fetcher)]};
 if(reserve&&spec.id==='mortgage_family')return {default:await familyReferences(day,fetcher,at,()=>{},url)};
 if(reserve&&spec.id==='key_rate')return {default:[await keyFallback(url,day,at,fetcher)]};
 if(reserve&&spec.id==='nis_contribution')return {default:[await nisContribution(day,fetcher,at,url)]};
 if(reserve&&spec.request.kind==='market_reference'&&['deposit','retail_credit','mortgage_market'].includes(spec.id)){
  const d=new Date(day+'T00:00:00Z');d.setUTCDate(0); // Last completed calendar month.
  for(let i=0;i<3;i++){const end=d.toISOString().slice(0,10),slug=end.slice(5,7)+end.slice(2,4);
   try{const source=await marketReference(spec.request,day,fetcher,at,()=>{},{end,slug,year:d.getUTCFullYear(),month:d.getUTCMonth()+1});
    if(Array.isArray(source))return invalid();source.notice+=' Индекс недоступен: проверена датированная публикация напрямую; более свежие данные могут отсутствовать.';return {default:[source]};
   }catch{d.setUTCDate(0);}
  }return invalid();
 }
 if(reserve)return invalid();
 return {default:(await readAnalyzerFinancialSources(spec.request,day,fetcher,()=>new Date(at))).sources};
}
export async function collectReference(spec:SourceSpec,at:string,fetcher:typeof fetch=fetch,day=at.slice(0,10),requiredActiveUrls:readonly string[]|null=null):Promise<Collected>{
 const caps=new Set<string>();
 const attempts:Attempt[]=[];let observed:ReferenceValues|null=null,quality:Collected['quality']=null;
 for(const role of ['primary','reserve','independent'] as const){
  const url=role==='primary'?spec.primary:role==='reserve'?spec.reserve:spec.independent;if(!url||day!==at.slice(0,10)&&role==='reserve'&&spec.id==='key_rate')continue;
  if(observed&&quality===spec.wanted&&!Object.hasOwn(programs,spec.id)){attempts.push({role,url,status:'not_needed'});continue;}
  let network:string|undefined;
  const observedFetch:typeof fetch=async (u,init)=>{try{const res=await fetcher(u,init);if(!res.ok)network='HTTP_'+res.status;return res;}catch(e){network=e instanceof Error&&['TimeoutError','AbortError'].includes(e.name)?'TIMEOUT_OR_ABORT':'NETWORK_ERROR';throw e;}};
  try{
   const result=role==='independent'&&url===itFiscalBulletin?{default:[await fiscalIt(at,observedFetch)]}:await candidate(spec,role==='reserve',day,at,observedFetch);
   if(spec.id==='mortgage_family'){
    const published=result.default?.[0]?.publishedDate;if(!published||Date.parse(day)-Date.parse(published)>100*dayMs)throw new FinancialSourceError('FINANCIAL_SOURCE_STALE');
   }
   const numeric=spec.id==='currency'||Object.values(result).flat().some(s=>s.facts.some(f=>f.unit==='percent'||f.unit==='money'));
   const q=numeric?'values':'guidance';
   if(spec.id==='mortgage_it'&&numeric)for(const d of result.default??[])for(const fact of d.facts)if(fact.unit==='percent')caps.add(fact.value);
   if(spec.numericThrough&&day>spec.numericThrough&&numeric)throw new FinancialSourceError('FINANCIAL_SOURCE_RULE_PERIOD_ENDED');
   const active=result.default?.some(s=>s.facts.some(f=>f.label==='Подтверждённый статус программы'&&f.value==='действует'))===true;
   // During a hold, do not mix another publisher's old numeric terms into a resumption.
   const eligible=requiredActiveUrls===null||(active&&q===spec.wanted&&(!requiredActiveUrls.length||requiredActiveUrls.includes(url)));
   if(eligible&&(!observed||quality==='guidance'&&q==='values'||role==='independent'&&q==='values')){observed=result;quality=q;}
   attempts.push({role,url,status:numeric?'verified':'guidance',...(active?{activeProgram:true as const}:{}),...(q!==spec.wanted?{error:'NUMERIC_TERMS_NOT_VERIFIED'}:{})});
  }catch(e){const code=e instanceof FinancialSourceError?e.code:'SOURCE_UNAVAILABLE';attempts.push({role,url,status:'failed',error:code==='FINANCIAL_SOURCE_PROGRAM_INACTIVE'?code:network??code});
   // A dated withdrawal is not a network outage. Do not revive a superseded
   // cap from an alternate page or an earlier snapshot.
   // Finish both program checks so every contradicting publisher is remembered.
  }
 }
 if(spec.id==='mortgage_it'&&caps.size>1){
  for(const a of attempts)if(a.status==='verified'){a.status='failed';a.error='FINANCIAL_SOURCE_RULE_CONFLICT';}
  return {observed:null,quality:null,healthy:false,attempts};
 }
 if(attempts.some(a=>a.error==='FINANCIAL_SOURCE_PROGRAM_INACTIVE')||
   requiredActiveUrls?.some(url=>!attempts.some(a=>a.url===url&&a.activeProgram&&!a.error)))
  return {observed:null,quality:null,healthy:false,attempts};
 return {observed,quality,healthy:quality===spec.wanted,attempts};
}
