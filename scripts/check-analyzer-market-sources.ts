/** Free source probe for the current personal-finance scope. */
import {readAnalyzerFinancialSources} from '../apps/api/src/financial-sources.ts';
import type {FinancialSourceRequest} from '../packages/analyzer/src/financial-sources.ts';
const now=new Date(),date=now.toISOString().slice(0,10);
const requests:FinancialSourceRequest[]=[{kind:'key_rate'},{kind:'currency',currency:'USD'},...(['deposit','mortgage_market','retail_credit','mortgage_family','nis_contribution','mortgage_military','mortgage_military_family','mortgage_it','mortgage_rural','mortgage_far_east_arctic'] as const).map(product=>({kind:'market_reference' as const,product}))];
async function inspect(request:FinancialSourceRequest){
 const product=request.kind==='market_reference'?request.product:undefined;
 const numericRequired=product===undefined||['deposit','mortgage_market','retail_credit','mortgage_family','nis_contribution'].includes(product);
 try{
  const result=await readAnalyzerFinancialSources(request,date);
  const facts=result.sources.flatMap(s=>s.facts);
  const numeric=facts.filter(f=>f.unit==='percent'||f.unit==='money');
  const requiredCount=product==='mortgage_family'?21:product==='deposit'||product==='retail_credit'||product==='nis_contribution'?2:1;
  const verified=request.kind==='currency'||numeric.length>=requiredCount;
  return {source:request.kind,product,status:numericRequired&&!verified?'UNVERIFIED':numericRequired?'VERIFIED':'GUIDANCE_ONLY',numericRequired,urls:result.sources.map(s=>s.url),published:result.sources.map(s=>s.publishedDate??null),period:facts.find(f=>f.label==='Период наблюдения'||f.label==='Год')?.value,rates:product==='mortgage_family'?undefined:numeric.map(f=>({label:f.label,value:f.value})),numericFacts:numeric.length};
 }catch(e){return {source:request.kind,product,status:'UNAVAILABLE',numericRequired,code:e instanceof Error?e.message:'SOURCE_UNAVAILABLE'};}
}
// A bounded batch keeps the read-only probe short without broad parallel fetches.
const observations=[];
for(let i=0;i<requests.length;i+=3)observations.push(...await Promise.all(requests.slice(i,i+3).map(inspect)));
const ready=observations.filter(o=>o.numericRequired).every(o=>o.status==='VERIFIED');
console.log(JSON.stringify({version:'cashneuro-public-source-preflight/2',scope:'market-statistics-and-programs',checkedAt:now.toISOString(),paidCalls:0,status:ready?'VERIFIED':'BLOCKED',observations}));
if(!ready)process.exitCode=2;
