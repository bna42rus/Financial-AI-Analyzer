/** Offline integrity of an independently reviewed deployment/tokenizer proof.
 * This does not derive a provider token bound from samples, a catalogue id or a public tokenizer.
 * The trusted review digest MUST arrive independently of the supplied directory (and be current). */
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {open,realpath,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {cloudOssModel} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {completionEndpoints} from './benchmark-transport.ts';
import {minimizedPolicy} from './analyzer-recognition-minimized-policy.ts';
import {recognitionDigest,recognitionWire,freezeRecognitionValue} from './analyzer-recognition-wire.ts';
type Artifact={revision:string;tree:string;sourceSha256:string};
const sha=(s:unknown,n=64):s is string=>typeof s==='string'&&s.length===n&&/^[0-9a-f]+$/u.test(s)&&!/^0+$/u.test(s);
const stamp=(s:unknown):s is string=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString()===s;
const no=():never=>{throw Error('CURRENT_INDEPENDENT_COUNTER_EVIDENCE_REQUIRED');};
const keys=(o:unknown,ks:string[])=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&same(Object.keys(o).sort(),ks.sort());
const h=(s:string)=>createHash('sha256').update(s).digest('hex');
export const counterEvidencePolicy=Object.freeze({version:'cashneuro-minimized-counter-review/1',method:minimizedPolicy.counter,provider:'cloud',endpoint:completionEndpoints.cloud,model:cloudOssModel,
 wirePolicySha256:recognitionDigest(minimizedPolicy),bytePolicySha256:recognitionDigest(recognitionWire.bytePolicy),coverage:'entire_rendered_utf8_wire_with_server_chat_template_and_hidden_overhead',
 activation:'none'} as const);
const files=Object.freeze({'model-card.json':524288,'tokenizer.blob':256<<20,'chat-template.blob':2<<20,'provider-stack-proof.blob':16<<20,'bound-proof.blob':16<<20});
export const counterReviewMembers=Object.freeze(Object.keys(files));
type Receipt=Readonly<{evidenceSha256:string;artifact:Readonly<Artifact>;modelMetadataSha256:string;notBefore:string;expiresAt:string;maxTokensPerByte:number;fixedTokens:number}>;
const issued=new WeakSet<Receipt>();
async function member(dir:string,name:string,cap:number,retain=false){
 const fd=await open(join(dir,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const a=await fd.stat({bigint:true});if(!a.isFile()||a.nlink!==1n||a.size<=0n||a.size>BigInt(cap))return no();
  const hash=createHash('sha256'),pieces:Buffer[]=[];let size=0;
  for await(const chunk of fd.createReadStream({autoClose:false})){size+=chunk.length;if(size>cap||size>Number(a.size))return no();hash.update(chunk);if(retain)pieces.push(chunk);}
  const b=await fd.stat({bigint:true});if(a.ino!==b.ino||a.dev!==b.dev||a.size!==b.size||a.mtimeNs!==b.mtimeNs||a.ctimeNs!==b.ctimeNs||size!==Number(a.size))return no();
  return {hash:hash.digest('hex'),text:retain?new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(pieces)):null};
 }finally{await fd.close();}
}
/** Public data files only, never executes tokenizer/template/proof instructions, never reads environment or reaches a provider. */
export async function readReviewedCounterEvidence(directory:string,independentDigest:string,artifact:Artifact){
 try{
  if(!sha(independentDigest)||!sha(artifact.revision,40)||!sha(artifact.tree,40)||!sha(artifact.sourceSha256))return no();
  const dir=resolve(directory);if(await realpath(dir)!==dir||!(await lstat(dir)).isDirectory())return no();
  const meta=await member(dir,'counter-review.json',8192,true);if(meta.hash!==independentDigest)return no();const d=JSON.parse(meta.text!);
  if(JSON.stringify(d)!==meta.text||!keys(d,['policy','artifact','notBefore','expiresAt','modelMetadataSha256','members','maxTokensPerByte','fixedTokens'])||
   !same(d.policy,counterEvidencePolicy)||!same(d.artifact,artifact)||!sha(d.modelMetadataSha256)||!keys(d.members,[...counterReviewMembers])||
   !stamp(d.notBefore)||!stamp(d.expiresAt)||Date.parse(d.notBefore)>Date.now()||Date.parse(d.expiresAt)<=Date.now()||Date.parse(d.expiresAt)<=Date.parse(d.notBefore)||
   !Number.isSafeInteger(d.maxTokensPerByte)||d.maxTokensPerByte<1||d.maxTokensPerByte>8||!Number.isSafeInteger(d.fixedTokens)||d.fixedTokens<0||d.fixedTokens>8192)return no();
  for(const [name,cap] of Object.entries(files)){if(!sha(d.members[name]))return no();const v=await member(dir,name,cap,name==='model-card.json');if(v.hash!==d.members[name])return no();
   if(v.text!==null){const obj=JSON.parse(v.text);if(!obj||obj.id!==cloudOssModel||h(JSON.stringify(obj))!==d.modelMetadataSha256)return no();}}
  const proof:Receipt=freezeRecognitionValue({evidenceSha256:meta.hash,artifact:{...artifact},modelMetadataSha256:d.modelMetadataSha256,
   notBefore:d.notBefore,expiresAt:d.expiresAt,maxTokensPerByte:d.maxTokensPerByte,fixedTokens:d.fixedTokens});
  issued.add(proof);return proof;
 }catch{return no();}
}
export type ReviewedCounterEvidence=Receipt;
export function currentReviewedCounter(e:Receipt|null,artifact:Artifact,metadata:string,counter:{evidenceSha256:string;maxTokensPerByte:number;fixedTokens:number}){
 return !!e&&issued.has(e)&&Date.parse(e.notBefore)<=Date.now()&&Date.parse(e.expiresAt)>Date.now()&&same(e.artifact,artifact)&&e.modelMetadataSha256===metadata&&
 e.evidenceSha256===counter.evidenceSha256&&e.maxTokensPerByte===counter.maxTokensPerByte&&e.fixedTokens===counter.fixedTokens;
}
