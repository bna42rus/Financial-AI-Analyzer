import {percentageField} from './operand-modes.ts';
import {canonicalFinancial} from '../next/financial-equality.ts';
import {calculateFinancial,calculatorCapabilities,parseCalculatorInput} from '../calculators.ts';
import {sectionFacts} from '../report.ts';
import {financialMetric} from '../financial-metrics.ts';
import {calculatorCompositionFacts,compositionLoanFacts,compositionFactAccepts,explicitCapitalFact,explicitCapitalFields} from '../next/composition-fact-registry.ts';
import type {GeneralCalculatorKind} from '../next/calculation.ts';
import type {AgentBasis,AgentFact,NewFact} from './facts.ts';
import {AgentFacts,assertSameAgentBasis} from './facts.ts';
import {parseAgentAction,agentVersion,type ToolCall} from './contracts.ts';
import {sourcesFor,citationFields} from './operand-modes.ts';
import {assertClosedSchema} from '../closed-schema.ts';

export type ToolEffect='read'|'calculate'|'public_read'|'propose';
export type ToolStatus='ok'|'partial'|'needs_input'|'unavailable'|'denied'|'failed';
export type Descriptor={id:string;version:'1';title:string;description:string;effect:ToolEffect;inputSchema:unknown;outputSchema:unknown};
export type WebEvidence={transfers:number;candidates?:{ref:string;url:string;title:string;authority:'official'|'background'}[]};
export type MemoryCard={variant?:number;originTurn?:number;revision?:number;id:string;type:string;title:string;conditions?:Partial<import('./dialogue-memory.ts').PlainCalculation>};
export type LedgerPresentation={axis:string;granularity?:string;components:'available'|'not_established'|'not_applicable'};
export type ToolOutput={ledgerPresentation?:LedgerPresentation;memoryPage?:MemoryCard[];web?:WebEvidence;status:ToolStatus;facts:AgentFact[];warnings:string[];descriptions?:{id:string;version:string;kind?:string;schema:unknown}[]};
export type ToolResult=ToolOutput & {callId:string;toolId:string;toolVersion:string};
type AdapterOutput=Omit<ToolOutput,'facts'> & {facts:NewFact[]};
type Context={basis:AgentBasis;facts:Pick<AgentFacts,'get'>};
export type ToolAdapter={acceptsScalarSources?:true;descriptor:Descriptor;parse:(call:ToolCall,ctx:Context)=>unknown;execute:(args:unknown,ctx:Context,call:ToolCall)=>Promise<AdapterOutput>};
/** The production caller must supply a real fresh scope/capability check, not
 * a model verdict. The registry does not own a parallel budget or session. */
export type Guard={basis:AgentBasis;check:(tool:string,effect:ToolEffect)=>Promise<AgentBasis>};
const invalid=(code:string):never=>{throw new TypeError(code);};
export class AgentRegistry{
 readonly #basis:AgentBasis;readonly #guard:Guard['check'];readonly #facts:AgentFacts;readonly #entries=new Map<string,ToolAdapter>();
 constructor(guard:Guard,facts:AgentFacts,adapters:readonly ToolAdapter[]){
  this.#basis=Object.freeze({...guard.basis});this.#guard=guard.check;this.#facts=facts;
  for(const entry of adapters){
   if(this.#entries.has(entry.descriptor.id)||!/^[a-z]+\.[a-z]+$/u.test(entry.descriptor.id)||entry.descriptor.version!=='1')invalid('AGENT_TOOL_REGISTRATION_INVALID');
   this.#entries.set(entry.descriptor.id,{...(entry.acceptsScalarSources&&entry.descriptor.id==='calculator.run'?{acceptsScalarSources:true as const}:{}),descriptor:structuredClone(entry.descriptor),parse:entry.parse,execute:entry.execute});
  }
  if(adapters.length){
   const discovery=(calculator:boolean):ToolAdapter=>{
    const ids=[...this.#entries.keys()],id=calculator?'calculator.describe':'catalog.describe';
    const kinds=calculatorCapabilities.map(c=>c.kind);
    const input=calculator?{type:'object',properties:{kind:{type:'string',enum:kinds}},required:['kind'],additionalProperties:false}:
     {anyOf:[{type:'object',properties:{id:{type:'string',enum:ids.filter(k=>k!=='calculator.run')}},required:['id'],additionalProperties:false},...(ids.includes('calculator.run')?[{type:'object',properties:{id:{type:'string',enum:['calculator.run']},kind:{type:'string',enum:kinds}},required:['id','kind'],additionalProperties:false}]:[])]};
    return {descriptor:{id,version:'1',title:calculator?'Схема калькулятора':'Схема инструмента',description:calculator?'Поля выбранного калькулятора для вызова или вопроса именно о его возможностях. Для общего объяснения схема не нужна.':'Показывает контракт одной доступной функции.',effect:'read',inputSchema:input,
     outputSchema:{...resultSummary,properties:{...resultSummary.properties,described:{type:'array',minItems:1,maxItems:1,items:{type:'string',maxLength:100}}},required:[...resultSummary.required,'described']}},
     parse:(c)=>{if(c.bindings.length)invalid('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,input);const target=calculator?'calculator.run':c.args.id as string;
      const desc=this.describe(target,c.args.kind as string|undefined);return {id:desc.id,version:desc.version,...(c.args.kind?{kind:c.args.kind as string}:{}),schema:desc.inputSchema};},
     execute:async(raw)=>({status:'ok',facts:[],warnings:[],descriptions:[raw as NonNullable<ToolOutput['descriptions']>[number]]})};
   };
   if(this.#entries.has('calculator.run')){const a=discovery(true);this.#entries.set(a.descriptor.id,a);}
   const a=discovery(false);this.#entries.set(a.descriptor.id,a);
  }
 }
 /** Returns a copy of the specific requested descriptor. The full calculator
  * union is never emitted as a default prompt attachment. */
 describe(id:string,kind?:string):Descriptor{
  const e=this.#entries.get(id);if(!e)throw new TypeError('AGENT_TOOL_UNAVAILABLE');
  if(id==='calculator.run'){
   const cap=calculatorCapabilities.find(c=>c.kind===kind);if(!cap)throw new TypeError('AGENT_CALCULATOR_KIND_REQUIRED');
   const published=cap.kind==='loan'?compositionLoanFacts:calculatorCompositionFacts(cap.kind as GeneralCalculatorKind);
   return structuredClone({...e.descriptor,inputSchema:e.acceptsScalarSources&&citationFields(cap.schema).length?{...cap.schema,properties:{...cap.schema.properties,sourceEvidence:sourcesFor(cap.schema)}}:cap.schema,description:e.descriptor.description+(published?' Доступные ключи результата: '+Object.keys(published).join(', ')+'.':'')});
  }
  if(kind!==undefined)throw new TypeError('AGENT_DESCRIPTOR_INVALID');
  return structuredClone(e.descriptor);
 }
 catalog(){return [...this.#entries.values()].map(({descriptor:{id,version,title,description,effect}})=>({id,version,title,description,effect}));}
 admitted=(id:string,v:string)=>this.#entries.get(id)?.descriptor.version===v;
 #entry(call:ToolCall){const e=this.#entries.get(call.tool);if(!e||e.descriptor.version!==call.toolVersion)throw new TypeError('AGENT_TOOL_UNAVAILABLE');return e;}
 #context():Context{return {basis:this.#basis,facts:{get:(b,r)=>this.#facts.get(b,r)}};}
 validate=(call:ToolCall)=>{this.#entry(call).parse(call,this.#context());};
 validateDeferred=(c:ToolCall)=>{
  if(c.tool!=='calculator.run'||c.toolVersion!=='1'||!this.admitted(c.tool,c.toolVersion))invalid('AGENT_BINDING_UNSUPPORTED');
  const cap=calculatorCapabilities.find(v=>v.kind===c.args.kind);if(!cap)throw new TypeError('AGENT_CALCULATOR_UNKNOWN');
  const targets=c.bindings.map(b=>b.targetField);if(targets.some(t=>!Object.hasOwn(cap.schema.properties,t)||Object.hasOwn(c.args,t)))invalid('AGENT_BINDING_CONFLICT');
  const schema=this.describe('calculator.run',c.args.kind as string).inputSchema as typeof cap.schema;
  assertClosedSchema(c.args,{...schema,required:schema.required.filter(t=>!targets.includes(t))});
 };
 /** Request-local identity after all arguments and owner scope handles resolve. */
 cacheIdentity(c:ToolCall){const e=this.#entry(c);if(e.descriptor.effect!=='read'&&e.descriptor.effect!=='calculate')return null;
  if(c.tool==='ledger.query'||c.tool==='ledger.details'){const v=e.parse(c,this.#context()) as {query:unknown};return {ledgerQuery:v.query};}
  if(c.tool==='history.inputs'&&c.args.scenario!==undefined)return {tool:c.tool,scenario:c.args.scenario,part:c.args.part??1,section:c.args.section??'inputs'};
  if(c.tool==='history.revise'){
   const p=e.parse(c,this.#context()) as {row:{id:string;card?:{slot:number}};value:unknown;notes:{field:string;value:unknown;quote:string}[]};
   // Wording changes do not buy the same verified calculation again. Keep
   // distinguishable hypotheses separate, including their source clause.
   if(!p.value)return {tool:c.tool,args:c.args};
   return {tool:c.tool,record:p.row.id,slot:p.row.card?.slot??-1,input:p.value,hypotheses:p.notes};
  }
  if(c.tool==='analytics.planbasis')return {tool:c.tool,window:e.parse(c,this.#context())};
  return {tool:c.tool,version:c.toolVersion,args:c.args,bindings:c.bindings};
 }
 async execute(call:ToolCall):Promise<ToolResult>{return (await this.defer(call))();}
 /** Read/calculate independently; publish facts in the scheduler's stable DAG
  * order. A deferred result cannot be published twice or after scope change. */
 async defer(call:ToolCall):Promise<()=>Promise<ToolResult>>{
  // A single call cannot assert that its own prerequisites succeeded.
  // The step scheduler resolves materialised dependencies before issuing it.
  if(!Array.isArray(call.after)||call.after.length)invalid('AGENT_DEPENDENCY_NOT_READY');
  const a=parseAgentAction({version:agentVersion,kind:'tools',calls:[call]},{
   maxCalls:1,admitted:this.admitted,checkArgs:()=>{},fact:r=>this.#facts.get(this.#basis,r),source:()=>{},missingField:()=>false});
  if(a.kind!=='tools')throw new Error('AGENT_TOOL_REQUIRED');const c=a.calls[0]!;const entry=this.#entry(c);
  assertSameAgentBasis(this.#basis,await this.#guard(c.tool,entry.descriptor.effect));
  const args=entry.parse(c,this.#context()),output=await entry.execute(args,this.#context(),c);
  assertSameAgentBasis(this.#basis,await this.#guard(c.tool,entry.descriptor.effect));
  const {status,warnings,descriptions,web,memoryPage,ledgerPresentation}=output;
  if(ledgerPresentation&&(!['ledger.query','ledger.details','ledger.select'].includes(c.tool)||!/^[a-z][a-z_]{0,35}$/u.test(ledgerPresentation.axis)||!['available','not_established','not_applicable'].includes(ledgerPresentation.components)||ledgerPresentation.components==='available'&&!output.facts.some(f=>f.parts?.length)))invalid('AGENT_LEDGER_PRESENTATION_INVALID');
  if(memoryPage&&(entry.descriptor.id!=='history.list'||memoryPage.length>4||new TextEncoder().encode(JSON.stringify(memoryPage)).length>1500||memoryPage.some(x=>!/^m[a-f0-9]{16}$/u.test(x.id)||!x.type||x.title.length>80)))invalid('AGENT_HISTORY_PAGE_INVALID');
  const before=output.facts.length;
  const projection={status,factCount:before,warnings,...(web?{webTransfers:web.transfers,webCandidates:web.candidates?.length??0}:{}),...(descriptions?{described:descriptions.map(d=>d.id)}:{})};
  if(descriptions)for(const d of descriptions){const target=this.describe(d.id,d.kind);
   if(target.version!==d.version||JSON.stringify(target.inputSchema)!==JSON.stringify(d.schema))invalid('AGENT_DESCRIPTOR_INVALID');
  }
  assertClosedSchema(projection,entry.descriptor.outputSchema);
  if((status==='ok'||status==='partial')===false&&before)invalid('AGENT_RESULT_CONFLICT');
  let used=false;return async()=>{
   if(used)throw new TypeError('AGENT_RESULT_ALREADY_PUBLISHED');used=true;
   assertSameAgentBasis(this.#basis,await this.#guard(c.tool,entry.descriptor.effect));
   const facts=this.#facts.addBatch(this.#basis,output.facts);
   return {callId:c.id,toolId:c.tool,toolVersion:c.toolVersion,status,facts,warnings:[...warnings],...(ledgerPresentation?{ledgerPresentation:structuredClone(ledgerPresentation)}:{}),...(memoryPage?{memoryPage:structuredClone(memoryPage)}:{}),...(web?{web:structuredClone(web)}:{}),...(descriptions?{descriptions:structuredClone(descriptions)}:{})};
  };
 }
}
export const resultSummary={type:'object',additionalProperties:false,properties:{status:{type:'string',enum:['ok','partial','unavailable','denied','failed','needs_input']},factCount:{type:'integer',minimum:0,maximum:128},warnings:{type:'array',maxItems:16,items:{type:'string',minLength:1,maxLength:80,pattern:'^[A-Z_0-9]+$'}}},required:['status','factCount','warnings']};
const descriptor=(id:string,title:string,inputSchema:unknown,description:string):Descriptor=>({id,version:'1',title,description,effect:'calculate',inputSchema,outputSchema:resultSummary});
type RequestOperand=(f:AgentFact,field:string,kind:string)=>boolean;
function boundValue(f:AgentFact,target:string,requestRaw=false){
 // A type match alone cannot turn transaction turnover or a forecast into
 // current cash. This first adapter consumes server-authorized assumptions or
 // calculator facts only; real ledger bindings need flow/stock proof.
 if(f.coverage!=='exact'&&f.coverage!=='conditional'||f.sourceKind==='ledger'&&!(f.coverage==='exact'&&f.period&&['monthlyIncomeRubles','monthlyExpensesRubles'].includes(target))||f.sourceKind==='public'&&!(target==='annualRatePercent'&&f.unit==='percent'&&f.coverage==='conditional'&&f.sourceRefs.length))invalid('AGENT_BINDING_BASIS_REQUIRED');
 if(!f.bindFields?.includes(target)&&!requestRaw)invalid('AGENT_BINDING_ROLE');
 if(target==='months'||target.endsWith('Months')){
  if(f.unit!=='months'||!/^\d{1,4}$/u.test(f.value))invalid('AGENT_BINDING_UNIT');return Number(f.value);
 }
 if(!target.endsWith('Rubles')&&!percentageField(target)||f.unit!==(target.endsWith('Rubles')?'money':'percent'))invalid('AGENT_BINDING_UNIT');
 const n=BigInt(f.value),a=n<0n?-n:n;return (n<0n?'-':'')+String(a/100n)+'.'+String(a%100n).padStart(2,'0');
}
export function availableOperands(facts:readonly AgentFact[],kind:string,requestOperand?:RequestOperand){
 const map=new Map<string,string[]>();for(const f of facts){if(f.bindKind&&f.bindKind!==kind)continue;
  const cap=requestOperand&&!f.bindFields?.length&&f.sourceKind==='user'?calculatorCapabilities.find(c=>c.kind===kind):null;
  const mapped=cap?Object.keys(cap.schema.properties).filter(field=>requestOperand!(f,field,kind)):[];
  for(const field of [...(f.bindFields??[]),...mapped]){try{boundValue(f,field,mapped.includes(field));}catch{continue;}map.set(field,[...(map.get(field)??[]),f.ref]);}
 }return map;
}
function boundCalculator(call:ToolCall,ctx:Context,requestOperand?:RequestOperand){
 if(typeof call.args.kind!=='string')invalid('AGENT_CALCULATOR_UNKNOWN');
 const cap=calculatorCapabilities.find(c=>c.kind===call.args.kind);if(!cap)throw new TypeError('AGENT_CALCULATOR_UNKNOWN');
 const args={...call.args};if(args.kind==='financial_expression'&&args.formulaOutput==='number')delete args.formulaOutput; // redundant legacy default, never coerce percent or incompatible operands
 for(const b of call.bindings){
  if(!Object.hasOwn(cap.schema.properties,b.targetField)||Object.hasOwn(args,b.targetField))invalid('AGENT_BINDING_CONFLICT');
  const fact=ctx.facts.get(ctx.basis,b.factRef);try{if(fact.bindKind&&fact.bindKind!==call.args.kind)invalid('AGENT_BINDING_ROLE');args[b.targetField]=boundValue(fact,b.targetField,requestOperand?.(fact,b.targetField,cap.kind)===true);}
  catch(e){if(e instanceof TypeError&&/^AGENT_BINDING_[A-Z_]+$/u.test(e.message))Object.assign(e,{bindingField:b.targetField});throw e;}
 }
 return parseCalculatorInput(args);
}
/** Only enable after validating relevance/grounding of *literal* arguments
 * against the user's plan. An invented rate cannot become a confirmed fact. */
export function calculatorAdapter(checkGrounding:(args:ReturnType<typeof parseCalculatorInput>,call:ToolCall)=>'exact'|'conditional',requestOperand?:RequestOperand):ToolAdapter{
 return {descriptor:descriptor('calculator.run','Финансовый расчёт',{anyOf:calculatorCapabilities.map(c=>c.schema)},'Исполняет выбранный штатный калькулятор; возвращает ссылки на рассчитанные показатели.'),
  parse:(c,x)=>{const a=boundCalculator(c,x,requestOperand);const coverage=checkGrounding(a,c);if(coverage!=='exact'&&coverage!=='conditional')throw new TypeError('AGENT_GROUNDING_REQUIRED');return {a,coverage};},
  execute:async(raw,x,c)=>{
   const {a,coverage}=raw as {a:ReturnType<typeof parseCalculatorInput>;coverage:'exact'|'conditional'};const result=calculateFinancial(a);
   const reportFacts=sectionFacts({index:1,label:'Результат расчёта',calculation:result});
   const deps=[...new Set(c.bindings.map(b=>x.facts.get(x.basis,b.factRef).ref))];
   const effective=deps.some(d=>x.facts.get(x.basis,d).coverage==='conditional')?'conditional':coverage;
   // Compare the same calculator output on the same personal basis, amounts,
   // schedule, tax/fee rules and horizon. Only an explicit rate may vary.
   const basisArgs=Object.fromEntries(Object.entries(a).filter(([k])=>k!=='annualRatePercent'));
   const series=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalFinancial(basisArgs)))),x=>x.toString(16).padStart(2,'0')).join('');
   const facts=await Promise.all(reportFacts.map(async f=>{
    const key=f.ref.slice('s1.'.length),catalogue=result.kind==='loan'?compositionLoanFacts:calculatorCompositionFacts(result.kind as GeneralCalculatorKind);
    const entries=Object.entries(catalogue??{}).filter(([alias,d])=>{
     if(d.unit!==f.unit)return false;
     if(d.key===key)return true;
     if(d.key!=='semantic:'+alias||!('metrics'in result))return false;
     const m=/^metric([1-9]\d*)$/u.exec(key);return !!m&&result.metrics[Number(m[1])-1]?.metricId===alias&&financialMetric(result,alias,d.unit)===f.value;
    });
    const [alias,d]=entries.length===1?entries[0]!:[null,null];
    const fields=['months','reserveMonths','baseRubles','principalRubles','targetRubles','reserveRubles','monthlyIncomeRubles','monthlyExpensesRubles','monthlyPaymentRubles','monthlyAdditionRubles',...explicitCapitalFields];
    const bindFields=d&&alias?fields.filter(field=>compositionFactAccepts(d,field)||explicitCapitalFact(result.kind,alias,field)):[];
    const keyBytes=new TextEncoder().encode(series+'|'+(alias??key)+'|'+f.unit);
    const comparisonKey=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',keyBytes)),x=>x.toString(16).padStart(2,'0')).join('');
    const input:NewFact={calculatorKind:a.kind,comparisonKey,method:'modelled',...(alias?{outputKey:alias}:{}),label:f.label,value:f.value,unit:d?.role==='duration'?'months':f.unit,sourceKind:'calculation',coverage:effective,dependencies:deps,sourceRefs:[],bindFields};
    return input;
   }));
   return {status:facts.length?'ok':'partial',facts,warnings:facts.length?[]:['AGENT_NO_PROJECTABLE_FACTS']};
  }};
}
