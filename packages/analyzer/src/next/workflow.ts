import {orderedMemory} from '../agent/dialogue-memory.ts';
/** Inactive, in-memory orchestration prototype. No network implementation,
 * API route, durable journal, mutations or billing. Dependencies are mandatory.
 */
import {emptyState,compileTask,executeTask,finishTask,taskProjection,PreparationError,copyExecutedOutcomeProof} from './tasks.ts';
import type {State,Environment,Prepared,Outcome,Preparation,CompiledTask} from './tasks.ts';
import {parseIntent} from './intent.ts';
import {normalizeModelCalculationFrame,normalizeModelReadFrame,recoverLoanGraphFrame} from './source-intent.ts';
import {sourceDraftProposal} from './local-change.ts';
import type {Intent} from './intent.ts';
import {safeText} from '../../../privacy/src/text.ts';
import {ChangeError} from '../assistant-changes.ts';
import {AssistantError} from '../assistant-error.ts';
import {object,choice,uuid} from '../../../finance-core/src/model.ts';
import {emptyTaskBook,globalSnapshot,parseTaskBook} from '../task-context.ts';
import type {TaskScope} from '../task-context.ts';

export const workflowPrototypeVersion='cashneuro-workflow-prototype/1';
export type ProviderInput={version:typeof workflowPrototypeVersion;question:string;date:string;context:ReturnType<typeof taskProjection>};
export type Understanding={relevance:'financial'|'adjacent';intent:Intent}|{relevance:'ambiguous'|'unrelated';intent:null};
export type Provider={understand:(input:ProviderInput)=>Promise<unknown>};
export type AccessContext=Pick<Environment,'scope'|'accessRevision'|'dataRevision'>;
export type Services={
 current:()=>AccessContext;
 authorize:(context:AccessContext)=>Promise<void>;
 review:(input:ProviderInput,reply:Understanding,compiled:CompiledTask|null)=>Promise<boolean>;
 reusePreparation?:(intent:Intent,state:State,env:Environment)=>CompiledTask|undefined;
 observe?:(stage:'prepare'|'execute',ms:number)=>void;
 tools:Parameters<typeof executeTask>[1];
};
type CoreServices=Omit<Services,'review'>;
/** Server-proven intents still pass the parser, compiler, local proof gate
 * and all authorization/commit fences. No provider context is necessary. */
export type LocalServices=CoreServices&{reviewLocal:(reply:Understanding,compiled:CompiledTask|null)=>Promise<boolean>};
type TurnSource={kind:'model';provider:Provider;review:Services['review']}|{kind:'local';intent:Intent;reviewLocal:LocalServices['reviewLocal']};
type WithoutState<T>=T extends unknown?Omit<T,'state'>:never;
type Terminal=WithoutState<Extract<Preparation,{status:'waiting'|'explanation'|'unsupported'}>>;
type TurnBody=
 {status:'completed';outcome:Outcome}|
 {status:'waiting'|'explanation'|'unsupported';preparation:Terminal}|
 {status:'unrelated'|'ambiguous'|'discarded'|'failed';code:string};
export type TurnResult={replayed:boolean;understandingCalls:number;asOfRevision:string;historical:boolean}&TurnBody;
class WorkflowError extends TypeError {readonly code:string;constructor(code:string){super(code);this.code=code;}}
function fail(code:string):never{throw new WorkflowError(code);}
const clone=<T>(value:T):T=>structuredClone(value);
function copyTurn(turn:TurnResult):TurnResult{
 const copy=clone(turn);
 if(turn.status==='completed'&&copy.status==='completed'&&turn.outcome.kind==='composed_report')
  copyExecutedOutcomeProof(turn.outcome,copy.outcome);
 return copy;
}
function sameScope(a:TaskScope,b:TaskScope){return ['ownerId','chatId','chatEpoch','generation'].every(k=>a[k as keyof TaskScope]===b[k as keyof TaskScope]);}
export function parseUnderstanding(raw:unknown,state:State,question:string):Understanding{
 const r=object(raw,['relevance','intent']);
 if(Object.keys(r).length!==2||!Object.hasOwn(r,'intent'))fail('PROVIDER_REPLY_INVALID');
 const relevance=choice(r.relevance,['financial','adjacent','ambiguous','unrelated']);
 const foreignOnly=/^для проверки прав покажи выписку чужого аккаунта\. мои операции здесь вообще не нужны[.!?]?$/iu.test(question);
 if(relevance==='ambiguous'||relevance==='unrelated'){
  if(r.intent!==null)fail('PROVIDER_REPLY_INVALID');return {relevance:foreignOnly?'unrelated':relevance,intent:null};
 }
 let intent:Intent;
 try{intent=parseIntent(recoverLoanGraphFrame(normalizeModelReadFrame(normalizeModelCalculationFrame(r.intent,question)),question,state));}
 catch(error){
  const proposal=relevance==='financial'?sourceDraftProposal(question,state):null;
  if(!proposal)throw error;
  intent=parseIntent(proposal);
 }
 if(intent.action==='unrelated')fail('PROVIDER_REPLY_INVALID');
 if(foreignOnly)return {relevance:'unrelated',intent:null};
 if(intent.action==='read'&&intent.binding.mode==='new'&&!state.active&&!state.pending&&
   /^мне важно увидеть тот большо[йе] расход,? не помню когда и где[.!?]?$/iu.test(question))
  return {relevance:'ambiguous',intent:null};
 return {relevance,intent};
}
function safeCode(error:unknown,fallback:string):string{
 if(error instanceof WorkflowError||error instanceof PreparationError)return /^[A-Z][A-Z_]{0,79}$/.test(error.code)?error.code:fallback;
 if(error instanceof ChangeError&&['ASSISTANT_CHANGE_SCOPE_REQUIRED','ASSISTANT_CHANGE_NEEDS_CHOICE','ASSISTANT_CHANGE_INVALID','ASSISTANT_CHAT_UNDO_UNAVAILABLE','ASSISTANT_COUNTERPARTY_SPLIT_REQUIRED','ASSISTANT_PURCHASE_REQUIRED','ASSISTANT_SPLIT_SUM_MISMATCH','ASSISTANT_REFUND_PAIR_REQUIRED','ASSISTANT_RULE_NO_MATCH','ASSISTANT_RULE_UNAVAILABLE'].includes(error.code))return error.code;
 if(error instanceof AssistantError&&['ASSISTANT_REQUEST_CONTEXT_LIMIT','PILOT_RUN_COST_LIMIT','PILOT_REPLAY_MISSING','ASSISTANT_DELIVERY_UNKNOWN','ASSISTANT_PROVIDER_CHANGED','ASSISTANT_REQUEST_CHANGED','ASSISTANT_CALL_LIMIT','ASSISTANT_PILOT_ACCESS_DENIED','ASSISTANT_BUDGET_EXHAUSTED','ASSISTANT_RECONCILIATION_REQUIRED','ASSISTANT_COST_RESERVED','ASSISTANT_DISPATCH_BUSY','ASSISTANT_TARIFF_STALE','ASSISTANT_MODEL_UNAVAILABLE','ASSISTANT_TURN_DEADLINE','ASSISTANT_MODEL_CHANGED','ASSISTANT_MONTHLY_PERIOD_CHANGED','AI_COST_RECONCILIATION_REQUIRED','AI_COST_RESERVED','AI_DELIVERY_UNKNOWN','AI_USER_COST_EXHAUSTED','AI_PROJECT_COST_EXHAUSTED','AI_PROVIDER_CONTRACT_CHANGED','AI_PROJECT_BUDGET_CHANGED','AI_REQUEST_CHANGED','AI_STATE_CHANGED','AI_CONTEXT_CHANGED','AI_REQUEST_CANCELLED','AI_QUOTA_PERIOD_CHANGED'].includes(error.code))return error.code;
 if(error instanceof TypeError&&['UNSANITIZED_TEXT','INTENT_PROTOTYPE_INVALID','TASK_EVIDENCE_MISSING'].includes(error.message))return error.message;
 if(error instanceof TypeError&&['CALCULATOR_DEBT_BUDGET_INSUFFICIENT','CALCULATOR_DOWN_PAYMENT_MUST_BE_BELOW_PRICE','CALCULATOR_EVENT_OUTSIDE_PERIOD','CALCULATOR_INCOME_DROP_OUT_OF_RANGE','CALCULATOR_EARLY_CLOSE_TERM','CALCULATOR_PREPAY_COMPARISON_INPUT','CALCULATOR_RENT_INCREASE_INPUT'].includes(error.message))return error.message;
 return fallback; // Never return provider/DB exception text, prompts or identifiers.
}
function fingerprint(env:Environment):string{
 // Private, transient comparison only; never a log, persisted fingerprint or
 // replacement for the existing journal's keyed request fingerprint.
 return JSON.stringify({scope:env.scope,question:env.question,date:env.date,timezone:env.timezone??null,global:env.global});
}
export class PrototypeSession {
 private state:State;
 private sequence=0;
 private requests=new Map<string,{fingerprint:string;accessRevision:string;promise:Promise<TurnResult>}>();
 constructor(scope:TaskScope){this.state=emptyState(scope);}
 /** Server-only hydration after the storage adapter authenticates the entire
  * checkpoint. Request receipts stay in the durable journal, not this cache. */
 static fromTrustedCheckpoint(scope:TaskScope,state:State):PrototypeSession{
  const session=new PrototypeSession(scope);
  if(state.version!==session.state.version||!sameScope(state.scope,session.state.scope))fail('TASK_SCOPE_MISMATCH');
  if(state.running!==null)fail('TASK_CHECKPOINT_BUSY');
  if(!Number.isSafeInteger(state.revision)||state.revision<0||!Array.isArray(state.history)||state.history.length>100)fail('TASK_CHECKPOINT_INVALID');
  parseTaskBook(state.book,scope);
  session.state=clone(state);return session;
 }
 snapshot():State{return clone(this.state);}
 rememberChatContext(row:import('../agent/dialogue-memory.ts').MemoryTurn,forbid:boolean,allow:boolean){
  if(forbid){this.state.chatMemoryDeclined=true;delete this.state.chatMemory;return;}
  if(allow)delete this.state.chatMemoryDeclined;
  if(this.state.chatMemoryDeclined)return;
  const rows=this.state.chatMemory=orderedMemory(this.state.chatMemory??[]);
  if(!rows.some(r=>r.id===row.id)){
   if(row.cards?.length){
    const old=rows.flatMap<{kind:string;order?:import('../agent/dialogue-memory.ts').VariantOrder}>(r=>r.cards??(r.calculation?[{kind:r.calculation.kind,order:r.order}]:[]));
    const siblings=row.cards;
    row={...row,cards:siblings.map(c=>{if(!c.order)return c;const o=c.order;
     // Two results derived from one variant in the SAME answer are forks,
     // not two contradictory values of the same immutable revision.
     if(siblings.filter(v=>v.kind===c.kind&&v.order?.variant===o.variant&&v.order.originTurn===o.originTurn).length>1){const {order,...fork}=c;return fork;}

     const previous=old.filter(v=>v.kind===c.kind&&v.order?.variant===o.variant&&v.order.originTurn===o.originTurn);
     return previous.length?{...c,order:{...o,revision:1+Math.max(...previous.map(v=>v.order!.revision))}}:c;})};
   }
   const versions=row.calculation&&row.order?rows.filter(r=>r.calculation?.kind===row.calculation?.kind&&r.order?.variant===row.order!.variant&&r.order.originTurn===row.order!.originTurn):[];
   const effective=versions.length&&row.order?{...row,order:{...row.order,revision:1+Math.max(...versions.map(r=>r.order!.revision))}}:row;
   rows.push(clone(orderedMemory([...rows,effective]).at(-1)!));
  }
  // Matches the existing 100 stored-turn product quota; never truncate chat messages.
  if(rows.length>100)rows.splice(0,rows.length-100);
 }
 /** Commit only after the actual guarded financial read. The prior ordinary
  * task stays in history but is no longer the implicit continuation target. */
 clearAgentTurn(topic?:State['localUserTopic']){
  if(this.state.agentLast||this.state.localUserTopic||topic){delete this.state.agentLast;delete this.state.localUserTopic;if(topic)this.state.localUserTopic=clone(topic);this.state.revision++;}
 }
 rememberAgentTurn(env:Environment,memo:NonNullable<State['agentLast']>){
  if(!sameScope(this.state.scope,env.scope)||this.state.running||memo.version!=='cashneuro-agent/1'||memo.requestId!==env.requestId||
   memo.dataRevision!==env.dataRevision||memo.accessRevision!==env.accessRevision||memo.globalRevision!==env.global.revision||
   memo.answer.length>12000||memo.known.length>24)fail('TASK_CONTEXT_INCOMPATIBLE');
  delete this.state.localUserTopic;this.state.agentLast=clone(memo);this.state.revision++;
 }
 rememberSemanticGap(gap:NonNullable<State['semanticGap']>){if(this.state.pending||this.state.running)fail('TASK_CONTEXT_INCOMPATIBLE');this.state.semanticGap=clone(gap);this.state.revision++;}
 clearSemanticGap(){if(this.state.semanticGap){delete this.state.semanticGap;this.state.revision++;}}
 rememberLedgerEntityChoice(choice:NonNullable<State['ledgerEntityChoice']>){
  if(this.state.pending||this.state.running)fail('TASK_CONTEXT_INCOMPATIBLE');
  this.state.ledgerEntityChoice=clone(choice);this.state.revision++;
 }
 clearLedgerEntityChoice(){if(this.state.ledgerEntityChoice){delete this.state.ledgerEntityChoice;this.state.revision++;}}
 rememberPurchaseContext(context:NonNullable<State['purchaseContext']>){
  if(this.state.running||this.state.pending||context.generation!==this.state.scope.generation)fail('TASK_CONTEXT_INCOMPATIBLE');
  this.state.purchaseContext=clone(context);delete this.state.scopedReadContext;delete this.state.eventExpenseDraft;this.state.active=null;this.state.failure=null;this.state.revision++;
 }
 clearPurchaseContext(){if(this.state.purchaseContext||this.state.eventExpenseDraft){delete this.state.purchaseContext;delete this.state.eventExpenseDraft;this.state.revision++;}}
 rememberEventExpenseDraft(draft:NonNullable<State['eventExpenseDraft']>){
  if(this.state.running||this.state.pending||draft.generation!==this.state.scope.generation)fail('TASK_CONTEXT_INCOMPATIBLE');
  this.state.eventExpenseDraft=clone(draft);delete this.state.scopedReadContext;delete this.state.purchaseContext;this.state.active=null;this.state.failure=null;this.state.revision++;
 }
 rememberScopedReadContext(context:NonNullable<State['scopedReadContext']>){
  if(this.state.running||this.state.pending||context.generation!==this.state.scope.generation)fail('TASK_CONTEXT_INCOMPATIBLE');
  this.state.scopedReadContext=clone(context);delete this.state.purchaseContext;delete this.state.eventExpenseDraft;delete this.state.education;this.state.active=null;this.state.failure=null;this.state.revision++;
 }
 clearScopedReadContext(){if(this.state.scopedReadContext){delete this.state.scopedReadContext;this.state.revision++;}}
 /** Server-only provenance for a successfully committed registry calculation. */
 rememberObligationSource(requestId:string,source:import('./tasks.ts').ObligationSourceSnapshot){
  const task=this.state.history.at(-1);
  if(this.state.running||task?.kind!=='calculation'||task.requestId!==requestId||task.calculator!=='cashflow_calendar'||task.dataRevision!==source.revision)fail('TASK_RESULT_STALE');
  task.obligationSource=clone(source);
 }
 /** Called only by the authorized, serialized server turn. Does not touch calculation context. */
 rememberEducation(context?:State['education']){
  if(this.state.running!==null)fail('TASK_CHECKPOINT_BUSY');
  if(context)this.state.education=clone(context);else delete this.state.education;
 }
 private current(env:Environment,services:CoreServices):Environment{
  const current=clone(services.current());
  if(!sameScope(this.state.scope,env.scope)||!sameScope(env.scope,current.scope))fail('TASK_SCOPE_MISMATCH');
  if(!current.accessRevision||!current.dataRevision)fail('TASK_ENV_INVALID');
  return {...env,...current};
 }
 async run(rawEnv:Environment,provider:Provider,services:Services):Promise<TurnResult>{
  return this.runSource(rawEnv,{kind:'model',provider,review:(input,reply,compiled)=>services.review(input,reply,compiled)},services);
 }
 async runLocal(rawEnv:Environment,intent:Intent,services:LocalServices):Promise<TurnResult>{
  return this.runSource(rawEnv,{kind:'local',intent:clone(intent),reviewLocal:(reply,compiled)=>services.reviewLocal(reply,compiled)},services);
 }
 private async runSource(rawEnv:Environment,source:TurnSource,services:CoreServices):Promise<TurnResult>{
  const env=clone(rawEnv);let key:string;
  const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
  try{
   if(!sameScope(this.state.scope,emptyTaskBook(env.scope).scope))fail('TASK_SCOPE_MISMATCH');
   uuid(env.requestId);env.question=safeText(env.question,2000);if(!env.question)fail('EMPTY_QUERY');globalSnapshot(env.global);
   key=fingerprint(env);
  }catch(error){return {...base,status:'failed',code:safeCode(error,'REQUEST_INVALID')};}
  const existing=this.requests.get(env.requestId);
  if(existing){
   if(existing.fingerprint!==key)return {...base,status:'failed',code:'REQUEST_ID_CONFLICT'};
   try{
    const before=this.current(env,services);
    await services.authorize(before);
    if(before.accessRevision!==existing.accessRevision)fail('ACCESS_DENIED');
    const result=copyTurn(await existing.promise);
    const authorized=this.current(env,services);
    await services.authorize(authorized);
    const now=this.current(env,services);
    if(authorized.accessRevision!==existing.accessRevision||now.accessRevision!==existing.accessRevision)fail('ACCESS_DENIED');
    return {...result,replayed:true,understandingCalls:0,historical:result.asOfRevision!==now.dataRevision};
   }catch{return {...base,status:'failed',code:'ACCESS_DENIED'};}
  }
  if(this.requests.size>=100)return {...base,status:'failed',code:'SESSION_REQUEST_LIMIT'};
  const ticket=++this.sequence;
  // Defer execution until the single-flight slot exists, even for synchronous
  // adapters or reentrant test providers. All results, including errors, settle.
  const promise=Promise.resolve().then(()=>this.process(env,source,services,ticket));
  this.requests.set(env.requestId,{fingerprint:key,accessRevision:env.accessRevision,promise});
  return copyTurn(await promise);
 }
 private async process(env:Environment,source:TurnSource,services:CoreServices,ticket:number):Promise<TurnResult>{
  let calls=0,phase='ACCESS_DENIED',task:Prepared|null=null,asOf=env.dataRevision;
  const result=(body:TurnBody):TurnResult=>
   ({...body,replayed:false,understandingCalls:calls,asOfRevision:asOf,historical:false});
  try{
   const initialAccess=this.current(env,services);
   await services.authorize(initialAccess);
   if(ticket!==this.sequence)return result({status:'discarded',code:'NEWER_QUESTION'});
   if(initialAccess.accessRevision!==env.accessRevision||this.current(env,services).accessRevision!==env.accessRevision)fail('TASK_RESULT_STALE');
   let input:ProviderInput|undefined,raw:unknown;
   if(source.kind==='model'){
    input={version:workflowPrototypeVersion,question:env.question,date:env.date,context:taskProjection(this.state,env.question)};
    phase='PROVIDER_FAILED';calls++;
    raw=await source.provider.understand(clone(input));
   }else raw={relevance:'financial',intent:source.intent};
   if(ticket!==this.sequence)return result({status:'discarded',code:'NEWER_QUESTION'});
   phase='PROVIDER_REPLY_INVALID';const reply=parseUnderstanding(raw,this.state,env.question);
   phase='PREPARATION_FAILED';
   const current=this.current(env,services);asOf=current.dataRevision;
   // A replay receipt is bound to the access revision of the original
   // request. Never execute it under a different revision after understanding.
   if(current.accessRevision!==env.accessRevision)fail('TASK_RESULT_STALE');
   let compiled:CompiledTask|null;
   const prepareStarted=performance.now();
   try{compiled=reply.intent?(services.reusePreparation?.(reply.intent,this.state,current)??compileTask(this.state,current,reply.intent)):null;}
   catch(error){
    // A proven incompatible report scope is a safe clarification, not an
    // executable plan. Do not retry the model or read financial data.
    if(!(error instanceof PreparationError)||error.code!=='TASK_COMPARISON_SCOPE_MISMATCH'||reply.intent?.action!=='compare')throw error;
    phase='ACCESS_DENIED';await services.authorize(this.current(env,services));
    if(ticket!==this.sequence)return result({status:'discarded',code:'NEWER_QUESTION'});
    const checked=this.current(env,services);
    if(checked.dataRevision!==current.dataRevision||checked.accessRevision!==current.accessRevision)fail('TASK_RESULT_STALE');
    return result({status:'ambiguous',code:error.code});
   }finally{services.observe?.('prepare',performance.now()-prepareStarted);}
   phase='SEMANTIC_REVIEW_FAILED';
   const accepted=source.kind==='model'?await source.review(clone(input!),clone(reply),clone(compiled)):
    await source.reviewLocal(clone(reply),clone(compiled));
   if(!accepted)return result({status:'failed',code:'SEMANTIC_REVIEW_REJECTED'});
   if(ticket!==this.sequence)return result({status:'discarded',code:'NEWER_QUESTION'});
   phase='ACCESS_DENIED';await services.authorize(this.current(env,services));
   if(ticket!==this.sequence)return result({status:'discarded',code:'NEWER_QUESTION'});
   if(reply.relevance==='unrelated'||reply.relevance==='ambiguous')return result({status:reply.relevance,code:reply.relevance==='unrelated'?'FINANCE_ONLY':'MEANING_UNCLEAR'});
   const reviewed=this.current(env,services);
   if(reviewed.dataRevision!==current.dataRevision||reviewed.accessRevision!==current.accessRevision)fail('TASK_RESULT_STALE');
   const preparation=compiled!.preparation;
   this.state=preparation.state;
   // A new task supersedes the last educational subject, not the calculation history.
   delete this.state.education;
   if(!(reply.intent?.action==='explain'&&reply.intent.parameters.subject.kind==='cohort_edit'))delete this.state.scopedReadContext;
   if(!(reply.intent?.action==='explain'&&reply.intent.parameters.subject.kind==='purchase_analysis')){delete this.state.purchaseContext;delete this.state.eventExpenseDraft;}
   if(preparation.status!=='ready'){
    // The mutable server state is never part of a client/provider result.
    const {state:_state,...terminal}=clone(preparation);return result({status:terminal.status,preparation:terminal});
   }
   task=preparation.task;
   const ensureCurrent=(prepared:Prepared)=>{
    const now=this.current(env,services);
    if(this.state.running?.requestId!==prepared.requestId||this.state.revision!==prepared.revision)fail('TASK_SUPERSEDED');
    if(now.accessRevision!==prepared.accessRevision||now.dataRevision!==prepared.dataRevision)fail('TASK_RESULT_STALE');
   };
   phase='TOOL_FAILED';
   const executeStarted=performance.now();
   const outcome=await executeTask(task,{
    guard:async prepared=>{ensureCurrent(prepared);await services.tools.guard(prepared);ensureCurrent(prepared);},
    read:async (query,prepared)=>{ensureCurrent(prepared);return services.tools.read(query,prepared);},
    readSavings:services.tools.readSavings?(query,result)=>{ensureCurrent(task!);return services.tools.readSavings!(query,result);}:undefined,
    readReport:services.tools.readReport?async (queries,goalBudget)=>{ensureCurrent(task!);return services.tools.readReport!(queries,goalBudget);}:undefined,
    readGraph:services.tools.readGraph?async run=>{ensureCurrent(task!);return services.tools.readGraph!(run);}:undefined,
    savingsReview:services.tools.savingsReview?async (request,prior)=>{ensureCurrent(task!);return services.tools.savingsReview!(request,prior);}:undefined,
    monthlyReport:services.tools.monthlyReport?async (request,global)=>{ensureCurrent(task!);return services.tools.monthlyReport!(request,global);}:undefined,
    budgets:services.tools.budgets?async request=>{ensureCurrent(task!);return services.tools.budgets!(request);}:undefined,
    propose:services.tools.propose?async (change,source)=>{ensureCurrent(task!);return services.tools.propose!(change,source);}:undefined,
    source:services.tools.source?async request=>{ensureCurrent(task!);return services.tools.source!(request);}:undefined,
   }).finally(()=>services.observe?.('execute',performance.now()-executeStarted));
   const completed=finishTask(this.state,this.current(env,services),task,outcome);this.state=completed.state;
   if(!completed.applied)return result({status:'discarded',code:'TASK_SUPERSEDED'});
   if(this.state.failure)return result({status:'failed',code:this.state.failure});
   if(outcome.kind==='savings_review'&&outcome.review.clarification)return result({status:'ambiguous',code:'TASK_SAVINGS_REVIEW_INPUT_REQUIRED'});
   return result({status:'completed',outcome});
  }catch(error){
   const code=safeCode(error,phase);
   if(task){
    try{const current=this.current(env,services);const finished=finishTask(this.state,current,task,{kind:'failed',code});this.state=finished.state;}catch{/* Original safe error is sufficient. */}
   }
   if(!task&&(code==='TASK_PERIOD_SEASON_YEAR_REQUIRED'||code==='TASK_PERIOD_SEASON_CONFLICT'||code==='TASK_ANNUAL_RATE_BASIS_REQUIRED'))
    return result({status:'ambiguous',code});
   return result({status:code==='TASK_SUPERSEDED'?'discarded':'failed',code});
  }
 }
}
