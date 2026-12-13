/** Offline diagnostic only. Never imported by API request execution.
 * A normalized review is an operator claim, not trusted source evidence. */
import {bankOfferBanks,bankOfferProducts,bankOfferPage,bankTariffReference} from '../packages/analyzer/src/bank-offer-directory.ts';
import {validSourceDay} from '../packages/analyzer/src/financial-sources.ts';
import type {BankOfferRequest,PublishedBankTerms} from '../packages/analyzer/src/financial-sources.ts';
import {parsePublishedBankRows} from '../packages/analyzer/src/bank-tariff-contract.ts';
import {approvedPdfTerms} from '../packages/analyzer/src/bank-pdf-approval.ts';
import type {ApprovedBankPdf} from '../packages/analyzer/src/bank-pdf-approval.ts';
type Bank=BankOfferRequest['banks'][number];
type Product=BankOfferRequest['product'];
type Entry={bank:Bank;product:Product;bodySha256:string;reviewSha256:string;documentUrl:string;terms:PublishedBankTerms[]};
const hex=(x:unknown,length:number):x is string=>typeof x==='string'&&x.length===length&&/^[a-f0-9]+$/u.test(x);
function invalid():never{throw new TypeError('BANK_PDF_CANDIDATE_INVALID');}
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const stringArray=(x:unknown):x is string[]=>Array.isArray(x)&&x.every(s=>typeof s==='string'&&s.length>0&&s.length<=1000);
const requiredFields=['product_identity','effective_dates','nominal_rate','total_cost_rate','amount_limits','term_limits','eligibility','fees_and_services','interest_and_payment_rules','rate_changes','footnotes_and_exceptions'];
const mandatory=new Set(['product_identity','effective_dates','nominal_rate','amount_limits','term_limits','interest_and_payment_rules']);
const normalize=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
function timestamp(x:unknown):x is string{
 return typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(x)&&
  Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x.replace(/Z$/u,x.includes('.')?'Z':'.000Z');
}
function entry(raw:unknown,date:string):Entry{
 if(!record(raw)||raw.version!=='cashneuro-bank-pdf-review-result/1'||raw.status!=='BLOCKED_PENDING_INDEPENDENT_REVIEW'||
    raw.paidCalls!==0||raw.extractionReplayed!==true||raw.authorship!=='NOT_VERIFIED'||
    raw.semanticCorrectness!=='NOT_VERIFIED'||raw.sourceOriginVerified!==false||
    typeof raw.provenance!=='string'||!['live_public_http','synthetic_test'].includes(raw.provenance)||
    !hex(raw.bodySha256,64)||!hex(raw.reviewSha256,64)||!hex(raw.captureManifestSha256,64)||
    !hex(raw.evidenceManifestSha256,64)||!hex(raw.captureRevision,40)||
    !timestamp(raw.capturedAt)||raw.capturedAt.slice(0,10)>date||
    !bankOfferBanks.includes(raw.bank as Bank)||!bankOfferProducts.includes(raw.product as Product)||
    !Array.isArray(raw.unresolvedFields)||raw.unresolvedFields.length!==0||
    !Array.isArray(raw.blankPages)||raw.blankPages.length!==0||
    typeof raw.pageCount!=='number'||!Number.isInteger(raw.pageCount)||raw.pageCount<1||raw.pageCount>80||raw.claimedReviewedPages!==raw.pageCount||
    !Array.isArray(raw.fields)||raw.fields.length!==requiredFields.length||
    typeof raw.documentUrl!=='string'||raw.documentUrl.length>2000||typeof raw.sourceUrl!=='string')invalid();
 const bank=raw.bank as Bank,product=raw.product as Product;
 const registered=[bankOfferPage(bank,product)?.url,bankTariffReference(bank,product)?.url].filter(Boolean);
 if(!registered.includes(raw.sourceUrl))invalid();
 let url:URL;
 try{url=new URL(raw.documentUrl);}catch{invalid();}
 if(url.protocol!=='https:'||url.port||url.username||url.password||url.search||url.hash||
    url.origin!==new URL(raw.sourceUrl).origin||!/\.pdf$/iu.test(url.pathname)||url.href!==raw.documentUrl)invalid();
 const fields=new Set<string>();
 for(const field of raw.fields){
  if(!record(field)||typeof field.field!=='string'||!requiredFields.includes(field.field)||fields.has(field.field)||
     typeof field.state!=='string'||!['documented','not_applicable'].includes(field.state)||
     mandatory.has(field.field)&&field.state!=='documented'||
     typeof field.citations!=='number'||!Number.isInteger(field.citations)||field.citations<1||field.citations>20)invalid();
  fields.add(field.field);
 }
 const table=raw.candidateTable;
 if(!record(table))invalid();
 const {headings,rows}=table;
 if(!stringArray(headings)||headings.length<1||headings.length>20||
    !Array.isArray(rows)||rows.length<1||rows.length>29||
    !rows.every(row=>stringArray(row)&&row.length===headings.length))invalid();
 const terms=parsePublishedBankRows(product,headings.map(normalize),(rows as string[][]).map(row=>row.map(normalize)));
 return {bank,product,bodySha256:raw.bodySha256,reviewSha256:raw.reviewSha256,documentUrl:raw.documentUrl,terms};
}
const overlaps=(a:PublishedBankTerms,b:PublishedBankTerms)=>a.months===b.months&&
 a.validFrom<=b.validThrough&&b.validFrom<=a.validThrough&&
 BigInt(a.fromMinor)<=BigInt(b.throughMinor)&&BigInt(b.fromMinor)<=BigInt(a.throughMinor);
function economicKey(t:PublishedBankTerms){
 const {fromMinor,throughMinor,validFrom,validThrough,termsQuote,...economics}=t;
 return JSON.stringify(Object.entries(economics).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,
  k.endsWith('Percent')&&typeof v==='string'?Number(v):v]));
}
export function reconcileReviewedBankTerms(raw:unknown,date:string){
 if(!validSourceDay(date)||!Array.isArray(raw)||raw.length<1||raw.length>40)invalid();
 const entries=raw.map(x=>entry(x,date));
 const keys=new Set<string>();
 for(const e of entries){const key=[e.bank,e.product,e.bodySha256].join(':');if(keys.has(key))invalid();keys.add(key);}
 const indexed=entries.flatMap((e,document)=>e.terms.map((terms,row)=>({e,document,row,terms})));
 const conflicts:{left:{document:number;row:number};right:{document:number;row:number}}[]=[];
 let conflictCount=0,ambiguousOverlapCount=0;
 for(let i=0;i<indexed.length;i++)for(let j=i+1;j<indexed.length;j++){
  const a=indexed[i]!,b=indexed[j]!;
  if(a.e.bank===b.e.bank&&a.e.product===b.e.product&&overlaps(a.terms,b.terms)){
   if(economicKey(a.terms)!==economicKey(b.terms)){
    conflictCount++;
    if(conflicts.length<200)conflicts.push({left:{document:a.document,row:a.row},right:{document:b.document,row:b.row}});
   }else ambiguousOverlapCount++;
  }
 }
 return {version:'cashneuro-bank-candidate-reconciliation/1',date,status:'BLOCKED_PENDING_INDEPENDENT_REVIEW',
  paidCalls:0,sourceOriginVerified:false,semanticCorrectness:'NOT_VERIFIED',
  conflictCount,ambiguousOverlapCount,conflicts,documents:entries.map(e=>({bank:e.bank,product:e.product,bodySha256:e.bodySha256,
   reviewSha256:e.reviewSha256,documentUrl:e.documentUrl,contractRows:e.terms.length,
   currentRows:e.terms.filter(t=>t.validFrom<=date&&date<=t.validThrough).length})),
  disposition:conflictCount?'CONFLICT':ambiguousOverlapCount?'AMBIGUOUS_OVERLAP':entries.some(e=>!e.terms.length)?'UNSUPPORTED_CONTRACT':
    entries.every(e=>e.terms.some(t=>t.validFrom<=date&&date<=t.validThrough))?'STRUCTURALLY_COMPATIBLE':'NO_CURRENT_TERMS'};
}


/** Prepare an inert candidate for release review. A user-provided JSON
 * report cannot itself establish authenticity or authorize deployment. */
export function prepareReviewedBankPdfDraft(raw:unknown,approvedFrom:string,approvedThrough:string){
 if(!validSourceDay(approvedFrom)||!validSourceDay(approvedThrough))invalid();
 const e=entry(raw,approvedFrom);
 if(!record(raw)||raw.provenance!=='live_public_http'||typeof raw.capturedAt!=='string'||
    Date.parse(approvedFrom)-Date.parse(raw.capturedAt.slice(0,10))>86400000||
    !hex(raw.captureManifestSha256,64)||!hex(raw.evidenceManifestSha256,64)||typeof raw.sourceUrl!=='string')invalid();
 const t=raw.candidateTable;
 if(!record(t)||!stringArray(t.headings)||!Array.isArray(t.rows)||!t.rows.every(stringArray))invalid();
 const candidate:ApprovedBankPdf={bank:e.bank,product:e.product,sourceUrl:raw.sourceUrl,documentUrl:e.documentUrl,
  documentSha256:e.bodySha256,captureManifestSha256:raw.captureManifestSha256,
  evidenceManifestSha256:raw.evidenceManifestSha256,reviewSha256:e.reviewSha256,
  approvedFrom,approvedThrough,headings:t.headings.map(normalize),rows:(t.rows as string[][]).map(row=>row.map(normalize))};
 if(!approvedPdfTerms(candidate,approvedFrom).length)invalid();
 return {version:'cashneuro-bank-pdf-approval-draft/1',status:'BLOCKED_PENDING_INDEPENDENT_REVIEW',
  sourceOriginVerified:false,semanticCorrectness:'NOT_VERIFIED',ownerApproved:false,paidCalls:0,candidate};
}
