/** Optional, read-only source preflight. It uses the production extractors
 * on public data. It never authenticates, sends user data or calls a model. */
import { readFinancialSources } from '../apps/api/src/financial-sources.ts';
import { bankOfferBanks, bankOfferProducts } from '../packages/analyzer/src/financial-sources.ts';
import type { FinancialSourceRequest } from '../packages/analyzer/src/financial-sources.ts';

if (process.argv.length !== 2) throw new Error('PUBLIC_SOURCE_PREFLIGHT_ARGUMENTS');
const now = new Date();
const date = now.toISOString().slice(0,10);
const requests: FinancialSourceRequest[] = [
  ...bankOfferProducts.map(product => ({kind:'bank_offers' as const, product, banks:[...bankOfferBanks]})),
  {kind:'key_rate'}, {kind:'currency', currency:'USD'},
];
type TransportObservation = {response:number|'NO_RESPONSE'; transport:string};
const observations = [];
function failure(error:unknown):TransportObservation{
 const cause=error instanceof Error&&error.cause&&typeof error.cause==='object'&&'code' in error.cause?error.cause.code:undefined;
 const transport=error instanceof Error&&['TimeoutError','AbortError'].includes(error.name)?'TIMEOUT':
  cause==='ENOTFOUND'||cause==='EAI_AGAIN'?'DNS_FAILURE':
  cause==='ECONNREFUSED'||cause==='ENETUNREACH'||cause==='UND_ERR_CONNECT_TIMEOUT'?'CONNECT_FAILURE':
  cause==='UNABLE_TO_VERIFY_LEAF_SIGNATURE'||cause==='CERT_HAS_EXPIRED'||cause==='ERR_TLS_CERT_ALTNAME_INVALID'?'TLS_FAILURE':'FETCH_FAILURE';
 return {response:'NO_RESPONSE',transport};
}
async function observe(response:Response):Promise<TransportObservation>{
 if(response.ok)return {response:response.status,transport:'HTTP_OK'};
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
  const fetcher: typeof fetch = async (url,input) => {
    const host = new URL(url.toString()).hostname;
    try{
      const response = await fetch(url,input);
      responses.set(host,await observe(response));
      return response;
    }catch(error){responses.set(host,failure(error));throw error;}
  };
  try {
    const result = await readFinancialSources(request,date,fetcher,() => now,true);
    for (const source of result.sources) {
      const host = new URL(source.url).hostname;
      const bank = request.kind === 'bank_offers';
      const exactTariffs = source.publishedBankTerms?.length ?? 0;
      // The CBR extractors return only after validating their respective date and numeric values.
      const publicFactVerified = bank ? source.facts.some(fact => fact.label === 'Проверенный заголовок продукта') : Boolean(source.publishedDate);
      const needsExactTariffs = bank && request.product !== 'secondary_mortgage';
      observations.push({
        source:request.kind, host, ...(bank ? {product:request.product, exactTariffs} : {}),
        ...(responses.get(host) ?? {response:'NO_RESPONSE',transport:'NOT_OBSERVED'}), publicFactVerified,
        status:!publicFactVerified ? 'UNVERIFIED' : needsExactTariffs && !exactTariffs ? 'EXACT_TERMS_UNVERIFIED' : 'VERIFIED',
      });
    }
  } catch (error) {
    const code = error instanceof Error && /^FINANCIAL_SOURCE_[A-Z_]+$/u.test(error.message) ? error.message : 'PUBLIC_SOURCE_CHECK_FAILED';
    for(const [host,response] of responses.size?responses:new Map([['www.cbr.ru',{response:'NO_RESPONSE',transport:'NOT_OBSERVED'}]]))
      observations.push({source:request.kind, host, ...response, status:'UNVERIFIED', code});
  }
}
const ready = observations.length === bankOfferBanks.length * bankOfferProducts.length + 2 && observations.every(source => source.status === 'VERIFIED');
console.log(JSON.stringify({version:'cashneuro-public-source-preflight/2', checkedAt:now.toISOString(), paidCalls:0, status:ready ? 'VERIFIED' : 'BLOCKED', observations},null,2));
if (!ready) process.exitCode = 2;
