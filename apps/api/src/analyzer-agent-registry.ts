import {sourceReadSchema,type SourceReadArgs,type SelectionResult} from './analyzer-agent-selection.ts';
import {knownInput,type Known} from '../../../packages/analyzer/src/agent/context.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {AgentFacts,type AgentBasis} from '../../../packages/analyzer/src/agent/facts.ts';
import {LedgerScopeBook} from '../../../packages/analyzer/src/agent/read-tools.ts';
import {AgentRegistry,calculatorAdapter,resultSummary,type ToolAdapter,type Guard} from '../../../packages/analyzer/src/agent/registry.ts';
import {assumptionAdapter} from '../../../packages/analyzer/src/agent/assumptions.ts';
import {scenarioAdapters,portionAdapter} from '../../../packages/analyzer/src/agent/scenarios.ts';
import {referenceAdapter,SourceBook} from '../../../packages/analyzer/src/agent/reference.ts';
import {historyAdapter,proposalAdapter} from '../../../packages/analyzer/src/agent/other-tools.ts';
import {cashflowAdapter} from './analyzer-agent-cashflow.ts';
import type {State,Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {NextChange} from '../../../packages/analyzer/src/next/change.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import {assembleOwnedAgentReads} from './analyzer-agent-tools.ts';
import {prepareAssistantChange} from './assistant-changes.ts';
import {createPublicWeb,type WebConfig} from './analyzer-agent-web.ts';
import {readReference} from './reference-directory.ts';
type Input=Omit<Parameters<typeof assembleOwnedAgentReads>[0],'book'> & {questionDate:string;state:State;environment?:Environment;guard:Guard['check'];
 issuedQueries:readonly {label:string;query:Query;exploratory?:boolean}[];ground:Parameters<typeof calculatorAdapter>[0];comparable:Parameters<typeof scenarioAdapters>[0];
 recallAdapters?:ToolAdapter[];resolveSource?:(args:SourceReadArgs)=>Promise<SelectionResult>;priorCalculation?:readonly import('../../../packages/analyzer/src/agent/facts.ts').NewFact[];priorInputs?:readonly Known[];priorDisplayed?:readonly import('../../../packages/analyzer/src/agent/facts.ts').NewFact[];reference?:true;planOnly?:{question:string};allowHousehold?:boolean;allowHistory?:boolean;scenarios?:true;web?:{config:WebConfig;deadline:number;maxTransfers:number};explicitProposal?:{change:NextChange;sourceAnswerId:string|null}};
/** Server-only assembly: no new public endpoint, independent budget or writes.
 * A writable preview adapter exists only with an explicit, server-compiled
 * proposal. Keep the actual preview out of model context and use ordinary UI. */
export function assembleAgentTools(input:Input){
 const basis:AgentBasis=Object.freeze({...input.basis}),book=new LedgerScopeBook(basis),sources=new SourceBook(basis,input.questionDate);
 const facts=new AgentFacts(basis,128,ref=>sources.has(basis,ref)),offer=input.explicitProposal?structuredClone(input.explicitProposal):null;
 let preview:AssistantProposal|null=null;
 for(const {label,query,exploratory} of input.issuedQueries)book.issue(basis,label,query,exploratory);
 const adapters:ToolAdapter[]=[calculatorAdapter(input.ground),...scenarioAdapters(input.comparable),portionAdapter(),...assembleOwnedAgentReads({...input,basis,book})];
 if(input.resolveSource){
  const resolve=input.resolveSource;
  adapters.push({descriptor:{id:'ledger.select',version:'1',title:'Расчёт по условиям из вопроса',description:'Если готовой ledgerScopes нет, выбери показатель и передай дословные период и названия из текущего вопроса (для границы — вместе с оператором и единицей, для вида — «покупки»). Только явно запрошенная выборка своих операций. Не для общих вопросов.',effect:'read',inputSchema:sourceReadSchema,outputSchema:resultSummary},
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
 if(input.priorDisplayed?.length){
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
 if(input.scenarios){adapters.push(assumptionAdapter());if(input.environment&&input.allowHousehold){const cf=cashflowAdapter({...input,basis,env:input.environment});if(cf)adapters.push(cf);}}
 if(input.environment&&input.planOnly&&!input.allowHousehold){const read=cashflowAdapter({...input,basis,env:input.environment},input.planOnly);if(read)adapters.push(read);}
 const web=input.web?createPublicWeb(input.web.config,basis,sources,input.questionDate,input.web.deadline,input.web.maxTransfers):undefined;
 if(web)adapters.push(...web.adapters);
 const history=input.allowHistory?historyAdapter(basis,input.state):null;if(history)adapters.push(history);
 if(input.reference)adapters.push(referenceAdapter(basis,sources,request=>input.within(db=>readReference(db,request,input.questionDate))));
 if(offer)adapters.push(proposalAdapter(basis,async()=>{if(preview)return;
  preview=await input.within(db=>prepareAssistantChange(db,basis.ownerId,basis.requestId,offer.change,offer.sourceAnswerId,basis.chatId));
 }));
 return {basis,facts,sources,web,scopes:book.handles(basis),registry:new AgentRegistry({basis,check:input.guard},facts,adapters),
  preview:():AssistantProposal|null=>preview&&structuredClone(preview)};
}
