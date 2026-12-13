/** Release-reviewed, exact byte approvals. No user/LLM supplied registry.
 * Empty until a real document has independent review and owner sign-off.
 * The approval is a limited publication snapshot, not personal eligibility.
 */
import {bankOfferPage,bankTariffReference} from './bank-offer-directory.ts';
import {validSourceDay} from './financial-sources.ts';
import type {BankOfferRequest,PublishedBankTerms,VerifiedSource} from './financial-sources.ts';
import {parsePublishedBankRows} from './bank-tariff-contract.ts';
import {canonicalFinancial} from './next/financial-equality.ts';
type Bank=BankOfferRequest['banks'][number];
type Product=BankOfferRequest['product'];
export type ApprovedBankPdf={
 bank:Bank;product:Product;sourceUrl:string;documentUrl:string;
 documentSha256:string;captureManifestSha256:string;evidenceManifestSha256:string;reviewSha256:string;
 approvedFrom:string;approvedThrough:string;
 headings:readonly string[];rows:readonly (readonly string[])[];
};
export const approvedBankPdfs:readonly ApprovedBankPdf[]=Object.freeze([]);
const hash=(v:string)=>/^[a-f0-9]{64}$/u.test(v);
const fold=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
export function approvedPdfTerms(a:ApprovedBankPdf,date:string):PublishedBankTerms[]{
 const page=bankOfferPage(a.bank,a.product);
 if(page?.kind!=='product'||(a.sourceUrl!==page.url&&a.sourceUrl!==bankTariffReference(a.bank,a.product)?.url)||
   ![a.documentSha256,a.captureManifestSha256,a.evidenceManifestSha256,a.reviewSha256].every(hash)||
   ![date,a.approvedFrom,a.approvedThrough].every(validSourceDay)||
   a.approvedFrom>date||date>a.approvedThrough||
   Date.parse(a.approvedThrough)-Date.parse(a.approvedFrom)>30*86400000)return [];
 let u:URL;
 try{u=new URL(a.documentUrl);}catch{return [];}
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||
    u.href!==a.documentUrl||u.origin!==new URL(a.sourceUrl).origin||!/\.pdf$/iu.test(u.pathname))return [];
 if(a.headings.length>20||a.rows.length>29||
    !a.headings.every(x=>typeof x==='string'&&x.length<=1000)||
    !a.rows.every(row=>Array.isArray(row)&&row.every(x=>typeof x==='string'&&x.length<=1000)))return [];
 const all=parsePublishedBankRows(a.product,a.headings.map(fold),a.rows.map(row=>row.map(fold)));
 // Do not approve overlapping rows, even if equivalent. Runtime requires
 // a unique applicable scenario; no tie breaking by source order.
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
  const x=all[i]!,y=all[j]!;
  if(x.months===y.months&&x.validFrom<=y.validThrough&&y.validFrom<=x.validThrough&&
     BigInt(x.fromMinor)<=BigInt(y.throughMinor)&&BigInt(y.fromMinor)<=BigInt(x.throughMinor))return [];
 }
 return all.filter(t=>t.validFrom<=date&&date<=t.validThrough);
}
export function bankPdfApproval(bank:Bank,product:Product,approvals:readonly ApprovedBankPdf[]=approvedBankPdfs){
 const matches=approvals.filter(a=>a.bank===bank&&a.product===product);
 return matches.length===1?matches[0]:undefined;
}
export function approvedPdfReceipt(a:ApprovedBankPdf){
 return {documentSha256:a.documentSha256,reviewSha256:a.reviewSha256,
  captureManifestSha256:a.captureManifestSha256,evidenceManifestSha256:a.evidenceManifestSha256,sourceUrl:a.sourceUrl};
}
/** A receipt is trusted only in server-created source results, and it must
 * match the exact release registry and full validated current terms. */
export function approvedPdfSourceMatches(source:VerifiedSource,bank:Bank,product:Product,date:string,approvals:readonly ApprovedBankPdf[]=approvedBankPdfs){
 const a=bankPdfApproval(bank,product,approvals);
 if(!a||source.url!==a.documentUrl||!source.bankPdfEvidence)return false;
 const terms=approvedPdfTerms(a,date);
 return terms.length>0&&canonicalFinancial(source.bankPdfEvidence)===canonicalFinancial(approvedPdfReceipt(a))&&
   canonicalFinancial(source.publishedBankTerms)===canonicalFinancial(terms);
}
