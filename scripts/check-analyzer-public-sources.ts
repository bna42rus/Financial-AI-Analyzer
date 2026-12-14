/** Optional, read-only source preflight. It uses the production extractors
 * on public data. It never authenticates, sends user data or calls a model. */
import { createPublicFinancialFetch, readFinancialSources } from '../apps/api/src/financial-sources.ts';
import { bankOfferBanks, bankOfferProducts } from '../packages/analyzer/src/financial-sources.ts';
import { bankOfferPage, bankOfferCoreProducts } from '../packages/analyzer/src/bank-offer-directory.ts';
import type { FinancialSourceRequest } from '../packages/analyzer/src/financial-sources.ts';

const rawArgs=process.argv.slice(2);
if(rawArgs.length===0){await import('./check-analyzer-market-sources.ts');}else{
if(rawArgs[0]!=='--legacy-bank-matrix')throw new Error('LEGACY_BANK_MATRIX_REQUIRES_EXPLICIT_OPT_IN');
const args=rawArgs.slice(1);
const details=args.includes('--details');
const options=args.filter(arg=>arg!=='--details');
const [option,...extra]=options;
const selected=bankOfferProducts.find(product=>option===`--product=${product}`);
if (extra.length||option&&!selected||details&&!selected||args.length!==options.length+Number(details)) throw new Error('PUBLIC_SOURCE_PREFLIGHT_ARGUMENTS');
const now = new Date();
const date = now.toISOString().slice(0,10);
const requests: FinancialSourceRequest[] = [
  ...(selected?[selected]:bankOfferCoreProducts).map(product => ({kind:'bank_offers' as const, product, banks:[...bankOfferBanks]})),
  ...(selected?[]:[{kind:'key_rate' as const}, {kind:'currency' as const, currency:'USD'}]),
];
type TransportObservation = {response:number|'NO_RESPONSE'; transport:string; networkCode?:string};
type Observation = TransportObservation & {
 source:FinancialSourceRequest['kind']; host:string; status:string;
 product?:typeof bankOfferProducts[number]; exactTariffs?:number;
 publicFactVerified?:boolean; resultStage:string; code?:string;
};
const observations:Observation[] = [];
// Administrative opt-in only: bounded public HTML metadata, never raw bodies,
// cookies, URL parameters, script contents or headers containing credentials.
type PageEvidence={host:string;sampleBytes:number;truncated:boolean;title:string;headings:string[];tables:number;pdfLinks:number;contentType:string};
const pageEvidence:PageEvidence[]=[];
async function samplePage(url:string,response:Response):Promise<void>{
 const copy=response.clone(),reader=copy.body?.getReader();
 if(!reader)return;
 const limit=128*1024,chunks:Uint8Array[]=[];let size=0,truncated=false;
 try{
  while(size<limit){
   const next=await reader.read();
   if(next.done)break;
   const chunk=next.value.subarray(0,limit-size);
   chunks.push(chunk);size+=chunk.byteLength;
   if(size===limit){truncated=true;break;}
  }
 }catch{return;}
 finally{
  // With a tee, cancellation may wait for the extraction branch to finish.
  // Never await it here, before the original response is returned.
  void reader.cancel().catch(()=>{});
 }
 const data=new Uint8Array(size);let offset=0;
 for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length;}
 const hint=new TextDecoder().decode(data.subarray(0,512));
 const contentType=(response.headers.get('content-type')??'').split(';')[0]!.slice(0,80);
 const html=new TextDecoder(/windows-1251/iu.test(hint+' '+(response.headers.get('content-type')??''))?'windows-1251':'utf-8').decode(data)
  .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/giu,' ');
 const clean=(value:string)=>value.replace(/<[^>]*>/gu,' ').replace(/&nbsp;|&#160;/giu,' ')
  .replace(/[^\p{L}\p{N}\p{P}\p{Zs}%₽]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,140);
 const title=clean(/<title\b[^>]*>([\s\S]*?)<\/title>/iu.exec(html)?.[1]??'');
 const headings=[...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/giu)].slice(0,4).map(h=>clean(h[1]!));
 pageEvidence.push({host:new URL(url).hostname,sampleBytes:size,truncated,title,headings,
  tables:[...html.matchAll(/<table\b/giu)].length,
  pdfLinks:[...html.matchAll(/\bhref\s*=\s*["'][^"']{0,500}\.pdf(?:[?#][^"']*)?["']/giu)].length,contentType});
}
const probeFetch=createPublicFinancialFetch((input,init)=>fetch(input,init));
function causeCodes(error:unknown, depth=0):string[]{
 if(depth>4||!error||typeof error!=='object')return [];
 const code='code' in error&&typeof error.code==='string'?[error.code]:[];
 const children=error instanceof AggregateError?error.errors:[];
 return [...code,...children.slice(0,8).flatMap(child=>causeCodes(child,depth+1)),
  ...('cause' in error?causeCodes(error.cause,depth+1):[])];
}
function failure(error:unknown):TransportObservation{
 const codes=causeCodes(error);
 if(error instanceof Error&&['TimeoutError','AbortError'].includes(error.name)){
  return {response:'NO_RESPONSE',transport:'TIMEOUT'};
 }
 const classes=[
  ['LOCAL_BANK_CA_UNAVAILABLE',/^FINANCIAL_SOURCE_BANK_CA_UNAVAILABLE$/u],
  ['LOCAL_BANK_CA_UNTRUSTED',/^FINANCIAL_SOURCE_BANK_CA_UNTRUSTED$/u],
  ['DNS_FAILURE',/^(?:ENOTFOUND|EAI_AGAIN|EAI_FAIL|ESERVFAIL)$/u],
  ['CONNECT_FAILURE',/^(?:ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|ERR_SOCKET_CONNECTION_TIMEOUT)$/u],
  ['TLS_FAILURE',/^(?:ERR_(?:TLS|SSL)_[A-Z0-9_]{1,48}|CERT_[A-Z_]{1,36}|UNABLE_TO_(?:GET_ISSUER_CERT_LOCALLY|VERIFY_LEAF_SIGNATURE)|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN)$/u],
  ['CONNECTION_CLOSED',/^(?:ECONNRESET|ECONNABORTED|EPIPE|UND_ERR_SOCKET)$/u],
  ['HTTP_PROTOCOL_FAILURE',/^(?:HPE_[A-Z_]{1,40}|UND_ERR_HEADERS_OVERFLOW|UND_ERR_RES_CONTENT_LENGTH_MISMATCH)$/u],
 ] as const;
 for(const [transport,pattern] of classes){
  const networkCode=codes.find(code=>pattern.test(code));
  if(networkCode)return {response:'NO_RESPONSE',transport,networkCode};
 }
 return {response:'NO_RESPONSE',transport:'FETCH_FAILURE'};
}
async function observe(response:Response):Promise<TransportObservation>{
 if(response.ok)return {response:response.status,transport:'HTTP_OK'};
 if([301,302,303,307,308].includes(response.status))return {response:response.status,transport:'HTTP_REDIRECT'};
 let transport='HTTP_ERROR';
 if(response.status===503&&response.headers.get('server')?.toLowerCase()==='envoy'){
  const reader=response.body?.getReader();
  if(reader){
   try{
    const first=await reader.read();
    const sample=new TextDecoder().decode(first.value?.subarray(0,4096));
    if(/upstream connect error|no healthy upstream/iu.test(sample))transport='PROXY_UPSTREAM_UNAVAILABLE';
    else transport='PROXY_HTTP_503';
   }catch{transport='PROXY_HTTP_503';}
   finally{await reader.cancel().catch(()=>{});}
  }
 }
 return {response:response.status,transport};
}
for (const request of requests) {
  const responses = new Map<string,TransportObservation>();
  const observationKey=(url:string)=>request.kind==='bank_offers'?url:new URL(url).origin;
  const fetcher: typeof fetch = async (url,input) => {
    const key=observationKey(url.toString());
    try{
      // Observe a redirect as a response. The production extractor still
      // rejects it and the probe never follows Location.
      const response = await probeFetch(url,{...input,redirect:'manual'});
      responses.set(key,await observe(response));
      if(details&&request.kind==='bank_offers'&&response.ok){
        // Diagnostic failures must not alter extraction or source status.
        await samplePage(String(url),response).catch(()=>{});
      }
      return response;
    }catch(error){responses.set(key,failure(error));throw error;}
  };
  try {
    const result = await readFinancialSources(request,date,fetcher,() => now,true);
    for (const [index,source] of result.sources.entries()) {
      const host = new URL(source.url).hostname;
      const bank = request.kind === 'bank_offers';
      const unlisted=bank&&!bankOfferPage([...request.banks].sort()[index]!,request.product);
      const exactTariffs = bank
        ? source.publishedBankTerms?.filter(terms=>terms.product===request.product&&terms.validFrom<=date&&date<=terms.validThrough).length??0
        : 0;
      // The CBR extractors return only after validating their respective date and numeric values.
      const catalog = source.facts.some(fact=>fact.label==='Проверенный заголовок каталога');
      const publicFactVerified = bank ? catalog||source.facts.some(fact => fact.label === 'Проверенный заголовок продукта') : Boolean(source.publishedDate);
      // Mortgage product identity can be verified without a tariff: no
      // mortgage tariff parser exists in the current read/execution contract.
      const needsExactTariffs = bank && exactTariffs===0;
      const observation = responses.get(observationKey(source.url)) ?? {response:'NO_RESPONSE',transport:unlisted?'NOT_LISTED':'NOT_OBSERVED'};
      observations.push({
        source:request.kind, host, ...(bank ? {product:request.product, exactTariffs} : {}),
        ...observation, publicFactVerified,
        resultStage: unlisted?'directory':observation.transport!=='HTTP_OK'?'transport':!publicFactVerified?'extraction':catalog?'catalog':needsExactTariffs?'exact_terms':'verified',
        status:unlisted?'NOT_LISTED':observation.transport!=='HTTP_OK'||!publicFactVerified?'UNVERIFIED':catalog?'CATALOG_ONLY':needsExactTariffs?'EXACT_TERMS_UNVERIFIED':'VERIFIED',
      });
    }
  } catch (error) {
    const code = error instanceof Error && /^FINANCIAL_SOURCE_[A-Z_]+$/u.test(error.message) ? error.message : 'PUBLIC_SOURCE_CHECK_FAILED';
    for(const [url,response] of responses.size?responses:new Map([['https://www.cbr.ru/',{response:'NO_RESPONSE',transport:'NOT_OBSERVED'} as TransportObservation]]))
      observations.push({source:request.kind, host:new URL(url).hostname, ...response, status:'UNVERIFIED', code,
        resultStage:response.transport==='HTTP_OK'?'extraction':'transport'});
  }
}
const ready = observations.length === bankOfferBanks.length * (selected?1:bankOfferCoreProducts.length) + (selected?0:2) && observations.every(source => source.status === 'VERIFIED');
const report={version:'cashneuro-public-source-preflight/2', checkedAt:now.toISOString(), paidCalls:0, status:ready ? 'VERIFIED' : 'BLOCKED', observations};
const full=JSON.stringify(report);
// The installed SSH protocol caps responses at 8192 bytes. Preserve all
// observations, omitting redundant fields only in the full matrix report.
if(details)console.log(JSON.stringify({...report,pageEvidence:pageEvidence.sort((a,b)=>a.host.localeCompare(b.host))}));
else console.log(full.length<7900?full:JSON.stringify({...report,observations:observations.map(
 ({source,host,product,response,transport,status,exactTariffs})=>({source,host,product,response,transport,status,exactTariffs}))}));
if (!ready) process.exitCode = 2;

}
