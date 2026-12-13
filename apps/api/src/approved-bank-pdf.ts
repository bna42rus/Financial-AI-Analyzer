/** Server-only exact PDF byte verification. No parsing of untrusted PDF
 * in the live API, no model calls, no dynamic approval or private input. */
import {createHash} from 'node:crypto';
import type {ApprovedBankPdf} from '../../../packages/analyzer/src/bank-pdf-approval.ts';
import {approvedPdfTerms,approvedPdfReceipt,approvedBankPdfs,bankPdfApproval} from '../../../packages/analyzer/src/bank-pdf-approval.ts';
import {bankOfferDirectory,bankOfferPage} from '../../../packages/analyzer/src/bank-offer-directory.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';
import {sourceEvidenceChronology} from '../../../packages/analyzer/src/financial-sources.ts';
import type {VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
import {bankPdfCandidates} from './bank-tariff-documents.ts';
const MAX=8_000_000;
const termKey=(terms:unknown[])=>canonicalFinancial(terms.map(canonicalFinancial).sort());
/** undefined means not safe to use. A verified HTML product must exist,
 * the approved link must still be present, and every byte must match. */
export async function verifyApprovedBankPdf(a:ApprovedBankPdf,date:string,retrievedAt:string,
 html:string,product:VerifiedSource,transport:typeof fetch):Promise<VerifiedSource|undefined>{
 const terms=approvedPdfTerms(a,date);
 if(!terms.length||product.url!==bankOfferPage(a.bank,a.product)?.url||
    product.retrievedAt!==retrievedAt||!sourceEvidenceChronology(date,retrievedAt,product.publishedDate)||
    !product.facts.some(f=>f.label==='Проверенный заголовок продукта')||
    !bankPdfCandidates(html,a.sourceUrl).some(candidate=>candidate.url===a.documentUrl))return;
 const htmlTerms=(product.publishedBankTerms??[]).filter(t=>t.validFrom<=date&&date<=t.validThrough);
 if(htmlTerms.length&&termKey(htmlTerms)!==termKey(terms))return;
 try{
  const response=await transport(a.documentUrl,{method:'GET',redirect:'error',credentials:'omit',
   signal:AbortSignal.timeout(10000),headers:{Accept:'application/pdf'}});
  if(response.status!==200||response.url&&response.url!==a.documentUrl||
     response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/pdf'){
   void response.body?.cancel().catch(()=>{});return;
  }
  const reader=response.body?.getReader();
  if(!reader)return;
  const hash=createHash('sha256');let size=0,head=Buffer.alloc(0),tail=Buffer.alloc(0),done=false;
  try{
   for(;;){
    const part=await reader.read();
    if(part.done){done=true;break;}
    size+=part.value.byteLength;if(size>MAX)return;
    hash.update(part.value);
    if(head.length<5)head=Buffer.concat([head,Buffer.from(part.value.subarray(0,5-head.length))]);
    tail=Buffer.concat([tail,Buffer.from(part.value.subarray(Math.max(0,part.value.length-2048)))]).subarray(-2048);
   }
  }finally{if(!done)void reader.cancel().catch(()=>{});reader.releaseLock();}
  if(head.toString('ascii')!=='%PDF-'||!tail.includes(Buffer.from('%%EOF'))||hash.digest('hex')!==a.documentSha256)return;
  return {id:product.id,title:bankOfferDirectory[a.bank].name+' — проверенный тарифный документ',
   url:a.documentUrl,retrievedAt,facts:[{label:'Проверенный заголовок продукта',value:product.facts.find(f=>f.label==='Проверенный заголовок продукта')!.value,unit:'text'},
    {label:'Официальный тарифный документ',value:'Совпадает с проверенной версией PDF',unit:'text'}],
   notice:'Условия получены из закреплённого проверенного документа. Расчёт условный: право клиента на тариф и решение банка не устанавливаются. ПСК не подменяет номинальную ставку.',
   publishedBankTerms:terms,bankPdfEvidence:approvedPdfReceipt(a)};
 }catch{return;}
}


/** Configured approvals are fail-closed. Returning undefined means no
 * configured approval (normal HTML flow). Otherwise return the PDF source
 * or a strictly informational product source. */
export async function resolvePinnedBankPdf(bank:ApprovedBankPdf['bank'],product:ApprovedBankPdf['product'],
 date:string,retrievedAt:string,productHtml:string,offer:VerifiedSource,exact:boolean,
 readHtml:(url:string)=>Promise<string>,transport:typeof fetch,
 approvals:readonly ApprovedBankPdf[]=approvedBankPdfs):Promise<VerifiedSource|undefined>{
 if(!approvals.some(a=>a.bank===bank&&a.product===product))return;
 const approval=bankPdfApproval(bank,product,approvals);
 if(exact&&approval&&approvedPdfTerms(approval,date).length){
  try{
   const html=approval.sourceUrl===offer.url?productHtml:await readHtml(approval.sourceUrl);
   const verified=await verifyApprovedBankPdf(approval,date,retrievedAt,html,offer,transport);
   if(verified)return verified;
  }catch{/* keep informational source only */}
 }
 const informational={...offer};
 delete informational.publishedBankTerms;
 delete informational.bankPdfEvidence;
 informational.notice=(informational.notice??'')+' Расчётный тариф из закреплённого документа не подтверждён заново.';
 return informational;
}
