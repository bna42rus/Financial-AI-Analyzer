import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionLedgerHead,NextRecognitionStaged} from './analyzer-next-store.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope,readRecognitionLedgerRows} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';

export const ledgerRefreshRoot='ledger-refresh';
export const ledgerRefreshDepthLimit=8;
const space=String.raw`[ \t\u00a0\u202f]+`;
const refresh=String.raw`(?:обнови(?:те)?|пересчитай(?:те)?|заново`+space+String.raw`посчитай(?:те)?|повтори(?:те)?)`;
const target=String.raw`(?:(?:этот|тот`+space+String.raw`же|предыдущий|последний|сохран[её]нный)`+space+String.raw`)?(?:расч[её]т|отч[её]т|анализ|ответ)`;
const fresh=['по'+space+'(?:актуальным|текущим)'+space+'данным',
 'с'+space+'(?:актуальными|текущими)'+space+'данными',
 'на'+space+'(?:актуальных|текущих)'+space+'данных'].join('|');
const request=new RegExp('^'+space.replace('+','*')+'(?:а'+space+')?(?<command>'+refresh+')'+space+'(?<target>'+target+')'+
 '(?:'+space+'(?<fresh>'+fresh+'))?[.!?]?'+space.replace('+','*')+'$','diu');
export function ledgerRefreshSourceSpans(text:string){
 if(text.length>160||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 const m=request.exec(text),g=m?.indices?.groups;
 // A bare repeat could mean redisplay. Only an explicit current-data
 // modifier turns it into this execution; never treat it as cache approval.
 if(!g?.command||!g.target||/^повтори/iu.test(m?.groups?.command??'')&&!g.fresh)return null;
 return {command:{start:g.command[0],end:g.command[1]},target:{start:g.target[0],end:g.target[1]},
  fresh:g.fresh?{start:g.fresh[0],end:g.fresh[1]}:undefined};
}
export function ledgerRefreshParentPin(basis:JsonObject){
 const pin={version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac};
 return isRecognitionCheckpoint(pin)?pin:null;
}
/** Refresh may advance only the observation time and data revision. It uses
 * no prior values as operands, and never copies a filter from the request. */
export function ledgerRefreshSameReadBasis(parent:JsonObject,child:JsonObject){
 return [parent,child].every(b=>b.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(b)&&
  pgRevision(b.dataRevision)&&pgRevision(b.erasureRevision)&&b.certificate===recognitionDigest(null)&&
  typeof b.asOf==='string'&&Number.isFinite(Date.parse(b.asOf)))&&
  ['ownerId','generation','chatId','chatEpoch','accessRevision','globalRevision','globalSnapshotDigest','erasureRevision',
   'timezone','anchorAt','periodStart','registryHash','registryVersion','policyVersion'].every(k=>parent[k]===child[k])&&
  BigInt(parent.dataRevision as string)<=BigInt(child.dataRevision as string)&&Date.parse(parent.asOf as string)<=Date.parse(child.asOf as string);
}

export function hasLedgerRefresh(staged:NextRecognitionStaged){
 return staged.outcomes.some(o=>o.nodes?.some(n=>n.id===ledgerRefreshRoot))||
  !!staged.execution?.outputs.some(row=>row.id===ledgerRefreshRoot);
}
export function ledgerRefreshKeepsRecipe(staged:NextRecognitionStaged,recipe:RecognitionLedgerHead){
 const branch=staged.outcomes[0],node=branch?.nodes?.[0],execution=staged.execution,output=execution?.outputs[0];
 if(!staged.planDigest||staged.outcomes.length!==1||branch?.status!=='semantic_ready'||branch.nodes?.length!==1||
  !node||node.id!==ledgerRefreshRoot||node.proof!=='true'||node.visible!==true||node.internal||node.variant||node.blocked||
  node.action!=='compute'||node.subject!=='report'||node.operation!=='sum'||!same(node.requestedOutputs,['report.total'])||
  !same(node.parameters,{'analysis.metric':recipe.metric})||!node.conditions||Object.keys(node.conditions).length!==1||
  !execution||execution.outputs.length!==1||output?.id!==node.id||output.status!==execution.status||output.outputs.length!==1||
  output.outputs[0]?.key!=='report.total'||execution.metrics.invocations!==1||execution.metrics.materializations!==0||
  !same(execution.nodeStates,[[node.id,execution.status]]))return false;
 const read=readRecognitionLedgerRows(node.conditions.rows);
 return !!read&&read.bank===recipe.bankId&&same(read.period,recipe.period);
}
