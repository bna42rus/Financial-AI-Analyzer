import type {PoolClient} from 'pg';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {allocationParents} from '../../../packages/finance-core/src/allocation-graph.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import type {Link} from '../../../packages/finance-core/src/model.ts';
import {operationPartMatches} from '../../../packages/finance-core/src/operations.ts';
import type {OperationRow,OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {operationDatesId,readOperationDateSources,verifiedOperationDatesDay} from './analyzer-recognition-operation-dates-read.ts';
import {pgRevision} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {withOperationsDatasetGraph} from './operations.ts';

export type RefundOriginWindow=Readonly<{from:string;through:string}>;
export type RefundOriginScope=Readonly<{purchase:RefundOriginWindow;refund:RefundOriginWindow;today:string}>;
export const refundOriginMinor=/^[1-9][0-9]{0,62}$(?![\s\S])/u;
const inWindow=(day:string,period:RefundOriginWindow)=>day>=period.from&&day<=period.through;
function calendar(row:OperationRow,period:RefundOriginWindow,today:string,timezone:string):{kind:'exact';day:string}|{kind:'outside'|'unverified'}{
 const date=row.date,day=operationDay(date);
 if(date.precision==='instant'){
  const instant=new Date(date.instant),profile=profileCalendar(instant,timezone).currentDate;
  if(date.sourceOffsetMinutes==null||row.reviewReasons.includes('source_timezone_conflict')){
   const floor=new Date(instant.getTime()-86_400_000).toISOString().slice(0,10),ceiling=new Date(instant.getTime()+86_400_000).toISOString().slice(0,10);
   return {kind:floor<=period.through&&ceiling>=period.from?'unverified':'outside'};
  }
  if(!inWindow(day,period)&&!inWindow(profile,period))return {kind:'outside'};
  if(day!==profile)return {kind:'unverified'};
 }else if(!inWindow(day,period))return {kind:'outside'};
 if(!verifiedOperationDatesDay(day)||day>today||row.reviewReasons.includes('source_timezone_conflict'))return {kind:'unverified'};
 return inWindow(day,period)?{kind:'exact',day}:{kind:'outside'};
}

/** Select one effective current expense reduction from the shared terminal
 * graph. Neither a similar amount nor an uncommitted link is proof. */
export async function readRecognitionRefundOrigin(db:PoolClient,ownerId:string,scope:RefundOriginScope,basis:JsonObject,budget:RecognitionWorkBudget){
 const {timezone,dataRevision,generation}=basis;
 if(basis.ownerId!==ownerId||typeof timezone!=='string'||typeof generation!=='string'||!pgRevision(dataRevision))return null;
 const gross:OperationsFilter={metric:'gross_expenses',calendarBasis:'operation',...scope.purchase};
 const returns:OperationsFilter={metric:'refunds',calendarBasis:'operation',...scope.refund};
 return withOperationsDatasetGraph(db,ownerId,async (dataset,graph)=>{
  if(dataset.state.generation!==generation||dataset.state.revision!==dataRevision||dataset.operations.length>4000||graph.links.length>4000)return null;
  budget.tick(dataset.operations.length+graph.links.length+dataset.state.links.length+1);
  const byId=new Map(dataset.operations.map(row=>[row.id,row])),active=new Set(dataset.state.links.filter(l=>l.active).map(l=>l.id));
  const byLink=new Map(graph.links.filter(l=>l.status==='confirmed'&&active.has(l.id)).map(l=>[l.id,l]));
  if(byLink.size!==active.size||byId.size!==dataset.operations.length)return null;
  let choice:{edge:Link;part:OperationRow['parts'][number];purchaseDay:string;refundDay:string}|undefined;
  for(const edge of byLink.values()){
   if(edge.kind!=='refund')continue;
   const refund=byId.get(edge.sourceId),purchase=byId.get(edge.targetId);
   if(!refund||!purchase)return null;
   if(purchase.classification.kind.value!=='purchase'||!purchase.parts.some(p=>p.included&&operationPartMatches(p,purchase,gross)))continue;
   const terminal=refund.parts.filter(p=>p.allocationId===edge.id&&p.included&&p.basis.includes(edge.id)&&
    p.basis.includes(edge.targetId)&&operationPartMatches(p,refund,returns));
   budget.tick(refund.parts.length+purchase.parts.length+1);
   if(!terminal.length)continue;
   const p=calendar(purchase,scope.purchase,scope.today,timezone),r=calendar(refund,scope.refund,scope.today,timezone);
   if(p.kind==='outside'||r.kind==='outside')continue;
   if(p.kind!=='exact'||r.kind!=='exact'||p.day>r.day||choice||terminal.length!==1||
    !refundOriginMinor.test(terminal[0]!.amountMinor)||terminal[0]!.amountMinor!==edge.amountMinor||
    purchase.reviewReasons.includes('possible_duplicate')||refund.reviewReasons.includes('possible_duplicate'))return null;
   choice={edge,part:terminal[0]!,purchaseDay:p.day,refundDay:r.day};
  }
  if(!choice)return null;
  const {edge,part,purchaseDay,refundDay}=choice,dependencies=new Set<string>(),links=new Map<string,Link>(),todo=new Set([edge.id]);
  for(const id of todo){
   budget.tick();const l=byLink.get(id);
   if(!l||todo.size>32||!operationDatesId.test(id))return null;
   links.set(id,l);dependencies.add(l.sourceId);dependencies.add(l.targetId);
   if(dependencies.size>32)return null;
   for(const parent of allocationParents(l))todo.add(parent);
  }
  const transactions=[...dependencies].sort();
  if(transactions.length<2||transactions.some(id=>!operationDatesId.test(id)))return null;
  const sources=await readOperationDateSources(db,ownerId,transactions,budget);
  if(!sources||sources.size!==transactions.length)return null;
  const statements=[...new Set(transactions.flatMap(id=>sources.get(id)!.flatMap(s=>s.fileId?[s.fileId]:[])))].sort();
  if(statements.length>100)return null;
  const value={purchaseDay,refundDay,reductionMinor:part.amountMinor};
  const sourceFactDigest=recognitionDigest({value,edges:[...links.values()].sort((a,b)=>a.id.localeCompare(b.id)),part,
   sources:transactions.map(id=>[id,sources.get(id)!]),statements});
  return freezeRecognitionValue({value,sourceFactDigest,transactions,statements});
 });
}
