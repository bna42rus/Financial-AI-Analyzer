/** Nonactive C06 contract candidate. Nothing here issues, verifies, or
 * consumes a durable receipt, reads financial rows, or returns a Plan. */
import {isDeepStrictEqual as same} from 'node:util';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope} from '../src/analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

export const draftMonthYearVersion='cashneuro-proposal-ledger-comparison-years/1' as const;
const ttlUs=900_000_000n;
const timeUs=(value:unknown):value is string=>typeof value==='string'&&/^[1-9][0-9]{14,18}$/u.test(value);
const word=/[\p{L}\p{M}\p{N}_]/u;
const ws=/[ \t\u00a0\u202f]/u;
const months=['january','february','march','april','may','june','july','august','september','october','november','december'] as const;
type Month=typeof months[number];
type Metric='expenses'|'income';
type Span=Readonly<{start:number;end:number}>;
type NamedMonth=Readonly<{month:Month;span:Span}>;
type Year=Readonly<{year:number;span:Span}>;
type DraftQuestion=Readonly<{version:typeof draftMonthYearVersion;openingRequest:string;sourceDigest:string;basisDigest:string;
 metric:Metric|null;months:readonly [NamedMonth,NamedMonth];missing:readonly ('years'|'metric')[]}>;
/** Prospective store evidence after verification, not accepted from a request
 * or proven by the candidate below. Tests can check field-level invariants;
 * production issuance, MAC verification and one-use CAS remain unimplemented. */
export type DraftLiveMonthYearWitness=Readonly<{version:typeof draftMonthYearVersion;state:'current_unconsumed'|'consumed';
 checkpoint:RecognitionCheckpoint;questionDigest:string;issuedAtUs:string;expiresAtUs:string}>;
const acceptedOperations=new Set(['сравни','сопоставь','сравнить','сопоставить']);
const metricRaw:Readonly<Record<Metric,ReadonlySet<string>>>={expenses:new Set(['расходы','траты']),income:new Set(['доходы','доход'])};
const baseFields=new Set(['ownerId','chatId','chatEpoch','generation','registryVersion','registryHash','semanticHash','planHash','promptHash',
 'policyVersion','checkpointMac','checkpointHead','globalScope','globalSnapshotDigest','erasureRevision','dataRevision','accessRevision',
 'globalRevision','timezone','asOf','anchorAt','periodStart','certificate']);

function basisCurrent(source:RecognitionExtractionSource,basis:JsonObject){
 return isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
  basis.certificate===recognitionDigest(null)&&basis.registryVersion===recognitionWire.registry.version&&basis.registryHash===recognitionWire.registryHash&&
  basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&Object.keys(basis).every(k=>baseFields.has(k))&&pgRevision(basis.dataRevision)&&pgRevision(basis.accessRevision)&&pgRevision(basis.erasureRevision)&&
  [basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation,basis.timezone].every(v=>typeof v==='string'&&v.length>0)&&
  typeof basis.asOf==='string'&&Number.isFinite(Date.parse(basis.asOf))&&new Date(basis.asOf).toISOString()===basis.asOf;
}
function syntax(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {text,lexical,numbers,syntax,incomplete}=source.evidence;
 if(text.length>512||syntax.length||incomplete.length||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 budget.tick(text.length+lexical.length+numbers.length);
 if(lexical.some(x=>x.quoted||x.kind==='entity'))return null;
 const skip=(at:number)=>{while(ws.test(text[at]??''))at++;return at;};
 const surface=(start:number,end:number)=>text.slice(start,end).toLocaleLowerCase('ru-RU');
 const token=(at:number,expected:string)=>{
  const start=skip(at),end=start+expected.length;
  return surface(start,end)===expected&&!word.test(text[start-1]??'')&&!word.test(text[end]??'')?end:null;
 };
 const spacing=(at:number)=>skip(at)>at;
 const end=(at:number)=>{const rest=skip(at);return rest===text.length||/[.!?]/u.test(text[rest]??'')&&skip(rest+1)===text.length;};
 function month(at:number):NamedMonth|null{
  const start=skip(at);
  const matches=lexical.flatMap(t=>{
   if(t.start!==start||t.kind!=='enum'||!t.key.startsWith('calendar.month.'))return [];
   const named=months.find(m=>'calendar.month.'+m===t.key);
   return named?[{month:named,span:{start,end:t.end}}]:[];
  });
  return matches.length===1?matches[0]!:null;
 }
 function metric(at:number):Readonly<{value:Metric;end:number}>|null{
  const start=skip(at);
  const found=lexical.flatMap<Readonly<{value:Metric;end:number}>>(t=>{
   const k=t.key;
   return t.start===start&&t.kind==='metric'&&(k==='income'||k==='expenses')&&metricRaw[k].has(surface(start,t.end))?
    [{value:k,end:t.end}]:[];
  });
  return found.length===1?found[0]!:null;
 }
 function year(at:number):Year|null{
  if(!spacing(at))return null;
  const start=skip(at);
  const hits=numbers.filter(n=>n.start===start&&!n.quoted&&!n.wordNumberSpan&&/^(?!0000)[0-9]{4}$/u.test(n.raw)&&
   n.alternatives.length===1&&n.alternatives[0]?.kind==='decimal'&&!word.test(text[n.end]??''));
  return hits.length===1?{year:Number(hits[0]!.raw),span:{start,end:hits[0]!.end}}:null;
 }
 const yearLabel=(at:number)=>spacing(at)?token(at,'года')??token(at,'год')??token(at,'г.')??at:at;
 return {text,lexical,skip,surface,token,end,month,metric,year,yearLabel,spacing};
}

export function bindDraftYearQuestion(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):DraftQuestion|null{
 if(!basisCurrent(source,basis)||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
 try{
  const t=syntax(source,budget);if(!t)return null;
  const first=t.skip(0),verbs=t.lexical.filter(x=>x.start===first&&x.kind==='operation'&&x.key==='compare'&&
   acceptedOperations.has(t.surface(x.start,x.end))&&t.spacing(x.end));
  if(verbs.length!==1)return null;
  const verb=verbs[0]!,m=t.metric(verb.end),at=m?.end??verb.end;
  if(!t.spacing(at))return null;
  const start=t.token(at,'за')??at,one=t.month(start);
  if(!one||!t.spacing(one.span.end))return null;
  const connector=t.token(one.span.end,'и')??t.token(one.span.end,'с');
  if(connector===null||!t.spacing(connector))return null;
  const second=t.month(t.token(connector,'за')??connector);
  if(!second||one.month===second.month||!t.end(second.span.end))return null;
  return freezeRecognitionValue({version:draftMonthYearVersion,openingRequest:source.frame.requestId,sourceDigest:source.frame.sourceDigest,
   basisDigest:source.frame.basisDigest,metric:m?.value??null,months:[one,second],missing:m?['years']:['years','metric']});
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function draftYearQuestionText(question:DraftQuestion){
 return 'Укажите общий год для обоих месяцев или отдельно год каждого месяца.'+
  (question.metric===null?' Что сравнить: общие расходы или общие доходы?':'');
}

function claimReply(source:RecognitionExtractionSource,original:DraftQuestion,budget:RecognitionWorkBudget){
 const t=syntax(source,budget);if(!t)return null;
 const first=t.skip(0),m=t.metric(first),metric=original.metric??m?.value;
 if(!metric||m&&m.value!==metric)return null;
 const start=m?.end??first;
 if(m&&!t.spacing(start))return null;
 const at=t.token(start,'за')??start;
 const both=t.token(at,'оба');
 if(both!==null&&t.spacing(both)){
  const group=t.token(both,'месяца')??t.token(both,'периода');
  if(group===null||!t.spacing(group))return null;
  const year=t.year(t.token(group,'за')??group);
  return year&&t.end(t.yearLabel(year.span.end))?{metric,years:[year,year] as const,assignment:'same_year_explicit' as const}:null;
 }
 const read=(start:number)=>{
  const m=t.month(start),year=m&&t.year(m.span.end);
  return m&&year?{month:m.month,year,end:t.yearLabel(year.span.end)}:null;
 };
 const left=read(at);
 if(!left)return null;
 const boundary=t.skip(left.end),join=t.text[boundary]===','?boundary+1:t.spacing(left.end)?t.token(left.end,'и'):null;
 if(join===null||!t.spacing(join))return null;
 const right=read(t.token(join,'за')??join);
 if(!right||left.month===right.month||!t.end(right.end))return null;
 const match=(m:Month)=>left.month===m?left.year:right.month===m?right.year:null;
 const a=match(original.months[0].month),b=match(original.months[1].month);
 return a&&b?{metric,years:[a,b] as const,assignment:'per_named_month' as const}:null;
}
const stableBasis=(basis:JsonObject)=>{
 const {asOf,checkpointHead,checkpointMac,...stable}=basis;
 return stable;
};

/** Candidate compatibility, not release authority. The caller must one day
 * pass a witness validated by the authenticated store, not by this function.
 * Do not turn these date slots into a synthetic user string or signed Plan. */
export function preflightDraftYearReply(opening:RecognitionExtractionSource,openingBasis:JsonObject,
 reply:RecognitionExtractionSource,replyBasis:JsonObject,verifiedWitness:DraftLiveMonthYearWitness,clockUs:string,budget:RecognitionWorkBudget){
 const question=bindDraftYearQuestion(opening,openingBasis,budget);
 if(!question||!basisCurrent(reply,replyBasis)||reply.frame.requestId===opening.frame.requestId||
  !same(stableBasis(openingBasis),stableBasis(replyBasis))||String(replyBasis.asOf)<String(openingBasis.asOf)||
  !verifiedWitness||!same(Object.keys(verifiedWitness).sort(),['checkpoint','expiresAtUs','issuedAtUs','questionDigest','state','version'])||
  verifiedWitness.version!==draftMonthYearVersion||verifiedWitness.state!=='current_unconsumed'||
  verifiedWitness.questionDigest!==recognitionDigest(question)||!isRecognitionCheckpoint(verifiedWitness.checkpoint)||
  verifiedWitness.checkpoint.head!==opening.frame.requestId||
  !same(verifiedWitness.checkpoint,{version:recognitionCheckpointVersion,head:replyBasis.checkpointHead,mac:replyBasis.checkpointMac})||
  !timeUs(clockUs)||!timeUs(verifiedWitness.issuedAtUs)||!timeUs(verifiedWitness.expiresAtUs))return null;
 const start=BigInt(verifiedWitness.issuedAtUs),end=BigInt(verifiedWitness.expiresAtUs),now=BigInt(clockUs);
 const a=BigInt(Date.parse(String(openingBasis.asOf)))*1000n,b=BigInt(Date.parse(String(replyBasis.asOf)))*1000n;
 if(start<a||end!==start+ttlUs||now<start||now>=end||b<start||b>now)return null;
 try{
  const proof=claimReply(reply,question,budget);if(!proof)return null;
  const month=profileCalendar(new Date(String(replyBasis.asOf)),String(replyBasis.timezone)).currentDate.slice(0,7);
  const slots=question.months.map((o,i)=>({month:o.month,year:proof.years[i]!.year,openingMonthSpan:o.span,replyYearSpan:proof.years[i]!.span}));
  // Only fully past civil months. No current-month or future fallback. The
  // production calendar must still prove both midnight endpoints if adopted.
  if(slots.some(v=>String(v.year).padStart(4,'0')+'-'+String(months.indexOf(v.month)+1).padStart(2,'0')>=month))return null;
  return freezeRecognitionValue({version:draftMonthYearVersion,questionDigest:verifiedWitness.questionDigest,
   replySourceDigest:reply.frame.sourceDigest,metric:proof.metric,assignment:proof.assignment,slots,order:'second_minus_first'});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof Error&&error.message==='ASSISTANT_TIMEZONE_INVALID')return null;throw error;}
}
