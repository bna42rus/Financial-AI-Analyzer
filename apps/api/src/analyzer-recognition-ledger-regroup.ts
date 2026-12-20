import {isDeepStrictEqual as same} from 'node:util';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {merchantLedgerDisplayLocator,recognitionLedgerCategoryMetadata} from './analyzer-recognition-ledger-category.ts';
import {ledgerRefreshParentPin,ledgerRefreshSameReadBasis} from './analyzer-recognition-ledger-refresh.ts';
import type {NextRecognitionStaged,RecognitionLedgerHead} from './analyzer-next-store.ts';
import {readRecognitionLedgerRows} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

export const ledgerMerchantRegroupRoot='ledger-merchant-regroup';
export const ledgerMerchantSlot='analysis.grouping';
const space=String.raw`[ \t\u00a0\u202f]+`;
const command=String.raw`(?:разбей(?:те)?|разложи(?:те)?|сгруппируй(?:те)?|покажи(?:те)?)`;
const target=`(?:(?:ту${space}же|эту|указанную)${space}сумму|(?:тот${space}же|этот|предыдущий)${space}(?:итог|отч[её]т)|те${space}же${space}расходы)`;
const dimension=`по${space}(?:магазинам|мерчантам)`;
const request=new RegExp('^'+space.replace('+','*')+'(?<lead>(?:а'+space+')?(?:теперь'+space+')?'+
 '(?:(?:'+command+')(?:'+space+'(?<target>'+target+'))?'+space+')?)(?<dimension>'+dimension+')[.!?]?'+space.replace('+','*')+'$','diu');

export function ledgerMerchantRegroupSource(text:string){
 if(text.length>112||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 const matches=request.exec(text),s=matches?.indices?.groups;
 if(!s?.lead||s.lead[0]===s.lead[1]||!s.dimension)return null;
 return {lead:{start:s.lead[0],end:s.lead[1]},target:s.target?{start:s.target[0],end:s.target[1]}:undefined,
  dimension:{start:s.dimension[0],end:s.dimension[1]}};
}

export type RecognitionMerchantPopulation=Readonly<{partitionDigest:string;transactionsDigest:string;statementFilesDigest:string}>;
export function ledgerMerchantPopulation(quality:unknown,status:unknown,value:unknown,count:unknown){
 if((quality!=='exact'&&quality!=='partial')||
    (quality==='exact'?status!=='reconciled':status!=='partial'&&status!=='unverified')||
    typeof value!=='string'||!/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u.test(value)||
    typeof count!=='number'||!Number.isSafeInteger(count)||count<0||
    value!=='0'&&count===0||quality==='partial'&&value==='0')return null;
 return recognitionDigest({quality,status,value,count});
}
export function ledgerMerchantRegroupKeepsBasis(parent:JsonObject,child:JsonObject){
 return !!ledgerRefreshParentPin(child)&&ledgerRefreshSameReadBasis(parent,child)&&parent.dataRevision===child.dataRevision;
}

export function hasLedgerMerchantRegroup(staged:NextRecognitionStaged){
 return staged.outcomes.some(o=>o.nodes?.some(n=>n.id===ledgerMerchantRegroupRoot))||
  !!staged.execution?.outputs.some(row=>row.id===ledgerMerchantRegroupRoot);
}

/** C10 accepts a fresh partition only over the same authenticated population.
 * No value is taken from the old answer; an in-process sealed digest declares
 * equality of scope, aggregate, count, quality and both existing lineages. */
export function ledgerMerchantRegroupKeepsPopulation(staged:NextRecognitionStaged,recipe:RecognitionLedgerHead,
 lineage:Readonly<{transactionsDigest:string;statementFilesDigest:string;hasDependencies:boolean}>){
 const population=recipe.merchantRegroup,branch=staged.outcomes[0],node=branch?.nodes?.[0],execution=staged.execution,root=execution?.outputs[0];
 if(!population||recipe.bankId||!staged.planDigest||staged.outcomes.length!==1||branch?.status!=='semantic_ready'||
  branch.nodes?.length!==1||!node||node.id!==ledgerMerchantRegroupRoot||node.proof!=='true'||node.visible!==true||
  node.internal||node.variant||node.blocked||node.action!=='compute'||node.subject!=='report'||node.operation!=='sum'||
  !same(node.requestedOutputs,[recognitionResultKey])||!same(node.parameters,{'analysis.metric':recipe.metric,[ledgerMerchantSlot]:'merchant'})||
  !node.conditions||Object.keys(node.conditions).length!==1||!execution||execution.outputs.length!==1||
  root?.id!==node.id||root.status!==execution.status||root.outputs.length!==1||root.outputs[0]?.key!==recognitionResultKey||
  execution.metrics.invocations!==1||execution.metrics.materializations!==0||!same(execution.nodeStates,[[node.id,execution.status]]))return false;
 const read=readRecognitionLedgerRows(node.conditions.rows);
 if(!read||read.bank||!same(read.period,recipe.period))return false;
 const output=root.outputs[0],fact=output.fact;
 if(execution.status==='unavailable')return fact.quality==='unavailable'&&!lineage.hasDependencies;
 if(execution.status!=='ok'&&execution.status!=='partial'||fact.quality==='unavailable'||
    fact.quality!==(execution.status==='ok'?'exact':'partial')||fact.provenance.locator!==merchantLedgerDisplayLocator||
    !same(fact.provenance.period,recipe.period)||fact.provenance.dependencyDigest!==lineage.transactionsDigest)return false;
 const observed=recognitionLedgerCategoryMetadata(output,'merchant');
 return !!observed&&observed.display.metric===recipe.metric&&
  ledgerMerchantPopulation(fact.quality,observed.display.sourceCoverage,observed.display.totalMinor,observed.analysis.count)===population.partitionDigest&&
  lineage.transactionsDigest===population.transactionsDigest&&lineage.statementFilesDigest===population.statementFilesDigest;
}
