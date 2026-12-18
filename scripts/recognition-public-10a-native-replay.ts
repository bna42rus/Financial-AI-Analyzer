/** Test-only handoff from the authenticated public 10A observer to a real
 * browser's isolated transcript view. No credentials, actor, SQL, provider
 * calls or private statement artifacts are part of this bounded format. */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {constants,lstatSync,openSync,realpathSync,closeSync,writeFileSync,fstatSync} from 'node:fs';
import {dirname,isAbsolute,join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readAcceptanceBytes} from './analyzer-acceptance-input.ts';
import {canonicalFinancial} from '../packages/analyzer/src/next/financial-equality.ts';
import {recognitionWire} from '../apps/api/src/analyzer-recognition-wire.ts';
import type {Answer,PendingTask,Quota} from '../packages/analyzer/src/types.ts';

const repository=fileURLToPath(new URL('../',import.meta.url));
export const publicNativeReplayVersion='cashneuro-public-10a-native-browser-replay/1';
const fileName='native-browser-replay.json',limit=4_000_000,maxTurns=64;
const hex=/^[0-9a-f]{64}$(?![\s\S])/u,commit=/^[0-9a-f]{40}$(?![\s\S])/u;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$(?![\s\S])/u;
const ref=/^[a-z0-9][a-z0-9-]{0,59}\/[a-z0-9][a-z0-9-]{0,59}$(?![\s\S])/u;
const number=/^(?:0|[1-9][0-9]{0,18})$(?![\s\S])/u;
const invalid=():never=>{throw Error('PUBLIC_10A_NATIVE_REPLAY_INVALID');};
const object=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const shape=(o:unknown,keys:readonly string[],optional:readonly string[]=[]):o is Record<string,unknown>=>object(o)&&
 keys.every(k=>Object.hasOwn(o,k))&&Object.keys(o).every(k=>keys.includes(k)||optional.includes(k));
const matches=(pattern:RegExp,o:unknown):o is string=>typeof o==='string'&&pattern.test(o);
const time=(x:unknown):x is string=>typeof x==='string'&&x.length===24&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const isUInt=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const digest=(bytes:string|Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
export const publicNativeReplayDigest=(value:unknown)=>digest(canonicalFinancial(value));

export type NativeReplayTarget=Readonly<{sha:string;tree:string;registryHash:string;semanticHash:string;planHash:string;promptHash:string}>;
type NativeReplayReply=Readonly<{id:string;answer:Answer;quota:Quota;result:Readonly<{version:'cashneuro-recognition-checkpoint/1';
 status:'ok';planDigest:string;replayed:false;asOfRevision:string;historical:false;understandingCalls:0}>}>;
export type NativeReplayRow=Readonly<{caseId:string;turn:1;fixtureSha256:string;request:PendingTask;reply:NativeReplayReply;
  replyDigest:string;publicationResultDigest:string;sourceDigest:string;basisDigest:string;visibleResponseSha256:string;stageJournalSha256:string}>;
export type NativeReplayPacket=Readonly<{version:typeof publicNativeReplayVersion;target:NativeReplayTarget;
 origin:Readonly<{indexSha256:string;manifestSha256:string;dataset:'empty_workspace';datasetSeal:string}>;
 lane:'authenticated_capture_browser_replay';presentation:'NOT_RUN';turns:readonly NativeReplayRow[]}>;

function targetShape(t:unknown):t is NativeReplayTarget {
 return shape(t,['sha','tree','registryHash','semanticHash','planHash','promptHash'])&&
  matches(commit,t.sha)&&matches(commit,t.tree)&&[t.registryHash,t.semanticHash,t.planHash,t.promptHash].every(x=>matches(hex,x));
}
/** Transport shape only. The original source/financial validators already
 * proved the values; the browser bridge never invokes a calculator. */
function nativeShape(c:unknown){
 if(!object(c)||!object(c.input)||c.input.kind!==c.kind||!Array.isArray(c.rows)||c.rows.length>600||
  !Array.isArray(c.assumptions)||!c.assumptions.length||c.assumptions.length>8||
  c.assumptions.some(x=>typeof x!=='string'||!x.trim()||x.length>2000))return false;
 const rows=c.rows, input=c.input, base=['version','kind','input','rows','assumptions'],keys=['kind','annualRatePercent'];
 const literal=(x:unknown)=>typeof x==='string'&&/^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$(?![\s\S])/u.test(x);
 const minor=(x:unknown)=>typeof x==='string'&&/^(?:0|[1-9][0-9]{0,30})$(?![\s\S])/u.test(x);
 const term=(x:unknown)=>isUInt(x)&&x>=1&&x<=600;
 if(!literal(input.annualRatePercent))return false;
 const rowShape=(row:unknown,i:number,amountFields:readonly string[],more:readonly string[]=[])=>
  shape(row,['month',...amountFields,...more])&&row.month===i+1&&amountFields.every(k=>minor(row[k]));
 if(c.kind==='deposit'||c.kind==='loan'){
  if(c.version!=='cashneuro-calculator/1'||!shape(input,[...keys,'principalRubles','months',c.kind==='deposit'?'capitalization':'payment'])||
   !literal(input.principalRubles)||!term(input.months)||rows.length!==input.months)return false;
  if(c.kind==='deposit'){
   const sums=['contributedMinor','interestMinor','endingMinor'];
   return shape(c,[...base,...sums])&&sums.every(k=>minor(c[k]))&&typeof input.capitalization==='boolean'&&
    rows.every((row,i)=>rowShape(row,i,['openingMinor','interestMinor','additionMinor','closingMinor']));
  }
  const sums=['principalMinor','regularPaymentMinor','totalPaidMinor','interestMinor','interestSavedMinor'];
  return shape(c,[...base,...sums,'months','monthsSaved','unappliedPrepayments'])&&sums.every(k=>minor(c[k]))&&
   (input.payment==='annuity'||input.payment==='differentiated')&&c.months===input.months&&c.monthsSaved===0&&
   Array.isArray(c.unappliedPrepayments)&&c.unappliedPrepayments.length===0&&
   rows.every((row,i)=>rowShape(row,i,['openingMinor','interestMinor','principalMinor','paymentMinor','extraMinor','unusedExtraMinor','closingMinor'],['annualRateBps'])&&
    object(row)&&isUInt(row.annualRateBps));
 }
 if(c.kind!=='savings_goal'&&c.kind!=='goal_term')return false;
 return c.version==='cashneuro-scenario/1'&&shape(input,[...keys,'targetRubles','initialRubles',c.kind==='savings_goal'?'months':'monthlyAdditionRubles'])&&
  literal(input.targetRubles)&&literal(input.initialRubles)&&(c.kind==='savings_goal'?term(input.months)&&rows.length===input.months:literal(input.monthlyAdditionRubles))&&
  shape(c,[...base,'title','metrics'])&&typeof c.title==='string'&&!!c.title.trim()&&c.title.length<=2000&&
  Array.isArray(c.metrics)&&c.metrics.length===4&&c.metrics.every((m,i)=>shape(m,['metricId','label','value','unit'])&&
   ['target','monthly_addition','months','ending'][i]===m.metricId&&m.unit===(i===2?'count':'money')&&minor(m.value)&&
   typeof m.label==='string'&&!!m.label.trim()&&m.label.length<=2000&&(i!==2||m.value===String(rows.length)))&&
  rows.every((row,i)=>rowShape(row,i,['amountMinor','closingMinor']));
}

function replyShape(o:unknown,request:unknown):o is NativeReplayReply {
 if(!shape(request,['id','chatId','chatEpoch','generation','globalRevision','text'])||
  ![request.id,request.chatId,request.chatEpoch,request.generation].every(x=>matches(uuid,x))||
  !isUInt(request.globalRevision)||typeof request.text!=='string'||!request.text.trim()||request.text.length>2000||
  !shape(o,['id','answer','quota','result'])||o.id!==request.id||
  !shape(o.answer,['mode','registryVersion','generation','revision','computedAt','text','calculation'])||
  !shape(o.result,['version','status','planDigest','replayed','asOfRevision','historical','understandingCalls']))return false;
 const {answer,result,quota}=o,c=answer.calculation;
 if(answer.mode!=='deterministic'||typeof answer.registryVersion!=='string'||!answer.registryVersion||answer.registryVersion.length>128||
  answer.generation!==request.generation||!matches(number,answer.revision)||!time(answer.computedAt)||
  typeof answer.text!=='string'||!answer.text.trim()||answer.text.length>16000||result.version!=='cashneuro-recognition-checkpoint/1'||
  result.status!=='ok'||result.replayed!==false||result.historical!==false||result.understandingCalls!==0||
  result.asOfRevision!==answer.revision||!matches(hex,result.planDigest)||!nativeShape(c))return false;
 return shape(quota,['available','limit','used','remaining','periodStart','resetAt','warning'],['reserved'])&&
  typeof quota.available==='boolean'&&isUInt(quota.used)&&[quota.limit,quota.remaining].every(x=>x===null||isUInt(x))&&
  (!Object.hasOwn(quota,'reserved')||isUInt(quota.reserved))&&[null,80,95,100].includes(quota.warning as number|null)&&
  [quota.periodStart,quota.resetAt].every(x=>x===null||time(x));
}

/** This function binds the already-authenticated importer, not a way to turn
 * an arbitrary JSON or HMAC-looking string into a trusted capture. */
export function nativeBrowserReplayRow(input:{caseId:string;fixtureSha256:string;request:unknown;reply:unknown;journal:unknown;
 execution:unknown;visibleResponseSha256:string;stageJournalSha256:string}):NativeReplayRow|null {
 const {request:raw,reply,journal,execution}=input;
 if(!object(raw)||!object(reply)||!object(reply.answer)||!object(reply.answer.calculation))return null;
 const request={id:raw.httpRequestId,chatId:raw.chatId,chatEpoch:raw.chatEpoch,generation:raw.generation,
  globalRevision:raw.globalRevision,text:raw.text};
 if(!replyShape(reply,request))return null;
 if(!object(journal)||!object(journal.publication)||!object(execution)||
  !Array.isArray(journal.outcomes)||journal.requestState!=='completed'||journal.observedLane!=='local'||
  journal.observedCallReceipts!==0||journal.observedReservations!==0||raw.clock!==reply.answer.computedAt)return invalid();
 const p=journal.publication;
 const resultDigest=publicNativeReplayDigest({reply,staged:{outcomes:journal.outcomes,execution,planDigest:reply.result.planDigest}});
 if(p.version!=='cashneuro-recognition-publication/1'||p.requestId!==reply.id||p.planDigest!==reply.result.planDigest||
  p.sourceDigest!==publicNativeReplayDigest(request.text)||p.resultDigest!==resultDigest||!matches(hex,p.basisDigest)||
  ![input.fixtureSha256,input.visibleResponseSha256,input.stageJournalSha256,p.mac].every(x=>matches(hex,x))||!matches(ref,input.caseId))return invalid();
 return {caseId:input.caseId,turn:1,fixtureSha256:input.fixtureSha256,request:request as PendingTask,reply,
  replyDigest:publicNativeReplayDigest(reply),publicationResultDigest:resultDigest,sourceDigest:String(p.sourceDigest),
  basisDigest:p.basisDigest,visibleResponseSha256:input.visibleResponseSha256,stageJournalSha256:input.stageJournalSha256};
}

function checkedPacket(packet:unknown):NativeReplayPacket {
 if(!shape(packet,['version','target','origin','lane','presentation','turns'])||
   packet.version!==publicNativeReplayVersion||packet.lane!=='authenticated_capture_browser_replay'||packet.presentation!=='NOT_RUN'||
   !targetShape(packet.target)||!shape(packet.origin,['indexSha256','manifestSha256','dataset','datasetSeal'])||
   packet.origin.dataset!=='empty_workspace'||![packet.origin.indexSha256,packet.origin.manifestSha256,packet.origin.datasetSeal].every(x=>matches(hex,x))||
   !Array.isArray(packet.turns)||!packet.turns.length||packet.turns.length>maxTurns)return invalid();
 const cases=new Set(),requests=new Set();
 for(const row of packet.turns){
  if(!shape(row,['caseId','turn','fixtureSha256','request','reply','replyDigest','publicationResultDigest','sourceDigest','basisDigest','visibleResponseSha256','stageJournalSha256'])||
   row.turn!==1||!matches(ref,row.caseId)||cases.has(row.caseId)||!replyShape(row.reply,row.request)||requests.has(row.reply.id)||
   ![row.fixtureSha256,row.replyDigest,row.publicationResultDigest,row.basisDigest,row.visibleResponseSha256,row.stageJournalSha256].every(x=>matches(hex,x))||
   row.replyDigest!==publicNativeReplayDigest(row.reply)||row.sourceDigest!==publicNativeReplayDigest((row.request as PendingTask).text))return invalid();
  cases.add(row.caseId);requests.add(row.reply.id);
 }
 return packet as unknown as NativeReplayPacket;
}

function outsideRepo(p:string){const r=relative(realpathSync(repository),p);return isAbsolute(r)||r==='..'||r.startsWith('..'+sep);}
function privateDirectory(path:string){
 if(!isAbsolute(path)||!outsideRepo(path)||realpathSync(path)!==path||typeof process.getuid!=='function')return invalid();
 const d=lstatSync(path,{bigint:true});
 if(!d.isDirectory()||d.uid!==BigInt(process.getuid())||(d.mode&0o777n)!==0o700n)return invalid();
 return d;
}
export function writePublicNativeReplay(directory:string,target:NativeReplayTarget,origin:NativeReplayPacket['origin'],turns:readonly NativeReplayRow[]){
 const d=privateDirectory(directory);
 const packet=checkedPacket({version:publicNativeReplayVersion,target,origin,lane:'authenticated_capture_browser_replay',presentation:'NOT_RUN',turns});
 const bytes=Buffer.from(JSON.stringify(packet)+'\n'); if(bytes.length>limit)return invalid();
 const path=join(directory,fileName);
 const fd=openSync(path,constants.O_WRONLY|constants.O_EXCL|constants.O_CREAT|constants.O_NOFOLLOW,0o400);
 try{
  const parent=privateDirectory(dirname(realpathSync('/proc/self/fd/'+fd))),saved=fstatSync(fd,{bigint:true});
  if(parent.dev!==d.dev||parent.ino!==d.ino||saved.uid!==d.uid||realpathSync('/proc/self/fd/'+fd)!==path)return invalid();
  writeFileSync(fd,bytes,{flush:true});
 }finally{closeSync(fd);}
 return {turns:turns.length,fileSha256:digest(bytes),presentation:'NOT_RUN' as const};
}

export function readPublicNativeReplay(path:string,pin:string):NativeReplayPacket {
 if(!matches(hex,pin)||!isAbsolute(path)||join(dirname(path),fileName)!==path)return invalid();
 privateDirectory(dirname(path));
 const data=readAcceptanceBytes(path,limit,'PUBLIC_10A_NATIVE_REPLAY_INVALID');
 if(data.canonical!==path||(data.mode&0o777n)!==0o400n||typeof process.getuid!=='function'||data.uid!==BigInt(process.getuid())||digest(data.bytes)!==pin)return invalid();
 const p=checkedPacket(JSON.parse(data.text)), git=(...args:string[])=>execFileSync('git',['-C',repository,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 if(p.target.sha!==git('rev-parse','--verify','HEAD^{commit}')||p.target.tree!==git('rev-parse','--verify','HEAD^{tree}')||
    (['registryHash','semanticHash','planHash','promptHash'] as const).some(key=>p.target[key]!==recognitionWire[key])||
    git('status','--porcelain','--untracked-files=normal'))return invalid();
 return p;
}
