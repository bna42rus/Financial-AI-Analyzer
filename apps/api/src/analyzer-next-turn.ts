/** Ordinary turn assembly, shared by HTTP and synthetic acceptance. No DB
 * driver or acceptance oracle; callers provide guarded transaction callbacks. */
import {nextModelCall} from './analyzer-next-model-call.ts';
import {asksToCheckPreviousTotal,previousMerchantReport,reviewNextUnderstanding} from './analyzer-next-review.ts';
import {presentNextResult} from './analyzer-next-presenter.ts';
import {nextUnderstandingCall} from './analyzer-next-understanding.ts';
import {independentlyVerified} from './analyzer-next-verification.ts';
import {changeInspection,localChangeIntent} from '../../../packages/analyzer/src/next/local-change.ts';
import type {ChangeInspection} from '../../../packages/analyzer/src/next/local-change.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {localLoanIntent} from '../../../packages/analyzer/src/next/local-loan.ts';
import {localReportIntent} from '../../../packages/analyzer/src/next/local-report.ts';
import {localAnalysisIntent} from '../../../packages/analyzer/src/next/local-analysis.ts';
import {localSourceIntent} from '../../../packages/analyzer/src/next/local-source.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import {ChangeError} from '../../../packages/analyzer/src/assistant-changes.ts';
import type {NextChange} from '../../../packages/analyzer/src/next/change.ts';
import type {BudgetTaskRequest,BudgetReadExecution} from '../../../packages/analyzer/src/budget-read.ts';
import {localContextInformation,localResultExplanation,needsDailyDepositTerms,nextInformationText} from '../../../packages/analyzer/src/next/information.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import type {SimpleIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {requiredCalculatorFields} from '../../../packages/analyzer/src/next/calculation.ts';
import type {State} from '../../../packages/analyzer/src/next/tasks.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {TurnResult,PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Prepared,Environment,ReportRead} from '../../../packages/analyzer/src/next/tasks.ts';
import type {FinancialSourceRequest,FinancialSourcesResult} from '../../../packages/analyzer/src/financial-sources.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {AssistantModel,AssistantJournal} from './assistant-workflow.ts';
import {resolveLedgerEvidence} from '../../../packages/analyzer/src/next/ledger-evidence.ts';
import type {LedgerEvidence} from '../../../packages/analyzer/src/next/ledger-evidence.ts';

// Interpret explicit instructions about this turn outside quoted labels.
// Keep the original question for source evidence and the durable request.
const modelName=String.raw`(?:ИИ|нейросет(?:ь|и)|искусственн(?:ый|ого) интеллект(?:а)?|языков(?:ую|ой) модел(?:ь|и))`;
const noAiDirective=new RegExp(String.raw`(?:^|(?<=[\s,;:.!?]))(?:без (?:обращения к )?${modelName}|не +(?:используй(?:те)? +${modelName}|обращай(?:ся|тесь) +к +(?:ИИ|нейросети|языковой модели)))(?=$|[\s,;:.!?])`,'giu');

function localOnlyQuestion(question:string):string|null{
 const visible=question.replace(/«[^»]*»|“[^”]*”|"[^"]*"|'[^']*'/gu,quote=>'#'.repeat(quote.length));
 const directives=[...visible.matchAll(noAiDirective)];
 if(!directives.length)return null;
 let text=question;
 for(const directive of directives.reverse())text=text.slice(0,directive.index)+text.slice(directive.index+directive[0].length);
 return text.replace(/^[\s,;:.!?]+|[\s,;:.!?]+$/gu,'').replace(/\s{2,}/gu,' ');
}

function depositClarification(state:State,question:string):SimpleIntent|null{
 const pending=state.pending;
 if(!pending||pending.draft.kind!=='calculation'||pending.draft.calculator!=='deposit')return null;
 const draft=pending.draft;
 const missing=requiredCalculatorFields('deposit').filter(field=>draft.input[field]===undefined);
 if(draft.unresolvedFields?.length||missing.length!==1||missing[0]!=='capitalization')return null;
 // Resolve only a whole, explicit answer to this exact pending condition.
 const phrase=question.trim().toLocaleLowerCase('ru-RU').replace(/\s+/gu,' ').replace(/[.!?]+$/u,'').trimEnd();
 if(phrase!=='с капитализацией'&&phrase!=='без капитализации')return null;
 return {version:intentVersion,action:'calculate',binding:{mode:'answer',clarification:pending.handle,option:null},
  parameters:{calculator:'deposit',edits:[{field:'capitalization',op:'set',value:phrase==='с капитализацией',quote:question.trim()}]},
  presentation:{format:'auto',detail:'normal'}};
}

/** Same ordinary engine for HTTP and synthetic acceptance. The caller owns
 * authorization/read transactions; expectations are never execution services. */
type ReadExecution={answer:Answer;dependencyIds?:string[]};
export async function executeNextTurn(session:PrototypeSession,env:Environment,getModel:()=>AssistantModel,journal:AssistantJournal,authorize:()=>Promise<void>,readTool:(query:Query,task:Prepared,modelVersion:string|null)=>Promise<ReadExecution>,dispatch:'allow'|'replay_only'='allow',additional?:{ledgerEvidence?:(request:LedgerEvidence)=>Promise<{text:string;dependencyIds:string[]}>;budgets?:(request:BudgetTaskRequest)=>Promise<BudgetReadExecution>;propose?:(change:NextChange,sourceAnswerId:string|null)=>Promise<{proposal:AssistantProposal;dependencyIds:string[]}>;readReport?:(queries:ReportRead[],modelVersion:string|null)=>Promise<ReadExecution[]>;source?:(request:FinancialSourceRequest)=>Promise<FinancialSourcesResult>;inspect?:(inspection:ChangeInspection,sourceAnswerId:string|null)=>Promise<{text:string;dependencyIds:string[]}>}){
  const localOnly=localOnlyQuestion(env.question);
  const localText=localOnly??env.question;
  if(!journal.receipt.calls.length&&needsDailyDepositTerms(localText)){
   await authorize();
   const code='TASK_DEPOSIT_DAILY_INPUT_REQUIRED';
   const result:TurnResult={status:'ambiguous',code,replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   const answer:Answer={registryVersion,mode:'clarification',notice:{kind:'clarification',code},text:'Для точного расчёта нужны даты открытия и закрытия, даты пополнений и правила банка для ежедневного начисления, капитализации и округления. Укажите эти условия. По месячной модели можно дать только отдельную оценку.'};
   return {result,answer};
  }
  const independent=journal.receipt.calls.length?null:nextInformationText(localText);
  const state=independent||journal.receipt.calls.length?null:session.snapshot();
  const information=independent??(state?localContextInformation(localText,state):null);
  if(information){
   await authorize();
   const result:TurnResult={status:'explanation',replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false,preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
   const answer:Answer={registryVersion,mode:'ai',text:information};return {result,answer};
  }
  const inspection=state&&additional?.inspect?changeInspection(localText):null;
  if(inspection){
   await authorize();
   const base={replayed:false,understandingCalls:0,asOfRevision:env.dataRevision,historical:false} as const;
   const active=state!.history.find(task=>task.handle===state!.active);
   try{
    const inspected=await additional!.inspect!(inspection,active?.kind==='read'||active?.kind==='proposal'&&inspection.kind==='proposal_impact'?active.requestId:null);
    await authorize();
    const result:TurnResult={...base,status:'explanation',preparation:{status:'explanation',subject:{kind:'concept',question:env.question},historical:null}};
    const answer:Answer={registryVersion,mode:'deterministic',text:inspected.text};
    return {result,answer,dependencyIds:inspected.dependencyIds};
   }catch(error){
    if(!(error instanceof ChangeError))throw error;
    const result:TurnResult={...base,status:'failed',code:error.code};
    return {result,answer:presentNextResult(result,undefined)};
   }
  }
  const clarification=state?depositClarification(state,localText):null;
  const local=clarification??(state?localSourceIntent(localText,state)??localResultExplanation(localText,state)??localAnalysisIntent(localText,state,env.date)??localReportIntent({...env,question:localText},state)??localLoanIntent(localText,state)??localCalculatorIntent(localText,state)??localChangeIntent(localText,state,env.catalog):null);
  if(localOnly!==null&&!local){
   await authorize();
   const code='TASK_NO_AI_UNSUPPORTED';
   const result:TurnResult={status:'unsupported',preparation:{status:'unsupported',code},replayed:false,
    understandingCalls:0,asOfRevision:env.dataRevision,historical:false};
   return {result,answer:presentNextResult(result,undefined)};
  }
  const model=local?null:getModel();
  const previousState=asksToCheckPreviousTotal(env.question)?state??session.snapshot():null;
  let prepared:Prepared|undefined,read:ReadExecution|undefined,report:ReadExecution[]|undefined,budgets:BudgetReadExecution|undefined,proposalDependencies:string[]|undefined;
  const result=await session.run(env,{async understand(input){
   if(local)return {relevance:'financial',intent:local};
   return (await nextModelCall(model!,journal,nextUnderstandingCall(input,journal.receipt.calls[0]),0,dispatch)).value;
  }},{
   current:()=>env,authorize,
   review:async(input,reply,compiled)=>{
    if(local)return true;
    const snapshot=session.snapshot();
    if(!journal.receipt.calls[1]&&independentlyVerified(snapshot,env,compiled))return true;
    return reviewNextUnderstanding(input,reply,snapshot,env,model!,journal,dispatch,compiled);
   },
   tools:{guard:async task=>{await authorize();prepared=task;},read:async(query,task)=>{
    read=await readTool(query,task,model?.bound.modelVersion??null);
    return read.answer.result!;
   },readReport:additional?.readReport?async queries=>{
    report=await additional.readReport!(queries,model?.bound.modelVersion??null);
    return report.map(entry=>entry.answer.result!);
   }:undefined,budgets:additional?.budgets?async request=>{budgets=await additional.budgets!(request);return budgets.value;}:undefined,
    propose:additional?.propose?async (change,source)=>{
     const prepared=await additional.propose!(change,source);proposalDependencies=prepared.dependencyIds;
     return prepared.proposal;
    }:undefined,source:additional?.source},

  });
  if(result.status==='explanation'&&result.preparation.status==='explanation'){
   const subject=result.preparation.subject;
   if(subject.kind!=='concept'&&subject.kind!=='result'&&additional?.ledgerEvidence){
    const inspected=await additional.ledgerEvidence(resolveLedgerEvidence(subject,env));
    await authorize();
    return {result,answer:{registryVersion,mode:local?'deterministic' as const:'ai' as const,text:inspected.text},dependencyIds:inspected.dependencyIds};
   }
  }
  const answer=presentNextResult(result,prepared,read?.answer,report?.map(entry=>entry.answer),env.question);
  if(previousState&&prepared?.kind==='read'&&result.status==='completed'&&result.outcome.kind==='read'){
   const previous=previousMerchantReport(prepared,previousState),metric=prepared.node.query.metric;
   const before=previous?.result.totals[metric],after=result.outcome.result.totals[metric];
   if(before!==undefined&&after!==undefined)answer.text+=' '+(before===after?'Итог совпадает с предыдущей сводкой.':'Итог отличается от сохранённой сводки.');
  }
  if(prepared)answer.presentation=prepared.presentation;
  if(local&&answer.mode==='ai')answer.mode='deterministic';
  return {result:local?{...result,understandingCalls:0}:result,answer,
   dependencyIds:result.status==='completed'&&report?report.flatMap(entry=>entry.dependencyIds??[]):read?.dependencyIds??budgets?.dependencyIds??proposalDependencies,
   localClarification:clarification!==null};
}
