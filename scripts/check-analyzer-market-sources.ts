/** Free source probe for the current personal-finance scope. */
import {readAnalyzerFinancialSources} from '../apps/api/src/financial-sources.ts';
import type {FinancialSourceRequest} from '../packages/analyzer/src/financial-sources.ts';
const now=new Date(),date=now.toISOString().slice(0,10);
const requests:FinancialSourceRequest[]=[{kind:'key_rate'},{kind:'currency',currency:'USD'},...(['deposit','mortgage_market','retail_credit','mortgage_family','nis_contribution','mortgage_military','mortgage_military_family','mortgage_it','mortgage_rural','mortgage_far_east_arctic'] as const).map(product=>({kind:'market_reference' as const,product}))];
const observations=[];
for(const request of requests){
 const product=request.kind==='market_reference'?request.product:undefined;
 const numericRequired=product===undefined||['deposit','mortgage_market','retail_credit','mortgage_family','nis_contribution'].includes(product);
 try{
  const result=await readAnalyzerFinancialSources(request,date);
  const numeric=result.sources.some(s=>s.facts.some(f=>f.unit==='percent'||f.unit==='money'));
  observations.push({source:request.kind,product,status:numericRequired&&!numeric&&request.kind!=='currency'?'UNVERIFIED':numericRequired?'VERIFIED':'GUIDANCE_ONLY',numericRequired,urls:result.sources.map(s=>s.url),published:result.sources.map(s=>s.publishedDate??null)});
 }catch(e){observations.push({source:request.kind,product,status:'UNAVAILABLE',numericRequired,code:e instanceof Error?e.message:'SOURCE_UNAVAILABLE'});}
}
const ready=observations.filter(o=>o.numericRequired).every(o=>o.status==='VERIFIED');
console.log(JSON.stringify({version:'cashneuro-public-source-preflight/2',scope:'market-statistics-and-programs',checkedAt:now.toISOString(),paidCalls:0,status:ready?'VERIFIED':'BLOCKED',observations}));
if(!ready)process.exitCode=2;
