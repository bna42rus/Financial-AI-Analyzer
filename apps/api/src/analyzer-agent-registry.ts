import {citationFields,sourcesFor,percentageField} from '../../../packages/analyzer/src/agent/operand-modes.ts';
import {foldSource,sourceOccurrences} from '../../../packages/analyzer/src/next/source-literals.ts';
import {sourceReadSchema,type SourceReadArgs,type SelectionResult} from './analyzer-agent-selection.ts';
import {knownInput,type Known} from '../../../packages/analyzer/src/agent/context.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {AgentFacts,type AgentBasis,type AgentFact} from '../../../packages/analyzer/src/agent/facts.ts';
import {LedgerScopeBook} from '../../../packages/analyzer/src/agent/read-tools.ts';
import {AgentRegistry,calculatorAdapter,resultSummary,type ToolAdapter,type Guard} from '../../../packages/analyzer/src/agent/registry.ts';
import {assumptionAdapter} from '../../../packages/analyzer/src/agent/assumptions.ts';
import {scenarioAdapters,portionAdapter} from '../../../packages/analyzer/src/agent/scenarios.ts';
import {referenceAdapter,SourceBook} from '../../../packages/analyzer/src/agent/reference.ts';
import {historyAdapter,proposalAdapter} from '../../../packages/analyzer/src/agent/other-tools.ts';
import {conversationPolicy,wholePlanCandidate} from '../../../packages/analyzer/src/agent/conversation-policy.ts';
import {cashflowAdapter} from './analyzer-agent-cashflow.ts';
import type {State,Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {NextChange} from '../../../packages/analyzer/src/next/change.ts';
import {plainCalculation} from '../../../packages/analyzer/src/agent/dialogue-memory.ts';
import {resolveScenarioEdits,scenarioUnitOf,ScenarioEditIssue} from '../../../packages/analyzer/src/agent/scenario-edits.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';
import {canonicalRecipe,kernelVersion,scalarHundredths,type Recipe} from '../../../packages/analyzer/src/agent/scenario-record.ts';
import {calculatorCapabilities,calculatorVersion} from '../../../packages/analyzer/src/calculators.ts';
import {calculatorFieldLabel} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {WireIssue} from '../../../packages/analyzer/src/agent/model-wire.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import {assembleOwnedAgentReads} from './analyzer-agent-tools.ts';
import {prepareAssistantChange} from './assistant-changes.ts';
import {createPublicWeb,type WebConfig} from './analyzer-agent-web.ts';
import {readReference} from './reference-directory.ts';
type Input=Omit<Parameters<typeof assembleOwnedAgentReads>[0],'book'> & {questionDate:string;state:State;environment?:Environment;guard:Guard['check'];
 issuedQueries:readonly {label:string;query:Query;exploratory?:boolean}[];periodCandidates?:readonly {source:string;period:{from?:string;through?:string}}[];ground:(args:Parameters<Parameters<typeof calculatorAdapter>[0]>[0],call:Parameters<Parameters<typeof calculatorAdapter>[0]>[1],cited?:ReadonlySet<string>)=>'exact'|'conditional';knownForCalculation?:Known[];inputSources?:Map<string,Known>;comparable:Parameters<typeof scenarioAdapters>[0];
 recallAdapters?:ToolAdapter[];resolveSource?:(args:SourceReadArgs)=>Promise<SelectionResult>;priorCalculation?:readonly import('../../../packages/analyzer/src/agent/facts.ts').NewFact[];priorInputs?:readonly Known[];priorDisplayed?:readonly import('../../../packages/analyzer/src/agent/facts.ts').NewFact[];reference?:true;planOnly?:{question:string};mixedSummary?:boolean;allowHousehold?:boolean;allowHistory?:boolean;scenarios?:true;web?:{config:WebConfig;deadline:number;maxTransfers:number};explicitProposal?:{change:NextChange;sourceAnswerId:string|null}};
/** Server-only assembly: no new public endpoint, independent budget or writes.
 * A writable preview adapter exists only with an explicit, server-compiled
 * proposal. Keep the actual preview out of model context and use ordinary UI. */
export function assembleAgentTools(input:Input){
 const basis:AgentBasis=Object.freeze({...input.basis}),book=new LedgerScopeBook(basis),sources=new SourceBook(basis,input.questionDate);
 const facts=new AgentFacts(basis,128,ref=>sources.has(basis,ref)),offer=input.explicitProposal?structuredClone(input.explicitProposal):null;
 let preview:AssistantProposal|null=null;
 for(const {label,query,exploratory} of input.issuedQueries)book.issue(basis,label,query,exploratory);
 // A current user literal is a calculation operand, not a new known fact/role.
 // Stale refs, personal aggregates, reused equal-valued occurrences, unit/role contradictions
 // and explicit conditional/approximate inputs do not enter this path.
 const requestOperand=(f:AgentFact,field:string,kind:string):boolean=>{
  const question=input.environment?.question,k=input.inputSources?.get(f.ref);
  if(!question||!k||!['unassignedMoney','unassignedPercent'].includes(k.field)||f.sourceKind!=='user'||f.meaning!=='input'||f.coverage!=='exact'||f.bindKind||f.bindFields?.length||k.conditional||k.estimate||f.unit!==k.unit||f.value!==k.value)return false;
  if(!(/^\w+Rubles$/u.test(field)&&k.unit==='money'||percentageField(field)&&k.unit==='percent'))return false;
  const occurs=sourceOccurrences(k.quote,question);if(occurs.length!==1)return false;
  const span=occurs[0]!,known=input.knownForCalculation??[];
  if(known.some(v=>v.unit===k.unit&&(v.field===field&&v.value!==k.value||v.field!==field&&v.field!=='unassignedMoney'&&sourceOccurrences(v.quote,question).some(x=>x.start<span.end&&span.start<x.end))))return false;
  const canonical=foldSource(question),head=canonical.slice(0,span.start).trimEnd(),tail=canonical.slice(span.end).trimStart();
  // A cap/range/alternative is not a fixed personal operand without an
  // expressly named hypothesis. Never convert one endpoint into a promise.
  if(/(?:^|\s)(?:от|до|около|примерно|максимум|минимум|не выше|не ниже|не более|не менее|меньше|больше|либо|или)$/u.test(head)||/^(?:или|либо|[–—]\s*\d)/u.test(tail))return false;
  if((field==='annualRatePercent'&&/^(?:в|за) (?:месяц|день|недел)/iu.test(tail))||(k.unit==='money'&&!field.startsWith('monthly')&&/^(?:в месяц|ежемесячно)/iu.test(tail)))return false;
  const n=BigInt(f.value),abs=n<0n?-n:n,value=(n<0n?'-':'')+String(abs/100n)+'.'+String(abs%100n).padStart(2,'0');
  try{const proof=resolveScenarioEdits({kind,[field]:value} as NonNullable<ReturnType<typeof plainCalculation>>,question,[{field,value,unit:k.unit==='money'?'RUB':'percent',quote:k.quote}],known,true);
   return !proof.notes.length;}catch{return false;}
 };
 const basic=calculatorAdapter(input.ground,requestOperand);
 const preparedRecords=new Map<string,import('../../../packages/analyzer/src/agent/scenario-record.ts').Recipe>();
 const makeRecord=(c:Parameters<ToolAdapter['parse']>[0],v:{parsed:unknown;notes:string[]}):Recipe=>{
  const args=canonicalRecipe((v.parsed as {a:unknown}).a),env=input.environment!;const fields:Recipe['fields']={};let restricted=false;
  const citations=(c.args.sourceEvidence??[]) as {field:string;quote:string;conditional?:boolean}[];
  for(const [name,x] of Object.entries(args)){if(name==='kind')continue;
   const edge=c.bindings.find(b=>b.targetField===name),cited=citations.find(s=>s.field===name);
   if(edge){const f=facts.get(basis,edge.factRef),origin=input.inputSources?.get(f.ref);
    if(origin&&f.sourceKind==='user'&&f.value===origin.value&&f.unit===origin.unit&&sourceOccurrences(origin.quote,env.question).length===1&&(f.bindFields?.includes(name)||requestOperand(f,name,args.kind))){
     fields[name]={role:origin.conditional||origin.estimate?'interpreted':'user',message:env.requestId,fact:f.ref,quote:origin.quote,source:origin.field};
    }else{fields[name]={role:'derived',message:env.requestId,fact:f.ref,source:f.sourceKind,...(f.period?{period:f.period}:{})};restricted=true;}
   }else if(cited){const notice=v.notes.find(n=>n.startsWith((calculatorFieldLabel(args.kind,name)??name)+': '));fields[name]={role:cited.conditional||notice?'interpreted':'user',message:env.requestId,quote:cited.quote,...(notice?{notice}:{})};}
   else if(!Object.hasOwn(c.args,name)){fields[name]={role:'default',message:env.requestId};}
   else{const k=input.knownForCalculation?.find(v=>v.field===name&&sourceOccurrences(v.quote,env.question).length===1&&
      (v.unit==='money'||v.unit==='percent'?scalarHundredths(String(x))===v.value:String(x)===v.value));
    if(k)fields[name]={role:k.conditional||k.estimate?'interpreted':'user',message:env.requestId,quote:k.quote};
    else {fields[name]={role:'conditional',message:env.requestId};restricted=true;} // no independent current-user proof
   }
  }
  return {v:1 as const,calculator:calculatorVersion,kernel:kernelVersion(args.kind),args,fields,restricted,outputs:[]};
 };
 const cleanKey=(c:Parameters<ToolAdapter['parse']>[0])=>({args:c.args,bindings:c.bindings});
 const calc:ToolAdapter=!input.environment||!input.knownForCalculation?basic:{...basic,acceptsScalarSources:true,
  parse(c,ctx){
   const {sourceEvidence,...args}=c.args,clean={...c,args};
   if(sourceEvidence===undefined)return {parsed:basic.parse(clean,ctx),clean,notes:[] as string[],original:c};
   const cap=calculatorCapabilities.find(t=>t.kind===args.kind);if(!cap)throw Error('AGENT_CALCULATOR_UNKNOWN');
   const fields=citationFields(cap.schema),ev=sourceEvidence as {field:string;quote:string;conditional?:boolean}[],notes:string[]=[];
   if(Array.isArray(ev)){for(const [i,v] of ev.entries())if(!v||!fields.includes(v.field))throw new WireIssue({code:'AGENT_CALC_SOURCE_FIELD_UNKNOWN',path:'calls['+(+c.id.slice(1)-1)+'].args.sourceEvidence['+i+'].field',tool:'calculator.run',expected:fields});}
   assertClosedSchema(sourceEvidence,sourcesFor(cap.schema));if(new Set(ev.map(v=>v.field)).size!==ev.length)throw Error('AGENT_CALC_SOURCE_MODE_CONFLICT');
   const verified=calculatorAdapter((actual,call)=>{
    const a=Object.fromEntries(Object.entries(actual).filter(([,v])=>['string','boolean','number'].includes(typeof v))) as NonNullable<ReturnType<typeof plainCalculation>>;
    const bound=new Set<string>(),edits=ev.map((v,i)=>{const field=v.field,spec=(cap.schema.properties as Record<string,{type?:string;enum?:unknown[]}>)[field],unit=scenarioUnitOf(field,spec!),edge=call.bindings.find(b=>b.targetField===field);
     const error=(code:string):never=>{throw new WireIssue({code,path:'calls['+(+c.id.slice(1)-1)+'].args.'+field,tool:'calculator.run',expected:edge?['ref_without_quote']:[field,'value_with_quote']});};
     if(!unit||!Object.hasOwn(a,field)||!Object.hasOwn(args,field)&&!edge)return error('AGENT_CALC_SOURCE_LITERAL_REQUIRED');
     if(edge){const f=ctx.facts.get(ctx.basis,edge.factRef),k=input.inputSources?.get(edge.factRef);
      const question=input.environment!.question,ks=k&&sourceOccurrences(k.quote,question),vs=sourceOccurrences(v.quote,question);
      // Compatibility only: no invented origin, stale/user-equivalent-but-
      // unrelated fact, hypothesis, ledger value, duplicate occurrence or
      // conflicting scalar may be normalised to an already-issued reference.
      if(!k||k.conditional||k.estimate||v.conditional||f.sourceKind!=='user'||f.coverage!=='exact'||!(f.bindFields?.includes(field)||requestOperand(f,field,a.kind))||k.unit!==f.unit||k.value!==f.value||ks?.length!==1||vs.length!==1)return error('AGENT_CALC_REF_ALREADY_SOURCED');
      const x=ks[0]!,y=vs[0]!;if(!(x.start<=y.start&&x.end>=y.end||y.start<=x.start&&y.end>=x.end))return error('AGENT_CALC_REF_QUOTE_CONFLICT');
      bound.add(field);
     }
     return {...v,unit,value:a[field]};});
    try{const proof=resolveScenarioEdits(a,input.environment!.question,edits,input.knownForCalculation!,true);
     if(proof.notes.some(n=>bound.has(n.field)))throw new WireIssue({code:'AGENT_CALC_REF_QUOTE_CONFLICT',path:'calls['+(+c.id.slice(1)-1)+'].args',tool:'calculator.run'});
     if(proof.notes.some(n=>(n.unit==='RUB'||n.unit==='percent')&&!ev.some(x=>x.field===n.field&&x.conditional===true)))throw new WireIssue({code:'AGENT_CALC_CONFIRM_INTERPRETATION',path:'calls['+(+c.id.slice(1)-1)+'].args',tool:'calculator.run'});
     notes.push(...proof.notes.map(n=>(calculatorFieldLabel(a.kind,n.field)??n.field)+': '+n.label.trim()));
    }catch(err){if(!(err instanceof ScenarioEditIssue))throw err;
     throw new WireIssue({code:err.message.replace(/^AGENT_EDIT_/u,'AGENT_CALC_'),tool:'calculator.run',path:'calls['+(+c.id.slice(1)-1)+'].args.'+err.field+'.'+(err.key==='value'?'quote':err.key),expected:[err.field,...(err.unit?[err.unit]:[])]});}
    return input.ground(actual,call,new Set(edits.map(e=>e.field)));
   },requestOperand);
   return {parsed:verified.parse(clean,ctx),clean,notes,original:c};
  },async execute(v,x){const {parsed,clean,notes}=v as {parsed:unknown;clean:Parameters<ToolAdapter['parse']>[0];notes:string[]},out=await basic.execute(parsed,x,clean);
   if(out.status==='ok'&&'original'in (v as object))preparedRecords.set(canonicalFinancial(cleanKey((v as {original:Parameters<ToolAdapter['parse']>[0]}).original)),makeRecord((v as {original:Parameters<ToolAdapter['parse']>[0]}).original,{parsed,notes}));
   if(out.status==='ok'&&notes.length){out.warnings.push('AGENT_INTERPRETED_SCENARIO_ONLY');}return out;
  }};
 const adapters:ToolAdapter[]=[calc,...scenarioAdapters(input.comparable),portionAdapter(),...assembleOwnedAgentReads({...input,obligationPlanOnly:input.planOnly&&input.environment?.question===input.planOnly.question&&wholePlanCandidate(input.planOnly.question)&&!conversationPolicy(input.planOnly.question).deny?input.planOnly:undefined,obligationScope:input.environment?.global.filter,basis,book})];
 if(input.resolveSource){
  const resolve=input.resolveSource;
  adapters.push({descriptor:{id:'ledger.select',version:'1',title:'Расчёт по условиям из вопроса',description:'Для запрошенного отчёта без готового scopeRef передай показатель, точный период и все фильтры (дословно или literal внутри quote). В составном вопросе reportClause — целое предложение о выборке, с пунктуацией. Если область не подтверждена, уточни её, не убирай условия. Для общего вопроса не вызывай.',effect:'read',inputSchema:sourceReadSchema,outputSchema:resultSummary},
   parse(c){if(c.bindings.length)throw TypeError('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,sourceReadSchema);return c.args as SourceReadArgs;},
   async execute(raw,ctx,c){
    const proof=await resolve(raw as SourceReadArgs);
    if(proof.kind!=='selected'||proof.options.length!==1)return {status:'needs_input',facts:[],warnings:['AGENT_'+(proof.kind==='unresolved'?proof.reason:'scope_not_bound').toUpperCase()]};
    const b=new LedgerScopeBook(basis),s=proof.options[0]!,ref=b.issue(basis,s.label,s.query,false);
    const adapter=assembleOwnedAgentReads({...input,basis,book:b,allowBudget:undefined,allowObligations:undefined}).find(v=>v.descriptor.id==='ledger.query')!;
    const read={...c,tool:'ledger.query',args:{scopeRef:ref}};
    return adapter.execute(adapter.parse(read,ctx),ctx,read);
   }});
 }
 if(input.priorDisplayed?.length&&!input.recallAdapters?.some(a=>a.descriptor.id==='history.disclosed')){
  const values=structuredClone(input.priorDisplayed),schema={type:'object',properties:{},additionalProperties:false,required:[]};
  adapters.push({descriptor:{id:'history.disclosed',version:'1',title:'Показанные итоги прошлого шага',description:'Вернуть только ранее показанные агрегаты того же актуального чата, без нового чтения. Требуется явное topicLink:continue. Сохраняет роль и период, не является текущим балансом.',effect:'read',inputSchema:schema,outputSchema:resultSummary},
   parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,schema);return null;},
   async execute(){return {status:values.some(v=>v.coverage==='partial')?'partial':'ok',facts:structuredClone([...values]),warnings:['AGENT_PREVIOUS_PUBLISHED_OBSERVATION']};}});
 }
 if(input.recallAdapters?.length)adapters.push(...input.recallAdapters);
 if(!adapters.some(a=>a.descriptor.id==='history.inputs')&&(input.priorInputs?.length||input.priorCalculation?.length)){
  const values=[...(input.priorInputs??[]).map(knownInput),...input.priorCalculation??[]],schema={type:'object',properties:{},additionalProperties:false,required:[]};
  adapters.push({descriptor:{id:'history.inputs',version:'1',title:'Прежние условия задачи',description:'Получить ранее установленные условия пользователя в том же актуальном диалоге. Только вместе с topicLink:continue. Это не чтение операций, баланса или прошлого ответа.',effect:'read',inputSchema:schema,outputSchema:resultSummary},
   parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,schema);return null;},
   async execute(){return {status:'ok',facts:structuredClone(values),warnings:[]};}});
 }
 if(input.scenarios){adapters.push(assumptionAdapter());if(input.environment&&(input.allowHousehold||input.mixedSummary)){const cf=cashflowAdapter({...input,basis,env:input.environment});if(cf)adapters.push(cf);}}
 if(input.environment&&input.planOnly&&!input.allowHousehold){const read=cashflowAdapter({...input,basis,env:input.environment},input.planOnly);if(read)adapters.push(read);}
 const web=input.web?createPublicWeb(input.web.config,basis,sources,input.questionDate,input.web.deadline,input.web.maxTransfers):undefined;
 if(web)adapters.push(...web.adapters);
 const history=input.allowHistory?historyAdapter(basis,input.state):null;if(history)adapters.push(history);
 if(input.reference)adapters.push(referenceAdapter(basis,sources,request=>input.within(db=>readReference(db,request,input.questionDate,false))));
 if(offer)adapters.push(proposalAdapter(basis,async()=>{if(preview)return;
  preview=await input.within(db=>prepareAssistantChange(db,basis.ownerId,basis.requestId,offer.change,offer.sourceAnswerId,basis.chatId));
 }));
 return {basis,facts,sources,web,requestOperand,recordFor:(c:Parameters<ToolAdapter['parse']>[0])=>preparedRecords.get(canonicalFinancial(cleanKey(c))),restoreCited(c:Parameters<ToolAdapter['parse']>[0],r:import('../../../packages/analyzer/src/agent/registry.ts').ToolResult){
  if(c.tool==='calculator.run'&&calc.acceptsScalarSources&&r.status==='ok'){
   const info=calc.parse(c,{basis,facts}) as {parsed:unknown;notes:string[]};preparedRecords.set(canonicalFinancial(cleanKey(c)),makeRecord(c,info));}
 },scopes:book.handles(basis),registry:new AgentRegistry({basis,check:input.guard},facts,adapters),
  preview:():AssistantProposal|null=>preview&&structuredClone(preview)};
}
