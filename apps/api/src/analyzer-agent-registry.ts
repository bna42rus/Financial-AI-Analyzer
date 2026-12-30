import {AgentFacts,type AgentBasis} from '../../../packages/analyzer/src/agent/facts.ts';
import {LedgerScopeBook} from '../../../packages/analyzer/src/agent/read-tools.ts';
import {AgentRegistry,calculatorAdapter,type Guard} from '../../../packages/analyzer/src/agent/registry.ts';
import {assumptionAdapter} from '../../../packages/analyzer/src/agent/assumptions.ts';
import {scenarioAdapters} from '../../../packages/analyzer/src/agent/scenarios.ts';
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
 reference?:true;planOnly?:{question:string};allowHousehold?:boolean;allowHistory?:boolean;scenarios?:true;web?:{config:WebConfig;deadline:number;maxTransfers:number};explicitProposal?:{change:NextChange;sourceAnswerId:string|null}};
/** Server-only assembly: no new public endpoint, independent budget or writes.
 * A writable preview adapter exists only with an explicit, server-compiled
 * proposal. Keep the actual preview out of model context and use ordinary UI. */
export function assembleAgentTools(input:Input){
 const basis:AgentBasis=Object.freeze({...input.basis}),book=new LedgerScopeBook(basis),sources=new SourceBook(basis,input.questionDate);
 const facts=new AgentFacts(basis,128,ref=>sources.has(basis,ref)),offer=input.explicitProposal?structuredClone(input.explicitProposal):null;
 let preview:AssistantProposal|null=null;
 for(const {label,query,exploratory} of input.issuedQueries)book.issue(basis,label,query,exploratory);
 const adapters=[calculatorAdapter(input.ground),...scenarioAdapters(input.comparable),...assembleOwnedAgentReads({...input,basis,book})];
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
