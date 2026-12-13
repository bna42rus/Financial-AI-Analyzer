/** Administrative, public-only evidence collection. Not an admission token.
 * The same server extractor is used for both live collection and offline replay.
 * No accounts, model clients, credentials, or user financial data are needed. */
import {createHash} from 'node:crypto';
import {lstat,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {bankOfferBanks,bankOfferProducts,bankOfferPage,bankPageByteLimit,bankTariffReferences} from '../packages/analyzer/src/bank-offer-directory.ts';
import {validSourceDay} from '../packages/analyzer/src/financial-sources.ts';
import type {BankOfferRequest,PublishedBankTerms,VerifiedSource} from '../packages/analyzer/src/financial-sources.ts';
import {readFinancialSources,decodePublicDocument} from '../apps/api/src/financial-sources.ts';
import {parseBankTariffReference,bankPdfCandidates} from '../apps/api/src/bank-tariff-documents.ts';

type Bank=BankOfferRequest['banks'][number];
type Product=BankOfferRequest['product'];
type Identity={bank:Bank;product:Product};
const maxManifest=8_000_000;
const digest=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex');
const isSha=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/u.test(s);
const identity=(b:Bank,p:Product)=>b+'--'+p;
const bodyName=(b:Bank,p:Product)=>identity(b,p)+'.bin';
const all=bankOfferProducts.flatMap(product=>bankOfferBanks.map(bank=>({bank,product})));
type State='NOT_LISTED'|'TRANSPORT_FAILURE'|'HTTP_FAILURE'|'BODY_FAILURE'|'EXTRACTION_FAILURE'|'ACCESS_PAGE'|'CATALOG_ONLY'|'PRODUCT_ONLY'|'CURRENT_TERMS_EXTRACTED';
type Row=Identity&{url:string|null;status:State;durationMs:number;response?:number;networkCode?:string;
 bodySha256?:string;bodyBytes?:number;contentType?:string;terms:PublishedBankTerms[]};
type Manifest={version:'cashneuro-bank-acceptance/1';revision:string;checkedAt:string;provenance:'live_public_http'|'synthetic_test';paidCalls:0;rows:Row[]};
function invalid():never{throw new TypeError('BANK_ACCEPTANCE_EVIDENCE_INVALID');}
function assertIdentity(bank:unknown,product:unknown):asserts bank is Bank{
 if(!bankOfferBanks.includes(bank as Bank)||!bankOfferProducts.includes(product as Product))invalid();
}
function networkCodes(error:unknown,depth=0):string[]{
 if(depth>4||!error||typeof error!=='object')return [];
 const code='code'in error&&typeof error.code==='string'&&/^[A-Z][A-Z0-9_]{1,70}$/u.test(error.code)?[error.code]:[];
 return [...code,...(error instanceof AggregateError?error.errors.slice(0,8).flatMap(e=>networkCodes(e,depth+1)):[]),
 ...('cause'in error?networkCodes(error.cause,depth+1):[])];
}
async function boundedBody(response:Response,limit:number){
 const reader=response.body?.getReader();
 if(!reader)throw new TypeError('BANK_ACCEPTANCE_EMPTY_BODY');
 const chunks:Uint8Array[]=[];let total=0,complete=false;
 try{
  for(;;){
   const part=await reader.read();
   if(part.done){complete=true;break;}
   total+=part.value.byteLength;
   if(total>limit)throw Object.assign(new Error('body too large'),{code:'BANK_ACCEPTANCE_BODY_LIMIT'});
   chunks.push(part.value);
  }
  if(!total)throw new TypeError('BANK_ACCEPTANCE_EMPTY_BODY');
  return Buffer.concat(chunks,total);
 }finally{
  if(!complete)void reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
function currentTerms(source:VerifiedSource,date:string){
 return (source.publishedBankTerms??[]).filter(t=>validSourceDay(t.validFrom)&&validSourceDay(t.validThrough)&&t.validFrom<=date&&date<=t.validThrough);
}
async function readPrivate(dir:string,file:string,limit:number){
 const path=join(dir,file),meta=await lstat(path);
 if(!meta.isFile()||meta.isSymbolicLink()||meta.size>limit)invalid();
 const bytes=await readFile(path);if(bytes.byteLength>limit)invalid();
 return bytes;
}
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical((value as Record<string,unknown>)[k])).join(',')+'}';
 return JSON.stringify(value);
}
const termsKey=(terms:unknown[])=>canonical(terms.map(canonical).sort());
export async function collectBankMatrix(dir:string,revision:string,transport:typeof fetch,clock:()=>Date,provenance:Manifest['provenance']){
 if(!/^[a-f0-9]{40}$/u.test(revision))invalid();
 const checkedAt=clock().toISOString(),date=checkedAt.slice(0,10);
 const rows:Row[]=[];
 for(let offset=0;offset<all.length;offset+=4){
  const batch=all.slice(offset,offset+4);
  rows.push(...await Promise.all(batch.map(async ({bank,product}):Promise<Row>=>{
   const page=bankOfferPage(bank,product);
   const started=performance.now();
   const row:Row={bank,product,url:page?.url??null,status:'NOT_LISTED',durationMs:0,terms:[]};
   if(!page)return row;
   row.status='TRANSPORT_FAILURE';
   const fetcher:typeof fetch=async (url,init)=>{
    if(String(url)!==page.url||init?.redirect!=='error'||(init?.method??'GET')!=='GET'||init?.body!=null)invalid();
    let response:Response;
    try{response=await transport(url,init);}
    catch(error){row.networkCode=networkCodes(error)[0]??'FETCH_FAILURE';
     if(row.networkCode==='FINANCIAL_SOURCE_TOO_LARGE')row.status='BODY_FAILURE';
     throw error;}
    row.response=response.status;
    if(response.status!==200){row.status='HTTP_FAILURE';await response.body?.cancel().catch(()=>{});return response;}
    row.status='BODY_FAILURE';
    try{
     if(response.url&&response.url!==page.url)invalid();
     const bytes=await boundedBody(response,bankPageByteLimit(page.url));
     const type=response.headers.get('content-type')??'';
     if(type.length>200||/[\r\n]/u.test(type))invalid();
     const hash=digest(bytes);
     // Raw public pages are private, inert bytes; never render, execute or upload them automatically.
     await writeFile(join(dir,bodyName(bank,product)),bytes,{flag:'wx',mode:0o600});
     Object.assign(row,{bodySha256:hash,bodyBytes:bytes.byteLength,contentType:type,status:'EXTRACTION_FAILURE'});
     // Use the exact saved decoded bytes, without teeing a potentially
     // unbounded response into a second stream before extraction.
     return new Response(new Uint8Array(bytes),{status:200,headers:{'content-type':type}});
    }catch(error){row.networkCode=networkCodes(error)[0]??'BODY_CAPTURE_FAILED';void response.body?.cancel().catch(()=>{});throw error;}
   };
   const result=await readFinancialSources({kind:'bank_offers',banks:[bank],product},date,fetcher,()=>new Date(checkedAt),true)
    .catch(()=>undefined);
   if(result&&row.bodySha256){
    const source=result.sources[0];
    if(source?.url===page.url){
     row.terms=currentTerms(source,date);
     if(source.facts.some(f=>f.label==='Статус проверки'&&f.value==='Банк вернул страницу ошибки доступа вместо продукта (HTTP 200)'))row.status='ACCESS_PAGE';
     else if(source.facts.some(f=>f.label==='Проверенный заголовок каталога'))row.status='CATALOG_ONLY';
     else if(source.facts.some(f=>f.label==='Проверенный заголовок продукта'))row.status=row.terms.length?'CURRENT_TERMS_EXTRACTED':'PRODUCT_ONLY';
    }
   }
   row.durationMs=Math.round(performance.now()-started);
   return row;
  })));
 }
 const manifest:Manifest={version:'cashneuro-bank-acceptance/1',revision,checkedAt,provenance,paidCalls:0,rows};
 const bytes=JSON.stringify(manifest,null,2)+'\n';
 await writeFile(join(dir,'manifest.json'),bytes,{flag:'wx',mode:0o600});
 return {manifest,manifestSha256:digest(bytes)};
}
export function bankMatrixSummary(manifest:Manifest){
 const counts:Record<string,number>={};
 for(const row of manifest.rows)counts[row.status]=(counts[row.status]??0)+1;
 return {version:manifest.version,revision:manifest.revision,checkedAt:manifest.checkedAt,provenance:manifest.provenance,paidCalls:0,
  status:'BLOCKED_PENDING_INDEPENDENT_REVIEW',combinations:manifest.rows.length,registered:manifest.rows.filter(r=>r.url!==null).length,
  captured:manifest.rows.filter(r=>!!r.bodySha256).length,counts,
  rows:manifest.rows.map(r=>({bank:r.bank,product:r.product,status:r.status,...(r.response===undefined?{}:{response:r.response}),...(r.networkCode?{networkCode:r.networkCode}:{})}))};
}
type Review={version:'cashneuro-bank-review/1';manifestSha256:string;reviewer:string;rows:{bank:Bank;product:Product;bodySha256:string;expectedTerms:unknown[];notes:string}[]};
export async function replayBankReview(dir:string,reviewRaw:unknown,currentRevision:string){
 if(!/^[a-f0-9]{40}$/u.test(currentRevision))invalid();
 const bytes=await readPrivate(dir,'manifest.json',maxManifest),manifestHash=digest(bytes);
 const manifest=JSON.parse(bytes.toString('utf8')) as Manifest,review=reviewRaw as Review;
 if(manifest.version!=='cashneuro-bank-acceptance/1'||!['live_public_http','synthetic_test'].includes(manifest.provenance)||
   !/^[a-f0-9]{40}$/u.test(manifest.revision)||manifest.paidCalls!==0||!validSourceDay(manifest.checkedAt.slice(0,10))||
   new Date(manifest.checkedAt).toISOString()!==manifest.checkedAt||!Array.isArray(manifest.rows)||manifest.rows.length!==all.length||
   !review||review.version!=='cashneuro-bank-review/1'||review.manifestSha256!==manifestHash||typeof review.reviewer!=='string'||
   !review.reviewer.trim()||review.reviewer.length>160||!Array.isArray(review.rows)||review.rows.length>all.length)invalid();
 const saved=new Map<string,Row>();
 for(const row of manifest.rows){
  assertIdentity(row.bank,row.product);
  const key=identity(row.bank,row.product),url=bankOfferPage(row.bank,row.product)?.url??null;
  if(saved.has(key)||row.url!==url)invalid();
  saved.set(key,row);
 }
 const seen=new Set<string>(),results:{bank:Bank;product:Product;status:string;expectedCount:number;actualCount:number}[]=[];
 for(const item of review.rows){
  assertIdentity(item.bank,item.product);
  const key=identity(item.bank,item.product),row=saved.get(key);
  if(seen.has(key)||!row?.url||!isSha(row.bodySha256)||item.bodySha256!==row.bodySha256||
    !Array.isArray(item.expectedTerms)||item.expectedTerms.length>30||typeof item.notes!=='string'||!item.notes.trim()||item.notes.length>4000)invalid();
  seen.add(key);
  const body=await readPrivate(dir,bodyName(item.bank,item.product),bankPageByteLimit(row.url));
  if(digest(body)!==item.bodySha256||body.length!==row.bodyBytes||row.response!==200||typeof row.contentType!=='string')invalid();
  const date=manifest.checkedAt.slice(0,10);
  // Only the captured bytes and the registered URL are available during replay.
  const source=(await readFinancialSources({kind:'bank_offers',banks:[item.bank],product:item.product},date,async(url,init)=>{
   if(String(url)!==row.url||init?.redirect!=='error'||init?.body!=null)invalid();
   return new Response(new Uint8Array(body),{status:200,headers:{'content-type':row.contentType!}});
  },()=>new Date(manifest.checkedAt),true)).sources[0]!;
  const actual=currentTerms(source,date);
  const match=termsKey(actual)===termsKey(item.expectedTerms);
  results.push({bank:item.bank,product:item.product,status:match?(actual.length?'MATCH_TERMS':'MATCH_EMPTY'):'MISMATCH',expectedCount:item.expectedTerms.length,actualCount:actual.length});
 }
 return {version:'cashneuro-bank-replay/1',captureRevision:manifest.revision,currentRevision,manifestSha256:manifestHash,
  provenance:manifest.provenance,paidCalls:0,reviewer:review.reviewer,authorship:'NOT_VERIFIED',status:'BLOCKED_PENDING_ADMISSION',
  reviewed:results.length,matchedTerms:results.filter(x=>x.status==='MATCH_TERMS').length,mismatches:results.filter(x=>x.status==='MISMATCH').length,results};
}

/** Diagnostic replay across directory revisions. Never fetches a live URL.
 * Only unchanged registered product addresses are processed. This is not a
 * reviewer-authenticated result and cannot open the paid gate. */
export async function inspectCapturedBankFacts(dir:string,expectedManifestHash:string,currentRevision:string){
 if(!isSha(expectedManifestHash)||!/^[a-f0-9]{40}$/u.test(currentRevision))invalid();
 const bytes=await readPrivate(dir,'manifest.json',maxManifest);
 if(digest(bytes)!==expectedManifestHash)invalid();
 const manifest=JSON.parse(bytes.toString('utf8')) as Manifest;
 if(manifest.version!=='cashneuro-bank-acceptance/1'||!['live_public_http','synthetic_test'].includes(manifest.provenance)||
   !/^[a-f0-9]{40}$/u.test(manifest.revision)||manifest.paidCalls!==0||!validSourceDay(manifest.checkedAt.slice(0,10))||
   new Date(manifest.checkedAt).toISOString()!==manifest.checkedAt||!Array.isArray(manifest.rows)||manifest.rows.length!==all.length)invalid();
 const date=manifest.checkedAt.slice(0,10),seen=new Set<string>();
 const results:{bank:Bank;product:Product;status:string;facts?:VerifiedSource['facts'];exactTerms?:number;pdfCandidates?:ReturnType<typeof bankPdfCandidates>}[]=[];
 for(const row of manifest.rows){
  assertIdentity(row.bank,row.product);
  const key=identity(row.bank,row.product);
  if(seen.has(key))invalid();
  seen.add(key);
  if(!row.bodySha256)continue;
  if(!isSha(row.bodySha256)||row.response!==200||typeof row.contentType!=='string'||row.contentType.length>200||typeof row.url!=='string')invalid();
  if(bankOfferPage(row.bank,row.product)?.url!==row.url){
   results.push({bank:row.bank,product:row.product,status:'URL_CHANGED_SKIPPED'});
   continue;
  }
  const body=await readPrivate(dir,bodyName(row.bank,row.product),bankPageByteLimit(row.url));
  if(digest(body)!==row.bodySha256||body.length!==row.bodyBytes)invalid();
  const request:BankOfferRequest={kind:'bank_offers',banks:[row.bank],product:row.product};
  const source=(await readFinancialSources(request,date,async(url,init)=>{
   if(String(url)!==row.url||init?.redirect!=='error'||init?.body!=null)invalid();
   return new Response(new Uint8Array(body),{status:200,headers:{'content-type':row.contentType!}});
  },()=>new Date(manifest.checkedAt),true)).sources[0]!;
  let pdfCandidates:ReturnType<typeof bankPdfCandidates>=[];
  try{pdfCandidates=bankPdfCandidates(decodePublicDocument(body,row.contentType),row.url);}catch{/* invalid encodings are not document evidence */}
  results.push({bank:row.bank,product:row.product,status:'REPLAYED',facts:source.facts,exactTerms:currentTerms(source,date).length,pdfCandidates});
 }
 return {version:'cashneuro-bank-facts-replay/1',captureRevision:manifest.revision,currentRevision,checkedAt:manifest.checkedAt,provenance:manifest.provenance,
  manifestSha256:expectedManifestHash,paidCalls:0,status:'BLOCKED_PENDING_INDEPENDENT_REVIEW',results};
}

/** Separate public-document capture, not a financial calculation or an
 * admission token. Only the exact registered supplementary URLs are read. */
export async function collectBankTariffDocuments(dir:string,revision:string,transport:typeof fetch,clock:()=>Date,provenance:Manifest['provenance']){
 if(!/^[a-f0-9]{40}$/u.test(revision))invalid();
 const checkedAt=clock().toISOString();
 type DocRow=Identity&{url:string;status:string;response?:number;networkCode?:string;bodySha256?:string;bodyBytes?:number;contentType?:string;facts?:VerifiedSource['facts'];pdfCandidates?:ReturnType<typeof bankPdfCandidates>};
 const rows:DocRow[]=[];
 // Sequential to avoid adding concurrent load to the existing matrix.
 for(const ref of bankTariffReferences){
  const row:DocRow={bank:ref.bank,product:ref.product,url:ref.url,status:'TRANSPORT_FAILURE'};
  rows.push(row);
  try{
   const response=await transport(ref.url,{method:'GET',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(8000),headers:{Accept:'text/html'}});
   row.response=response.status;
   if(response.status!==200||response.url&&response.url!==ref.url){row.status='HTTP_FAILURE';void response.body?.cancel().catch(()=>{});continue;}
   row.status='BODY_FAILURE';
   const type=response.headers.get('content-type')??'';
   if(type.length>200||/[\r\n]/u.test(type)){void response.body?.cancel().catch(()=>{});continue;}
   const bytes=await boundedBody(response,bankPageByteLimit(ref.url));
   await writeFile(join(dir,'tariff--'+bodyName(ref.bank,ref.product)),bytes,{flag:'wx',mode:0o600});
   Object.assign(row,{bodySha256:digest(bytes),bodyBytes:bytes.length,contentType:type,status:'EXTRACTION_FAILURE'});
   const html=decodePublicDocument(bytes,type);
   row.pdfCandidates=bankPdfCandidates(html,ref.url);
   const source=parseBankTariffReference(ref.bank,ref.product,html,checkedAt);
   if(source){row.facts=source.facts;row.status='PARTIAL_PUBLIC_FACTS';}
   else row.status='DOCUMENT_REVIEW_REQUIRED';
  }catch(e){row.networkCode=networkCodes(e)[0]??'DOCUMENT_FETCH_OR_PARSE_FAILED';}
 }
 const manifest={version:'cashneuro-bank-tariff-documents/1',revision,checkedAt,provenance,paidCalls:0,status:'BLOCKED_PENDING_INDEPENDENT_REVIEW',rows};
 const bytes=JSON.stringify(manifest,null,2)+'\n';
 await writeFile(join(dir,'tariff-manifest.json'),bytes,{flag:'wx',mode:0o600});
 return {...manifest,manifestSha256:digest(bytes)};
}

/** Explicit operator-selected document, bound to a previously captured
 * official source and its byte hash. No PDF is downloaded merely because
 * it appeared on a page. No TLS exceptions for this new route. */
export async function captureReviewedBankPdf(
 sourceDir:string,manifestHash:string,bank:Bank,product:Product,approvedUrl:string,
 outputDir:string,transport:typeof fetch,clock:()=>Date,revision:string
){
 if(!isSha(manifestHash)||!/^[a-f0-9]{40}$/u.test(revision))invalid();
 assertIdentity(bank,product);
 if(approvedUrl.length>2000)invalid();
 // Caller selects the precise manifest kind; neither filename is derived
 // from the supplied URL. Both are supported for old product-page captures.
 let filename='tariff-manifest.json',manifestBytes:Buffer;
 try{manifestBytes=await readPrivate(sourceDir,filename,maxManifest);}
 catch(e){if(!e||typeof e!=='object'||!('code'in e)||e.code!=='ENOENT')throw e;
  filename='manifest.json';manifestBytes=await readPrivate(sourceDir,filename,maxManifest);}
 if(digest(manifestBytes)!==manifestHash)invalid();
 const manifest=JSON.parse(manifestBytes.toString('utf8')) as Manifest;
 const tariff=filename==='tariff-manifest.json';
 if(String(manifest.version)!==(tariff?'cashneuro-bank-tariff-documents/1':'cashneuro-bank-acceptance/1')||
    !['live_public_http','synthetic_test'].includes(manifest.provenance)||
    !/^[a-f0-9]{40}$/u.test(manifest.revision)||manifest.paidCalls!==0||
    !validSourceDay(manifest.checkedAt.slice(0,10))||new Date(manifest.checkedAt).toISOString()!==manifest.checkedAt||
    !Array.isArray(manifest.rows)||manifest.rows.length!==(tariff?bankTariffReferences.length:all.length))invalid();
 const matching=manifest.rows.filter(r=>r.bank===bank&&r.product===product);
 if(matching.length!==1)invalid();
 const row=matching[0]!,registered=tariff?bankTariffReferences.find(r=>r.bank===bank&&r.product===product)?.url:bankOfferPage(bank,product)?.url;
 if(!registered||row.url!==registered||row.response!==200||!isSha(row.bodySha256)||typeof row.contentType!=='string')invalid();
 const original=await readPrivate(sourceDir,(tariff?'tariff--':'')+bodyName(bank,product),bankPageByteLimit(registered));
 if(digest(original)!==row.bodySha256||original.length!==row.bodyBytes)invalid();
 const candidates=bankPdfCandidates(decodePublicDocument(original,row.contentType),registered);
 if(!candidates.some(candidate=>candidate.url===approvedUrl))invalid();
 // Standard HTTPS only: no extra CA, credentials, cookies, redirect,
 // arbitrary API parameters, or user financial details.
 const response=await transport(approvedUrl,{method:'GET',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(15000),headers:{Accept:'application/pdf'}});
 if(response.status!==200||response.url&&response.url!==approvedUrl||
    response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/pdf'){
  void response.body?.cancel().catch(()=>{});invalid();
 }
 const bytes=await boundedBody(response,8_000_000);
 if(bytes.subarray(0,5).toString('ascii')!=='%PDF-'||!bytes.subarray(-2048).includes(Buffer.from('%%EOF')))invalid();
 const report={version:'cashneuro-bank-pdf-capture/1',revision,checkedAt:clock().toISOString(),sourceCaptureRevision:manifest.revision,
  sourceCapturedAt:manifest.checkedAt,sourceManifestSha256:manifestHash,sourceUrl:registered,sourceBodySha256:row.bodySha256,
  bank,product,url:approvedUrl,bodySha256:digest(bytes),bodyBytes:bytes.length,filename:'document.pdf',provenance:manifest.provenance,
  paidCalls:0,status:'BLOCKED_PENDING_INDEPENDENT_REVIEW'};
 await writeFile(join(outputDir,'document.pdf'),bytes,{mode:0o600,flag:'wx'});
 await writeFile(join(outputDir,'pdf-capture.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});
 return report;
}
