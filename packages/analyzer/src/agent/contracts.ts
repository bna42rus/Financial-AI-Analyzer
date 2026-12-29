import {assertClosedSchema} from '../closed-schema.ts';
export const agentVersion='cashneuro-agent/1' as const;
export type Segment={text:string}|{factRef:string};
export type AgentAction=
 |{version:typeof agentVersion;kind:'tools';calls:ToolCall[]}
 |{version:typeof agentVersion;kind:'clarify';field:string;question:string;options:string[]}
 |{version:typeof agentVersion;kind:'finish';blocks:{kind:'conclusion'|'explanation'|'recommendation'|'limitation';segments:Segment[]}[];sourceRefs:string[];nextSteps:string[];unresolved:string[]};
export type ToolCall={id:string;tool:string;toolVersion:string;args:Record<string,unknown>;bindings:{targetField:string;factRef:string}[];after:string[]};
const str=(max:number,min=1)=>({type:'string',minLength:min,maxLength:max});
const en=(...v:string[])=>({type:'string',enum:v});
const arr=(items:unknown,maxItems:number,minItems=0)=>({type:'array',items,maxItems,minItems});
const obj=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const ref={...str(5),pattern:'^f[1-9][0-9]{0,3}$'},src={...str(7),pattern:'^src[1-9][0-9]{0,3}$'},cid={...str(5),pattern:'^c[1-9][0-9]{0,3}$'};
const version=en(agentVersion);
const clarify=obj({version,kind:en('clarify'),field:str(80),question:str(360),options:{...arr(str(120),6),uniqueItems:true}});
const finish=obj({version,kind:en('finish'),blocks:arr(obj({kind:en('conclusion','explanation','recommendation','limitation'),segments:arr({anyOf:[obj({text:str(420)}),obj({factRef:ref}) ]},32,1)}),18,1),
 sourceRefs:{...arr(src,20),uniqueItems:true},nextSteps:arr(str(200),3),unresolved:arr(str(200),6)});
export const callFact=(r:string)=>/^(c[1-9]\d{0,3})\.([a-z][a-z0-9_]{0,40})$/u.exec(r);
const bindingRef={anyOf:[ref,{type:'string',minLength:4,maxLength:48,pattern:'^c[1-9][0-9]{0,3}\\.[a-z][a-z0-9_]{0,40}$'}]};
const callMeta={id:cid,tool:str(50),toolVersion:str(12),bindings:arr(obj({targetField:{...str(64),pattern:'^[a-z][A-Za-z0-9]*$'},factRef:bindingRef}),16),after:{...arr(cid,16),uniqueItems:true}};
const err=(code:string):never=>{throw new TypeError(code);};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
export type AgentActionScope={
 preparedRefs?:readonly string[]; roleQuestion?:(field:string,question:string,ref?:string)=>string|undefined;
 prepareText?:(s:string,field:string)=>string; maskDates?:(s:string)=>string; maxCalls:number;admitted:(tool:string,version:string)=>boolean;
 /** Schema and parameter/handle checks for the exact advertised tool. Do not execute here. */
 checkArgs:(call:ToolCall)=>void;checkDeferred?:(call:ToolCall)=>void; fact:(ref:string)=>void; source:(ref:string)=>void; missingField:(field:string)=>boolean;
};
function uniqueFields(call:ToolCall){
 const seen=new Set<string>();
 for(const b of call.bindings){if(['prototype','constructor','__proto__'].includes(b.targetField)||Object.hasOwn(call.args,b.targetField)||seen.has(b.targetField))err('AGENT_BINDING_CONFLICT');seen.add(b.targetField);}
}
/** Validate ALL instructions before any side effect. Action wire has no slot for
 * identity, grants, cost, SQL or a substitute model-generated result. A further
 * commit-time freshness/authority check is still required by the executor. */
export function parseAgentAction(raw:unknown,scope:AgentActionScope):AgentAction{
 if(!record(raw)||raw.version!==agentVersion)throw new TypeError('AGENT_WIRE_INVALID');
 if(!Number.isSafeInteger(scope.maxCalls)||scope.maxCalls<1||scope.maxCalls>16)err('AGENT_ACTION_LIMIT');
 if(raw.kind==='clarify'){
  assertClosedSchema(raw,clarify);const a=raw as Extract<AgentAction,{kind:'clarify'}>;
  if(!scope.missingField(a.field))err('AGENT_FIELD_NOT_MISSING');validateAgentNarrative([a.question,...a.options],scope);return structuredClone(a);
 }
 if(raw.kind==='finish'){
  assertClosedSchema(raw,finish);const a=raw as Extract<AgentAction,{kind:'finish'}>;
  // Display quantities and URLs only from the server registry. Semantic
  // grounding of advice is a separate publication check, not inferred here.
  const textBlocks=a.blocks.flatMap(b=>b.segments.flatMap(s=>'text' in s?[s.text]:[]));
  validateAgentNarrative([...textBlocks,...a.unresolved,...a.nextSteps],scope);
  for(const s of a.sourceRefs)scope.source(s);
  for(const b of a.blocks)for(const seg of b.segments)if('factRef'in seg)scope.fact(seg.factRef);
  return structuredClone(a);
 }
 if(raw.kind!=='tools'||Object.keys(raw).length!==3||!Array.isArray(raw.calls)||!raw.calls.length||raw.calls.length>scope.maxCalls)throw new TypeError('AGENT_WIRE_INVALID');
 const ids=new Set<string>();const calls:ToolCall[]=[];
 for(const rawCall of raw.calls){
  if(!record(rawCall)||!Object.hasOwn(rawCall,'args')||!record(rawCall.args))throw new TypeError('AGENT_WIRE_INVALID');
  const {args,...meta}=rawCall;assertClosedSchema(meta,obj(callMeta));const c={...meta,args} as ToolCall;
  if(ids.has(c.id))err('AGENT_DUPLICATE_CALL');ids.add(c.id);
  if(!scope.admitted(c.tool,c.toolVersion))err('AGENT_TOOL_UNAVAILABLE');
  uniqueFields(c);let deferred=false;for(const b of c.bindings){const symbolic=callFact(b.factRef);
   if(symbolic){if(!c.after.includes(symbolic[1]!))err('AGENT_BINDING_EDGE_REQUIRED');deferred=true;}else scope.fact(b.factRef);
  }if(deferred){if(!scope.checkDeferred)throw new TypeError('AGENT_BINDING_UNSUPPORTED');scope.checkDeferred(c);}else scope.checkArgs(c);calls.push(c);
 }
 const done=new Set<string>();while(done.size<calls.length){const ready=calls.filter(c=>!done.has(c.id)&&c.after.every(d=>done.has(d)));if(!ready.length)err('AGENT_DEPENDENCY_INVALID');for(const c of ready)done.add(c.id);}
 return {version:agentVersion,kind:'tools',calls:structuredClone(calls)};
}

export function validateAgentNarrative(items:readonly string[],scope:Pick<AgentActionScope,'maskDates'>){
  for(const v of items)if(/[\p{N}<>{}\u0000-\u001f]|https?:|www\./iu.test(scope.maskDates?.(v)??v))err('AGENT_UNVERIFIED_NARRATIVE');
  // Spelled-out money/rates or an affirmative guarantee are still financial
  // claims. A conditional commercial offer is not an authoritative quote.
  const asserted=/(?:^|[^\p{L}])(?:нол[ьяь]|од(?:ин|на|но)|дв[ае]|тр[иие]х?|четыре|пять|шесть|семь|восемь|девять|десять|\p{L}*(?:надцать|дцать|десят|сот)|сто|тысяч\p{L}*|миллион\p{L}*|миллиард\p{L}*)\s+(?:(?:тысяч|миллион|миллиард)\p{L}*\s+)?(?:рубл|копей|процент|доллар|евро|годовых)|(?:гарантированно|гарантируем|без риска)\s+(?:получите|вырастет|принес[её]т|удвоит)|(?:инвестици\p{L}*|акци\p{L}*)\s+гарантиру(?:ют|ет)\s+доход/iu;
  for(const v of items)if(asserted.test(v))err('AGENT_UNVERIFIED_NARRATIVE');
}
