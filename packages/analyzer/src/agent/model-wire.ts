import {canonicalArgs,finiteEnum,FormatIssue,logicalValue,parameterFormatHint,parameterFormats} from './parameter-format.ts';
import {calculatorCapabilities} from '../calculators.ts';
import {claimsSchema,decodeClaims,type ClaimScope,type ClaimRelation,type Boundary} from './claim-wire.ts';
// The public prompt is smaller than the durable canonical action. Defaults
// add protocol metadata only, never economic intent, operands or filters.
import {agentVersion,callFact,parseAgentAction,type AgentActionScope,type AgentAction} from './contracts.ts';
type Obj=Record<string,unknown>;
const obj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[null,Object.prototype].includes(Object.getPrototypeOf(v));
const keys=(x:Obj,ks:string[])=>Object.keys(x).every(k=>ks.includes(k));
type Issue={code:string;path:string;tool?:string;expected?:string[]};
export class WireIssue extends Error{issue:Issue;constructor(i:Issue){super(i.code);this.issue=i;}}
const issue=(code:string,path:string,tool?:string,expected?:string[]):never=>{throw new WireIssue({code,path,...(tool?{tool}:{}),...(expected?{expected}:{})});};
const textField={type:'string',minLength:1,maxLength:2400} as const;
export const finishSchema={type:'object',additionalProperties:false,required:['kind','answer'],properties:{kind:{type:'string',enum:['finish']},answer:textField,show:{type:'array',maxItems:12,uniqueItems:true,items:{type:'string',pattern:'^f[1-9][0-9]{0,3}$'}},advice:textField,limitation:textField,next:{...textField,maxLength:200},sourceRefs:{type:'array',maxItems:20,items:{type:'string',pattern:'^src[1-9][0-9]{0,3}$'}}}} as const;
type Pending={field:string;question:string};
const fieldFrom=(names:readonly string[])=>({type:'string',enum:[...names]});
// Only public, executable choices. The per-tool args schema in the same
// request context is taken from the registry, not a second hand-written API.
type Entry={tool:string;schema:unknown;kind?:string;lockedSlots?:Record<string,string>};
export function actionSchema(entries:readonly Entry[],missing:readonly string[],consultation:boolean,canRead:boolean,maxCalls:number,visibleRefs:readonly string[]=[],preparedRefs:readonly string[]=[],claimProtocol=false,frames?:ReadonlyMap<string,readonly string[]>,slotChoices?:ReadonlyMap<string,ReadonlyMap<string,readonly string[]>>,relations:readonly ClaimRelation[]=[],limits:readonly Boundary[]=[],scenarioOptions:readonly string[]=[],subjectRefs:readonly string[]=[],citableUserRefs:readonly string[]=[],sourceRefs:readonly string[]=[]){
 const fields=['kind','answer'];
 const {show,...requiredProperties}=finishSchema.properties;
 const selection={...show,items:fieldFrom(visibleRefs)};
 const allowPrepared=preparedRefs.length>0&&preparedRefs.every(r=>visibleRefs.includes(r));
 const answer={...finishSchema,required:fields,properties:{...requiredProperties,...(visibleRefs.length?{show:allowPrepared?{anyOf:[selection,fieldFrom(['prepared'])]}:selection}:{})}},forms:unknown[]=[answer];
 if(missing.length){const {next:_,...props}=answer.properties;forms.push({...answer,required:[...fields,'ask'],properties:{...props,ask:{type:'object',additionalProperties:false,required:['field','question'],properties:{field:fieldFrom(missing),question:{...textField,maxLength:200}}}}});}
 if(claimProtocol)forms.splice(0,forms.length,claimsSchema(visibleRefs,missing,consultation,preparedRefs,frames,relations,limits,scenarioOptions,subjectRefs,citableUserRefs,sourceRefs));
 if(canRead&&maxCalls>0&&entries.length){
  const choices=entries.map(e=>{
   const args=e.tool==='calculator.run'?calculatorWireSchema(e.schema,slotChoices?.get(e.kind??''),e.lockedSlots):e.schema;
   return {type:'object',additionalProperties:false,required:['tool','args'],properties:{tool:fieldFrom([e.tool]),args}};});
  forms.push({type:'object',additionalProperties:false,required:['kind','calls'],properties:{kind:fieldFrom(['tools']),calls:{type:'array',minItems:1,maxItems:maxCalls,items:{anyOf:choices}}}});
 }
 return forms.length===1?forms[0]:{...(canRead&&entries.length?{description:parameterFormatHint,'x-input-formats':parameterFormats}:{}),anyOf:forms};
}
import {referenceSlot as operand,quotedSlot,nullableScalar} from './operand-modes.ts';
// A required slot stays required. It takes the literal's ORIGINAL type or
// exactly one typed reference in that same slot, not a second bindings list.
export function calculatorWireSchema(raw:unknown,choices?:ReadonlyMap<string,readonly string[]>,locked:Readonly<Record<string,string>>={}){
 const s=raw as {properties:Obj;required:string[]};
 if(!obj(s?.properties)||!Array.isArray(s.required))throw new TypeError('AGENT_CALCULATOR_SCHEMA_MISSING');
 const legacy=s.properties.sourceEvidence as {items?:{properties?:{field?:{enum?:string[]}}}}|undefined;
 const cited=new Set(legacy?.items?.properties?.field?.enum??[]);
 return {...s,properties:Object.fromEntries(Object.entries(s.properties).filter(([k])=>k!=='sourceEvidence').map(([k,v])=>{
  if(k==='formulaOutput')return [k,fieldFrom(['percent'])]; // dimensional outputs are inferred by the native expression engine
  if(!operand(k))return [k,cited.has(k)?quotedSlot(v):v];
  if(locked[k])return [k,{type:'object',properties:{ref:fieldFrom([locked[k]!])},required:['ref'],additionalProperties:false}];
  const nonNull=nullableScalar(v as Parameters<typeof nullableScalar>[0]);
  const curr=choices?.get(k)??[],symbolic={type:'string',pattern:'^c[1-9][0-9]{0,3}\\.[a-z][a-z0-9_]{0,40}$'};
  const ref=choices?{anyOf:[...(curr.length?[fieldFrom(curr)]:[]),symbolic]}:{type:'string',pattern:'^(?:f[1-9][0-9]{0,3}|c[1-9][0-9]{0,3}\\.[a-z][a-z0-9_]{0,40})$'};
  return [k,{anyOf:[...(cited.has(k)?[quotedSlot(nonNull??v),...(nonNull?[{type:'null'}]:[])]:[v]),{type:'object',properties:{ref},required:['ref'],additionalProperties:false}]}];
 }))};
}
function finishWithQuestion(raw:Obj,scope:AgentActionScope){
 const {ask,...rest}=raw;
 for(const k of ['limitation','next'])if(typeof rest[k]==='string'&&!rest[k].trim())delete rest[k];
 let pending:Pending|undefined;
 if(Object.hasOwn(raw,'ask')){
  if(!obj(ask)||!keys(ask,['field','question'])||typeof ask.field!=='string'||!scope.missingField(ask.field)||typeof ask.question!=='string'||!ask.question.trim()||ask.question.length>200||Object.hasOwn(raw,'next'))throw new WireIssue({code:'AGENT_INVALID_PENDING',path:'ask'});
  pending={field:ask.field,question:ask.question.trim()};rest.next=pending.question;
 }
 return {action:proseFinish(rest,scope),pending};
}
function proseFinish(v:Obj,scope:AgentActionScope){
 const properties=finishSchema.properties;
 if(!keys(v,Object.keys(properties)))issue('AGENT_FINISH_FIELDS','finish',undefined,Object.keys(properties));
 if(['answer','advice','limitation','next'].reduce((n,k)=>n+(typeof v[k]==='string'?(v[k] as string).length:0),0)>3600)issue('AGENT_FINISH_TEXT','finish');
 const blocks:Extract<AgentAction,{kind:'finish'}>['blocks']=[];
 for(const [key,kind] of [['answer','conclusion'],['advice','recommendation'],['limitation','limitation']] as const){
  if(key!=='answer'&&!Object.hasOwn(v,key))continue;
  const t=v[key];if(typeof t!=='string'||!t.trim()||t.length>properties[key].maxLength)throw new WireIssue({code:'AGENT_FINISH_TEXT',path:key});
  // Normalize layout only. No raw number, URL or unissued handle is
  // upgraded to a fact; every segment still goes through canonical validation.
  const normalized=t.trim().replace(/[\t\r\n]+/gu,' '),parts=normalized.split(/(\{f[1-9]\d{0,3}\})/u).filter(Boolean).flatMap(x=>{
   if(x.length<=420)return [x];const chunks:string[]=[];let rest=x;
   while(rest.length>420){let at=rest.lastIndexOf(' ',420);if(at<=0)at=420;chunks.push(rest.slice(0,at));rest=rest.slice(at);}if(rest)chunks.push(rest);return chunks;
  });
  const b={kind,segments:parts.map(x=>/^\{f[1-9]\d{0,3}\}$/u.test(x)?{factRef:x.slice(1,-1)}:{text:x})};
  try{parseAgentAction({version:agentVersion,kind:'finish',blocks:[b],sourceRefs:[],unresolved:[],nextSteps:[]},scope);}catch(e){throw new WireIssue({code:e instanceof Error&&/^[A-Z_0-9]+$/u.test(e.message)?e.message:'AGENT_INVALID_ACTION',path:key});}blocks.push(b);
 }
 if(v.show==='prepared'){if(!scope.preparedRefs?.length)issue('AGENT_PREPARED_NOT_AVAILABLE','show');v={...v,show:[...scope.preparedRefs!]};}
 if(Object.hasOwn(v,'show')){
  if(!Array.isArray(v.show)||v.show.length>12||new Set(v.show).size!==v.show.length)issue('AGENT_FINISH_FIELDS','show');
  for(const id of v.show as unknown[]){if(typeof id!=='string'||!/^f[1-9]\d{0,3}$/u.test(id))throw new WireIssue({code:'AGENT_FACT_REF_UNKNOWN',path:'show'});scope.fact(id);if(!blocks.some(b=>b.segments.some(s=>'factRef'in s&&s.factRef===id)))blocks.push({kind:'explanation',segments:[{factRef:id}]});}
 }
 if(Object.hasOwn(v,'next')&&(typeof v.next!=='string'||!v.next.trim()||v.next.length>properties.next.maxLength))issue('AGENT_FINISH_TEXT','next');
 if(Object.hasOwn(v,'sourceRefs'))try{if(!Array.isArray(v.sourceRefs))throw Error();for(const r of v.sourceRefs){if(typeof r!=='string')throw Error();scope.source(r);}}catch{issue('AGENT_SOURCE_UNKNOWN','sourceRefs');}
 try{return parseAgentAction({version:agentVersion,kind:'finish',blocks,sourceRefs:v.sourceRefs??[],unresolved:[],nextSteps:v.next===undefined?[]:[v.next]},scope);}
 catch(e){throw new WireIssue({code:e instanceof Error&&/^[A-Z_0-9]+$/u.test(e.message)?e.message:'AGENT_INVALID_ACTION',path:v.next!==undefined?'next':'sourceRefs'});}
}
type Catalog={id:string;effect:string;version:string}[];
export function modelAction(raw:unknown,scope:AgentActionScope,catalog:Catalog,schema:(id:string,kind?:string)=>unknown,claims?:ClaimScope):{action:AgentAction;errors:Issue[];pending?:Pending;claimMeta?:ReturnType<typeof decodeClaims>['claimMeta']}{
 const errors:Issue[]=[];
 if(!obj(raw)||Object.hasOwn(raw,'version'))return {action:parseAgentAction(raw,scope),errors}; // exact legacy contract
 if(raw.kind==='finish'&&Object.hasOwn(raw,'parts')){if(!claims)throw new TypeError('AGENT_CLAIMS_NOT_AVAILABLE');return decodeClaims(raw,scope,claims);}
 if(raw.kind==='finish'&&!Object.hasOwn(raw,'blocks'))return {...finishWithQuestion(raw,scope),errors};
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
  let args=entry.args;let bindings=Object.hasOwn(entry,'bindings')?entry.bindings:[];
  if(tool==='calculator.run'&&obj(args)){
   if(typeof args.kind==='string')args={...args,kind:finiteEnum('kind',args.kind,calculatorCapabilities.map(k=>k.kind))};
  }
  if(tool==='calculator.run'&&obj(args)){
   const literals:Obj={},inline:{targetField:string;factRef:string}[]=[],sources:{field:string;quote:string;conditional?:boolean}[]=[];
   const native=schema(tool,typeof args.kind==='string'?args.kind:undefined) as {properties?:{sourceEvidence?:{items?:{properties?:{field?:{enum?:string[]}}}}}};
   const offered=new Set(native?.properties?.sourceEvidence?.items?.properties?.field?.enum??[]);
   for(const [k,v] of Object.entries(args)){
    if(operand(k)&&obj(v)&&keys(v,['ref'])&&typeof v.ref==='string')inline.push({targetField:k,factRef:v.ref});
    else if(offered.has(k)&&obj(v)&&Object.hasOwn(v,'quote')&&Object.hasOwn(v,'value')){
     const cond=Object.hasOwn(v,'conditional')?logicalValue(v.conditional):undefined;
     if(!keys(v,['value','quote','conditional','unit'])||typeof v.quote!=='string'||!v.quote.trim()||v.quote.length>180||Object.hasOwn(v,'conditional')&&typeof cond!=='boolean')issue('AGENT_CALC_SOURCE_SHAPE',path+'.args.'+k,tool);
     literals[k]=Object.hasOwn(v,'unit')?{value:v.value,unit:v.unit}:v.value;sources.push({field:k,quote:v.quote as string,...(typeof cond==='boolean'?{conditional:cond}:{})});
    }else if(k==='sourceEvidence'&&Array.isArray(v)){literals[k]=v.map(e=>obj(e)&&Object.hasOwn(e,'conditional')&&typeof logicalValue(e.conditional)==='boolean'?{...e,conditional:logicalValue(e.conditional)}:e);}
    else literals[k]=v;
   }
   if(sources.length){
    const old=Object.hasOwn(literals,'sourceEvidence')?literals.sourceEvidence:[];if(!Array.isArray(old)||old.some(e=>!obj(e)||!keys(e,['field','quote','conditional'])||typeof e.field!=='string'||typeof e.quote!=='string'||e.conditional!==undefined&&typeof e.conditional!=='boolean'))issue('AGENT_CALC_SOURCE_MODE_CONFLICT',path+'.args.sourceEvidence',tool);
    const merged=[...old as {field:string;quote:string;conditional?:boolean}[]];
    for(const s of sources){const same=merged.find(o=>o.field===s.field);if(same&&(same.quote!==s.quote||!!same.conditional!==!!s.conditional))issue('AGENT_CALC_SOURCE_MODE_CONFLICT',path+'.args.sourceEvidence',tool);if(!same)merged.push(s);}
    literals.sourceEvidence=merged;
   }
   if(inline.length){
    if(!Array.isArray(bindings))issue('AGENT_BINDING_CONFLICT',path+'.bindings',tool);
    const merged=[...bindings as unknown[]];for(const b of inline){const prior=merged.find(o=>obj(o)&&o.targetField===b.targetField);
     if(prior&&(!obj(prior)||!keys(prior,['targetField','factRef'])||prior.factRef!==b.factRef))issue('AGENT_BINDING_CONFLICT',path+'.bindings',tool);if(!prior)merged.push(b);}
    bindings=merged;
   }
   args=literals;
  }
  if(!Array.isArray(bindings)||Object.hasOwn(entry,'bindings')&&tool!=='calculator.run')issue('AGENT_BINDING_CONFLICT',path+'.bindings',tool);
  const after=new Set<string>();for(const b of bindings as unknown[]){if(obj(b)&&typeof b.factRef==='string'){const edge=callFact(b.factRef);if(edge)after.add(edge[1]!);}}
  const call={id:'c'+(i+1),tool,toolVersion:desc.version,args,after:[...after],bindings};
  try{
   if(!obj(args))issue('AGENT_ARGUMENT_OBJECT_REQUIRED',path+'.args',tool);
   const s=(schema(tool,tool==='calculator.run'&&typeof (args as Obj).kind==='string'?(args as Obj).kind as string:undefined)??{}) as {properties?:Obj;required?:string[]};
   try{args=canonicalArgs(tool,args,s);call.args=args;}catch(e){if(e instanceof FormatIssue)throw new WireIssue({code:e.message,path:path+'.'+e.path,tool,expected:[e.expected]});throw e;}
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
   const bad=e instanceof Error&&'bindingField' in e&&typeof e.bindingField==='string'&&/^[a-z][A-Za-z0-9]{0,60}$/u.test(e.bindingField)?e.bindingField:undefined;
   const detail=e instanceof WireIssue?e.issue:bad?{code,path:path+'.args.'+bad,tool,expected:['issued_compatible_ref','value_with_exact_current_quote']}:{code,path:path+'.args',tool};
   if(!independent||/AUTH|DENIED|ACCESS|BASIS|SCOPE|CHANGED|LIMIT|RECONCIL|OWNER|PERMIT/u.test(code))throw new WireIssue(detail);
   errors.push(detail);
  }
 }
 if(!canonical.length)throw new WireIssue(errors[0]??{code:'AGENT_WIRE_INVALID',path:'calls'});
 const action:AgentAction=parseAgentAction({kind:'tools',version:agentVersion,calls:canonical},scope);
 return {action,errors};
}

// Optional, qualitative relationship on an existing action. No numeric
// operands, filters, rights, confirmation or separate classifier can result.
export function topicActionSchema(raw:ReturnType<typeof actionSchema>,offered:boolean,reportViews:readonly string[]=[]):unknown{
 if(!offered&&!reportViews.length)return raw;
 const extend=(v:unknown):unknown=>{
  if(!obj(v))return v;
  if(Array.isArray(v.anyOf))return {...v,anyOf:v.anyOf.map(extend)};
  if(!obj(v.properties))return v;
  const finish=obj(v.properties.kind)&&Array.isArray(v.properties.kind.enum)&&v.properties.kind.enum.includes('finish');
  return {...v,properties:{...v.properties,...(offered?{topicLink:fieldFrom(['continue','independent'])}:{}),...(finish&&reportViews.length?{report:fieldFrom(reportViews)}:{})}};
 };
 return extend(raw);
}
export function splitTopicAction(raw:unknown,offered:boolean){
 if(!obj(raw)||!Object.hasOwn(raw,'topicLink'))return {raw,linked:false};
 if(!offered||!['continue','independent'].includes(String(raw.topicLink))||typeof raw.topicLink!=='string')throw new WireIssue({code:'AGENT_TOPIC_NOT_OFFERED',path:'topicLink'});
 const {topicLink,...action}=raw;return {raw:action,linked:topicLink==='continue'};
}
