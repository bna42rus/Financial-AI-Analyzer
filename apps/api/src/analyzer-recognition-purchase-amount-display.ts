import {validPurchaseAmountList} from './analyzer-recognition-purchase-amount-list.ts';
import {isDeepStrictEqual as same} from 'node:util';
import {registryVersion,readCapability} from '../../../packages/analyzer/src/registry.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';
import {purchaseAmountAdapterVersion} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

const object=(x:JsonValue|undefined):x is JsonObject=>!!x&&typeof x==='object'&&!Array.isArray(x);
const minor=(x:unknown):x is string=>typeof x==='string'&&/^(?:0|[1-9][0-9]{0,20})$/u.test(x);
const sumMinor=(x:unknown):x is string=>typeof x==='string'&&/^(?:0|-?[1-9][0-9]{0,23})$(?![\s\S])/u.test(x);
const digest=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
const labels:Readonly<Record<string,string>>={gt:'больше',gte:'не меньше',eq:'ровно',lt:'меньше',lte:'не больше'};
const fmt=(x:string)=>{const n=BigInt(x),a=n<0n?-n:n;return (n<0n?'−':'')+(a/100n).toLocaleString('ru-RU')+(a%100n?','+(a%100n).toString().padStart(2,'0'):'')+' ₽';};
export const purchaseAmountNodeId='ledger-purchase-amount';
/** A signed single-root receipt is not a generic answer object. Reconstruct the
 * closed public projection from source plan and check the same operation-unit
 * threshold on the canonical read. Never expose a row capability or chat Ref. */
export function purchaseAmountAnswer(s:NextRecognitionStaged,expected?:VerifiedRecognitionNode,
 expectedView?:'purchase_list'|'purchase_sum'):Answer|null{
 const o=s.outcomes.length===1?s.outcomes[0]:undefined,n=o?.nodes?.length===1?o.nodes[0]:undefined,e=s.execution;
 const root=e?.outputs.length===1?e.outputs[0]:undefined,output=root?.outputs.length===1?root.outputs[0]:undefined;
 if(!e||!s.planDigest||!n||expected&&!same(expected,n)||o?.id!==purchaseAmountNodeId||o.status!=='semantic_ready'||
  n.id!==purchaseAmountNodeId||root?.id!==n.id||n.proof!=='true'||n.action!=='compute'||n.subject!=='report'||n.operation!=='sum'||
  !n.visible||n.internal||n.blocked||!(same(n.parameters,{'analysis.metric':'expenses'})||
   same(n.parameters,{'analysis.metric':'expenses','analysis.grouping':'operation'}))||!same(n.requestedOutputs,['result.display'])||
  output?.key!=='result.display'||!object(n.conditions?.rows)||!Array.isArray(n.conditions.rows.and)||n.conditions.rows.and.length!==3)return null;
 const [periodRow,kindRow,amount]=n.conditions.rows.and;
 if(!object(periodRow)||periodRow.field!=='period'||periodRow.op!=='eq'||!object(periodRow.value)||
  !same(kindRow,{field:'kind',op:'eq',value:'purchase'})||!object(amount)||amount.field!=='operationAmount'||
  typeof amount.op!=='string'||!Object.hasOwn(labels,amount.op)||!object(amount.value)||!minor(amount.value.minor)||
  !same(amount.value,{basis:'absolute_operation',unit:'RUB',minor:amount.value.minor}))return null;
 const {start,end}=periodRow.value,op=amount.op,m=amount.value.minor;
 const grouping=n.parameters?.['analysis.grouping']==='operation'?'operation':'none';
 if(typeof start!=='string'||typeof end!=='string'||end<=start)return null;
 if(!same(n,{id:purchaseAmountNodeId,action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',
  parameters:n.parameters,requestedOutputs:['result.display'],conditions:{rows:{and:[
   {field:'period',op:'eq',value:{start,end}},{field:'kind',op:'eq',value:'purchase'},
   {field:'operationAmount',op,value:{basis:'absolute_operation',unit:'RUB',minor:m}}]}}})||
  !same(e.nodeStates,[[n.id,root.status]])||e.status!==root.status)return null;

 try{
  dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});
  const through=new Date(Date.parse(end)-86400000).toISOString().slice(0,10),b=BigInt(m);
  const scope='Покупки, учтённые в расходах, с суммой операции '+labels[op]+' '+fmt(m)+' за '+start+' – '+through+'.';
  const f=output.fact;
  if(f.quality==='unavailable'){
   if(e.status!=='unavailable')return null;
   if(grouping==='operation'&&expectedView!=='purchase_sum'&&same(f,{quality:'unavailable',reason:'ledger_purchase_list_unavailable'}))
    return {registryVersion,mode:'unavailable',text:scope+' Полный список покупок не подтверждён.'};
   if(grouping==='none'&&expectedView!=='purchase_list'&&same(f,{quality:'unavailable',reason:'ledger_unverified_zero'}))
    return {registryVersion,mode:'unavailable',text:scope+' Полнота выписок не подтверждена. Нулевую сумму подтвердить нельзя.'};
   return null;
  }
  const p=f.provenance,exact=f.quality==='exact';
  if(e.status!==(exact?'ok':'partial')||f.referenceEligible||f.type!=='display_result'||f.role!=='display'||p.stepId!==n.id||
   p.planDigest!==s.planDigest||p.registryHash!==recognitionWire.registryHash||!digest(p.inputDigest)||
   p.encoding!=='minor_integer_string'||!('producer' in f)||f.producer!==n.id||!('output' in f)||f.output!=='result.display'||
   !('basisDigest' in f)||f.basisDigest!==p.basisDigest||p.source!=='workspace_ledger'||p.owner!=='ledger'||p.scope!=='known_workspace_accounts'||p.metric!=='expenses'||
   p.locator!=='ledger.operation_amount_display/1'||p.flow!=='purchase_amount_threshold'||p.unit!=='RUB'||
   p.purchaseAmountAdapter!==purchaseAmountAdapterVersion||!same(p.amountPredicate,amount)||!same(p.period,{start,end})||
   !digest(p.dependencyDigest)||!digest(p.metricContributorsDigest)||exact&&!digest(p.coverageManifestDigest)||
   !object(p.coverage)||p.coverage.from!==start||p.coverage.through!==through||exact!==(p.coverage.status==='reconciled')||
   !object(f.value)||!object(f.value.analysis))return null;
  const filter={from:start,through,kind:'purchase',amountBasis:'absolute_operation',
   ...(['gt','gte','eq'].includes(op)?{amountFrom:String(op==='gt'?b+1n:b)}:{}),
   ...(['lt','lte','eq'].includes(op)?{amountThrough:String(op==='lt'?b-1n:b)}:{})};
  const query=readCapability.parse({name:'query_finances',grouping,comparison:'none',metric:'expenses',filter});
  const a=f.value.analysis,count=a.count,sum=a.sum;
  if(!same(query,f.value.query)||p.queryDigest!==recognitionDigest(query)||!sumMinor(sum)||typeof count!=='number'||!Number.isSafeInteger(count)||count<0||count===0&&sum!=='0'||
   !exact&&(!count||sum==='0')||!same(a,{version:'cashneuro-analysis/1',statistic:'sum',unit:'money',value:sum,sum,count,
   mean:null,median:null,minimum:null,maximum:null,notes:exact?[]:['Полнота выписок не подтверждена; учтены только известные операции.']}))return null;
  const view=p.purchaseAmountView;
  if((view!=='purchase_list'&&view!=='purchase_sum')||expectedView&&expectedView!==view||
   !same(Object.keys(f.value).sort(),view==='purchase_list'?['analysis','purchaseList','query']:['analysis','query']))return null;
  if(view==='purchase_list'){
   if(!exact||!digest(p.metricContributorsDigest)||!digest(p.coverageManifestDigest)||
    typeof p.metricContributorsDigest!=='string'||typeof p.coverageManifestDigest!=='string')return null;
   const list=f.value.purchaseList;
   if(!validPurchaseAmountList(list,{query,period:{start,end},totalMinor:sum,count,selectionDigest:p.metricContributorsDigest,windowDigest:p.coverageManifestDigest}))return null;
   const rows=list.rows.map(({day,purchaseMinor,expenseMinor})=>({day,purchaseMinor,expenseMinor}));
   const summary=' Расходы: '+fmt(sum)+'. Покупок: '+count+'.';
   // Only day and amounts are exported. No id, detail action, historical recipe, merchant or source data.
   return {registryVersion,mode:'deterministic',purchaseList:{version:list.version,rows,count,totalMinor:sum},
    text:scope+summary};
  }
  if(grouping!=='none'||Object.hasOwn(f.value,'purchaseList'))return null;
  return {registryVersion,mode:'deterministic',text:scope+(exact?'':' Полнота выписок не подтверждена; учтены только известные операции.')+
   ' Сумма расходов: '+fmt(sum)+'. Количество: '+count+'.'};
 }catch{return null;}
}

/** Independently bind persisted dependencies and the exact signed window
 * to the same in-plan fact. The publication MAC authenticates the whole
 * record; this check prevents a different, valid input set being signed. */
export function verifiesPurchaseAmountDependencies(staged:NextRecognitionStaged,ids:readonly string[],files:readonly string[],
 windows:ReadonlyArray<Readonly<{digest:string;fileIds:readonly string[];from:string;through:string}>>|undefined,
 basisDigest:string,dataRevision:string,accessRevision:string):boolean{
 const fact=staged.execution?.outputs[0]?.outputs[0]?.fact;
 if(!fact)return false;
 if(fact.quality==='unavailable')return ids.length===0&&files.length===0&&!windows?.length;
 const p=fact.provenance,coverage=p.coverage;
 if(!object(coverage)||p.basisDigest!==basisDigest||p.dataRevision!==dataRevision||p.accessRevision!==accessRevision||
  p.dependencyDigest!==recognitionDigest([...new Set(ids)].sort())||files.length!==new Set(files).size)return false;
 if(fact.quality==='partial')return !windows?.length&&!Object.hasOwn(p,'coverageManifestDigest');
 const m=windows?.length===1?windows[0]:undefined;
 return !!m&&m.fileIds.length>0&&m.fileIds.every(id=>files.includes(id))&&m.digest===p.coverageManifestDigest&&
  m.from===coverage.from&&m.through===coverage.through;
}
