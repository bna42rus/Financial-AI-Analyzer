/** Optional, read-only source preflight. It uses the production extractors
 * on public data. It never authenticates, sends user data or calls a model. */
import { createPublicFinancialFetch, readFinancialSources } from '../apps/api/src/financial-sources.ts';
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
 const transport=codes.includes('FINANCIAL_SOURCE_BANK_CA_UNAVAILABLE')?'LOCAL_BANK_CA_UNAVAILABLE':
  codes.includes('FINANCIAL_SOURCE_BANK_CA_UNTRUSTED')?'LOCAL_BANK_CA_UNTRUSTED':
  error instanceof Error&&['TimeoutError','AbortError'].includes(error.name)?'TIMEOUT':
  codes.some(code=>['ENOTFOUND','EAI_AGAIN'].includes(code))?'DNS_FAILURE':
  codes.some(code=>['ECONNREFUSED','ENETUNREACH','EHOSTUNREACH','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(code))?'CONNECT_FAILURE':
  codes.some(code=>/^(?:ERR_(?:TLS|SSL)_[A-Z_]+|CERT_[A-Z_]+|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN)$/u.test(code))?'TLS_FAILURE':
  codes.some(code=>['ECONNRESET','EPIPE','UND_ERR_SOCKET'].includes(code))?'CONNECTION_CLOSED':'FETCH_FAILURE';
 return {response:'NO_RESPONSE',transport};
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
  const fetcher: typeof fetch = async (url,input) => {
    const host = new URL(url.toString()).hostname;
    try{
      // Observe a redirect as a response. The production extractor still
      // rejects it and the probe never follows Location.
      const response = await probeFetch(url,{...input,redirect:'manual'});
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
      const observation = responses.get(host) ?? {response:'NO_RESPONSE',transport:'NOT_OBSERVED'};
      observations.push({
        source:request.kind, host, ...(bank ? {product:request.product, exactTariffs} : {}),
        ...observation, publicFactVerified,
        resultStage: observation.transport!=='HTTP_OK'?'transport':!publicFactVerified?'extraction':needsExactTariffs&&!exactTariffs?'exact_terms':'verified',
        status:!publicFactVerified ? 'UNVERIFIED' : needsExactTariffs && !exactTariffs ? 'EXACT_TERMS_UNVERIFIED' : 'VERIFIED',
      });
    }
  } catch (error) {
    const code = error instanceof Error && /^FINANCIAL_SOURCE_[A-Z_]+$/u.test(error.message) ? error.message : 'PUBLIC_SOURCE_CHECK_FAILED';
    for(const [host,response] of responses.size?responses:new Map([['www.cbr.ru',{response:'NO_RESPONSE',transport:'NOT_OBSERVED'}]]))
      observations.push({source:request.kind, host, ...response, status:'UNVERIFIED', code,
        resultStage:response.transport==='HTTP_OK'?'extraction':'transport'});
  }
}
const ready = observations.length === bankOfferBanks.length * bankOfferProducts.length + 2 && observations.every(source => source.status === 'VERIFIED');
console.log(JSON.stringify({version:'cashneuro-public-source-preflight/2', checkedAt:now.toISOString(), paidCalls:0, status:ready ? 'VERIFIED' : 'BLOCKED', observations},null,2));
if (!ready) process.exitCode = 2;
