import {factDisplay} from '../fact-display.ts';
import type {TaskScope} from '../task-context.ts';

/** Server-owned; never serialise this basis or allow model output to supply it. */
export type AgentBasis=Readonly<TaskScope & {requestId:string;dataRevision:string;accessRevision:string;globalRevision:number}>;
export type FactRef=`f${number}`;
export type SourceKind='user'|'ledger'|'calculation'|'public'|'assumption';
export type AgentUnit='money'|'percent'|'count'|'months'|'days'|'date'|'text';
export type Coverage='exact'|'partial'|'unknown'|'conditional';
export type AmountPart={label:string;value:string;parts?:AmountPart[]};
// A partition is arithmetic evidence from the owned data adapter, not model
// prose. An incomplete/ambiguous partition is never offered as exact parts.
export function checkedParts(value:string,parts:AmountPart[],depth=0):boolean{
 if(depth>1||!Array.isArray(parts)||!parts.length||parts.length>8||new Set(parts.map(p=>p?.label)).size!==parts.length)return false;
 return parts.every(p=>p&&clean(p.label,100)&&/^(?:0|[1-9]\d{0,31})$/u.test(p.value)&&(!p.parts||checkedParts(p.value,p.parts,depth+1)))&&parts.reduce((n,p)=>n+BigInt(p.value),0n)===BigInt(value);
}
export const meanings=['flow','stock','reserve_stock','reserve_target','goal','liability','payment','forecast','assumption','market','input','observation','calculation'] as const;
export type Meaning=typeof meanings[number];
export const methods=['input','observation','sum','group_sum','mean','median','minimum','maximum','count','target','modelled','difference','ratio','percentage','multiply','divide'] as const;
export type Method=typeof methods[number];
export type AgentFact={calculatorKind?:string;extremumMonths?:string[];variant?:number;statisticInLabel?:true;queryKey?:string;observationKey?:string;scenarioMonths?:number;direction?:'expense'|'income';scopeLabel?:string;comparisonKey?:string;method?:Method;wholeRef?:FactRef;reserveBasis?:{purpose:'emergency';asOf:string};meaning?:Meaning;bindKind?:string;parts?:AmountPart[];ref:FactRef;outputKey?:string;label:string;value:string;unit:AgentUnit;display:string;sourceKind:SourceKind;coverage:Coverage;
 bindFields?:readonly string[];period?:{from:string;through:string};dependencies:FactRef[];sourceRefs:string[]};
export type NewFact=Omit<AgentFact,'ref'|'display'> & {/** Adapter-only, resolved atomically in addBatch; never a model argument. */ withinBatchWhole?:'sum'};
const ownBasisKeys=['ownerId','chatId','chatEpoch','generation','requestId','dataRevision','accessRevision','globalRevision'] as const;
const refuse=(code:string):never=>{throw new TypeError(code);};
const day=(s:string)=>/^\d{4}-\d{2}-\d{2}$/u.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const clean=(s:string,n:number)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\u0000-\u001f\u007f]/u.test(s);
function display(unit:AgentUnit,value:string){
 if(unit==='text'||unit==='date')return value;
 if(unit==='months')return value+' мес.';
 if(unit==='days')return value+' дн.';
 return factDisplay(value,unit);
}
export function assertSameAgentBasis(expected:AgentBasis,actual:AgentBasis){
 if(!ownBasisKeys.every(k=>expected[k]===actual[k]))refuse('AGENT_BASIS_CHANGED');
}
/** Request-local, bounded projection; history must be revalidated and imported
 * by the server, not treated as a global bag of model-issued references. */
export class AgentFacts{
 readonly #basis:AgentBasis;readonly #entries=new Map<FactRef,AgentFact>();readonly #limit:number;readonly #source:(ref:string)=>boolean;
 constructor(basis:AgentBasis,limit=128,source:(ref:string)=>boolean=()=>false){
  if(!Number.isSafeInteger(limit)||limit<1||limit>256)refuse('AGENT_FACT_LIMIT');
  if(!ownBasisKeys.every(k=>k==='globalRevision'?Number.isSafeInteger(basis[k])&&basis[k]>=0:clean(basis[k],256)))refuse('AGENT_BASIS_INVALID');
  this.#basis=Object.freeze({...basis});this.#limit=limit;this.#source=source;
 }
 add(basis:AgentBasis,input:NewFact):FactRef{
  assertSameAgentBasis(this.#basis,basis);
  if(this.#entries.size>=this.#limit)refuse('AGENT_FACT_LIMIT');
  if(input.variant!==undefined&&(input.sourceKind!=='calculation'||!Number.isSafeInteger(input.variant)||input.variant<1))refuse('AGENT_FACT_INVALID');
  if(!clean(input.label,160)||!clean(input.value,512)||!['exact','partial','conditional','unknown'].includes(input.coverage)
   ||!['user','ledger','calculation','public','assumption'].includes(input.sourceKind)
   ||!['money','percent','count','months','days','date','text'].includes(input.unit))refuse('AGENT_FACT_INVALID');
  if(input.calculatorKind&&(input.sourceKind!=='calculation'||!/^[a-z][a-z0-9_]{0,50}$/u.test(input.calculatorKind)))refuse('AGENT_FACT_INVALID');
  if(input.extremumMonths&&(!input.period||input.sourceKind!=='ledger'||!['minimum','maximum'].includes(input.method??'')||!input.extremumMonths.length||input.extremumMonths.length>12||input.extremumMonths.some((m,i)=>!/^\d{4}-(?:0[1-9]|1[0-2])$/u.test(m)||m<input.period!.from.slice(0,7)||m>input.period!.through.slice(0,7)||i>0&&m<=input.extremumMonths![i-1]!)))refuse('AGENT_PERIOD_INVALID');
  if(input.unit==='date'&&!day(input.value)||input.period&&(!day(input.period.from)||!day(input.period.through)||input.period.from>input.period.through))refuse('AGENT_PERIOD_INVALID');
  if(input.unit!=='text'&&input.unit!=='date'&&(!/^(?:0|-?[1-9]\d{0,31})$/u.test(input.value)||input.coverage==='unknown'))refuse('AGENT_FACT_INVALID');
  if(input.sourceKind==='assumption'&&input.coverage!=='conditional'||input.sourceKind==='public'&&!input.sourceRefs.length)refuse('AGENT_FACT_BASIS_REQUIRED');
  if(input.dependencies.length>32||new Set(input.dependencies).size!==input.dependencies.length||input.dependencies.some(r=>!this.#entries.has(r)))refuse('AGENT_DEPENDENCY_INVALID');
  if(input.sourceRefs.length>16||new Set(input.sourceRefs).size!==input.sourceRefs.length||input.sourceRefs.some(r=>!/^src[1-9]\d{0,3}$/u.test(r)||!this.#source(r)))refuse('AGENT_SOURCE_INVALID');
  // Derived results do not silently upgrade input certainty. A conditional or
  // partial input remains visible even when the arithmetic itself is exact.
  if(input.coverage==='exact'&&input.dependencies.some(r=>this.#entries.get(r)!.coverage!=='exact'))refuse('AGENT_COVERAGE_CONFLICT');
  if(input.statisticInLabel!==undefined&&(input.statisticInLabel!==true||input.sourceKind!=='ledger'||!['mean','minimum','maximum'].includes(input.method??'')))refuse('AGENT_FACT_METHOD_INVALID');
  if(input.direction!==undefined&&(!['expense','income'].includes(input.direction)||input.sourceKind!=='ledger'||input.meaning!=='flow'))refuse('AGENT_FACT_DIRECTION_INVALID');
  if(input.queryKey!==undefined&&(!/^[a-f0-9]{64}$/u.test(input.queryKey)||input.sourceKind!=='ledger'))refuse('AGENT_FACT_PROVENANCE_INVALID');
  if(input.observationKey!==undefined&&(!/^[a-f0-9]{64}$/u.test(input.observationKey)||input.sourceKind!=='ledger'))refuse('AGENT_FACT_PROVENANCE_INVALID');
  if(input.scenarioMonths!==undefined&&(!Number.isSafeInteger(input.scenarioMonths)||input.scenarioMonths<1||input.scenarioMonths>1200||input.meaning!=='reserve_target'))refuse('AGENT_SCENARIO_BASIS_INVALID');
  if(input.scopeLabel!==undefined&&!clean(input.scopeLabel,160))refuse('AGENT_SCOPE_LABEL_INVALID');
  if(input.comparisonKey!==undefined&&(!/^[a-f0-9]{64}$/u.test(input.comparisonKey)||input.sourceKind!=='calculation'))refuse('AGENT_COMPARISON_KEY_INVALID');
  if(input.withinBatchWhole!==undefined||input.method!==undefined&&!methods.includes(input.method))refuse('AGENT_FACT_METHOD_INVALID');
  if(input.wholeRef){const w=this.#entries.get(input.wholeRef);
   if(!w||!input.dependencies.includes(input.wholeRef)||w.method!=='sum'||input.method!=='group_sum'||w.unit!==input.unit||w.sourceKind!=='ledger'||input.sourceKind!=='ledger'||w.meaning!==input.meaning||w.coverage!==input.coverage||!w.period||!input.period||w.period.from!==input.period.from||w.period.through!==input.period.through)refuse('AGENT_PART_BASIS_INVALID');
  }
  if(input.bindKind&&(!/^[a-z][a-z0-9_]{0,40}$/u.test(input.bindKind)||input.sourceKind!=='user'||!input.bindFields?.length))refuse('AGENT_BIND_FIELDS_INVALID');
  if(input.reserveBasis&&(!['reserve_stock','reserve_target'].includes(input.meaning??'')||input.reserveBasis.purpose!=='emergency'||!day(input.reserveBasis.asOf)))refuse('AGENT_RESERVE_BASIS_INVALID');
  if(input.meaning!==undefined&&!meanings.includes(input.meaning))refuse('AGENT_FACT_MEANING_INVALID');
  if(input.parts&&(input.unit!=='money'||input.sourceKind!=='ledger'||!checkedParts(input.value,input.parts)))refuse('AGENT_AMOUNT_PARTITION_INVALID');
  const ref:FactRef=`f${this.#entries.size+1}`;
  const {label,value,unit,sourceKind,coverage,period,dependencies,sourceRefs,bindFields,outputKey}=input;
  if(outputKey!==undefined&&!/^[a-z][a-z0-9_]{0,40}$/u.test(outputKey))refuse('AGENT_OUTPUT_KEY_INVALID');
  if(bindFields&&(bindFields.length>16||new Set(bindFields).size!==bindFields.length||bindFields.some(f=>!/^([a-z][A-Za-z0-9]{0,62})(?:Rubles|Percent|Months)$|^months$/u.test(f))))refuse('AGENT_BIND_FIELDS_INVALID');
  this.#entries.set(ref,structuredClone({...(input.calculatorKind?{calculatorKind:input.calculatorKind}:{}),...(input.extremumMonths?{extremumMonths:input.extremumMonths}:{}),...(input.variant?{variant:input.variant}:{}),...(input.statisticInLabel?{statisticInLabel:true as const}:{}),...(input.queryKey?{queryKey:input.queryKey}:{}),...(input.observationKey?{observationKey:input.observationKey}:{}),...(input.scenarioMonths?{scenarioMonths:input.scenarioMonths}:{}),...(input.direction?{direction:input.direction}:{}),...(input.scopeLabel?{scopeLabel:input.scopeLabel}:{}),...(input.comparisonKey?{comparisonKey:input.comparisonKey}:{}),...(input.method?{method:input.method}:{}),...(input.wholeRef?{wholeRef:input.wholeRef}:{}),...(input.reserveBasis?{reserveBasis:input.reserveBasis}:{}),...(input.meaning?{meaning:input.meaning}:{}),...(input.bindKind?{bindKind:input.bindKind}:{}),...(input.parts?{parts:input.parts}:{}),...(outputKey?{outputKey}:{}),label,value,unit,sourceKind,coverage,...(period?{period:{from:period.from,through:period.through}}:{}),...(bindFields?{bindFields:[...bindFields]}:{}),dependencies,sourceRefs,display:display(unit,value),ref}));return ref;
 }
 /** Synchronous atomic publication: a malformed last item cannot leave usable
  * prefix handles. No observer runs until all facts have been checked. */
 addBatch(basis:AgentBasis,inputs:readonly NewFact[]):AgentFact[]{
  assertSameAgentBasis(this.#basis,basis);
  if(inputs.length>this.#limit-this.#entries.size)refuse('AGENT_FACT_LIMIT');
  const added:FactRef[]=[];
  try{let whole:FactRef|undefined;
   for(const f of inputs){
    let value=f;if(f.withinBatchWhole){if(!whole)throw new TypeError('AGENT_PART_BASIS_INVALID');const {withinBatchWhole:_,...rest}=f;value={...rest,wholeRef:whole,dependencies:[...rest.dependencies,whole]};}
    const id=this.add(basis,value);added.push(id);
    if(f.outputKey==='sum'&&f.method==='sum'){if(whole)throw new TypeError('AGENT_PART_BASIS_INVALID');whole=id;}
   }return added.map(r=>this.get(basis,r));}
  catch(e){for(const r of added)this.#entries.delete(r);throw e;}
 }
 list(basis:AgentBasis):AgentFact[]{assertSameAgentBasis(this.#basis,basis);return [...this.#entries.values()].map(f=>structuredClone(f));}
 get(basis:AgentBasis,ref:string):AgentFact{
  assertSameAgentBasis(this.#basis,basis);const f=this.#entries.get(ref as FactRef);
  if(!f)throw new TypeError('AGENT_FACT_REF_UNKNOWN');return structuredClone(f);
 }
}

// A one-way presentation boundary. Tools keep exact integer amounts; neither
// the parent nor any nested component exposes those integers to the writer.
export function meaning(f:AgentFact):Meaning{return f.meaning??(f.parts?'payment':f.sourceKind==='assumption'?'assumption':f.sourceKind==='public'?'market':f.sourceKind==='user'?'input':f.sourceKind==='calculation'?'calculation':'observation');}
export function scenarioFact(f:AgentFact){return f.scenarioMonths!==undefined||meaning(f)==='forecast'||f.coverage==='conditional'&&f.sourceKind!=='public';}
export function writerFact(f:AgentFact){
 const major=(s:string)=>{const n=BigInt(s),a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n)+'.'+(a%100n).toString().padStart(2,'0');};
 const part=(x:AmountPart):object=>({label:x.label,display:display('money',x.value),...(x.parts?{includes:x.parts.map(part)}:{})});
 const {parts,value,statisticInLabel:_displayOnly,comparisonKey:_internal,observationKey:_observation,queryKey:_query,...meta}=f;
 return {...meta,meaning:meaning(f),...(meaning(f)==='reserve_target'||meaning(f)==='forecast'||f.coverage==='conditional'?{claimBasis:f.sourceKind==='public'?'published_reference_not_offer':f.scenarioMonths?'observed_peak_outflow_repeated':'conditional'}:{}),method:f.method??(f.sourceKind==='user'||f.sourceKind==='assumption'?'input':f.sourceKind==='calculation'?'modelled':'observation'),value:f.unit==='money'||f.unit==='percent'?major(value):value,scale:f.unit==='money'?'RUB':f.unit==='percent'?'percent':f.unit,...(parts?{parts:parts.map(part)}:{})};
}
// A period flow cannot prove a balance. Only an actual assigned reserve,
// not all liquid assets, can establish coverage of its corresponding target.
// Caller must provide facts from the same authorized basis and purpose.
export function reserveCoverage(facts:readonly AgentFact[],date:string){
 const matching=facts.filter(f=>f.reserveBasis?.asOf===date&&f.reserveBasis.purpose==='emergency');
 const one=(role:Meaning)=>{const a=matching.filter(f=>meaning(f)===role);return a.length===1?a[0]:undefined;};
 const stock=one('reserve_stock'),target=one('reserve_target');
 if(!stock||!target||target.scenarioMonths!==undefined||meaning(stock)!=='reserve_stock'||meaning(target)!=='reserve_target'||stock.unit!=='money'||target.unit!=='money'||stock.coverage!=='exact'||stock.sourceKind!=='ledger'&&stock.sourceKind!=='user'||target.coverage!=='exact'||BigInt(target.value)<=0n)return 'unknown';
 return BigInt(stock.value)>=BigInt(target.value)?'covered':'short';
}
