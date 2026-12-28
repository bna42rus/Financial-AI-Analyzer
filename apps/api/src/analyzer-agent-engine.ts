import {createHash} from 'node:crypto';
import {agentVersion} from '../../../packages/analyzer/src/agent/contracts.ts';
import {prepareAgentContext,knownInput,consultationIntent} from '../../../packages/analyzer/src/agent/context.ts';
import {runAgentLoop} from '../../../packages/analyzer/src/agent/loop.ts';
import {adviceText,type AgentMemo,type AgentTurnResult} from '../../../packages/analyzer/src/agent/answer.ts';
import {goalEvidence,goalPlan,mergeGoal} from '../../../packages/analyzer/src/next/goal-context.ts';
import {calculateFinancial,calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {sectionFacts} from '../../../packages/analyzer/src/report.ts';
import {registryVersion,type Query} from '../../../packages/analyzer/src/registry.ts';
import {compileTask} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';
import type {AssistantModel} from './assistant-workflow.ts';
import type {NextExecution,NextStoreContext} from './analyzer-next-store.ts';
import {assistantWireBody} from './assistant-transport.ts';
import {agentModelCall} from './analyzer-next-model-call.ts';
import {assembleAgentTools} from './analyzer-agent-registry.ts';
import {persistAgentLineage} from './analyzer-agent-lineage.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';
/** The choice is subordinate to the existing deterministic proof and pending
 * state, not the presence of a word such as “complex”. */
export function handOffToAgent(q:string,local:Intent|undefined,ctx:NextStoreContext){
 if(!ctx.journal.receipt.agent)return false;
 const s=ctx.session.snapshot();
 if(ctx.journal.receipt.calls.length)return true;
 if(local?.action==='propose'||s.pending&&local?.binding.mode==='answer')return false;
 if(!local)return true;
 if(consultationIntent(q))return true;
 return !!s.agentLast&&s.agentLast.status==='clarify'&&local.binding.mode==='continue';
}
export async function executeAgentTurn(ctx:NextStoreContext,local:Intent|undefined,scoped:Intent|undefined,model:AssistantModel,deadline:number):Promise<NextExecution>{
 const {environment:e,session,journal}=ctx,policy=journal.receipt.agent;
 if(!policy||!journal.recordToolStep||model.bound.modelVersion!=='openai/gpt-oss-120b')throw new Error('AGENT_CONFIGURATION_DENIED');
 const state=session.snapshot(),basis={...e.scope,requestId:e.requestId,dataRevision:e.dataRevision,accessRevision:e.accessRevision,globalRevision:e.global.revision};
 let lockedQuery:Query|undefined;
 for(const i of [local,scoped])if(i?.action==='read')try{const p=compileTask(state,e,i).preparation;if(p.status==='ready'&&p.task.kind==='read'){lockedQuery=p.task.node.query;break;}}catch{/* An unresolved scope is never silently used as a confirmed read. */}
 const input=prepareAgentContext(e,state.agentLast,lockedQuery);const deps=new Set<string>();
 const sourceByRole=new Map(input.known.map(k=>[k.field,k]));
 const goalFields=new Set(['targetRubles','initialRubles','monthlyIncomeRubles','monthlyExpensesRubles','priceRubles']);
 const tools=assembleAgentTools({basis,state,issuedQueries:input.issuedQueries,within:ctx.within,calendar:ctx.calendar,questionDate:e.date,allowObligations:true,
  allowBudget:()=>true,reference:true,scenarios:consultationIntent(e.question)?true:undefined,guard:async()=>ctx.within(async()=>basis),
  keepLineage:async(l,db)=>{await persistAgentLineage(db,basis,l);for(const id of l.transactionIds)deps.add(id);},
  ground:(args,c)=>{
   // Locked roles keep their own meaning. A scalar without a verified input
   // remains a scenario assumption, never a personal balance or market rate.
   for(const [k,v] of Object.entries(args)){
    if(typeof v!=='string'||c.bindings.some(b=>b.targetField===k))continue;
    const known=sourceByRole.get(k==='monthlyExpensesRubles'?'monthlyLivingRubles':k);
    if(known&&known.unit==='money'&&calculatorRublesMinor(v)!==known.value)throw new TypeError('AGENT_LOCKED_VALUE_CONFLICT');
    if((goalFields.has(k)||k==='principalRubles')&&!known)throw new TypeError('AGENT_PERSONAL_VALUE_UNCONFIRMED');
    if((k.endsWith('Percent')||k.endsWith('Rubles'))&&!known&&calculatorRublesMinor(v)!=='0')throw new TypeError('AGENT_USE_VERIFIED_OR_SCENARIO_FACT');
   }
   return 'conditional';
  },comparable:(a,b,op)=>{
   if(a.ref===b.ref||a.unit!==b.unit&&op!=='percentage'&&op!=='divide'&&op!=='multiply')return false;
   if(a.sourceKind!==b.sourceKind||a.coverage==='unknown'||b.coverage==='unknown')return false;
   // Matched metric, role and horizon before comparing alternatives.
   return a.label===b.label&&canonicalFinancial(a.period??null)===canonicalFinancial(b.period??null);
  }});
 const known=input.known.map(k=>({field:k.field,ref:tools.facts.add(basis,knownInput(k))}));
 if(input.previous&&state.agentLast)await ctx.within(db=>persistAgentLineage(db,basis,{transactionIds:[],fileIds:[],messageIds:[state.agentLast!.requestId]}));
 // An optional *baseline*, never the whole answer to a strategy request. Do
 // not trust goalEvidence alone: every amount passed here was independently
 // established from this request and must match the merged native draft.
 if(!input.conflicts.length&&['targetRubles','initialRubles','monthlyIncomeRubles','monthlyLivingRubles'].every(k=>sourceByRole.has(k))&&sourceByRole.get('incomeBasis')?.value!=='До налогов'){
  try{const native=mergeGoal({purpose:null,edits:[]},e.question);const gs=goalEvidence(e.question);
   const agree=gs.length>0&&gs.every(g=>{const k=sourceByRole.get(g.field);return !!k&&(k.unit==='text'||k.unit==='months'?k.unit==='text'||k.value===String(g.value):k.value===calculatorRublesMinor(String(g.value)));});
   if(agree){const plan=goalPlan(native);if('execution'in plan){const calc=calculateFinancial(plan.execution.input);
    for(const f of sectionFacts({index:1,label:'Базовый сценарий',calculation:calc})){
     const isMonth=f.unit==='count'&&f.label==='Срок, месяцев';tools.facts.add(basis,{label:f.label+(isMonth?' (базовый сценарий)':''),value:f.value,unit:isMonth?'months':f.unit,sourceKind:'calculation',coverage:'conditional',dependencies:known.map(v=>v.ref),sourceRefs:[],bindFields:isMonth?['months']:[]});
    }}}
  }catch{/* No complete comparable baseline: the goal/inputs still go to the agent. */}
 }
 const policies=['goal_amount','period','net_income','living_expenses','initial_savings','risk_preference','horizon','liquidity','profession','source','reference','criterion'];
 const filled:Record<string,string>={goal_amount:'targetRubles',living_expenses:'monthlyLivingRubles',initial_savings:'initialRubles',horizon:'months'};
 const missing=policies.filter(k=>!(filled[k]&&sourceByRole.has(filled[k]!))&&!(k==='net_income'&&sourceByRole.has('monthlyIncomeRubles')&&sourceByRole.get('incomeBasis')?.value==='На руки')&&!(k==='period'&&(input.periodKnown||lockedQuery?.filter.from&&lockedQuery?.filter.through||consultationIntent(e.question)&&!/(?:тот|этот|прошлый) период/iu.test(e.question))));
 const initial=tools.registry.catalog().filter(d=>['ledger.query','calculator.describe','scenario.assume','scenario.compare','sources.reference'].includes(d.id)).map(v=>({tool:v.id,schema:tools.registry.describe(v.id).inputSchema}));
 const result=await runAgentLoop({limits:policy,basis,facts:tools.facts,sources:tools.sources,registry:tools.registry,scopes:tools.scopes,previous:input.previous,
  known,consultation:consultationIntent(e.question),question:e.question,date:e.date,timezone:ctx.calendar.timezone,initialSchemas:initial,missingFields:missing,deadline,now:()=>performance.now(),
  guard:()=>ctx.within(async()=>{}),records:()=>journal.receipt.toolSteps??[],record:s=>journal.recordToolStep!(s),digest:s=>createHash('sha256').update(s).digest('hex'),
  ask:async(i,prompt,wire)=>{
   const call={phase:'agent_action' as const,protocol:agentVersion,prompt,input:wire,schema:{type:'object',required:['version','kind'],properties:{version:{const:agentVersion},kind:{enum:['tools','clarify','finish']}}}};
   if(Buffer.byteLength(assistantWireBody(call,model.bound,'cashneuro-intent-prototype/1'))>policy.maxContextBytes)throw new Error('AGENT_CONTEXT_LIMIT');
   return (await agentModelCall(model,journal,call,i,deadline)).value;
  }});
 const advice=result.advice,text=adviceText(advice),memo:AgentMemo={version:agentVersion,requestId:e.requestId,question:e.question,answer:text,date:e.date,
  dataRevision:e.dataRevision,accessRevision:e.accessRevision,globalRevision:e.global.revision,status:advice.status,known:input.known,...(result.field?{field:result.field}:{})};
 session.rememberAgentTurn(e,memo);
 const base={advice:true as const,replayed:false,historical:false,asOfRevision:e.dataRevision,understandingCalls:result.modelCalls};
 const turn:AgentTurnResult=advice.status==='complete'?{...base,status:'completed',outcome:{kind:'agent_answer',requestId:e.requestId}}:
  {...base,status:advice.status==='clarify'?'ambiguous':advice.status,code:advice.status==='clarify'?'TASK_CLARIFICATION_REQUIRED':advice.status==='partial'?'AGENT_PARTIAL':'AGENT_UNAVAILABLE'};
 return {result:turn,answer:{registryVersion,mode:advice.status==='clarify'?'clarification':advice.status==='unavailable'?'unavailable':'ai',text,advice,
  ...(result.options?.length?{entityChoices:result.options.map(label=>({label,reply:label}))}:{})},dependencyIds:[...deps]};
}
