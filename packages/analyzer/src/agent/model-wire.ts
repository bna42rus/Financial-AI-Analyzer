// The public prompt is smaller than the durable canonical action. Defaults
// add protocol metadata only, never economic intent, operands or filters.
import {agentVersion,callFact,parseAgentAction,type AgentActionScope,type AgentAction} from './contracts.ts';
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[null,Object.prototype].includes(Object.getPrototypeOf(v));
const keys=(x:Obj,ks:string[])=>Object.keys(x).every(k=>ks.includes(k));
type Issue={code:string;path:string;tool?:string;expected?:string[]};
export class WireIssue extends Error{issue:Issue;constructor(i:Issue){super(i.code);this.issue=i;}}
const issue=(code:string,path:string,tool?:string,expected?:string[]):never=>{throw new WireIssue({code,path,...(tool?{tool}:{}),...(expected?{expected}:{})});};
type Catalog={id:string;effect:string;version:string}[];
export function modelAction(raw:unknown,scope:AgentActionScope,catalog:Catalog,schema:(id:string,kind?:string)=>unknown){
 const errors:Issue[]=[];
 if(!obj(raw)||Object.hasOwn(raw,'version'))return {action:parseAgentAction(raw,scope),errors}; // exact legacy contract
 if(raw.kind!=='tools'){
  if(raw.kind==='clarify'&&(!keys(raw,['kind','question','field','options'])||typeof raw.field!=='string'||!scope.missingField(raw.field)))issue('AGENT_FIELD_NOT_MISSING','field');
  const defaults=raw.kind==='finish'?{sourceRefs:[],nextSteps:[],unresolved:[]}:raw.kind==='clarify'?{options:[]}: {};
  return {action:parseAgentAction({...defaults,...raw,version:agentVersion},scope),errors};
 }
 if(!keys(raw,['kind','calls'])||!Array.isArray(raw.calls)||!raw.calls.length||raw.calls.length>scope.maxCalls)issue('AGENT_WIRE_INVALID','calls');
 const calls=raw.calls as unknown[];
 // Identity, financial permissions and cost controls never originate in model data.
 const forbidden=new Set(['userId','ownerId','accountOwner','tenantId','projectId','grant','authorization','apiKey','dsn','sql','budgetCohort','maxRub','__proto__','constructor','prototype']);
 const denied=(x:unknown,depth=0):boolean=>depth>14||Array.isArray(x)&&x.some(z=>denied(z,depth+1))||obj(x)&&Object.keys(x).some(k=>forbidden.has(k)||denied(x[k],depth+1));
 if(denied(calls))issue('AGENT_AUTHORITY_INPUT_DENIED','calls');
 // Only independent strictly local reads/calculations are separable. A
 // malformed envelope, unknown authority, or any edge stops the whole batch.
 const independent=calls.every(c=>obj(c)&&keys(c,['tool','args'])&&catalog.some(d=>d.id===c.tool&&['read','calculate'].includes(d.effect)));
 const canonical=[];
 for(const [i,entry] of calls.entries()){
  const path='calls['+i+']';
  if(!obj(entry)||!keys(entry,['tool','args','bindings'])||typeof entry.tool!=='string')throw new WireIssue({code:'AGENT_CALL_SHAPE',path,expected:['tool','args']});
  const tool=entry.tool,desc=catalog.find(t=>t.id===tool);if(!desc)throw new WireIssue({code:'AGENT_TOOL_UNAVAILABLE',path:path+'.tool'});
  const args=entry.args,bindings=Object.hasOwn(entry,'bindings')?entry.bindings:[];
  if(!Array.isArray(bindings)||Object.hasOwn(entry,'bindings')&&tool!=='calculator.run')issue('AGENT_BINDING_CONFLICT',path+'.bindings',tool);
  const after=new Set<string>();for(const b of bindings as unknown[]){if(obj(b)&&typeof b.factRef==='string'){const edge=callFact(b.factRef);if(edge)after.add(edge[1]!);}}
  const call={id:'c'+(i+1),tool,toolVersion:desc.version,args,after:[...after],bindings};
  try{
   if(!obj(args))issue('AGENT_ARGUMENT_OBJECT_REQUIRED',path+'.args',tool);
   const s=(schema(tool,tool==='calculator.run'&&typeof (args as Obj).kind==='string'?(args as Obj).kind as string:undefined)??{}) as {properties?:Obj;required?:string[]};
   if(s.properties){const expected=Object.keys(s.properties);
    const unexpected=Object.keys(args as Obj).find(k=>!expected.includes(k)),missing=s.required?.find(k=>!Object.hasOwn(args as Obj,k)&&!(bindings as unknown[]).some(b=>obj(b)&&b.targetField===k));
    // Never echo arbitrary model-provided names: only recognisable common wire mistakes.
    if(unexpected||missing){const suffix=missing??(['scopeId','filters','toolId','tool','groupBy','period','output','target'].includes(unexpected!)?unexpected:'<unknown>');issue('AGENT_ARGUMENT_FIELDS',path+'.args.'+suffix,tool,expected);}
    for(const [k,val] of Object.entries(args as Obj)){const spec=s.properties[k] as {enum?:unknown[]};if(spec?.enum&&!spec.enum.includes(val))issue(k==='scopeRef'?'AGENT_SCOPE_NOT_ISSUED':'AGENT_ARGUMENT_VALUE',path+'.args.'+k,tool);}
   }
   if(independent)parseAgentAction({version:agentVersion,kind:'tools',calls:[call]},scope);
   canonical.push(call);
  }catch(e){
   const code=e instanceof Error&&/^[A-Z][A-Z_0-9]{2,79}$/u.test(e.message)?e.message:'AGENT_ARGUMENT_INVALID';
   const detail=e instanceof WireIssue?e.issue:{code,path:path+'.args',tool};
   if(!independent||/AUTH|DENIED|ACCESS|BASIS|SCOPE|CHANGED|LIMIT|RECONCIL|OWNER|PERMIT/u.test(code))throw new WireIssue(detail);
   errors.push(detail);
  }
 }
 if(!canonical.length)throw new WireIssue(errors[0]??{code:'AGENT_WIRE_INVALID',path:'calls'});
 const action:AgentAction=parseAgentAction({kind:'tools',version:agentVersion,calls:canonical},scope);
 return {action,errors};
}
