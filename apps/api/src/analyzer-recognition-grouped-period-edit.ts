import {isDeepStrictEqual as same} from 'node:util';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionLedgerCategoryMetadata} from './analyzer-recognition-ledger-category.ts';
import {readRecognitionLedgerRows} from './analyzer-recognition-read-contract.ts';
import type {NextRecognitionStaged,RecognitionLedgerHead} from './analyzer-next-store.ts';

export const groupedLedgerPeriodEditRoot='ledger-grouped-period-edit';
type Period=RecognitionLedgerHead['period'];
type Shape=Pick<NextRecognitionStaged,'outcomes'|'execution'|'planDigest'>;
export function isRecognitionGroupedPeriodEdit(staged:Shape){
  return staged.outcomes.some(o=>o.nodes?.some(n=>n.id===groupedLedgerPeriodEditRoot))||
    !!staged.execution?.outputs.some(row=>row.id===groupedLedgerPeriodEditRoot);
}
function decode(staged:Shape){
  const branch=staged.outcomes[0],node=branch?.nodes?.[0],execution=staged.execution,root=execution?.outputs[0];
  const output=root?.outputs[0],fact=output?.fact,dim=node?.parameters?.['analysis.grouping'],metric=node?.parameters?.['analysis.metric'];
  if(!staged.planDigest||staged.outcomes.length!==1||branch?.status!=='semantic_ready'||branch.nodes?.length!==1||
    !node||node.id!==groupedLedgerPeriodEditRoot||node.proof!=='true'||node.visible!==true||node.internal||node.variant||node.blocked||
    node.action!=='compute'||node.subject!=='report'||node.operation!=='sum'||!same(node.requestedOutputs,[recognitionResultKey])||
    !node.conditions||Object.keys(node.conditions).length!==1||!(metric==='expenses'||metric==='income')||
    !(dim==='category'||dim==='merchant')||!same(node.parameters,{'analysis.metric':metric,'analysis.grouping':dim})||
    !execution||execution.outputs.length!==1||root?.id!==node.id||root.status!==execution.status||root.outputs.length!==1||
    !output||output.key!==recognitionResultKey||!fact||execution.metrics.invocations!==1||execution.metrics.materializations!==0||
    !same(execution.nodeStates,[[node.id,execution.status]]))return null;
  const rows=readRecognitionLedgerRows(node.conditions.rows);
  if(!rows||rows.bank)return null;
  const {start,end}=rows.period;
  const label=(metric==='expenses'?'Расходы':'Доходы')+(dim==='merchant'?' по продавцам':' по категориям');
  const lead=label+' за период с '+start+' до '+end+' (не включая). ';
  if(execution.status==='unavailable'){
    if(fact.quality!=='unavailable')return null;
    const answer:Answer={registryVersion,mode:'unavailable',text:lead+'Недостаточно данных для разбивки. Неизвестный итог не заменён нулём.'};
    return {period:rows.period,dim,metric,answer,fact};
  }
  if((execution.status!=='ok'&&execution.status!=='partial')||fact.quality!==(execution.status==='ok'?'exact':'partial')||
    fact.producer!==node.id||fact.output!==recognitionResultKey||
    !same(fact.provenance.period,rows.period)||fact.provenance.metric!==metric)return null;
  const observed=dim==='category'?recognitionLedgerCategoryMetadata(output,'category'):recognitionLedgerCategoryMetadata(output,'merchant');
  if(!observed||observed.display.metric!==metric)return null;
  const {query,analysis,display}=observed,groups=display.groups.map(g=>g.label+': '+factDisplay(g.amountMinor,'money')).join('; ');
  const total=fact.quality==='exact'?'Итог по сверенным выпискам: ':'Итог по известным операциям: ';
  const answer:Answer={registryVersion,mode:'deterministic',query,analysis,followUp:true,
    ...(display.version==='cashneuro-category-ledger-display/1'?{categoryGroups:display}:{merchantGroups:display}),
    text:lead+total+factDisplay(display.totalMinor,'money')+'. '+(groups?groups+'. ':'')+analysis.notes.join(' ')};
  return {period:rows.period,dim,metric,answer,fact};
}

export const recognitionGroupedPeriodEditAnswer=(staged:Shape):Answer|null=>decode(staged)?.answer??null;

/** The target is independently parsed from the signed child's original.
 * The old recipe carries structure only, never amounts or population equality. */
export function verifiesRecognitionGroupedPeriodEdit(staged:Shape,parent:RecognitionLedgerHead,target:Period,
  stamps:Readonly<{basisDigest:string;dataRevision:string;accessRevision:string;registryHash:string;transactionsDigest:string;hasDependencies:boolean}>){
  const child=decode(staged);
  if(!child||!parent.groupedDimension||parent.bankId||child.metric!==parent.metric||child.dim!==parent.groupedDimension||
    same(target,parent.period)||!same(target,child.period))return false;
  const fact=child.fact;
  if(fact.quality==='unavailable')return !stamps.hasDependencies;
  const p=fact.provenance;
  return fact.basisDigest===stamps.basisDigest&&p.basisDigest===stamps.basisDigest&&p.planDigest===staged.planDigest&&
    p.registryHash===stamps.registryHash&&p.dataRevision===stamps.dataRevision&&p.accessRevision===stamps.accessRevision&&
    p.dependencyDigest===stamps.transactionsDigest&&p.stepId===groupedLedgerPeriodEditRoot;
}
