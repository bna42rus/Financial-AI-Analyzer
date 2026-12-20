// Proposal evidence only. None of this is imported by CashNeuro. These
// validators describe shape and simulate observed decisions; they grant no
// permission, sign no statements, and do not implement transaction/lease I/O.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
export const contract=freeze(JSON.parse(readFileSync(new URL('./contract.json',import.meta.url))));
const {target,version,resolutionVersion,lifetimes,bounds,roles}=contract;
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>{
 const d=Object.getOwnPropertyDescriptor(o,k);return !!d&&d.enumerable&&own(d,'value');
});
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u.test(v);
const digits=(v,n=20)=>typeof v==='string'&&v.length<=n&&/^(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(v);
const named=(v,n=128)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(v);
const canon=v=>Array.isArray(v)?v.map(canon):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
// For proposal examples only. Production must call the existing pinned recognitionDigest.
export const sampleDigest=v=>createHash('sha256').update(JSON.stringify(canon(v))).digest('hex');
const validFrame=v=>exact(v,['requestId','basisDigest','sourceDigest'])&&id(v.requestId)&&hash(v.basisDigest)&&hash(v.sourceDigest);
const pin=v=>exact(v,['head','mac'])&&id(v.head)&&hash(v.mac);
const span=(v,n)=>exact(v,['start','end'])&&Number.isSafeInteger(v.start)&&Number.isSafeInteger(v.end)&&v.start>=0&&v.start<v.end&&v.end<=n;
const disjoint=(a,b)=>a.end<=b.start||b.end<=a.start;
const sourceSpan=(v,n)=>exact(v,['role','value','unit'])&&['role','value','unit'].every(k=>span(v[k],n));
const scopeIds=['ownerId','chatId','chatEpoch','generation'];
const revisions=['dataRevision','accessRevision','erasureRevision','globalRevision'];
const hashes=['globalSnapshotDigest','registryHash','semanticHash','planHash','promptHash','certificateDigest'];
const labels=['timezone','registryVersion','policyVersion'];
const times=['cycleAnchorUs','cycleStartUs'];
const validScope=v=>exact(v,[...scopeIds,...revisions,...hashes,...labels,...times,'globalScope'])&&
 scopeIds.every(k=>named(v[k]))&&revisions.every(k=>digits(v[k],19)&&BigInt(v[k])<=9223372036854775807n)&&
 hashes.every(k=>hash(v[k]))&&labels.every(k=>named(v[k]))&&times.every(k=>digits(v[k]))&&
 v.globalScope==='unfiltered'&&v.certificateDigest===sampleDigest(null);
const rateBps=v=>{
 if(typeof v!=='string'||!/^(?:0|[1-9][0-9]{0,3})(?:\.[0-9]{1,2})?$(?![\s\S])/u.test(v))return null;
 const [whole,fraction='']=v.split('.'),bps=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
 return bps<=BigInt(bounds.maximumAnnualRateBasisPoints)?bps:null;
};
const exactTerm=(x,k,n)=>exact(x,['role','normalized','sourceUnit','normalization','source'])&&x.role===k&&sourceSpan(x.source,n)&&
 roles[k].sourcePolicies.some(p=>p.unit===x.sourceUnit&&p.normalization===x.normalization)&&
 (k==='deposit.annualRate'?rateBps(x.normalized)!==null:
  k==='deposit.months'?digits(x.normalized,3)&&Number(x.normalized)>=bounds.minimumMonths&&Number(x.normalized)<=bounds.maximumMonths:
  digits(x.normalized,16)&&BigInt(x.normalized)<=BigInt(bounds.maximumMoneyMinor)&&(k!=='deposit.principal'||x.normalized!=='0'));
const required=Object.keys(roles).filter(k=>roles[k].required);
export function matchesDraft(gap,sourceLength,expectedDescriptor){
 if(!exact(gap,['version','target','descriptorDigest','c04ClaimsDigest','frame','scope','affirmedAt','terms','issuedAtUs','expiresAtUs'])||
  gap.version!==version||!same(gap.target,target)||!hash(expectedDescriptor)||gap.descriptorDigest!==expectedDescriptor||
  !hash(gap.c04ClaimsDigest)||!validFrame(gap.frame)||!validScope(gap.scope)||!Number.isSafeInteger(sourceLength)||sourceLength<1||sourceLength>bounds.maximumOriginalUtf16||
  !span(gap.affirmedAt,sourceLength)||!digits(gap.issuedAtUs)||!digits(gap.expiresAtUs)||
  BigInt(gap.expiresAtUs)!==BigInt(gap.issuedAtUs)+BigInt(lifetimes.pendingTtl))return false;
 const names=plain(gap.terms)?Object.keys(gap.terms):[];
 if(!exact(gap.terms,names)||!required.every(x=>names.includes(x))||names.some(k=>!own(roles,k)||!exactTerm(gap.terms[k],k,sourceLength)))return false;
 return names.every(k=>disjoint(gap.affirmedAt,gap.terms[k].source.value)&&
  names.every(other=>k===other||disjoint(gap.terms[k].source.value,gap.terms[other].source.value)));
}

export function classifyReply(text){
 if(typeof text!=='string'||text.length>bounds.maximumReplyUtf16||/[\p{Cs}\p{Cf}\r\n]/u.test(text))return 'not_a_slot_answer';
 const body=text.replace(/[ \t\u00a0\u202f]+/gu,' ').trim().toLocaleLowerCase('ru').replace(/\.$/u,'');
 const label='капитализация: ';
 const named=body.startsWith(label),value=named?body.slice(label.length):body;
 if((named&&/^(?:ежемесячно|ежемесячная|раз в месяц|каждый месяц)$/u.test(value))||
  (!named&&/^(?:ежемесячно|раз в месяц|каждый месяц|с ежемесячной капитализацией|проценты капитализируются (?:ежемесячно|каждый месяц))$/u.test(value)))
  return 'monthly_literal_only';
 if((named&&/^(?:нет|отсутствует|без капитализации)$/u.test(value))||!named&&value==='без капитализации')
  return 'contradicts_affirmed_presence';
 if(/^(?:ежедневно|ежедневная|еженедельно|ежеквартально|ежегодно|раз в (?:день|неделю|квартал|год))$/u.test(value))
  return 'unsupported_fixed_cadence';
 return 'not_a_slot_answer';
}

const sameAttempt=(a,b)=>validFrame(a)&&validFrame(b)&&same(a,b);
const stableReceipt=(r,state,attempt,digest)=>exact(r,['version','targetDigest','pending','reply','child','resolvedAtUs','cadence'])&&
 r.version===resolutionVersion&&r.targetDigest===digest&&same(r.pending,state.questionPin)&&sameAttempt(r.reply,attempt)&&
 pin(r.child)&&r.child.head===attempt.requestId&&r.cadence==='monthly'&&digits(r.resolvedAtUs);
// state/observation are synthetic representations of what an authenticated C10
// reader + same-transaction current locks must have observed, never request JSON.
export function simulate(stage, gap, attempt, state, observation){
 if(!plain(state)||!plain(observation)||!exact(attempt,['text','frame'])||typeof attempt.text!=='string'||attempt.text.length>bounds.maximumReplyUtf16||
  !matchesDraft(gap,observation.originalLength,observation.descriptorDigest)||!validFrame(attempt.frame)||attempt.frame.requestId===gap.frame.requestId||
  attempt.frame.sourceDigest!==sampleDigest(attempt.text)||
  !sameAttempt(observation.reissuedOriginalFrame,gap.frame)||!sameAttempt(observation.issuedReplyFrame,attempt.frame)||
  observation.reissuedClaimsDigest!==gap.c04ClaimsDigest||observation.sessionCurrent!==true||observation.questionAuthenticated!==true||
  !same(observation.scope,gap.scope)||!pin(state.questionPin)||state.questionPin.head!==gap.frame.requestId||
  !pin(observation.active)||!digits(observation.nowUs))return 'not_current_authenticated_source';
 const digest=sampleDigest(gap),result=classifyReply(attempt.text);
 if(state.targetDigest!==digest)return 'target_changed';
 const now=BigInt(observation.nowUs),issued=BigInt(gap.issuedAtUs),expires=BigInt(gap.expiresAtUs);
 if(now<issued)return 'clock_before_question';
 if(stage==='replay'){
  if(state.phase!=='committed'||observation.resultAuthenticated!==true||!stableReceipt(state.result,state,attempt.frame,digest)||
   !same(observation.active,state.result.child)||BigInt(state.result.resolvedAtUs)<issued||BigInt(state.result.resolvedAtUs)>=expires||
   now<BigInt(state.result.resolvedAtUs)||result!=='monthly_literal_only')return 'no_current_exact_replay';
  return 'replay_without_execution';
 }
 if(stage!=='claim'&&stage!=='commit')return 'unknown_stage';
 if(state.phase==='committed'||!same(observation.active,state.questionPin))return 'question_not_active';
 if(now>=expires)return 'question_expired';
 if(result!=='monthly_literal_only')return result;
 if(stage==='claim'){
  if(state.phase!=='pending')return 'already_claimed';
  return 'candidate_for_atomic_claim';
 }
 if(state.phase!=='claimed'||!sameAttempt(state.claim?.frame,attempt.frame)||
  !id(state.claim?.leaseId)||state.claim.leaseId!==observation.leaseId||!digits(state.claim.leaseUntilUs)||
  now>=BigInt(state.claim.leaseUntilUs))return 'no_current_exact_claim';
 return 'candidate_for_atomic_commit';
}

// Independent arithmetic for parity, only when an illustrative typed choice
// has already been selected. This exports neither a Plan nor an authority.
export function parity(terms){
 let balance=BigInt(terms.principal),earned=0n;
 const rate=rateBps(terms.annualRate),extra=BigInt(terms.monthlyAddition??'0');
 for(let i=0;i<Number(terms.months);i++){
  const interest=(balance*rate+60000n)/120000n;
  earned+=interest;balance+=interest+extra;
 }
 return {interest:String(earned),ending:String(balance)};
}
