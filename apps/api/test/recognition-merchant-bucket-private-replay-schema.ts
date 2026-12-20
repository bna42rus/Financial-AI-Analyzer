/** Only synthetic scratch storage consumes these closed shapes. Neither
 * version appears in approved Semantic/9, Plan/10 or Registry/11. */
import {ledgerOperationListCap} from '../../../packages/analyzer/src/analysis.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
const version='cashneuro-private-merchant-bucket-replay/1' as const;
const outputVersion='cashneuro-private-merchant-bucket-rows/1' as const;
export const privateMerchantReceiptDurationUs=15n*60n*1_000_000n;
const digest=/^[a-f0-9]{64}$(?![\s\S])/u,us=/^[1-9]\d{15}$(?![\s\S])/u;
const minor=/^(?:0|-?[1-9][0-9]{0,22})$(?![\s\S])/u;
const day=(v:unknown):v is string=>{
 if(typeof v!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}$(?![\s\S])/u.test(v))return false;
 try{return dateFact({precision:'day',date:v}).precision==='day';}catch{return false;}
};
const fields=(v:unknown,k:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&
 Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const match=(v:unknown,r:RegExp):v is string=>typeof v==='string'&&r.test(v);
const opaque=['scopeDigest','sourceDigest','originDigest','readDigest','projectionDigest'] as const;
export type MerchantReceiptClaims=Readonly<{version:typeof version;scopeDigest:string;sourceDigest:string;originDigest:string;readDigest:string;
 projectionDigest:string;issuedAtUs:string;expiresAtUs:string}>;
export function explicitPrivateMerchantReceiptClaims(value:unknown):MerchantReceiptClaims|null{
 if(!fields(value,['version',...opaque,'issuedAtUs','expiresAtUs'])||value.version!==version||opaque.some(k=>!match(value[k],digest))||
  !match(value.issuedAtUs,us)||!match(value.expiresAtUs,us)||BigInt(value.expiresAtUs)-BigInt(value.issuedAtUs)!==privateMerchantReceiptDurationUs)return null;
 return value as MerchantReceiptClaims;
}
export function privateMerchantReceiptCurrentAt(claims:MerchantReceiptClaims,atUs:string){
 return match(atUs,us)&&atUs>=claims.issuedAtUs&&atUs<claims.expiresAtUs;
}
export function combinePrivateMerchantRows(v:unknown){
 if(!fields(v,['version','metric','unit','from','through','label','totalMinor','rows'])||v.version!=='cashneuro-merchant-bucket-detail-preflight/1'||
  (v.metric!=='expenses'&&v.metric!=='income')||v.unit!=='RUB'||!day(v.from)||!day(v.through)||v.from>v.through||
  typeof v.label!=='string'||v.label!==v.label.trim()||!v.label.length||v.label.length>120||/[\p{Cc}\p{Cf}]/u.test(v.label)||
  !match(v.totalMinor,minor)||v.totalMinor==='0'||!Array.isArray(v.rows)||!v.rows.length||v.rows.length>ledgerOperationListCap)return null;
 const rows:{day:string;contributionMinor:string}[]=[];
 let sum=0n,previousDay:string|undefined,previousAmount=0n;
 for(const row of v.rows){
  if(!fields(row,['day','contributionMinor'])||!day(row.day)||row.day<v.from||row.day>v.through||!match(row.contributionMinor,minor))return null;
  const n=BigInt(row.contributionMinor);
  if(previousDay!==undefined&&(row.day>previousDay||row.day===previousDay&&n<previousAmount))return null;
  previousDay=row.day;previousAmount=n;sum+=n;rows.push({day:row.day,contributionMinor:row.contributionMinor});
 }
 if(sum.toString()!==v.totalMinor)return null;
 return {version:outputVersion,status:'verified_current_only' as const,metric:v.metric,unit:'RUB' as const,from:v.from,through:v.through,
  merchantCaption:v.label,totalMinor:v.totalMinor,rows};
}
