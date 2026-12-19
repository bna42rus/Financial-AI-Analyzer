import {allocationParents,transformsAllocationTarget} from '../../../packages/finance-core/src/allocation-graph.ts';
import type {Link} from '../../../packages/finance-core/src/model.ts';
import type {ExpenseCategoryTerminal} from '../../../packages/analyzer/src/analysis.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';

const endpoint=(operationId:string,componentId:string|null,allocationId:string|null)=>[operationId,allocationId??componentId,allocationId?'allocation':'base'].join('/');
/** Trace effects from the terminal operands that actually entered the sum.
 * Do not use undirected graph connectivity: a rejected relationship, or an
 * excluded refund merely targeting a counted purchase, contributes nothing.
 * Active generators and effects consuming that exact endpoint do matter,
 * e.g. a matched refund inherits its target, and a matched remainder depends
 * on any active allocation deducted from it. Follow only allocation parents. */
export function recognitionExpenseCategoryLineage(operationIds:readonly string[],terminals:readonly ExpenseCategoryTerminal[],
 links:readonly Link[],active:readonly Readonly<{id:string;active:boolean}>[],budget:RecognitionWorkBudget):string[]|null{
 if(!terminals.length||terminals.length>4000)return null;
 budget.tick(operationIds.length+active.length+1);
 const ids=new Set(operationIds),dependencies=new Set(ids),witnessed=new Set<string>(),roots=new Set<string>();
 if(ids.size!==operationIds.length||!ids.size||ids.size>1000)return null;
 const authoritative=new Set(active.filter(l=>l.active).map(l=>l.id));
 const byId=new Map<string,Link>(),effects=new Map<string,string[]>();
 const put=(key:string,id:string)=>{const all=effects.get(key);if(all)all.push(id);else effects.set(key,[id]);};
 for(const row of links){
  budget.tick();
  if(!authoritative.has(row.id))continue;
  if(row.status!=='confirmed'||byId.has(row.id))return null;
  byId.set(row.id,row);
  put(endpoint(row.sourceId,row.sourceComponentId,row.sourceAllocationId??null),row.id);
  if(transformsAllocationTarget(row.kind))put(endpoint(row.targetId,row.targetComponentId,row.targetAllocationId??null),row.id);
 }
 if(byId.size!==authoritative.size)return null;
 for(const t of terminals){
  budget.tick();
  if(!ids.has(t.operationId))return null;
  witnessed.add(t.operationId);
  if(t.allocationId){
   const generated=byId.get(t.allocationId);
   if(!generated||t.operationId!==generated.sourceId&&!(transformsAllocationTarget(generated.kind)&&t.operationId===generated.targetId))return null;
   roots.add(generated.id);
  }
  for(const id of effects.get(endpoint(t.operationId,t.componentId,t.allocationId))??[]){budget.tick();roots.add(id);}
 }
 if(witnessed.size!==ids.size)return null;
 // A Set iterator visits appended parents once. Descendants, sibling
 // portions and inactive endpoints never widen the contributor set.
 for(const id of roots){
  budget.tick();const link=byId.get(id);if(!link)return null;
  dependencies.add(link.sourceId);dependencies.add(link.targetId);
  if(dependencies.size>1000)return null;
  for(const parent of allocationParents(link))roots.add(parent);
 }
 return [...dependencies].sort();
}
