import {cloudOssModel,deepSeekStrongPilotProfile} from '../packages/analyzer/src/cloud-model-prices.ts';
import {tokenCost,usageTokens} from '../packages/analyzer/src/cost.ts';
import type {TokenPrice} from '../packages/analyzer/src/cost.ts';
import type {LiveCase} from './analyzer-live-cases.ts';

type RouteCase=LiveCase&{route?:'local'|'model';path?:string};
type Selection={names?:readonly string[];group?:string;previous?:ReadonlyMap<string,boolean>};

export function selectRoutingCases<T extends RouteCase>(cases:readonly T[],selection:Selection):T[]{
 const known=new Set(cases.map(c=>c.name));
 if(selection.names?.some(name=>!known.has(name)))throw Error('ROUTING_CASE_UNKNOWN');
 const selected=new Set<string>();
 const latest=new Map<string,string[]>();
 for(const c of cases){
  const prerequisites=latest.get(c.chat.chatId)??[];
  const member=!selection.group||selection.group==='recovery'&&c.name.startsWith('recovery-')||
   selection.group==='server'&&c.route==='local'||selection.group==='weak'&&c.route==='model'&&c.path!=='direct_strong'||
   selection.group==='strong'&&c.path==='direct_strong';
  if(member&&(!selection.names||selection.names.includes(c.name))&&selection.previous?.get(c.name)!==true){
   selected.add(c.name);
   if(!c.independent)for(const prerequisite of prerequisites)selected.add(prerequisite);
  }
  if(!c.independent)latest.set(c.chat.chatId,[...prerequisites,c.name]);
 }
 if(!selected.size)throw Error('ROUTING_SELECTION_EMPTY');
 return cases.filter(c=>selected.has(c.name));
}

export function routingResumeResults(log:string){
 const result=new Map<string,boolean>();
 for(const line of log.split('\n')){
  if(!line.startsWith('RESULT_JSON '))continue;
  const entry=JSON.parse(line.slice('RESULT_JSON '.length));
  if(!/^[a-z0-9-]{1,80}$/u.test(entry?.case)||typeof entry.ok!=='boolean')throw Error('ROUTING_RESUME_INVALID');
  result.set(entry.case,entry.ok);
 }
 if(!result.size)throw Error('ROUTING_RESUME_INVALID');
 return result;
}

export function routingLedgerSafe(receipt:any,allowStrong:boolean,weakPrice:TokenPrice){
 const roster=new Map<string,TokenPrice>([[cloudOssModel,weakPrice]]);
 if(allowStrong)roster.set(deepSeekStrongPilotProfile.model,deepSeekStrongPilotProfile.price);
 try{
  const calls=Number(receipt.calls);
  if(!Number.isSafeInteger(calls)||calls<0||calls>3||!Array.isArray(receipt.billing)||receipt.billing.length!==calls||
     !Array.isArray(receipt.models)||receipt.models.length!==calls||BigInt(receipt.heldAtoms)!==0n)return false;
  let spent=0n,input=0,output=0;
  for(const [index,row] of receipt.billing.entries()){
   const price=roster.get(row.model);
   if(row.slot!=='assistant_'+index||row.state!=='settled'||!price||price.version!==row.priceVersion||row.model!==receipt.models[index]||row.reportedModel!==row.model)return false;
   const billed=tokenCost(price,usageTokens(row.inputTokens),usageTokens(row.outputTokens));
   if(billed!==BigInt(row.settledAtoms)||billed>BigInt(row.reservedAtoms))return false;
   spent+=billed;input+=row.inputTokens;output+=row.outputTokens;
  }
  return spent===BigInt(receipt.spentAtoms)&&input===Number(receipt.inputTokens)&&output===Number(receipt.outputTokens);
 }catch{return false;}
}

export function knownRoutingResponseFailure(receipt:any){
 const last=receipt.billing?.at(-1);
 return last?.state==='settled'&&receipt.transport?.some((entry:any)=>entry.slot===last.slot&&entry.state==='failed'&&
  entry.code==='BENCH_RESPONSE_INVALID'&&(['CHOICES','ROLE','REFUSAL','TOOL_CALLS','FUNCTION_CALL','CONTENT','JSON'].includes(entry.responsePhase)||
  entry.responsePhase==='FINISH'&&['length','content_filter','tool_calls','function_call','other','missing'].includes(entry.finishReason)))===true;
}

export function stopsRoutingRun(code:string|undefined,knownResponseFailure=false){
 return !!code&&(/COST|QUOTA|DELIVERY|RECONCILIATION|AUTH|ACCESS|STATE_CHANGED|CONTEXT_CHANGED|PROVIDER_CHANGED|MODEL_UNAVAILABLE|REQUEST_FAILED/u.test(code)||
  ['PROVIDER_FAILED','ASSISTANT_MODEL_ERROR','ASSISTANT_RESPONSE_INVALID'].includes(code)&&!knownResponseFailure||
  ['ASSISTANT_MODEL_CHANGED','ASSISTANT_TURN_DEADLINE'].includes(code));
}
