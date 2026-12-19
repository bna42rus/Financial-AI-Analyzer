import {isDeepStrictEqual as same} from 'node:util';
import {roundSignedRatio} from '../../../packages/analyzer/src/calculator-math-core.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {createOperationSelector} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsCatalog} from '../../../packages/finance-core/src/operations.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import type {WidgetResult} from '../../../packages/finance-core/src/overview.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import {bindRecognitionTopCategoryShare,currentRecognitionTopCategoryScope} from './analyzer-recognition-top-category-source.ts';
import type {TopCategoryScope} from './analyzer-recognition-top-category-source.ts';
import {recognitionExpenseCategoryLineage} from './analyzer-recognition-expense-category-lineage.ts';
import type {NextRecognitionStoreContext} from './analyzer-next-store.ts';
import {withOperationsDatasetGraph} from './operations.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';

const msDay=86_400_000,uncategorized='uncategorized',displayVersion='cashneuro-recognition-top-expense-category-share/1';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const digest=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const major=(v:bigint)=>(v<0n?'−':'')+String((abs(v)/100n).toLocaleString('ru-RU'))+(abs(v)%100n?','+String(abs(v)%100n).padStart(2,'0'):'')+' ₽';
const abs=(v:bigint)=>(v<0n?-v:v);
const checkedLabel=(s:string)=>s.length>0&&s.length<=120&&s.trim()===s&&!uuid.test(s)&&!/[\p{Cc}\p{Cf}]/u.test(s);
const labelKey=(s:string)=>s.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
const rangeOf=(s:TopCategoryScope)=>({from:s.period.start,through:new Date(Date.parse(s.period.end)-msDay).toISOString().slice(0,10)});
type Metric=TopCategoryScope['metric'];
type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
type UnavailableReason='source_unproved'|'calendar_unverified'|'partition_unverified'|'coverage_unverified'|'lineage_unverified'|
 'nonpositive_denominator'|'negative_net_group'|'no_named_positive_group'|'display_labels_unverified'|'work_limit';
const unavailable=(reason:UnavailableReason)=>freezeRecognitionValue({status:'unavailable' as const,reason});
type Group=Readonly<{key:string;label:string;amountMinor:string}>;
type Terminal=Readonly<{operationId:string;partId:string;componentId:string|null;allocationId:string|null;key:string;minor:string}>;
type Math=Readonly<{totalMinor:string;topMinor:string;percentageBps:string;top:readonly Group[];uncategorizedMinor?:string}>;
type Partition=Readonly<{
 grouped:WidgetResult;terminals:readonly Terminal[];operationIds:readonly string[];
 assessment:{kind:'domain_ratio';math:Math}|{kind:'undefined_ratio';reason:'nonpositive_denominator'|'negative_net_group'|'no_named_positive_group'};
}>;

/** A pure diagnostic of an already authorized snapshot. `domain_ratio` is
 * arithmetic only, never a proof of complete coverage or a display permit.
 * The common grouping supplies amounts; the terminal scan independently
 * proves membership, conservation, zero and unclassified bucket semantics. */
export function inspectTopCategorySharePartition(scope:TopCategoryScope,rows:OperationRow[],catalog:OperationsCatalog,
 now:Date,timezone:string,budget:RecognitionWorkBudget,readGrouping:typeof calculateWidget=calculateWidget):Partition|null{
 if(rows.length>10_000||catalog.categories.length>1000||!Number.isInteger(scope.topN)||scope.topN<1||scope.topN>50||
  scope.metric!=='expenses'&&scope.metric!=='gross_expenses'||scope.source!=='workspace_ledger'||scope.unit!=='RUB'||
  scope.grouping!=='category'||scope.denominator!=='all_in_same_scope')return null;
 const {metric}=scope,range=rangeOf(scope),select=createOperationSelector(rows,catalog);
 budget.tick(rows.length+catalog.categories.length+1);
 for(const row of rows)budget.tick(row.parts.length);
 const byId=new Map(catalog.categories.map(c=>[c.id,c]));
 if(byId.size!==catalog.categories.length)return null;
 const widget=parseWidget({id:'922d46b8-e6b4-4cca-9fa3-e95ab881ad62',name:'Расходы по категориям',metrics:[metric],
  grouping:'category',filter:range,period:'fixed',comparison:{kind:'none'},topN:scope.topN,chart:'table'});
 const grouped=readGrouping(widget,rows,catalog,{},now,timezone,true,false,select);
 const table=grouped.tablePoints;
 if(!table||table.length>1000||table.length!==grouped.groupCount||!same(grouped.filter,range)||grouped.comparisonFilter!==null||
   Object.hasOwn(grouped,'selectedGroupTotalMinor')||Object.hasOwn(grouped,'undeterminedGroupCount')||
   grouped.tableOffset!==undefined||grouped.tableNextOffset!==undefined||Object.keys(grouped.totals).length!==1)return null;
 const sums=new Map<string,bigint>(),ids=new Set<string>(),seenOperations=new Set<string>(),terminals:Terminal[]=[];
 for(const op of select(range)){
  budget.tick(op.parts.length+1);
  if(!uuid.test(op.id)||seenOperations.has(op.id))return null;
  seenOperations.add(op.id);
  const parts=new Set<string>();
  for(const p of op.parts){
   if(!metricMatches(metric,p,op))continue;
   if(parts.has(p.id))return null;parts.add(p.id);
   const root=p.categoryId===null?undefined:byId.get(p.categoryId),sub=p.subcategoryId===null?undefined:byId.get(p.subcategoryId);
   if(p.categoryId!==null&&(!root||root.parentId!==null||root.role==='income')||
      p.subcategoryId!==null&&(!root||!sub||sub.parentId!==root.id||sub.role==='income'))return null;
   const key=p.categoryId??uncategorized;
   // Native table has zero placeholders for excluded terminal groups. They
   // are verified but are neither positive ranks nor money dependencies.
   const n=p.included?metricAmount(metric,p,op):0n;
   sums.set(key,(sums.get(key)??0n)+n);
   if(p.included){
    if(terminals.length>=4000)return null;
    terminals.push({operationId:op.id,partId:p.id,componentId:p.componentId,allocationId:p.allocationId,key,minor:String(n)});
   }
  }
  if(terminals.at(-1)?.operationId===op.id)ids.add(op.id);
 }
 if(sums.size!==table.length)return null;
 const groups:Group[]=[];let total=0n;
 for(const p of table){
  budget.tick();const n=sums.get(p.key),name=p.key===uncategorized?'Без категории':byId.get(p.key)?.name;
  if(n===undefined||!name||p.label!==name||
   !same(p.values,{[metric]:String(n)})||!same(p.previous,{[metric]:'0'})||p.previousFilter!==null||p.budget!==undefined||p.operationId!==undefined||
   !same(p.filter,{...range,metric,...(p.key===uncategorized?{uncategorized:true}:{categoryIds:[p.key]})}))return null;
  sums.delete(p.key);total+=n;groups.push({key:p.key,label:p.label,amountMinor:String(n)});
 }
 if(grouped.totals[metric]!==String(total)||sums.size)return null;
 const ranked=groups.filter(r=>r.key!==uncategorized&&BigInt(r.amountMinor)>0n).sort((a,b)=>{
  const x=BigInt(a.amountMinor),y=BigInt(b.amountMinor);
  return x>y?-1:x<y?1:a.label.localeCompare(b.label,'ru-RU')||order(a.key,b.key);
 });
 const top=ranked.slice(0,scope.topN),topMinor=top.reduce((p,r)=>p+BigInt(r.amountMinor),0n);
 const reason:Extract<Partition['assessment'],{kind:'undefined_ratio'}>['reason']|null=total<=0n?'nonpositive_denominator':groups.some(g=>BigInt(g.amountMinor)<0n)||topMinor>total?'negative_net_group':
  top.length===0?'no_named_positive_group':null;
 const blank=groups.find(g=>g.key===uncategorized);
 const assessment=reason?{kind:'undefined_ratio' as const,reason}:{kind:'domain_ratio' as const,math:{totalMinor:String(total),topMinor:String(topMinor),
  percentageBps:String(roundSignedRatio(topMinor*10_000n,total)),top,...(blank?{uncategorizedMinor:blank.amountMinor}:{})}};
 return freezeRecognitionValue({grouped,terminals,operationIds:[...ids].sort(),assessment});
}

/** Preserve the actual edge relation separately from presentation rounding. */
export function topCategoryShareDisplayRate(topMinor:bigint,totalMinor:bigint){
 if(topMinor<=0n||totalMinor<=0n||topMinor>totalMinor)return null;
 const bps=roundSignedRatio(topMinor*10_000n,totalMinor),roundedPercentageBps=String(bps);
 const shareKind=topMinor===totalMinor?'exact_full':bps===0n?'below_display_precision':bps===10_000n?'near_full':'rounded_basis_points';
 const share=shareKind==='below_display_precision'?'меньше 0,01%':shareKind==='near_full'?'больше 99,99%, но меньше 100%':
  String(bps/100n)+','+String(bps%100n).padStart(2,'0')+'%';
 return Object.freeze({roundedPercentageBps,shareKind,share} as const);
}

/** Dormant read-only adapter for an existing guarded store context. No C09
 * registration or C10 activation. Potential bank evidence is independently
 * attested by the current store's calendar port, not by the grouped widget,
 * observed totals or a caller-provided `complete` string. */
export async function readRecognitionTopCategoryShare(context:Context,budget:RecognitionWorkBudget){
 const {basis}=context,now=basis.asOf,timezone=basis.timezone,ownerId=basis.ownerId;
 if(typeof now!=='string'||typeof timezone!=='string'||typeof ownerId!=='string')return unavailable('source_unproved');
 try{
  const e=await context.readRecognitionExtraction(budget);
  if(e.status!=='issued')return unavailable('source_unproved');
  const scope=bindRecognitionTopCategoryShare(e.source,basis,budget);
  if(!scope)return unavailable('source_unproved');
  const live=()=>currentRecognitionTopCategoryScope(scope!,e.source,basis),range=rangeOf(scope);
  return await context.within(db=>withOperationsDatasetGraph(db,ownerId,async (dataset,graph)=>{
   if(!live()||dataset.state.generation!==basis.generation||dataset.state.revision!==basis.dataRevision)return unavailable('source_unproved');
   // Only day-precision operations have a proved common date basis here.
   // A conservative envelope catches profile/source-day changes at either edge.
   const start=Date.parse(scope.period.start)-msDay,end=Date.parse(scope.period.end)+msDay;
   for(const op of dataset.operations){
    budget.tick();
    if(op.date.precision==='instant'&&Date.parse(op.date.instant)>=start&&Date.parse(op.date.instant)<end)
     return unavailable('calendar_unverified');
   }
   const observed=inspectTopCategorySharePartition(scope,dataset.operations,dataset.state,new Date(now),timezone,budget);
   if(!observed)return unavailable('partition_unverified');
   if(observed.assessment.kind==='undefined_ratio')return unavailable(observed.assessment.reason);
   const exact=context.readExactLedgerCalendar&&await context.readExactLedgerCalendar(db,range,dataset,
    await readStatementCoverageWithLineage(db,ownerId,dataset,range));
   if(!live())return unavailable('source_unproved');
   const m=exact?.manifest;
   if(exact?.assessment.status!=='reconciled'||!m||m.from!==range.from||m.through!==range.through||
     !digest(m.digest)||m.fileIds.length<1||m.fileIds.length>1000||m.fileIds.some(id=>!uuid.test(id))||new Set(m.fileIds).size!==m.fileIds.length)
    return unavailable('coverage_unverified');
   const dependencies=recognitionExpenseCategoryLineage(observed.operationIds,observed.terminals,graph.links,dataset.state.links,budget);
   if(!dependencies?.length)return unavailable('lineage_unverified');
   const pending=new Set(dependencies),denominator=new Set(observed.operationIds),files=new Set(m.fileIds),manifestFiles=new Set(m.fileIds);
   // Positive direct operands must appear in this signed range; ancillary
   // allocations/returns can refer outside it but must trace to owned actual
   // imports. Until an independent parent-window proof exists, refuse a
   // dependency outside the selected manifest rather than certify it.
   for(const op of dataset.operations){
    budget.tick();
    if(!pending.delete(op.id))continue;
    const source=op.imports??[];
    budget.tick(source.length);
    if(!source.some(i=>manifestFiles.has(i.fileId)))return unavailable(denominator.has(op.id)?'coverage_unverified':'lineage_unverified');
    for(const i of source){if(!uuid.test(i.fileId))return unavailable('lineage_unverified');files.add(i.fileId);}
    if(files.size>1000)return unavailable('lineage_unverified');
   }
   if(pending.size||!live())return unavailable('lineage_unverified');
   const math=observed.assessment.math,metric:Metric=scope.metric;
   const rate=topCategoryShareDisplayRate(BigInt(math.topMinor),BigInt(math.totalMinor));
   if(!rate)return unavailable('partition_unverified');
   // A selected hidden/unsafe label is not a public label. Deny the result
   // instead of pretending that group's money didn't exist or ranking a different one.
   const categories=new Map(dataset.state.categories.map(c=>[c.id,c]));
   const normalCounts=new Map<string,number>();
   for(const g of observed.grouped.tablePoints??[]){
    budget.tick();const name=labelKey(g.label);normalCounts.set(name,(normalCounts.get(name)??0)+1);
   }
   const groups=[];
   for(const [index,{key,label,amountMinor}] of math.top.entries()){
    if(!categories.has(key)||categories.get(key)!.hidden||!checkedLabel(label))return unavailable('display_labels_unverified');
    groups.push({rank:index+1,label,amountMinor,sameDisplayName:(normalCounts.get(labelKey(label))??0)>1});
   }
   const display=freezeRecognitionValue({version:displayVersion,metric,unit:scope.unit,...range,requestedCount:scope.topN,
    actualCount:math.top.length,topMinor:math.topMinor,totalMinor:math.totalMinor,roundedPercentageBps:rate.roundedPercentageBps,
    shareKind:rate.shareKind,...(math.uncategorizedMinor!==undefined?{uncategorizedMinor:math.uncategorizedMinor}:{}),groups,
    text:`Доля крупнейших категорий: ${rate.share}. В выбранных категориях ${major(BigInt(math.topMinor))} из ${major(BigInt(math.totalMinor))} всех ${metric==='expenses'?'чистых':'валовых'} учтённых расходов за ${range.from} – ${range.through}, включая расходы без категории в общем итоге.`});
   return freezeRecognitionValue({status:'ready' as const,display,sourceFrame:scope.frame,
    provenance:{terminalDigest:recognitionDigest(observed.terminals),windowDigest:m.digest,transactions:dependencies,
     attestedStatementFiles:[...manifestFiles].sort(),retirementStatementFiles:[...files].sort()}});
  }));
 }catch(error){if(error instanceof RecognitionWorkLimit)return unavailable('work_limit');throw error;}
}
