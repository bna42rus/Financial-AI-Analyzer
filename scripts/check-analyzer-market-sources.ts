/** Free source probe for the current personal-finance scope. */
import {collectReference} from '../apps/api/src/reference-collect.ts';
import {directory} from '../apps/api/src/reference-directory-spec.ts';
import type {FinancialSourceRequest} from '../packages/analyzer/src/financial-sources.ts';
const now=new Date();
const requests:FinancialSourceRequest[]=[...(['deposit','mortgage_market','retail_credit'] as const).map(product=>({kind:'market_reference' as const,product})),{kind:'key_rate'},{kind:'currency',currency:'USD'},...(['mortgage_family','nis_contribution','mortgage_military','mortgage_military_family','mortgage_it','mortgage_rural','mortgage_far_east_arctic'] as const).map(product=>({kind:'market_reference' as const,product}))];
// Report only transport metadata from fixed public requests, never body,
// headers carrying credentials, private data or arbitrary exception messages.
const transport:{url:string;status?:number;contentLength?:string;redirect?:boolean;code?:string}[]=[];
function networkCode(failure:unknown,depth=0):string{
 if(depth>4||!failure||typeof failure!=='object')return 'FETCH_FAILED';
 if('code' in failure&&typeof failure.code==='string'&&/^[A-Z][A-Z0-9_]{0,59}$/u.test(failure.code))return failure.code;
 if('cause' in failure){const code=networkCode(failure.cause,depth+1);if(code!=='FETCH_FAILED')return code;}
 if(failure instanceof AggregateError)for(const child of failure.errors.slice(0,8)){const code=networkCode(child,depth+1);if(code!=='FETCH_FAILED')return code;}
 if('name' in failure&&(failure.name==='TimeoutError'||failure.name==='AbortError'))return 'TIMEOUT_OR_ABORT';
 return 'FETCH_FAILED';
}
const diagnosticFetch:typeof fetch=async(input,init)=>{
 const url=String(input);
 try{
  const response=await fetch(input,init),length=response.headers.get('content-length');
  transport.push({url,status:response.status,...(length&&/^\d{1,12}$/u.test(length)?{contentLength:length}:{}),redirect:response.redirected});
  return response;
 }catch(failure){transport.push({url,code:networkCode(failure)});throw failure;}
};
async function inspect(request:FinancialSourceRequest){
 const product=request.kind==='market_reference'?request.product:undefined;
 const numericRequired=product===undefined||['deposit','mortgage_market','retail_credit','mortgage_family','nis_contribution'].includes(product);
 try{
  const id=product??request.kind;
  const spec=directory.find(s=>s.id===id)!;
  const collected=await collectReference(spec,now.toISOString(),diagnosticFetch);
  const sources=request.kind==='currency'?collected.observed?.[request.currency]:collected.observed?.default;
  if(!sources?.length)return {source:request.kind,product,status:'UNAVAILABLE',numericRequired,code:'FINANCIAL_SOURCE_UNAVAILABLE'};
  const result={sources};
  const facts=result.sources.flatMap(s=>s.facts);
  const numeric=facts.filter(f=>f.unit==='percent'||f.unit==='money');
  const nominal=facts.find(f=>f.label==='Номинал');
  const rubles=facts.find(f=>f.label==='Курс в рублях за номинал');
  // The currency extractor validates both decimal inputs and the date,
  // then keeps their original text for presentation and exact arithmetic.
  const quote=request.kind==='currency'&&nominal&&rubles
   ?{currency:request.currency,nominal:nominal.value,rublesPerNominal:rubles.value}
   :undefined;
  const requiredCount=product==='mortgage_family'?21:product==='deposit'||product==='retail_credit'||product==='nis_contribution'?2:1;
  const verified=request.kind==='currency'?Boolean(quote):numeric.length>=requiredCount;
  return {
   source:request.kind,product,
   status:verified?'VERIFIED':numericRequired?'UNVERIFIED':'GUIDANCE_ONLY',
   numericRequired,
   urls:result.sources.map(source=>source.url),
   published:result.sources.map(source=>source.publishedDate??null),
   period:facts.find(fact=>fact.label==='Период наблюдения'||fact.label==='Год')?.value,
   rates:product==='mortgage_family'?undefined:numeric.map(({label,value})=>({label,value})),
   quote,
   numericFacts:quote?2:numeric.length,
  };
 }catch(e){return {source:request.kind,product,status:'UNAVAILABLE',numericRequired,code:e instanceof Error?e.message:'SOURCE_UNAVAILABLE'};}
}
// A bounded batch keeps the read-only probe short without broad parallel fetches.
const observations=[];
for(let i=0;i<requests.length;i+=3)observations.push(...await Promise.all(requests.slice(i,i+3).map(inspect)));
const ready=observations.filter(o=>o.numericRequired).every(o=>o.status==='VERIFIED');
// The restricted SSH wrapper reserializes JSON with ensure_ascii and has an 8 KiB frame.
// Full per-channel status lives in the authenticated admin page. Trim only transport detail.
const unique=[...new Map(transport.map(t=>[JSON.stringify([t.url,t.status,t.code]),{url:t.url,...(t.status?{status:t.status}:{}),...(t.code?{code:t.code}:{})}])).values()];
const report={version:'cashneuro-public-source-preflight/2',scope:'market-statistics-and-programs',checkedAt:now.toISOString(),paidCalls:0,status:ready?'VERIFIED':'BLOCKED',observations,transport:unique,transportOmitted:0};
const asciiSize=()=>JSON.stringify(report).replace(/[^\x00-\x7f]/gu,c=>c.length===1?'xxxxxx':'xxxxxxxxxxxx').length;
while(asciiSize()>7400&&report.transport.length){report.transport.pop();report.transportOmitted++;}
console.log(JSON.stringify(report));
if(!ready)process.exitCode=2;
