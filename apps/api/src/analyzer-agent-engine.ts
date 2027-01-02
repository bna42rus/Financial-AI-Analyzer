import {percentageField} from '../../../packages/analyzer/src/agent/operand-modes.ts';
import {independentScopeClauses} from './analyzer-agent-selection.ts';
import {datedMeasureOffer,datedBudgetOffer} from './analyzer-dated-measure.ts';
import {selectorBody,selectableRead,fromSourceSelection,type SourceReadArgs} from './analyzer-agent-selection.ts';
import {assembleRecall,visibleMemory,loadPostedRecipe} from './analyzer-agent-recall.ts';
import {chatPolicy,memoryWireSizes,type PublicMemory} from '../../../packages/analyzer/src/agent/dialogue-memory.ts';
import {selectedCalculationInputs,durationReplacement,compatiblePreviousInputs} from '../../../packages/analyzer/src/agent/calculation-context.ts';
import {historicalReadPeriodFacts} from '../../../packages/analyzer/src/next/period.ts';
import {deriveReportFact} from '../../../packages/analyzer/src/report.ts';
import {scalarSource,statedReduction} from '../../../packages/analyzer/src/agent/scalar-proof.ts';
import {independentReportClauses} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {asksOwnedRead,privateReadVeto,wholePlanCandidate,conversationPolicy} from '../../../packages/analyzer/src/agent/conversation-policy.ts';
import {evidencePlan} from '../../../packages/analyzer/src/agent/evidence-plan.ts';
import {proveExpressionDefinition} from '../../../packages/analyzer/src/next/financial-expression.ts';
import {scenarioFact} from '../../../packages/analyzer/src/agent/facts.ts';
import {flashModel} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {availableOperands} from '../../../packages/analyzer/src/agent/registry.ts';
import {provenRelation} from '../../../packages/analyzer/src/agent/scenarios.ts';
import {explicitAdvisoryProposal} from './analyzer-agent-explicit-proposal.ts';
import {createHash} from 'node:crypto';
import {taskFor,closedWindow,mayPrepare,relativeGoal} from '../../../packages/analyzer/src/agent/advice-basis.ts';
import {actionSchema,topicActionSchema} from '../../../packages/analyzer/src/agent/model-wire.ts';
import {agentSystemPrompt} from '../../../packages/analyzer/src/agent/prompt.ts';
import {agentVersion} from '../../../packages/analyzer/src/agent/contracts.ts';
import {prepareAgentContext,knownInput,consultationIntent} from '../../../packages/analyzer/src/agent/context.ts';
import {runAgentLoop} from '../../../packages/analyzer/src/agent/loop.ts';
import {adviceText,describeParts,type AgentMemo,type AgentTurnResult} from '../../../packages/analyzer/src/agent/answer.ts';
import {canonicalArgs} from '../../../packages/analyzer/src/agent/parameter-format.ts';
import {calculateFinancial,calculatorRublesMinor,calculatorCapabilities} from '../../../packages/analyzer/src/calculators.ts';
import {sectionFacts} from '../../../packages/analyzer/src/report.ts';
import {registryVersion,type Query} from '../../../packages/analyzer/src/registry.ts';
import {localLoanTerms} from '../../../packages/analyzer/src/local-plan.ts';
import {compileTask,emptyState} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';
import type {AssistantModel} from './assistant-workflow.ts';
import type {NextExecution,NextStoreContext} from './analyzer-next-store.ts';
import {assistantWireBody} from './assistant-transport.ts';
import {agentModelCall} from './analyzer-next-model-call.ts';
import {assembleAgentTools} from './analyzer-agent-registry.ts';
import {persistAgentLineage} from './analyzer-agent-lineage.ts';
import {planLedgerEntities,proveCompleteLedger,readEnvelope,explicitLedgerMeasure,blockedLiteralReason,mentionedLedgerScopeOptions,extraEntityNames,ledgerContextSignal} from './analyzer-ledger-entities.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';
/** The choice is subordinate to the existing deterministic proof and pending
 * state, not the presence of a word such as “complex”. */
// Previous one-turn no-read instructions do not prohibit a later, wholly
// proved new native ledger read. This probe uses only already-bound catalogue
// metadata, no SQL and no agent. The genuine route must independently match
// the exact intent with the real directory before a single read takes place.
export function freshReadAfterTurnVeto(ctx:NextStoreContext){
 const e=ctx.environment,s=ctx.session.snapshot(),p=s.agentLast;if(!p?.privateReadsDeclined||!p.privateReadTurnOnly||s.pending||s.running||s.failure||e.ledgerPartialRoles?.length||conversationPolicy(e.question).deny||!e.ownedBankIds)return;
 const q=planLedgerEntities(e,{banks:[...e.ownedBankIds],merchants:[],overflow:false});
 if(q?.status!=='ready'||!q.complete||!q.ownMeasure||q.intent.binding.mode!=='new'||q.envelope?.mode==='continue')return;
 if(proveCompleteLedger(q,e,emptyState(e.scope)))return q.intent;
}
export function handOffToAgent(local:Intent|undefined,ctx:NextStoreContext,whole:boolean){
 if(!ctx.journal.receipt.agent)return false;
 const cp=chatPolicy(ctx.environment.question),last=ctx.session.snapshot();
 if(privateReadVeto(ctx.environment.question,last.agentLast??last.localUserTopic))return !(whole&&local?.action==='read'&&canonicalFinancial(local)===canonicalFinancial(freshReadAfterTurnVeto(ctx)??null));
 if(local&&local.binding.mode!=='new'&&(cp.forbid||ctx.session.snapshot().chatMemoryDeclined&&!cp.allow))return true;
 // Never publish a local history comparison whose years are still unbound.
 // This gate uses the candidate's typed action, not the user's choice of words.
 if(whole&&local?.binding.mode==='new'&&(local.action==='read'||local.action==='report'&&local.parameters.steps.some(s=>s.intent.action==='read'))){
  const e=ctx.environment;try{historicalReadPeriodFacts(e.question,e.date,e.global.filter);}
  catch(err){if(err instanceof TypeError&&/^TASK_PERIOD_/u.test(err.message))return true;throw err;}
 }
 if(!whole&&!ctx.journal.receipt.calls.length&&local?.action==='calculate'&&local.binding.mode==='new'&&local.parameters.calculator==='loan'){
  const terms=localLoanTerms(ctx.environment.question);
  if(terms?.payment&&local.parameters.edits.length===Object.keys(terms).length&&Object.entries(terms).every(([k,v])=>local.parameters.edits.some(x=>x.op==='set'&&x.field===k&&x.value===v)))return false;
 }
 return !!ctx.journal.receipt.calls.length||!local||!whole;
}
export async function executeAgentTurn(ctx:NextStoreContext,local:Intent|undefined,scoped:Intent|undefined,model:AssistantModel,deadline:number,web?:import('./analyzer-agent-web.ts').WebConfig,unresolvedScope=false,lookupReason?:import('./analyzer-ledger-entities.ts').LookupReason):Promise<NextExecution>{
 const started=performance.now();
 const {environment:e,session,journal}=ctx,policy=journal.receipt.agent;
 if(!policy||!journal.recordToolStep||!['openai/gpt-oss-120b',flashModel].includes(model.bound.modelVersion))throw new Error('AGENT_CONFIGURATION_DENIED');
 const saved=session.snapshot(),cp=chatPolicy(e.question),muteExisting=cp.forbid||saved.chatMemoryDeclined&&!cp.allow;
 const state=muteExisting?emptyState(e.scope):saved,basis={...e.scope,requestId:e.requestId,dataRevision:e.dataRevision,accessRevision:e.accessRevision,globalRevision:e.global.revision};
 let lockedQuery:Query|undefined;
 for(const i of [local,scoped])if(i?.action==='read')try{const p=compileTask(state,e,i).preparation;if(p.status==='ready'&&p.task.kind==='read'){lockedQuery=p.task.node.query;break;}}catch{/* An unresolved scope is never silently used as a confirmed read. */}
 const chatDeny=!!muteExisting;
 const input=prepareAgentContext(e,unresolvedScope||chatDeny?undefined:state.agentLast,unresolvedScope?undefined:lockedQuery,true);
 if(privateReadVeto(e.question,saved.agentLast??saved.localUserTopic)||unresolvedScope&&state.agentLast?.privateReadsDeclined)input.privateReadsDeclined=true;const deps=new Set<string>();
 const evidence=evidencePlan(e.question,input.previous?.question),localTopic=!state.agentLast?state.localUserTopic:undefined;
 if(localTopic&&!chatDeny&&!unresolvedScope&&localTopic.accessRevision===e.accessRevision&&localTopic.globalRevision===e.global.revision&&localTopic.dataRevision===e.dataRevision&&localTopic.date===e.date&&!conversationPolicy(e.question).reset){
  if(privateReadVeto(e.question,localTopic))input.privateReadsDeclined=true;
  if(!input.privateReadsDeclined&&!evidence.unavailable&&!evidence.generic&&!lockedQuery)input.contextCandidate={kind:'previous_user_topic_not_bound',question:localTopic.question};
 }
 if(muteExisting&&(saved.agentLast?.privateReadsDeclined||saved.localUserTopic?.privateReadsDeclined))input.privateReadsDeclined=true;
 if(input.privateReadsDeclined){evidence.refusePersonal=true;evidence.unavailable=true;}
 if(evidence.refusePersonal){input.known=input.known.filter(k=>k.quote&&e.question.includes(k.quote));input.unassigned=input.unassigned.filter(k=>k.quote&&e.question.includes(k.quote));input.previous=null;input.contextCandidate=null;input.issuedQueries.length=0;}
 const sourceByRole=new Map(input.known.map(k=>[k.field,k]));
 const goalFields=new Set(['targetRubles','initialRubles','monthlyIncomeRubles','monthlyExpensesRubles','priceRubles']);
 // Quoted operands may narrow an already authorized selection. Quoted speech
 // is not the speaker granting access to their account. Keep the original
 // untouched for the model, binding and explicit negative privacy policy.
 const authorityText=e.question.replace(/`{3}[\s\S]*?(?:`{3}|$)|«[^»]*(?:»|$)|“[^”]*(?:”|$)|"[^"]*(?:"|$)|`[^`]*(?:`|$)/gu,' ');
 const directEvidence=authorityText===e.question?evidence:evidencePlan(authorityText);
 const namedSelf=/(?:\bмой\b|(?:^|[^\p{L}])мо[ияеюё][йих]? (?:расход|доход|категори|сч[её]т|бюджет|истори)|по моим|на мо[её]м|у меня|в мо(?:ем|ём|ей)|по моим данным)/iu.test(authorityText);
 const definition=/^(?:расскажи[, ]+)?(?:что (?:такое|так[ио]е|знач(?:ит|ат)|означа(?:ет|ют))|чем отлич|объясни(?:те)? (?:что|смысл|разниц)|как (?:вообще )?работа)/iu.test(e.question.trim());
  const stockFlowConcept=/(поступлен|оборот|доход)/iu.test(e.question)&&/(остат[ок]|баланс|лежат|сейчас на сч)/iu.test(e.question)&&/(можно ли считать|одно и то же|чем отлич|разниц|равн)/iu.test(e.question)&&!/(сколько|посчитай|покажи мои операции|рассчитай)/iu.test(e.question);
 const registryOnly=conversationPolicy(e.question).onlyObligations&&!input.privateReadsDeclined;
 const withoutPriorScope=input.inheritedBlocked||unresolvedScope||input.calendarUnresolved;
 const task=evidence.positionCheck?undefined:evidence.capacity?'liability-capacity':taskFor(e.question,input.previous?.question)??(evidence.debt?'credit-components':evidence.incomeStress?'income-stress':evidence.household||evidence.reserve?'reserve-flow':evidence.expenses?'expense-categories':undefined);
 // The old admission must independently allow this continuation AND every
 // query is intersected with its previous filter. It remains inert until the
 // model explicitly links the topic on the actual scoped read.
 const retainedNarrowGrant=!!input.inherited&&!input.previous&&!input.inheritedBlocked&&!unresolvedScope&&!!state.agentLast?.selection&&!!prepareAgentContext(e,state.agentLast,lockedQuery,false).previous;
 const scopedHistory=(!!input.previous||retainedNarrowGrant)&&!!state.agentLast?.facts?.some(f=>f.sourceKind==='ledger');
 const personalEvidence=namedSelf||directEvidence.personal||/(?:посмотр|проверь|покаж)[а-яё]* (?:мо[июихей]+ )?(?:запис|истори|операци)|по (?:моим )?(?:операциям|выписк)/iu.test(authorityText);
 const needsPrivate=!registryOnly&&!evidence.positionCheck&&!withoutPriorScope&&!evidence.unavailable&&!evidence.generic&&!stockFlowConcept&&(!definition||personalEvidence)&&(scopedHistory||personalEvidence||!!lockedQuery||ledgerContextSignal(authorityText)&&input.periodKnown||directEvidence.personalGoal&&!input.known.length&&!input.unassigned.length);
 // The model's access to a full, owner-bound, literal selection does not
 // depend on a trigger word for an expense report. This only reads a bounded
 // directory. A generic answer never prefills amounts or household evidence.
 const selector=!registryOnly&&!withoutPriorScope&&!input.privateReadsDeclined&&!evidence.unavailable&&!lockedQuery?selectorBody(e.question):undefined;
 const possible=selector&&/[;,]/u.test(selector)&&!definition&&!stockFlowConcept&&!evidence.generic?
  selectableRead(e,state,await ctx.within(db=>extraEntityNames(db,basis.ownerId,e.question)),selector):{kind:'off' as const};
 if(!needsPrivate)input.issuedQueries.length=0;
 const catalogMatches=needsPrivate&&!mayPrepare(e.question,task)?mentionedLedgerScopeOptions(e,await ctx.within(db=>extraEntityNames(db,basis.ownerId,e.question))):[];
 // Registered financial metric names (e.g. principal, commission) are not
 // customer entity filters unless a literal entity role is requested.
 const named=evidence.debt&&!/[«"]|(?:по|в) (?:категори|банк|счет|карт|магазин)|через /iu.test(e.question)?[]:catalogMatches;
 // Separate alternatives in the user's plan from alternatives over rows.
 // Prefetch only when there is an independently authorized, unqualified
 // history read. Never flatten "this bank OR that category/date/threshold".
 const alternates=/\sили\s/iu.test(e.question);
 const scopedAlternatives=alternates&&(!!named.length||/[«"]|(?:до|от|за|выше|ниже) \d|(?:категори|сч[её]т|банк|карт|магазин|поставщи|контрагент)|(?:январ|феврал|март|апрел|ма[йея]|июн|июл|август|сентябр|октябр|ноябр|декабр)/iu.test(e.question)||!evidence.history);
 const negative=/(?:кроме|исключ|не учитыва|не включа|не считай (?!дважды)|вместо)/iu.test(e.question)||scopedAlternatives;
 const quoteNames=[...e.question.matchAll(/[«"]([^«»"\n]{1,100})[»"]/gu)].map(m=>m[1]!.toLowerCase());
 // A quoted, explicitly typed unresolved operand on a quantitative request
 // must not open a wider read just because the expense synonym was unfamiliar.
 // This check reads only the already supplied catalog, never transactions.
 const literalIssue=!evidence.unavailable&&!evidence.generic&&!definition&&!unresolvedScope&&
  (needsPrivate||explicitLedgerMeasure(e.question.trim()))?blockedLiteralReason(e):undefined;
 const unknownScope=!!literalIssue||quoteNames.some(q=>!named.some(n=>n.label.toLowerCase().includes(q)))&&evidence.expenses;
 const legacyPrepare=mayPrepare(e.question,task);
 // Only a unique affirmative registered mention can narrow an issued scope.
 // Two alternatives, a negation, unresolved names and owner/global conflicts
 // do not entitle the writer to replace them with a household-wide subtotal.
 let selected=lockedQuery&&Object.keys(lockedQuery.filter).some(k=>!['from','through'].includes(k))?input.issuedQueries.find(s=>!s.exploratory):undefined;
 if(!selected&&needsPrivate&&named.length){
  const base=input.issuedQueries.filter(s=>s.query.grouping==='none'),positive=!negative&&named.length===1&&!unknownScope;
  const added=[] as typeof input.issuedQueries;
  for(const opt of named)for(const item of base){
   if(Object.entries(opt.filter).some(([k,v])=>Object.hasOwn(item.query.filter,k)&&canonicalFinancial((item.query.filter as Record<string,unknown>)[k])!==canonicalFinancial(v)))continue;
   added.push({label:item.label+' · '+opt.label,query:{...item.query,filter:{...item.query.filter,...opt.filter}},exploratory:false});
  }
  if(positive){input.issuedQueries.splice(0,input.issuedQueries.length,...added);selected=added.find(s=>s.query.metric==='expenses');}
  else if(!/(?:не трога|не затраг)/iu.test(e.question))input.issuedQueries.length=0;
 }
 // Never let a fallback that bound only the bank drop a material amount
 // or unresolved second filter. The exact local or admitted source selector
 // below can still represent the full intersection.
 const amountUnbound=!lockedQuery&&/\s(?:дороже|дешевле|свыше|ниже|выше|строго больше|строго меньше|не более|не менее|от|до)\s+\d/u.test(e.question.toLowerCase())&&/руб|₽/iu.test(e.question);
 if(literalIssue||amountUnbound){selected=undefined;input.issuedQueries.length=0;}
 else if(unknownScope&&!selected)input.issuedQueries.length=0;
 const needsNamedResolution=/(?:в категории|в магазине|по банку|на счете|по карте|через банк|(?:покаж[иь]|посмотри|учти|посмотреть) только)\s+\p{L}/iu.test(e.question)&&!selected&&!named.length;
 if(needsNamedResolution||negative&&!selected&&!legacyPrepare&&!(evidence.debt||evidence.reserve)&&!/(?:не трога|не затраг)/iu.test(e.question))input.issuedQueries.length=0;
 if(possible.kind==='selected'&&possible.options.length){
  input.issuedQueries.splice(0,input.issuedQueries.length,...possible.options);selected=undefined;
 }else if(possible.kind==='unresolved'){input.issuedQueries.length=0;selected=undefined;}
 if(!input.issuedQueries.length&&!input.privateReadsDeclined&&!registryOnly&&!withoutPriorScope&&!lockedQuery&&!input.inherited&&!state.agentLast?.selection&&!evidence.unavailable&&!evidence.generic&&!definition&&!unknownScope&&!needsNamedResolution&&!input.selectedPriorWindow&&possible.kind==='off'){
  const offer=datedMeasureOffer(e,input.periods);if(offer){const extra=await ctx.within(db=>extraEntityNames(db,basis.ownerId,e.question));
   if(!extra.overflow&&!mentionedLedgerScopeOptions(e,extra).length)input.issuedQueries.push(offer);}
 }
 const qualified=possible.kind!=='off'||!!input.inherited||needsNamedResolution||!!selected||named.length>0||unknownScope||negative&&!lockedQuery;
 const household=needsPrivate&&input.issuedQueries.length>0&&(!qualified||legacyPrepare&&!input.inherited&&!selected&&!named.length&&!unknownScope)&&!Object.keys(e.global.filter).some(k=>!['from','through'].includes(k));
 const distinctWindows=new Set(input.issuedQueries.map(x=>[x.query.filter.from,x.query.filter.through].join('/')));
 const prepare=needsPrivate&&household&&!lockedQuery&&distinctWindows.size===1&&(legacyPrepare||evidence.personal);
 const creditLabels={loan_payments:'Платежи по кредиту',loan_principal:'Основной долг в платежах',loan_costs:'Проценты, комиссии и страховые расходы',fees:'Комиссии в кредитных платежах'};
 if(prepare&&(task==='credit-components'||evidence.capacity)){
  const base=input.issuedQueries.find(s=>s.query.metric==='expenses'&&s.query.grouping==='none');
  if(base)for(const metric of (evidence.capacity?['loan_payments'] as const:['loan_payments','loan_principal','loan_costs','fees'] as const))input.issuedQueries.push({label:creditLabels[metric],query:{...base.query,metric,grouping:'none',filter:{...base.query.filter,kind:'loan_payment'}},exploratory:false});
 }
 if(selected&&named.length===1){const opt=named[0]!;if(Object.entries(opt.filter).every(([k,v])=>canonicalFinancial((selected!.query.filter as Record<string,unknown>)[k]??null)===canonicalFinancial(v))&&!selected.label.includes(opt.label))selected.label=selected.label+' · '+opt.label;}
 const explicitProposal=explicitAdvisoryProposal(e,state);
 // A model-elected aggregate is neither a household directory nor an
 // exploratory ledger scope: no automatic read, balances, details or IDs.
 const lateral= !input.privateReadsDeclined&&!registryOnly&&!input.calendarUnresolved&&!unresolvedScope&&!needsPrivate&&!lockedQuery&&!e.ledgerPartialRoles?.length&&!household&&!qualified&&!input.inheritedBlocked&&!evidence.unavailable&&!evidence.generic&&!evidence.positionCheck&&!stockFlowConcept&&!definition&&!state.agentLast?.selection&&!Object.keys(e.global.filter).length&&!input.periodKnown&&wholePlanCandidate(authorityText)&&!mentionedLedgerScopeOptions(e,{banks:e.ownedBankIds?[...e.ownedBankIds]:[],merchants:[],overflow:false}).length;
 // A conceptual follow-up cannot promote unrestricted ledger, but it also
 // cannot erase an independently requested summary in an already provable period.
 // No automatic read, borrowing a prior selection, individual row, account or raw balance.
 const independentScopes=!input.privateReadsDeclined&&!registryOnly&&!input.inherited&&!unresolvedScope&&!input.inheritedBlocked&&!input.selectedPriorWindow&&!e.ledgerPartialRoles?.length?independentScopeClauses(e.question):[];
 const independentBudget=independentScopes.flatMap(question=>datedBudgetOffer({...e,question})??[]);const explicitSchedule=independentScopes.some(q=>conversationPolicy(q).onlyObligations);
 const clauses=evidence.positionCheck||stockFlowConcept?independentReportClauses(e.question):independentScopes;

 const scopedClauses=clauses?.filter(c=>asksOwnedRead(c,input.periods.length===1?input.periods[0]!.source:'')&&!evidencePlan(c).positionCheck);const independentRead=scopedClauses?.length===1?scopedClauses[0]:undefined;
 let mixedSummary=false;
 if(independentRead&&
    !needsPrivate&&!input.privateReadsDeclined&&!chatDeny&&!registryOnly&&!withoutPriorScope&&!lockedQuery&&!qualified&&!state.agentLast?.selection&&
    !e.ledgerPartialRoles?.length&&(!evidence.unavailable&&!evidence.generic||independentScopes.includes(independentRead))&&!input.selectedPriorWindow&&input.periods.length===1&&
    !Object.keys(e.global.filter).length&&independentRead.includes(input.periods[0]!.source)&&!/[0-9«»"'“”]/u.test(independentRead.replace(input.periods[0]!.source,''))&&
    !/(?:банк|категори|магазин|контрагент|счет[ау]|карт[еуы]|поставщик|дороже|дешевле|кроме|исключ|только|лишь|вместо|огранич)/iu.test(e.question)&&!blockedLiteralReason(e)){
    const x=await ctx.within(db=>extraEntityNames(db,basis.ownerId,e.question));mixedSummary=!x.overflow&&!mentionedLedgerScopeOptions(e,x).length;
 }
 const previous=state.agentLast,priorInputs=!registryOnly&&input.contextCandidate&&previous&&!unresolvedScope&&previous.date===e.date&&previous.accessRevision===e.accessRevision&&previous.dataRevision===e.dataRevision&&previous.globalRevision===e.global.revision&&!evidence.unavailable&&!input.privateReadsDeclined&&!previous.selection?
  previous.known.filter(k=>!k.conditional&&k.field!=='unassignedMoney'&&!sourceByRole.has(k.field)).slice(0,12):[];
 // Do not re-grant an older private scope. This is a subset of a previously
 // authorized continuation, the same versioned owner/chat and ONLY unobscured
 // values from its published answer. No fresh SQL, inherited rows or totals.
 const previousEligible=!registryOnly&&input.contextCandidate&&previous&&!unresolvedScope&&!input.privateReadsDeclined&&!evidence.unavailable&&!evidence.generic&&!lockedQuery&&!input.inherited&&!input.inheritedBlocked&&!previous.selection&&previous.dataRevision===e.dataRevision&&previous.accessRevision===e.accessRevision&&previous.globalRevision===e.global.revision&&previous.date===e.date&&!!prepareAgentContext(e,previous,undefined,false).previous;
 const priorDisplayed=previousEligible?(previous?.facts??[]).filter(f=>previous!.publishedRefs?.includes(f.ref)&&f.sourceKind==='ledger'&&f.period&&!f.dependencies.length&&!f.sourceRefs.length&&!f.wholeRef&&!f.parts&&['mean','minimum','maximum','sum'].includes(f.method??'')).slice(0,8).map(({ref:_r,display:_d,...f})=>f):[];
 const importedCalculation=!registryOnly&&localTopic&&input.contextCandidate&&!input.privateReadsDeclined&&!evidence.unavailable&&!evidence.generic&&!lockedQuery?selectedCalculationInputs(state,e):[];
 const durationEdit=durationReplacement(e.question,importedCalculation);
 if(durationEdit&&!sourceByRole.has('months')){input.known.push(durationEdit);sourceByRole.set('months',durationEdit);}
 // A superseded slot is not reissued alongside its replacement.
 const priorCalculation=compatiblePreviousInputs(e.question,importedCalculation,[...input.known,...input.unassigned]);
 // A safe attempted selection is available without a positive word detector.
 // No result, SQL identity or rows are supplied until its literal terms bind.
 // An incomplete local *name parse* is not an access denial. The model may
 // submit a narrower, source-grounded operand for the same question. This
 // issues no SQL handle or result. Every original condition, rights, period,
 // catalog visibility and global intersection still have to bind on execute.
 // This is a non-executing request surface. Actual scope validation is
 // deferred to the selected tool; neither a model quote nor the existence of
 // the schema grants SQL. Unknown scope/owner restrictions still fail closed.
 const sourceResolver=!registryOnly&&!input.privateReadsDeclined&&!input.inherited&&!input.inheritedBlocked&&!input.selectedPriorWindow&&!e.ledgerPartialRoles?.length&&
  !state.pending&&!state.running&&!state.failure&&!state.agentLast?.selection&&
  (!unresolvedScope||lookupReason==='no_exact_visible_match'||lookupReason==='unclear_combination')?
  async(args:SourceReadArgs)=>fromSourceSelection(e,state,await ctx.within(db=>extraEntityNames(db,basis.ownerId,e.question)),args):undefined;
 const performed=new Map<string,Query['filter']>();
 const rememberRead=(q:Query)=>{if(!Object.keys(q.filter).some(k=>!['from','through'].includes(k)))return;performed.set(canonicalFinancial(q.filter),structuredClone(q.filter));};
 const muteChat=chatDeny;

 // Previously published numbers are kept in a typed message-owned record,
 // never reconstructed by comparing Russian answer strings. New bank reads,
 // previously displayed results and user-authored topics are separate powers.
 const priv=conversationPolicy(e.question),declined=input.privateReadsDeclined;
 const hideSaved=priv.hidePublished||declined&&!priv.deny&&(previous?.privateFactsDeclined??true);
 const hideWords=priv.hideUserWords||declined&&!priv.deny&&(previous?.privateWordsDeclined??false);
 if(!muteChat&&!registryOnly&&!priv.forget&&!hideWords&&state.chatMemory?.length)state.chatMemory=await ctx.within(db=>visibleMemory(db,state,e));
 const allowPublished=!hideSaved&&!hideWords&&!registryOnly&&!lockedQuery&&!unresolvedScope&&!input.calendarUnresolved&&!evidence.generic&&(!evidence.unavailable||declined);
 const userOnly=declined&&!hideWords;
 // Pre-M17 signed memos lack emitted-part metadata. Keep their old exact
 // formatter proof as a read-only compatibility fallback; never infer parts from prose.
 if(previous&&previous.publishedParts===undefined&&allowPublished&&input.contextCandidate&&!input.inheritedBlocked&&previous.date===e.date&&previous.dataRevision===e.dataRevision&&previous.globalRevision===e.global.revision&&previous.accessRevision===e.accessRevision&&state.chatMemory?.some(r=>r.id===previous.requestId)){
  for(const f of (previous.facts??[]).filter(f=>previous.publishedRefs?.includes(f.ref)&&f.sourceKind==='ledger'&&f.unit==='money'&&f.parts?.length&&f.period&&!f.wholeRef&&!f.sourceRefs.length&&!f.dependencies.length&&input.periods.every(p=>p.period.from===f.period!.from&&p.period.through===f.period!.through)&&previous.answer.includes(describeParts(f)!)).slice(0,2)){
   priorDisplayed.push({label:f.label,value:f.value,period:f.period,unit:f.unit,sourceKind:f.sourceKind,coverage:f.coverage,dependencies:[],sourceRefs:[],parts:f.parts});
  }
 }

 if(userOnly&&!input.contextCandidate&&!muteChat&&previous&&previous.accessRevision===e.accessRevision&&state.chatMemory?.some(r=>r.id===previous.requestId)){
  const row=state.chatMemory.find(r=>r.id===previous.requestId)!;input.contextCandidate={kind:'previous_user_topic_not_bound',question:row.question};
 }
 const recall=!muteChat&&!registryOnly&&!priv.forget&&!hideWords?assembleRecall(state,e,{userOnly,indexOnly:!declined&&(priv.reset||!!evidence.generic||!!evidence.unavailable),allowPublished,periods:input.selectedPriorWindow?[]:input.periods,declinesLedger:declined||!!evidence.generic||!!evidence.unavailable,known:input.known,oldInputs:[...priorInputs.map(knownInput),...priorCalculation],loadRecipe:(id,h)=>ctx.within(db=>loadPostedRecipe(db,e,id,h)),readUserText:id=>ctx.within(async db=>{const r=(await db.query<{question:string}>('SELECT question FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2 AND id=$3 FOR KEY SHARE',[basis.ownerId,basis.chatId,id])).rows[0];if(!r)throw Error('DEPENDENCY_UNAVAILABLE');return r.question;}),link:ids=>ctx.within(db=>persistAgentLineage(db,basis,{transactionIds:[],fileIds:[],messageIds:ids}))}):undefined;
 const inputSources=new Map<string,typeof input.known[number]>();
 const budgetScope=!input.privateReadsDeclined&&!registryOnly&&!input.inherited&&!input.inheritedBlocked&&!chatDeny?(datedBudgetOffer(e)??(independentBudget.length===1?independentBudget[0]:undefined)):undefined;
 const tools=assembleAgentTools({basis,state,inputSources,knownForCalculation:input.known,recallAdapters:recall?.adapters,rememberRead,resolveSource:sourceResolver,priorCalculation,priorInputs,priorDisplayed,...(lateral?{planOnly:{question:e.question}}:{}),...(explicitProposal?{explicitProposal}:{}),environment:e,periodCandidates:input.selectedPriorWindow?[]:input.periods,issuedQueries:input.issuedQueries,within:ctx.within,calendar:ctx.calendar,questionDate:e.date,mixedSummary,allowHousehold:household,allowObligations:!input.privateReadsDeclined&&(household||(registryOnly||explicitSchedule)&&!Object.keys(e.global.filter).length)?true:undefined,allowHistory:!chatDeny&&!registryOnly&&!unresolvedScope&&!evidence.unavailable&&!evidence.generic&&(!!input.previous||/(?:предыдущ|прошл(?:ый|ого) расч[её]т)/iu.test(e.question)),
  budgetScope,allowBudget:budgetScope?r=>r.names?.length===1&&r.names[0]===budgetScope.name&&r.date===budgetScope.date&&!r.relatedMonth:household?()=>true:undefined,reference:true,...(web&&policy.maxExternalRequests?{web:{config:web,deadline,maxTransfers:policy.maxExternalRequests}}:{}),scenarios:true,guard:async()=>ctx.within(async()=>basis),
  keepLineage:async(l,db)=>{await persistAgentLineage(db,basis,l);for(const id of l.transactionIds)deps.add(id);},
  ground:(args,c,cited)=>{
   if(args.kind==='financial_expression'){
    // Matching numbers/units alone cannot prove that the *operator* was requested.
    // The existing core handles semantic formulas via its independent verifier;
    // an agent-only formula must carry the exact native definition or use a
    // registered comparison/calculator instead.
    const expected=proveExpressionDefinition(e.question)?.input;
    const canonical=(o:object)=>{const a={...o} as Record<string,unknown>;if(a.formulaOutput==='number')delete a.formulaOutput;return canonicalFinancial(canonicalArgs('calculator.run',a,calculatorCapabilities.find(c=>c.kind==='financial_expression')!.schema));};
    if(!expected||canonical(expected)!==canonical(args))throw new TypeError('AGENT_FORMULA_OPERAND_UNPROVED');
   }
   // Locked roles keep their own meaning. A scalar without a verified input
   // remains a scenario assumption, never a personal balance or market rate.
   for(const [k,v] of Object.entries(args)){
    if(c.bindings.some(b=>b.targetField===k))continue;
    if(k==='months'&&typeof v==='number'){
     if(cited?.has(k)&&(!sourceByRole.has(k)||sourceByRole.get(k)?.value===String(v)))continue;
     if(sourceByRole.get('months')?.value!==String(v))throw new TypeError('AGENT_USE_VERIFIED_OR_SCENARIO_FACT');
     continue;
    }
    if(typeof v!=='string')continue;
    const known=sourceByRole.get(k==='monthlyExpensesRubles'?'monthlyLivingRubles':k);
    if(known&&['money','percent'].includes(known.unit)&&calculatorRublesMinor(v)!==known.value)throw new TypeError('AGENT_LOCKED_VALUE_CONFLICT');
    if(cited?.has(k))continue;
    if((goalFields.has(k)||k==='principalRubles')&&!known)throw new TypeError('AGENT_PERSONAL_VALUE_UNCONFIRMED');
    if((percentageField(k)||k.endsWith('Rubles'))&&!known&&calculatorRublesMinor(v)!=='0')throw new TypeError('AGENT_USE_VERIFIED_OR_SCENARIO_FACT');
   }
   return 'conditional';
  },comparable:provenRelation});
 const scopeHash=createHash('sha256').update(canonicalFinancial([...new Set(input.issuedQueries.map(v=>canonicalFinancial(v.query.filter)))].sort())).digest('hex');

 const unassigned=input.unassigned.slice(0,4).map(k=>{const ref=tools.facts.add(basis,knownInput(k));inputSources.set(ref,k);return ref;});
 const known=input.known.map(k=>{const ref=tools.facts.add(basis,knownInput(k));inputSources.set(ref,k);return {field:k.field,ref,quote:k.quote.slice(0,200),source:'user_statement' as const,...(k.conditional?{conditional:true as const}:{}),...(k.estimate?{estimate:true as const}:{})};});
 // A literal percentage is not assumed to be a bank rate or a saving.
 // A model-elected operation chooses both this handle and one scoped base.
 for(const m of [...e.question.matchAll(/(?<![\p{L}\p{N}.,+-])(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|процент(?:а|ов)?)(?!\p{L})/giu)].slice(0,4)){
  const value=calculatorRublesMinor(m[1]!.replace(',','.'));if(BigInt(value)<=10000n&&!tools.facts.list(basis).some(f=>f.outputKey==='stated_percentage'&&f.value===value)){const ref=tools.facts.add(basis,{outputKey:'stated_percentage',meaning:'input',label:'Указанный в вопросе процент',unit:'percent',value,sourceKind:'user',coverage:'exact',dependencies:[],sourceRefs:[]});inputSources.set(ref,{field:'unassignedPercent',unit:'percent',value,quote:m[0]});}
 }
 const topicOrigin=state.agentLast?.requestId??localTopic?.requestId;
 if((input.previous||input.contextCandidate)&&topicOrigin)await ctx.within(db=>persistAgentLineage(db,basis,{transactionIds:[],fileIds:[],messageIds:[topicOrigin]}));
 // Reissue facts only after verifying the same signed chat/versions/date and
 // binding the new answer to its predecessor for erasure. A changed input
 // invalidates derived scenarios; never borrow a former handle by number.
 const shifted=!!input.previous&&relativeGoal(e.question,state.agentLast,basis,e.date,scopeHash,input.known,known,tools.facts);
 const prior=state.agentLast,changed=prior?.known.some(k=>sourceByRole.get(k.field)?.value!==k.value);
 if(!registryOnly&&!evidence.unavailable&&!evidence.generic&&!evidence.positionCheck&&!shifted&&input.previous&&prior&&prior.dataRevision===e.dataRevision&&prior.date===e.date&&prior.scopeHash===scopeHash&&!changed&&!/(?:если|вместо|измени|поменяй|исправь)/iu.test(e.question)){
  const refMap=new Map<string,import('../../../packages/analyzer/src/agent/facts.ts').FactRef>(),sourceMap=new Map<string,string>();
  for(const s of prior.citations??[]){const id=tools.sources.add(basis,{...s,id:s.ref,facts:[]});sourceMap.set(s.ref,id);}
  for(const f of prior.facts??[]){
   // An illustrative, unadopted option is not a remembered budget.
   if(f.outputKey?.startsWith('illustrative_')||f.outputKey?.startsWith('conditional_monthly_')||f.outputKey==='conditional_adjusted_surplus')continue;
   if(f.dependencies.some(d=>!refMap.has(d))||f.sourceRefs.some(r=>!sourceMap.has(r)))continue;
   const already=tools.facts.list(basis).find(k=>k.queryKey===f.queryKey&&k.observationKey===f.observationKey&&k.scenarioMonths===f.scenarioMonths&&k.direction===f.direction&&k.scopeLabel===f.scopeLabel&&k.comparisonKey===f.comparisonKey&&k.method===f.method&&k.meaning===f.meaning&&!k.wholeRef&&!f.wholeRef&&k.label===f.label&&k.unit===f.unit&&k.value===f.value&&k.sourceKind===f.sourceKind&&k.coverage===f.coverage&&canonicalFinancial(k.period)===canonicalFinancial(f.period)&&canonicalFinancial(k.bindFields)===canonicalFinancial(f.bindFields)&&k.dependencies.length===0&&f.dependencies.length===0&&k.sourceRefs.length===0&&f.sourceRefs.length===0);
   const id=already?.ref??tools.facts.add(basis,{...(f.statisticInLabel?{statisticInLabel:true as const}:{}),...(f.queryKey?{queryKey:f.queryKey}:{}),...(f.observationKey?{observationKey:f.observationKey}:{}),...(f.scenarioMonths?{scenarioMonths:f.scenarioMonths}:{}),...(f.direction?{direction:f.direction}:{}),...(f.scopeLabel?{scopeLabel:f.scopeLabel}:{}),...(f.comparisonKey?{comparisonKey:f.comparisonKey}:{}),...(f.method?{method:f.method}:{}),...(f.wholeRef?{wholeRef:refMap.get(f.wholeRef)!}:{}),...(f.outputKey?{outputKey:f.outputKey}:{}),label:f.label,value:f.value,...(f.reserveBasis?{reserveBasis:f.reserveBasis}:{}),...(f.meaning?{meaning:f.meaning}:{}),...(f.parts?{parts:f.parts}:{}),...(f.bindKind?{bindKind:f.bindKind}:{}),unit:f.unit,coverage:f.coverage,sourceKind:f.sourceKind,bindFields:f.bindFields,period:f.period,dependencies:f.dependencies.map(d=>refMap.get(d)!),sourceRefs:f.sourceRefs.map(r=>sourceMap.get(r)!)});
   refMap.set(f.ref,id);
  }
 }
 // An optional *baseline*, never the whole answer to a strategy request. Do
 // not trust goalEvidence alone: every amount passed here was independently
 // established from this request and must match the merged native draft.
 let nativeResult:{ref:string;label:string;note:string}|undefined;
 // Only an expressly identified, published subtotal in the same live basis may
 // be reused for a complete scalar operation. This path does not query the DB.
 const change=statedReduction(e.question),memoRead=state.agentLast,matchedPercentage=tools.facts.list(basis).filter(f=>f.outputKey==='stated_percentage');
 if(change&&memoRead&&!unresolvedScope&&!input.privateReadsDeclined&&!evidence.unavailable&&memoRead.date===e.date&&memoRead.accessRevision===e.accessRevision&&memoRead.dataRevision===e.dataRevision&&memoRead.globalRevision===e.global.revision&&matchedPercentage.length===1){
  const norms=(x:string)=>x.toLowerCase().replace(/ё/gu,'е').trim();
  const values=(memoRead.facts??[]).filter(f=>memoRead.publishedRefs?.includes(f.ref)&&f.method==='group_sum'&&f.sourceKind==='ledger'&&f.direction==='expense'&&f.period&&f.observationKey&&norms(f.label)===change.category);
  if(values.length===1){const v=values[0]!,pct=matchedPercentage[0]!;
   if(pct.value===calculatorRublesMinor(change.percent)){
    const col=tools.facts.add(basis,{outputKey:'published_subtotal',label:v.label,unit:'money',value:v.value,coverage:v.coverage,meaning:'flow',direction:'expense',method:'sum',period:v.period,scopeLabel:v.scopeLabel,observationKey:v.observationKey,queryKey:v.queryKey,sourceKind:'ledger',sourceRefs:[],dependencies:[]});
    const result=deriveReportFact({kind:'derive',operation:'percentage',left:col,right:{ref:pct.ref},label:'Величина сокращения'},1,[{ref:col,value:v.value,display:v.display,label:v.label,unit:'money'},{ref:pct.ref,value:pct.value,display:pct.display,label:pct.label,unit:'percent'}]);
    const r=tools.facts.add(basis,{outputKey:'portion_amount',label:result.label,unit:'money',value:result.value,method:'percentage',meaning:'forecast',coverage:v.coverage==='partial'?'partial':'conditional',sourceKind:'calculation',dependencies:[col,pct.ref],period:v.period,sourceRefs:[]});
    await ctx.within(db=>persistAgentLineage(db,basis,{transactionIds:[],fileIds:[],messageIds:[memoRead.requestId]}));
    nativeResult={ref:r,label:'Сокращение расходов по категории «'+v.label+'»',note:'От учтённой суммы за '+v.period!.from+' — '+v.period!.through+'.'};
   }
  }
 }
 const role=(f:string)=>sourceByRole.get(f),refs=(...fields:string[])=>known.filter(k=>fields.includes(k.field)).map(k=>k.ref);
 const rub=(n:bigint)=>String(n/100n)+'.'+String(n%100n).padStart(2,'0');
 // Outside the native calculator's domain, retain the established inputs
 // and offer clarification/qualitative guidance, not a server exception.
 const safeCalc=(v:unknown)=>{try{return calculateFinancial(v);}catch(err){if(err instanceof TypeError||err instanceof RangeError)return null;throw err;}};
 if(!input.conflicts.length&&!shifted&&['targetRubles','initialRubles','monthlyIncomeRubles','monthlyLivingRubles'].every(k=>role(k))&&role('incomeBasis')?.value!=='До налогов'){
  const flow=BigInt(role('monthlyIncomeRubles')!.value)-BigInt(role('monthlyLivingRubles')!.value),rate=role('annualRatePercent')?.value??'0';
  if(flow>0n){const dep=refs('targetRubles','initialRubles','monthlyIncomeRubles','monthlyLivingRubles','annualRatePercent'),calc=safeCalc({kind:'goal_term',targetRubles:rub(BigInt(role('targetRubles')!.value)),initialRubles:rub(BigInt(role('initialRubles')!.value)),monthlyAdditionRubles:rub(flow),annualRatePercent:rub(BigInt(rate))});
   if(rate==='0')tools.facts.add(basis,{label:'Доступное базовое пополнение',unit:'money',value:String(flow),coverage:'conditional',sourceKind:'calculation',dependencies:dep,sourceRefs:[]});
   for(const f of calc?sectionFacts({index:1,label:'Базовый сценарий',calculation:calc}):[]){
    const isMonth=f.unit==='count'&&f.label==='Срок, месяцев',label=f.label+(isMonth?' (базовый сценарий)':'');
    const ref=tools.facts.add(basis,{...(isMonth?{outputKey:'baseline_duration'}:{}),label,value:f.value,meaning:'forecast',unit:isMonth?'months':f.unit,sourceKind:'calculation',coverage:'conditional',dependencies:dep,sourceRefs:[],bindFields:isMonth?['months']:[]});
    if(isMonth&&rate==='0'&&!input.unassigned.length&&scalarSource(e.question)==='duration'&&/без процентов/iu.test(e.question))nativeResult={ref,label:'Базовый срок без процентов',note:'При сохранении указанных доходов, расходов и ежемесячных пополнений.'};
   }
  }
 }
 if(!input.conflicts.length&&role('priceRubles')&&role('downPaymentRubles')&&/сумм[ауые] (?:займа|кредита)|размер (?:займа|кредита)/iu.test(e.question)&&!/после комисси|включая комисси|с учетом комисси|льгот|субсиди|маткапитал|доплат|рефинанс|другой валют/iu.test(e.question)){
  const principal=BigInt(role('priceRubles')!.value)-BigInt(role('downPaymentRubles')!.value);
  if(principal>=0n){const label='Сумма кредита до комиссий';const ref=tools.facts.add(basis,{label,outputKey:'principal_before_fees',unit:'money',value:String(principal),method:'difference',meaning:'liability',sourceKind:'calculation',coverage:'conditional',dependencies:refs('priceRubles','downPaymentRubles'),sourceRefs:[]});
   if(!input.unassigned.length&&scalarSource(e.question)==='principal')nativeResult={ref,label,note:'Цена покупки за вычетом взноса, до комиссий.'};

  }
 }
 if(!shifted&&!input.conflicts.length&&role('targetRubles')&&role('initialRubles')&&role('months')&&!role('monthlyIncomeRubles')){
  const rate=role('annualRatePercent')?.value??'0';const calc=safeCalc({kind:'savings_goal',targetRubles:rub(BigInt(role('targetRubles')!.value)),initialRubles:rub(BigInt(role('initialRubles')!.value)),months:Number(role('months')!.value),annualRatePercent:rub(BigInt(rate))});
  const m=calc&&sectionFacts({index:1,label:'Расчёт цели',calculation:calc}).find(f=>f.unit==='money'&&/пополн|взнос/i.test(f.label));
  if(m)tools.facts.add(basis,{label:'Необходимое пополнение в месяц при заданной цели и сроке',outputKey:'target_contribution',unit:'money',value:m.value,meaning:'forecast',coverage:'conditional',dependencies:refs('targetRubles','initialRubles','months','annualRatePercent'),sourceRefs:[],sourceKind:'calculation'});
 }
 // Optional comparison basis only. Unknown personal savings/rates remain
 // unknown: these handles cannot bind a calculator operand or become user inputs.
 if(!shifted&&!input.conflicts.length&&!input.unassigned.length&&evidence.goal&&role('targetRubles')&&role('months')&&!role('initialRubles')&&!role('annualRatePercent')){
  const calc=safeCalc({kind:'savings_goal',targetRubles:rub(BigInt(role('targetRubles')!.value)),initialRubles:'0',months:Number(role('months')!.value),annualRatePercent:'0'});
  const amount=calc&&sectionFacts({index:1,label:'Сценарный ориентир',calculation:calc}).find(f=>f.unit==='money'&&/пополн|взнос/i.test(f.label));
  if(amount){const what=tools.facts.add(basis,{label:'Только для примера',value:'Начать с нуля и не учитывать доходность',outputKey:'illustrative_origin',unit:'text',coverage:'conditional',sourceKind:'assumption',dependencies:[],sourceRefs:[]});
   tools.facts.add(basis,{label:'Если начать с нуля без процентов: взнос за месяц',outputKey:'illustrative_contribution',value:amount.value,unit:'money',coverage:'conditional',meaning:'forecast',sourceKind:'calculation',dependencies:[...refs('targetRubles','months'),what],sourceRefs:[]});
  }
 }
 // A prepared list is reserved for a fully established native action. An
 // optional calculation/public/owned read is selected by the model, not prose.
 // Missing operands come from the selected calculation and actual evidence,
 // not all possible financial/customer attributes or the word “накопить”.
 // An unavailable scope prevents a read; it is not an instruction to ask
 // for one. The model may explain without reading or request one real input.
 // These are supported reply slots, not a diagnosis of the user's needs.
 const required:string[]=['decision'];
 for(const [field,fact] of Object.entries({net_income:'monthlyIncomeRubles',living_expenses:'monthlyLivingRubles',initial_savings:'initialRubles',horizon:'months',goal_amount:'targetRubles'}))if(!sourceByRole.has(fact))required.push(field);
 if(withoutPriorScope||needsNamedResolution||unknownScope||!tools.scopes.length&&(needsPrivate||possible.kind==='unresolved'))required.push('ledger_scope');
 if(unassigned.length)required.push('amount_role');
 const catalog=tools.registry.catalog();
 const lastKind=priorCalculation.find(f=>f.bindKind)?.bindKind;
 const initial:{tool:string;schema:unknown;kind?:string}[]=catalog.filter(d=>d.id!=='calculator.run').map(v=>({tool:v.id,schema:tools.registry.describe(v.id).inputSchema}));
 // This is a public schema, not an import of previous values. The selected
 // case can request its typed inputs without a separate discovery call.
 // Numeric literals/open typed slots offer schemas; they do not choose a
  // calculator, change the question, or prove the answer is a pure calculation.
  // Do not attach the entire registry to definitions or ordinary dialogue.
  const basic=!!(input.known.some(k=>k.unit==='money'||k.unit==='months'||k.unit==='percent')||input.unassigned.length||/[0-9]/u.test(e.question)&&/%|₽/u.test(e.question));
  const percentages=[...e.question.matchAll(/(?<![\p{L}\p{N}.,+-])\d+(?:[.,]\d{1,2})?\s*%/gu)].length;
  for(const kind of new Set([...(percentages>=2?['real_return']:[]),...(lastKind?[lastKind]:[]),...(basic?['loan','deposit','savings_goal']:[])])){
   const raw=tools.registry.describe('calculator.run',kind).inputSchema as {properties:Record<string,unknown>;required:string[]};
   initial.push({tool:'calculator.run',kind,schema:raw});
  }
 // No fresh balance authority, new read or old financial values are granted.
 // Scope changes, opt-out and stale observations cannot create this signal.
 const priorFlow=evidence.positionCheck&&!evidence.unavailable&&!evidence.generic&&!!(input.previous||input.contextCandidate)&&prior?.date===e.date&&prior.dataRevision===e.dataRevision&&prior.accessRevision===e.accessRevision&&prior.globalRevision===e.global.revision&&prior.facts?.some(f=>f.sourceKind==='ledger'&&f.meaning==='flow'&&f.outputKey==='monthly_net_flow'&&f.period&&['partial','exact'].includes(f.coverage));
 // Communicate why a read is not available, independently of its authority.
 // If no deterministic source established the cause, say only "not bound".
 const scopeReason=input.privateReadsDeclined||evidence.refusePersonal?'user_declined_private_data':lookupReason??
  (mixedSummary?'requested_period_aggregate_only':registryOnly?'only_recorded_obligations_requested':input.calendarUnresolved?'period_year_unresolved':input.inheritedBlocked?(state.agentLast&&(state.agentLast.dataRevision!==e.dataRevision||state.agentLast.globalRevision!==e.global.revision||state.agentLast.date!==e.date||state.agentLast.accessRevision!==e.accessRevision)?'prior_context_changed':'prior_scope_not_bound'):
   literalIssue??(possible.kind==='unresolved'?possible.reason:withoutPriorScope||needsNamedResolution||unknownScope?'scope_not_bound':
   !tools.scopes.length?(amountUnbound?'amount_filter_not_bound':named.length>1?'filter_combination_not_bound':'scope_not_issued'):undefined));
 await recall?.linkVisible();
 const memoryPacking:{step:number;wireBytes:number;recent:number;summary:number;catalog:number;inputs:number;page:number;total:number;recallSchemasBytes:number}[]=[];
 const candidates=new Map<string,{record:import('../../../packages/analyzer/src/agent/scenario-record.ts').Recipe;facts:import('../../../packages/analyzer/src/agent/facts.ts').AgentFact[]}>();
 const result=await runAgentLoop({afterTool:(c,r,key)=>{
  if(r.status!=='ok')return;const record=c.tool==='history.revise'?recall?.recordFor(c):c.tool==='calculator.run'?tools.recordFor(c):undefined;if(record)candidates.set(key,{record,facts:r.facts});
 },restoreMemory:async(c,r)=>{await recall?.restore(c,r);tools.restoreCited(c,r);},dialogue:recall?.book.wire,shown:recall?.shown,scopeReason,...(priorFlow?{priorEvidence:{pastObservation:'period_cashflow' as const,balance:'not_established_by_flow' as const}}:{}),deriveNative:()=>nativeResult,contextCandidate:input.contextCandidate,agency:true,requiresTopicForScope:(!!input.inherited&&!input.previous)||input.selectedPriorWindow,unresolvedScope:withoutPriorScope||needsNamedResolution||unknownScope,scopedDerivations:true,stockConcept:stockFlowConcept,positionFocus:evidence.positionCheck,limits:policy,basis,facts:tools.facts,sources:tools.sources,registry:tools.registry,scopes:tools.scopes,previous:(evidence.unavailable||evidence.generic||evidence.positionCheck)&&input.previous?{...input.previous,answer:null}:input.previous,changes:shifted?[shifted]:[],
  known,webPolicy:tools.web?.fingerprint,restoreWeb:tools.web?.restore,consultation:consultationIntent(e.question)||!!shifted||!!task,question:e.question,date:e.date,timezone:ctx.calendar.timezone,initialSchemas:initial,missingFields:required,deadline,now:()=>performance.now(),
  guard:()=>ctx.within(async()=>{}),records:()=>journal.receipt.toolSteps??[],record:s=>journal.recordToolStep!(s),digest:s=>createHash('sha256').update(s).digest('hex'),
  ask:async(i,prompt,wire)=>{
   const step=wire as {clarificationFields:string[];reportViews?:{id:string}[];boundaries:import('../../../packages/analyzer/src/agent/claim-wire.ts').Boundary[];relations:import('../../../packages/analyzer/src/agent/claim-wire.ts').ClaimRelation[];requiredFactRefs:string[];confirmed:{ref:string;frames:string[]}[];missing:string[];canUseTools:boolean;toolBudget:number;schemas:{tool:string;schema:unknown;kind?:string;lockedSlots?:Record<string,string>}[]};
   const optionRefs=tools.facts.list(basis).filter(f=>step.confirmed.some(v=>v.ref===f.ref)&&scenarioFact(f)).map(f=>f.ref);
   const schema=actionSchema(step.schemas,step.clarificationFields,consultationIntent(e.question)||!!shifted||!!task,step.canUseTools,Math.min(16,step.toolBudget),step.confirmed.map(f=>f.ref),step.requiredFactRefs,true,new Map(step.confirmed.map(f=>[f.ref,f.frames])),new Map(step.schemas.flatMap(e=>e.tool==='calculator.run'&&e.kind?[[e.kind,availableOperands(tools.facts.list(basis).filter(f=>step.confirmed.some(c=>c.ref===f.ref)),e.kind,tools.requestOperand)] as const]:[])),step.relations,step.boundaries,optionRefs,unassigned.filter(ref=>step.confirmed.some(f=>f.ref===ref)),known.filter(k=>step.confirmed.some(f=>f.ref===k.ref)&&['money','months','percent','days','count'].includes(tools.facts.get(basis,k.ref).unit)&&tools.facts.get(basis,k.ref).bindFields?.length).map(k=>k.ref),[...new Set(step.confirmed.flatMap(f=>tools.facts.get(basis,f.ref).sourceRefs))]);
   const call={phase:'agent_action' as const,protocol:agentVersion,prompt,input:wire,schema:topicActionSchema(schema,!!input.contextCandidate,step.reportViews?.map(v=>v.id)) as typeof schema};
   const wireBytes=Buffer.byteLength(assistantWireBody(call,model.bound,'cashneuro-intent-prototype/1'));
   if(ctx.nativeAgentEvidence&&recall){
    const c=wire as {dialogue?:PublicMemory;results?:{memoryPage?:unknown[]}[]},m=memoryWireSizes(c.dialogue,c.results?.find(r=>r.memoryPage)?.memoryPage);
    memoryPacking.push({step:i,wireBytes,...m,recallSchemasBytes:Buffer.byteLength(JSON.stringify(step.schemas.filter(s=>['history.inputs','history.list','history.revise'].includes(s.tool))))});
   }
   if(wireBytes>policy.maxContextBytes)throw new Error('AGENT_CONTEXT_LIMIT');
   try{return (await agentModelCall(model,journal,call,i,deadline)).value;}
   catch(error){
    // A provider reply can be unusable yet fully billed. Publication is safe only
    // after atomic settlement has committed, never on a bare transport exception.
    const slot=journal.receipt.calls[i],u=slot?.usage;
    if(error instanceof Error&&['ASSISTANT_MODEL_ERROR','ASSISTANT_RESPONSE_INVALID'].includes(error.message)&&
      slot?.phase==='agent_action'&&slot.state==='failed'&&slot.code==='ASSISTANT_RESPONSE_INVALID'&&
      slot.transport?.code==='BENCH_RESPONSE_INVALID'&&u?.modelVersion===model.bound.modelVersion&&
      Number.isSafeInteger(u.inputTokens)&&u.inputTokens>=0&&u.inputTokens<=model.bound.inputTokens&&
      Number.isSafeInteger(u.outputTokens)&&u.outputTokens>=0&&u.outputTokens<=model.bound.outputTokens)
     throw new Error(slot.transport.responsePhase==='FINISH'&&slot.transport.finishReason==='length'?'AGENT_PAID_COMPLETION_LENGTH':'AGENT_PAID_COMPLETION_INVALID');
    throw error;
   }
  }});
 // An offered area is not a selected one. Only persist a single area
 // actually used, or an already established one explicitly continued.
 const savedSelection=performed.size===1?(()=>{const filter=[...performed.values()][0]!;
  const label=input.issuedQueries.find(v=>canonicalFinancial(v.query.filter)===canonicalFinancial(filter))?.label??'Выбранные условия';
  return {label:label.slice(-120),filter};})():!performed.size&&result.topicLinked?input.inherited:null;
 const replayedLedger=!performed.size&&!!journal.receipt.toolSteps?.length&&!!selected&&journal.receipt.toolSteps?.some(st=>st.state==='done'&&typeof st.payload==='object'&&st.payload!==null&&'result' in st.payload&&String((st.payload.result as {toolId?:string})?.toolId).startsWith('ledger.'));
 const advice=result.advice;
 // A model interpretation without exact numeric proof never masquerades as a
 // stated condition or a real balance. Present one concise, server-owned basis.
 const interpreted=new Set([...candidates.values()].filter(c=>c.facts.some(f=>result.publishedFactRefs?.includes(f.ref))).flatMap(c=>Object.values(c.record.fields).flatMap(p=>p.notice?[p.notice]:[])));
 if(interpreted.size&&['complete','partial'].includes(advice.status)){advice.blocks=advice.blocks.filter(b=>b.text!=='Расчёт по заданным условиям.');advice.blocks.push({kind:'explanation',text:'Расчёт условный. Принятые значения: '+[...interpreted].slice(0,6).join('; ')+'.'});}
 const text=adviceText(advice),recentFacts=tools.facts.list(basis).slice(0,32),
  citationIds=[...new Set(recentFacts.flatMap(f=>f.sourceRefs))],memo:AgentMemo={version:agentVersion,requestId:e.requestId,question:e.question,answer:text,date:e.date,
  dataRevision:e.dataRevision,accessRevision:e.accessRevision,globalRevision:e.global.revision,status:advice.status,scopeHash,publishedParts:result.publishedParts,...(result.publishedFactRefs?.length?{publishedRefs:recentFacts.filter(f=>result.publishedFactRefs!.includes(f.ref)).map(f=>f.ref)}:{}),...(input.periods.length?{periods:input.periods}:{}),...(performed.size>1||replayedLedger?{scopeNotReusable:true as const}:savedSelection?{selection:savedSelection}:{}),...(input.privateReadsDeclined?{privateReadsDeclined:true,...((priv.turnOnly||previous?.privateReadTurnOnly&&!priv.deny)&&!(previous?.privateReadsDeclined&&!previous.privateReadTurnOnly)?{privateReadTurnOnly:true as const}:{}),privateFactsDeclined:hideSaved,privateWordsDeclined:hideWords}:{}),...(result.topicLinked&&input.contextCandidate?{topicParent:input.contextCandidate.question}:input.previous&&prior?.topicParent?{topicParent:prior.topicParent}:{}),rootQuestion:input.previous?.question??e.question,facts:recentFacts,citations:citationIds.map(r=>tools.sources.get(basis,r)),known:[...input.known,...input.unassigned.slice(0,4)],...(result.field?{field:result.field}:{})};
 session.rememberAgentTurn(e,memo);
 const base={advice:true as const,replayed:false,historical:false,asOfRevision:e.dataRevision,understandingCalls:journal.receipt.calls.length};
 const turn:AgentTurnResult=advice.status==='complete'?{...base,status:'completed',outcome:{kind:'agent_answer',requestId:e.requestId}}:
  {...base,status:advice.status==='clarify'?'ambiguous':advice.status,code:advice.status==='clarify'?'TASK_CLARIFICATION_REQUIRED':advice.status==='partial'?'AGENT_PARTIAL':'AGENT_UNAVAILABLE'};
 // Match precise result handles of each successful execution to what the
 // finished answer exposed. A hidden probe/matching amount is never a recipe.
 const memoryRecords=[...candidates.values()].flatMap(({record,facts})=>{const outputs=facts.filter(f=>result.publishedFactRefs?.includes(f.ref)).map(({ref,label,unit,value,outputKey})=>({ref,label,unit,value,...(outputKey?{outputKey}:{})}));
  return outputs.length?[{...record,outputs}]:[];});
 return {result:turn,...(['complete','partial'].includes(advice.status)&&memoryRecords.length?{memoryRecords}:{}),agentTrace:{...(ctx.nativeAgentEvidence?{windowBasis:{asOf:e.date,from:e.global.filter.from??null,through:e.global.filter.through??null,otherConstraints:Object.keys(e.global.filter).some(k=>!['from','through'].includes(k))},nativeFacts:tools.facts.list(basis).slice(0,128).map(f=>({...(f.variant?{variant:f.variant}:{}),ref:f.ref,label:f.label,value:f.value,...(f.calculatorKind?{calculatorKind:f.calculatorKind}:{}),...(f.extremumMonths?{extremumMonths:f.extremumMonths}:{}),...(result.publishedFactRefs?.includes(f.ref)?{displayed:true}:{}),...(f.scopeLabel?{scopeLabel:f.scopeLabel}:{}),...(f.period?{period:f.period}:{}),...(f.outputKey?{outputKey:f.outputKey}:{}),...(f.method?{method:f.method}:{}),...(f.reserveBasis?{reserveBasis:f.reserveBasis}:{}),...(f.meaning?{meaning:f.meaning}:{}),...(f.parts?{parts:f.parts}:{}),...(f.bindKind?{bindKind:f.bindKind}:{}),unit:f.unit,coverage:f.coverage,sourceKind:f.sourceKind,...(known.some(k=>k.ref===f.ref)?{field:known.find(k=>k.ref===f.ref)!.field}:{})}))}:{}),answerOrigin:result.origin,...(result.claimStats?{claimStats:result.claimStats}:{}),...(result.field?{pendingField:result.field}:{}),reviewNotes:result.reviewNotes??[],actionIssues:result.issues??[],protocol:agentVersion,contextVersion:'agent-context/3',inputBasis:{...(scopeReason?{scopeReason}:{}),topic:input.previous?'bound':input.contextCandidate?'candidate':'none',topicSelected:!!result.topicLinked,priorShownIncluded:!!recall?.book.wire.shown,privateFactsDeclined:hideSaved,privateWordsDeclined:hideWords,...(recall?{memoryBytes:Buffer.byteLength(JSON.stringify(recall.book.wire)),...(memoryPacking.length?{memoryPacking}:{})}:{}),optionalPlanBasis:lateral,personalReadsDeclined:input.privateReadsDeclined},promptSha256:createHash('sha256').update(agentSystemPrompt).digest('hex'),tools:tools.registry.catalog().map(t=>t.id),modelCalls:journal.receipt.calls.length,toolActions:result.toolCalls,elapsedMs:Math.round(performance.now()-started)},answer:{registryVersion,mode:advice.status==='clarify'?'clarification':advice.status==='unavailable'?'unavailable':'ai',text,advice,
  ...(result.options?.length?{entityChoices:result.options.map(label=>({label,reply:label}))}:{})},dependencyIds:[...deps]};
}
