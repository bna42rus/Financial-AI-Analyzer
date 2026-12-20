/** Test-only staged/reopened identity. This is not an owned-choice proof,
 * Recognition publication, external bearer token, or API response contract. */
import {combinePrivateMerchantRows,explicitPrivateMerchantReceiptClaims,privateMerchantReceiptCurrentAt,privateMerchantReceiptDurationUs} from './recognition-merchant-bucket-private-replay-schema.ts';
import {envelope} from '../src/crypto.ts';
import {freezeRecognitionValue,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {explicitMerchantDetailLabel,observeMerchantBucketDetail,type MerchantDetailFixture} from './recognition-merchant-bucket-detail-candidate.ts';

type Vault=ReturnType<typeof envelope>;
type Current=NonNullable<Awaited<ReturnType<typeof observeMerchantBucketDetail>>>;
const output=(v:Current)=>combinePrivateMerchantRows(v.display);
const scopeDigest=(f:MerchantDetailFixture,pin:RecognitionCheckpoint)=>recognitionDigest({
 scope:f.scope,parent:pin,session:f.session,policy:'exact_live_signed_merchant_bucket'});

/** Issue only from both of the independent authenticated current checks,
 * never from a caller's old operationList or a supplied projection. Persistence
 * receives an encrypted closed descriptor, not money rows or a raw filter. */
export async function stagePrivateMerchantRows(f:MerchantDetailFixture,pin:RecognitionCheckpoint,source:string,vault:Vault){
 const current=await observeMerchantBucketDetail(f,pin,source);if(!current)return null;
 const display=output(current);if(!display)return null;
 const ticket=explicitPrivateMerchantReceiptClaims({version:'cashneuro-private-merchant-bucket-replay/1',
  scopeDigest:scopeDigest(f,pin),sourceDigest:recognitionDigest(source),originDigest:current.originDigest,
  readDigest:current.readDigest,projectionDigest:recognitionDigest(display),issuedAtUs:current.checkedAtUs,
  expiresAtUs:(BigInt(current.checkedAtUs)+privateMerchantReceiptDurationUs).toString()});
 return ticket?vault.seal(JSON.stringify(ticket)):null;
}

/** Reload a durable synthetic record with a fresh reader. Authenticate the
 * exact descriptor and repeat both current DB checks, then compare the one
 * private contributor set and typed projection to the issued digest. No cache
 * or snapshot can provide a result if the parent, scope, or source was lost. */
export async function reopenPrivateMerchantRows(f:MerchantDetailFixture,pin:RecognitionCheckpoint,source:string,sealed:unknown,vault:Vault){
 if(typeof sealed!=='string'||sealed.length>8192||!explicitMerchantDetailLabel(source))return null;
 let ticket:ReturnType<typeof explicitPrivateMerchantReceiptClaims>;
 try{ticket=explicitPrivateMerchantReceiptClaims(JSON.parse(vault.open(sealed)));}catch{return null;}
 if(!ticket||ticket.scopeDigest!==scopeDigest(f,pin)||ticket.sourceDigest!==recognitionDigest(source)||
  f.scope.ownerId!==f.session.ownerId)return null;
 const read=await observeMerchantBucketDetail(f,pin,source);if(!read)return null;
 if(!privateMerchantReceiptCurrentAt(ticket,read.checkedAtUs)||read.originDigest!==ticket.originDigest||read.readDigest!==ticket.readDigest)return null;
 const display=output(read);
 return display&&recognitionDigest(display)===ticket.projectionDigest?freezeRecognitionValue(display):null;
}
