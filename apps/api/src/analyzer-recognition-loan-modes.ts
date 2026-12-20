import { isDeepStrictEqual } from 'node:util';
import {literalReadFilter} from '../../../packages/analyzer/src/next/read-filters.ts';
import {purchaseClearEvidence} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {isIssuedRecognitionCreditModeHead} from './analyzer-next-store.ts';
import { connectedDependencies } from '../../../packages/analyzer/src/dependencies.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { dateFact,operationDay } from '../../../packages/finance-core/src/model.ts';
import { compareCreditModeFacts,projectCreditModes,renderCreditModeAmounts } from './analyzer-credit-mode-facts.ts';
import { recognitionExecutionDescriptors,recognitionExecutionKey,recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import type { NextRecognitionPublicationContext,NextRecognitionStaged } from './analyzer-next-store.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource,RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { readRecognitionLedgerComparisonPeriod } from './analyzer-recognition-ledger-binding.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { compileRecognitionPlan,SealedRecognitionPlan,VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject,JsonValue,RecognitionSemantic } from './analyzer-recognition-wire.ts';
import { withOperationsDatasetGraph } from './operations.ts';
import { readStatementCoverageWithLineage } from './import-statement-coverage.ts';

type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type Obligation=Coverage['obligations'][number];
type Proof=Readonly<{status:'proven';mode:'loan_modes';frame:RecognitionSourceFrame;expectedTask:JsonObject;
  node:VerifiedRecognitionNode;semantic:RecognitionSemantic;obligations:readonly Obligation[];period:Period;bankId?:string}>;
const known=new WeakMap<Proof,RecognitionExtractionSource>();
const signature={action:'compute',subject:'report',operation:'loan_modes'} as const;
export const creditModeExecutionKey=recognitionExecutionKey(signature);
const owner='loan_modes',locator='same_observed_loan_payments_two_hypothetical_modes',rootId='credit-bases',
  periodKey='analysis.periods',targetKey='analysis.target',scope='known_workspace_loan_payments';
const registered=recognitionExecutionDescriptors().some(d=>d.owner===owner&&d.adapter==='purchase_analysis'&&recognitionExecutionKey(d.signature)===creditModeExecutionKey);
const refuse=(reason:string)=>({status:'unresolved' as const,reason});
const ws=/[ \t\u00a0\u202f]/u;
const wordChar=/[\p{L}\p{M}\p{N}_]/u;
const fold=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е');
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
const object=(value:JsonValue|undefined):value is JsonObject=>!!value&&typeof value==='object'&&!Array.isArray(value);
const money=(value:unknown):value is string=>typeof value==='string'&&/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u.test(value);
const matches=(a:RecognitionSourceFrame,b:RecognitionSourceFrame)=>a.requestId===b.requestId&&
  a.sourceDigest===b.sourceDigest&&a.basisDigest===b.basisDigest;
const modeAdjectives:{[k:string]:'cashflow'|'economic'}={
  денежный:'cashflow',денежном:'cashflow',денежного:'cashflow',кассовый:'cashflow',кассовом:'cashflow',кассового:'cashflow',
  экономический:'economic',экономическом:'economic',экономического:'economic',
};
const measureNames=new Set(['loan_costs','loan_payments']);
const comparativeVerbs=new Set(['сравни','сравнить','сопоставь','сопоставить']);
const displayVerbs=new Set(['покажи','покажите','отобрази','выведи']);

/** Independent source grammar: a compare/display operator and two distinct
 * registered accounting scenarios, a proved credit subject, and one closed
 * explicit operation-date period. No exclusions, omitted calculation,
 * commands, new credit products or context are consumed as implicit defaults. */
export function bindRecognitionLoanModes(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!registered||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))return refuse('unavailable_credit_basis');
 try{
  const {text,lexical,syntax}=source.evidence;
  budget.tick(text.length+lexical.length);
  if(syntax.length||lexical.some(x=>x.quoted||x.kind==='entity'))return refuse('ambiguous_credit_scope');
  const skip=(at:number)=>{while(at<text.length&&ws.test(text[at]!)){budget.tick();at++;}return at;};
  const tagged=(p:number,predicate:(x:typeof lexical[number])=>boolean)=>{
   const at=skip(p);budget.tick(lexical.length+1);return lexical.filter(x=>x.start===at&&predicate(x));
  };
  function take(p:number, words:readonly string[]){
   const start=skip(p);let end=start;while(end<text.length&&wordChar.test(text[end]!)){budget.tick();end++;}
   const value=fold(text.slice(start,end));
   return words.includes(value)?{start,end,value}:null;
  }
  const action=tagged(0,x=>x.kind==='operation'&&x.key==='compare'&&comparativeVerbs.has(fold(text.slice(x.start,x.end)))||
   x.kind==='action'&&x.key==='read'&&displayVerbs.has(fold(text.slice(x.start,x.end))));
  if(action.length!==1)return refuse('missing_credit_comparison_intent');
  const verb=action[0]!, found:Array<{subject:Span;comparison:Span;period:Period;time:Span}>=[];
  const measure=tagged(verb.end,x=>x.kind==='metric'&&measureNames.has(x.key)&&
   /^(?:расходы по кредиту|выплаты по кредитам|платежи по кредитам|кредитные платежи|выплаты по кредиту)$/u.test(fold(text.slice(x.start,x.end))));
  const optionalLead=take(verb.end,['разные','оба','две']);
  const presentation=optionalLead&&take(optionalLead.end,['результата','результаты','варианта','проекции','режима']);
  const prefixes=[{end:verb.end,subject:undefined as Span|undefined},...measure.map(x=>({end:x.end,subject:x as Span})),
   ...(presentation?[{end:presentation.end,subject:undefined}]:[])];
  function modeAt(p:number){
   const taggedModes=tagged(p,x=>x.kind==='enum'&&['account.loanMode.cashflow','account.loanMode.economic'].includes(x.key))
     // Only standalone accounting nouns, not the longer clauses introducing
     // a negation, transfer split, or a proposed expense rule.
     .filter(x=>['кассовый учет','экономический учет'].includes(fold(text.slice(x.start,x.end))))
     .map(x=>({start:x.start,end:x.end,mode:x.key==='account.loanMode.cashflow'?'cashflow':'economic'}));
   const adj=take(p,Object.keys(modeAdjectives));
   if(adj)taggedModes.push({...adj,mode:modeAdjectives[adj.value]!});
   return taggedModes;
  }
  for(const prefix of prefixes){
   if(verb.kind==='action'&&!prefix.subject&&prefix.end===verb.end)continue;
   const pre=take(prefix.end,['в','при']),start=skip(pre?.end??prefix.end);
   const scenarios:Array<{span:Span;at:number}>=[];
   for(const a of modeAt(start)){
    const join=take(a.end,['и']);if(!join)continue;
    for(const b of modeAt(join.end))if(a.mode!==b.mode)scenarios.push({span:{start:a.start,end:b.end},at:b.end});
   }
   // The finite account model has exactly two accounting modes. A complete
   // plural request means that pair, not explicit setting mutation.
   const both=take(start,['оба','двух','два']);
   const modeWord=both&&take(both.end,['режима','режимах']);
   if(both&&modeWord)scenarios.push({span:{start:both.start,end:modeWord.end},at:modeWord.end});
   for(const scenario of scenarios){
    const modeWord=take(scenario.at,['режиме','режимах','режимы','режимов','режима']);
    const accounting=take(modeWord?.end??scenario.at,['учет','учета','учете']);
    const credit=accounting&&tagged(accounting.end,x=>x.kind==='subject'&&x.key==='loan'&&['кредита','кредитов','кредиту'].includes(fold(text.slice(x.start,x.end))));
    for(const term of [...(credit||[]), ...(prefix.subject&&accounting?[accounting]:prefix.subject&&modeWord?[modeWord]:[])]){
     const left=skip(term.end);
     if(!take(left,['за','с','от','в','вчера']))continue;
     const proved=readRecognitionLedgerComparisonPeriod(source,basis,{id:rootId,start:left,end:text.length},budget);
     if(proved.status!=='proved_period')continue;
     found.push({subject:prefix.subject??{start:accounting!.start,end:term.end},
       comparison:scenario.span,period:proved.period,time:proved.span});
    }
   }
  }
  const unique=new Map(found.map(row=>[recognitionDigest(row),row]));
  if(unique.size!==1)return refuse('unproved_credit_modes_or_period');
  const item=unique.values().next().value!, literal=text.slice(item.time.start,item.time.end);
  const parameters={[periodKey]:[literal],[targetKey]:'compare'};
  const task={...signature,parameters};
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]}));
  const decoded=semantic.tasks[0]!;
  if(!isDeepStrictEqual(decoded,task))return refuse('invalid_credit_modes_semantic');
  const attach=(id:string,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],normalized:JsonValue,role:string,span:Span):Obligation=>
   ({id,atom:{branch:rootId,owner,kind,path,normalized,role,unit:null,polarity:'positive',scope},start:span.start,end:span.end});
  const obligations=[
   attach('action','intent',['action'],signature.action,'counterfactual_calculation',verb),
   attach('subject','subject',['subject'],signature.subject,'credit_payment_report',item.subject),
   attach('scenarios','operation',['operation'],signature.operation,'two_accounting_scenarios',item.comparison),
   attach('comparison','parameter',['parameters',targetKey],'compare','compare_unchanged_book',item.comparison),
   attach('period','parameter',['parameters',periodKey],[literal],'observed_operation_period',item.time),
  ];
  const checked=[decoded.action!,decoded.subject!,decoded.operation!, (decoded.parameters as JsonObject)[targetKey]!,
   (decoded.parameters as JsonObject)[periodKey]!];
  if(compareRecognitionCoverage({original:text,obligations,
   claims:obligations.map((ob,i)=>({occurrence:ob.id,atom:{...ob.atom,normalized:checked[i]!},sourceObligations:[ob.id]})),
   origins:[],issues:[],hard,grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')
   return refuse('unproved_credit_modes_scope');
  const proof:Proof=freezeRecognitionValue({status:'proven',mode:'loan_modes',frame:source.frame,node:{id:rootId,...signature,
   parameters,visible:true,proof:'true',requestedOutputs:[recognitionResultKey]},semantic,expectedTask:decoded,
   obligations,period:item.period});
  known.set(proof,source);return proof;
 }catch(error){
  if(error instanceof RecognitionWorkLimit)return refuse('work_limit');
  if(error instanceof TypeError&&error.message==='ANALYZER_SEMANTIC_SCHEMA_INVALID')return refuse('invalid_credit_modes_semantic');
  throw error;
 }
}

type StepResult=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Output=Readonly<{key:string;fact:StepResult['outputs'][string]}>;
type Frame=Parameters<Parameters<typeof compileRecognitionPlan>[1]['verifyNode']>[2];
type ProjectionContext=Pick<NextRecognitionPublicationContext,'basis'|'within'|'readExactLedgerCalendar'>;
export type CreditModeHead=Readonly<{period:Period;literal:string}>;
const closedPeriod=(value:unknown):value is Period=>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2)return false;
 const {start,end}=value as Period;
 if(typeof start!=='string'||typeof end!=='string'||end<=start||start<'0001-01-01')return false;
 try{dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});return true;}catch{return false;}
};
const bankLabels={tbank:'Т-Банк',sber:'Сбербанк',ozon:'Ozon Банк'} as const;
const knownBank=(value:unknown):value is keyof typeof bankLabels=>typeof value==='string'&&Object.hasOwn(bankLabels,value);
const scopeConditions=(period:Period,bankId?:string)=>{
 const window={field:'period',op:'eq',value:period};
 return {rows:bankId?{and:[window,{field:'bank',op:'eq',value:bankId}]}:window};
};
/** Only a standalone bank narrowing/removal. Reuse shared read vocabulary,
 * and accept no unconsumed clauses, bank product, mutation or implicit default. */
export function recognitionCreditScopeEdit(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {text,lexical,syntax}=source.evidence;
 if(!isIssuedRecognitionExtractionSource(source)||text.length>180||syntax.length||lexical.some(x=>x.quoted||x.kind==='entity'))return null;
 budget.tick(text.length+lexical.length+1);
 const unpunctuated=fold(text.trim()).replace(/[.?!]$/u,'').trimEnd();
 const phrase=unpunctuated.replace(/^(?:а(?:[ \t]+теперь)?|теперь)[ \t]+/u,'').replace(/[ \t\u00a0\u202f]+/gu,' ');
 if(purchaseClearEvidence({field:'bank',op:'clear',quote:phrase}))return {op:'clear' as const};
 const m=/^(?:только )?по ([\p{L} -]{1,60})$/u.exec(phrase);
 const bankId=m&&literalReadFilter('bank',m[1]!)?.bankId;
 return knownBank(bankId)?{op:'set' as const,bankId}:null;
}
/** Reuse the authenticated recipe, not its monetary values. The normalized
 * operation-date window is now physically part of the one sealed read node. */
export function bindRecognitionCreditScopeEdit(source:RecognitionExtractionSource,basis:JsonObject,head:CreditModeHead,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionCreditModeHead(head,source.frame)||source.frame.basisDigest!==recognitionDigest(basis)||
    !recognitionHasUnfilteredLedgerScope(basis))return refuse('unavailable_credit_parent');
 const edit=recognitionCreditScopeEdit(source,budget);
 if(!edit||!closedPeriod(head.period))return refuse('unproved_credit_scope_change');
 const bankId=edit.op==='set'?edit.bankId:undefined;
 const parameters={[periodKey]:[head.literal],[targetKey]:'compare'};
 const conditions=scopeConditions(head.period,bankId);
 const task={...signature,parameters,conditions};
 try{
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]})),decoded=semantic.tasks[0]!;
  if(!isDeepStrictEqual(task,decoded))return refuse('invalid_credit_modes_semantic');
  // The only new source obligation is the bank edit. The authenticated
  // parent supplies the comparison and period; it supplies no amount.
  const obligation:Obligation={id:'credit-bank-scope',start:0,end:source.evidence.text.length,
   atom:{branch:rootId,owner,kind:'condition',path:['conditions','rows'],normalized:conditions.rows,role:'bank_scope',
    unit:null,polarity:'positive',scope}};
  const proof:Proof=freezeRecognitionValue({status:'proven',mode:'loan_modes',frame:source.frame,node:{id:rootId,...signature,
   parameters,conditions,visible:true,proof:'true',requestedOutputs:[recognitionResultKey]},semantic,expectedTask:decoded,
   obligations:[obligation],period:head.period,...(bankId?{bankId}:{})});
  known.set(proof,source);return proof;
 }catch(error){
  if(error instanceof RecognitionWorkLimit)return refuse('work_limit');
  if(error instanceof TypeError&&error.message==='ANALYZER_SEMANTIC_SCHEMA_INVALID')return refuse('invalid_credit_modes_semantic');
  throw error;
 }
}
const blocked=()=>{throw new TypeError('ANALYZER_CREDIT_SCENARIO_PROOF_REQUIRED');};
/** Proof and receipts are request-local. Output is observed scenario
 * arithmetic, not an actual setting or a proof of complete import coverage. */
export function recognitionCreditModePorts(witness:Proof,context:ProjectionContext){
 const source=known.get(witness);
 if(!source||!isIssuedRecognitionExtractionSource(source))return blocked();
 const live=(frame:RecognitionSourceFrame)=>matches(frame,witness.frame)&&isIssuedRecognitionExtractionSource(source);
 const scoped=(plan:SealedRecognitionPlan)=>live(plan)&&plan.bindings.length===0&&
  isDeepStrictEqual(plan.visibleRoots,[rootId])&&isDeepStrictEqual(plan.nodes,[witness.node]);
 const permitted=(step:JsonObject,descriptor:Parameters<RecognitionPlanPorts['invoke']>[1],links:readonly unknown[],plan:SealedRecognitionPlan)=>{
  const sealed=plan.plan.steps[0];
  return scoped(plan)&&plan.plan.steps.length===1&&!!sealed&&recognitionStepDescriptor(plan,sealed)===descriptor&&
   descriptor.key===creditModeExecutionKey&&descriptor.owner===owner&&descriptor.adapter==='purchase_analysis'&&
   isDeepStrictEqual(step,sealed)&&links.length===0&&plan.plan.outputs.length===1&&
   isDeepStrictEqual(plan.plan.outputs[0],{ref:rootId,output:recognitionResultKey});
 };
 const receipts=new WeakMap<SealedRecognitionPlan,{receipt:StepResult;lineage:{transactions:readonly string[];statements:readonly string[]}}>(),
  checked=new WeakMap<StepResult,SealedRecognitionPlan>(),published=new WeakSet<SealedRecognitionPlan>();
 const {ownerId,generation,dataRevision,accessRevision,timezone,asOf}=context.basis;
 if(typeof ownerId!=='string'||typeof generation!=='string'||typeof dataRevision!=='string'||typeof accessRevision!=='string'||
   typeof timezone!=='string'||typeof asOf!=='string'||recognitionDigest(context.basis)!==witness.frame.basisDigest)return blocked();
 const {start,end}=witness.period,day=86_400_000,fromMs=Date.parse(start),endMs=Date.parse(end);
 const range={from:start,through:new Date(endMs-day).toISOString().slice(0,10)};
 const format=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'});
 const inside=(stamp:string)=>stamp>=start&&stamp<end;
 return {
  async verifyNode(node:VerifiedRecognitionNode,d:Parameters<RecognitionPlanPorts['invoke']>[1],frame:Frame){
   return live(frame)&&isDeepStrictEqual(node,witness.node)&&d.owner===owner&&d.key===creditModeExecutionKey&&d.adapter==='purchase_analysis';
  },
  verifyBinding:async()=>false, verifyResultBinding:async()=>false,materialize:async()=>blocked(),
  validateMaterialized:async(...args:Parameters<RecognitionPlanPorts['validateMaterialized']>)=>permitted(args[0],args[1],args[2],args[3]),
  async invoke(...[step,d,links,plan,budget]:Parameters<RecognitionPlanPorts['invoke']>){
   if(!permitted(step,d,links,plan))return blocked();
   const emit=(fact:StepResult['outputs'][string],transactions:readonly string[]=[],statements:readonly string[]=[])=>{
    const receipt:StepResult=freezeRecognitionValue({stepId:rootId,basisDigest:plan.basisDigest,executionKey:d.key,
     status:fact.quality==='unavailable'?'unavailable':fact.quality==='exact'?'ok':'partial',outputs:{[recognitionResultKey]:fact}});
    receipts.set(plan,{receipt,lineage:freezeRecognitionValue({transactions:[...transactions],statements:[...statements]})});return receipt;
   };
   const unavailable=(reason:string)=>emit({quality:'unavailable',reason});
   return context.within(async db=>{
    if(!live(plan))return blocked();
    return withOperationsDatasetGraph(db,ownerId,async(dataset,graph)=>{
     budget.tick(dataset.operations.length+graph.operations.length+graph.components.length+graph.links.length+2);
     if(dataset.state.generation!==generation||dataset.state.revision!==dataRevision)return blocked();
     const bankAccounts=witness.bankId?new Set(dataset.state.accounts.filter(a=>a.bankId===witness.bankId).map(a=>a.id)):null;
     if(bankAccounts&&!bankAccounts.size)return unavailable('loan_mode_bank_not_in_workspace');
     // Reject membership disagreement before projecting. The existing
     // classifier uses source civil dates, not arbitrary assumed offsets.
     for(const row of dataset.operations){
      budget.tick();
      if(row.classification.kind.value!=='loan_payment'||row.date.precision!=='instant'||bankAccounts&&!bankAccounts.has(row.accountId))continue;
      const at=new Date(row.date.instant);
      if(+at<fromMs-day||+at>=endMs+day)continue;
      const local=format.format(at), source=operationDay(row.date);
      if(row.date.sourceOffsetMinutes==null||!/^\d{4}-\d{2}-\d{2}$/u.test(local)||inside(local)!==inside(source))
       return unavailable('loan_mode_calendar_basis_not_supported');
     }
     const result=compareCreditModeFacts(projectCreditModes(graph,dataset.operations),dataset.state,{...range,...(witness.bankId?{bankId:witness.bankId}:{})});
     budget.tick(result.dependencies.length+1);
     const empty=result.payments===0n&&result.paymentCount===0&&result.dependencies.length===0;
     let verifiedFiles:readonly string[]=[];
     if(empty&&context.readExactLedgerCalendar){
      // A zero requires certified absence of booked rows in the selected
      // scope, not merely the lack of rows classified as loan payments.
      const hasEntries=dataset.operations.some(row=>{
       budget.tick();
       return (!bankAccounts||bankAccounts.has(row.accountId))&&
        (inside(operationDay(row.date))||row.date.precision==='instant'&&inside(format.format(new Date(row.date.instant))));
      });
      if(!hasEntries){
       const declared=await readStatementCoverageWithLineage(db,ownerId,dataset,range);
       const certified=await context.readExactLedgerCalendar(db,range,dataset,declared);
       if(certified?.assessment.status==='reconciled')verifiedFiles=certified.manifest.fileIds;
      }
     }
     const exact=verifiedFiles.length>0;
     if(!exact&&(result.payments<=0n||!result.paymentCount))return unavailable('loan_mode_unverified_zero_payments');
     const ids=connectedDependencies(result.dependencies,dataset.links),deps=new Set(ids),files=new Set(verifiedFiles);
     for(const row of dataset.operations){
      budget.tick();
      if(deps.has(row.id))for(const f of row.imports??[]){budget.tick();files.add(f.fileId);}
      if(files.size>1000)return unavailable('loan_mode_lineage_not_supported');
     }
     const value={from:range.from,through:range.through,payments:String(result.payments),cashflow:String(result.cashflow),
      economic:String(result.economic),difference:String(result.difference),principal:String(result.principal),
      unresolved:String(result.unresolved),paymentCount:result.paymentCount};
     return emit({quality:exact?'exact':'partial',type:'display_result',role:'display',value,referenceEligible:false,
      provenance:{locator,owner,scope,unit:'RUB',basisDigest:plan.basisDigest,planDigest:plan.planDigest,
       registryHash:plan.registryHash,inputDigest:recognitionDigest(step),dataRevision,accessRevision,period:witness.period,
       dependencyDigest:recognitionDigest([...ids].sort()),...(exact?{source:'workspace_ledger',coverage:'verified_empty_statements'}:
        {coverage:'observed_source_dates_only'}),...(witness.bankId?{bankId:witness.bankId}:{})}},[...ids].sort(),[...files].sort());
    });
   });
  },
  async verifyResult(result:StepResult,step:JsonObject,d:Parameters<RecognitionPlanPorts['invoke']>[1],plan:SealedRecognitionPlan){
   if(!permitted(step,d,[],plan)||!isDeepStrictEqual(receipts.get(plan)?.receipt,result))return false;
   checked.set(result,plan);return true;
  },
  async verifyOutput(fact:Parameters<RecognitionPlanPorts['verifyOutput']>[0],output:Parameters<RecognitionPlanPorts['verifyOutput']>[1],
   result:StepResult,_d:Parameters<RecognitionPlanPorts['invoke']>[1],plan:SealedRecognitionPlan){
   if(checked.get(result)!==plan||output.key!==recognitionResultKey||result.outputs[output.key]!==fact||
      !creditModeDisplay({key:output.key,fact},witness))return false;
   published.add(plan);return true;
  },
  verifyIndependentOutput:async()=>false,
  async readVerifiedLineage(plan:SealedRecognitionPlan){
   return context.within(async()=>scoped(plan)&&published.has(plan)?receipts.get(plan)?.lineage??null:null);
  },
 };
}
export function creditModeDisplay(output:Output,witness:Proof):string|null{
 const source=known.get(witness);
 if(!source||!isIssuedRecognitionExtractionSource(source))return null;
 return creditModeResultText(output,witness.period,witness.frame.basisDigest,witness.bankId);
}
function creditModeResultText(output:Output,period:Period,basisDigest:string,bankId?:string){
 const f=output.fact,exact=f.quality==='exact';
 if(output.key!==recognitionResultKey||
   (!exact&&f.quality!=='partial')||f.type!=='display_result'||f.role!=='display'||f.referenceEligible||!object(f.value)||
   Object.keys(f.value).length!==9||f.provenance.locator!==locator||f.provenance.owner!==owner||
   f.provenance.scope!==scope||f.provenance.unit!=='RUB'||
   (exact?f.provenance.source!=='workspace_ledger'||f.provenance.coverage!=='verified_empty_statements':
    f.provenance.coverage!=='observed_source_dates_only')||
   f.provenance.basisDigest!==basisDigest||f.provenance.bankId!==bankId||!isDeepStrictEqual(f.provenance.period,period))return null;
 const {from,through,payments,cashflow,economic,difference,principal,unresolved,paymentCount}=f.value;
 const end=new Date(Date.parse(period.end)-86_400_000).toISOString().slice(0,10);
 if(from!==period.start||through!==end||!money(payments)||!money(cashflow)||!money(economic)||
    !money(principal)||!money(unresolved)||!money(difference)||String(BigInt(cashflow)-BigInt(economic))!==difference||
    typeof paymentCount!=='number'||!Number.isSafeInteger(paymentCount)||
    (exact?paymentCount!==0||[payments,cashflow,economic,difference,principal,unresolved].some(n=>n!=='0'):
     paymentCount<1||BigInt(payments)<=0n))return null;
 return renderCreditModeAmounts({payments,cashflow,economic,difference,principal,unresolved})+
  (knownBank(bankId)?' Банк: '+bankLabels[bankId]+'.':'')+
  ' Период по датам сохранённых операций: '+from+' — '+through+'. Для сравнения режим каждого счёта заменён только в расчёте; ручные назначения сохранены. '+
  'Настройки и операции не изменены. '+
  (exact?(knownBank(bankId)?'По сверенным выпискам известных счетов выбранного банка за этот период операций нет.':
    'За этот период сверены пустые выписки известных счетов.'):'Полнота выписок не подтверждена; неизвестный состав платежей не восстановлен.');
}

/** Inverse of the successful, non-actionable display. Called only after the
 * store authenticates and rechecks the immediate publication and lineage.
 * Does not mint an executable handle or transfer any amount. */
export function creditModeHeadFromPublication(staged:NextRecognitionStaged,recordedBasisDigest:string,
 dataRevision:string,accessRevision:string,dependencyDigest:string,text:string):CreditModeHead|null{
 const {execution,outcomes,planDigest}=staged;
 if(!execution||(execution.status!=='partial'&&execution.status!=='ok')||!planDigest||
    outcomes.length!==1||execution.outputs.length!==1||
    !isDeepStrictEqual(execution.nodeStates,[[rootId,execution.status]]))return null;
 const branch=outcomes[0],root=execution.outputs[0];
 const n=branch?.nodes?.length===1?branch.nodes[0]:undefined;
 const output=root?.status===execution.status&&root.id===rootId&&root.outputs.length===1?root.outputs[0]:undefined;
 if(!n||branch?.status!=='semantic_ready'||!output||
    output.fact.quality!==(execution.status==='ok'?'exact':'partial'))return null;
 const p=output.fact.provenance,period=p.period,bank=p.bankId;
 if(!closedPeriod(period)||p.planDigest!==planDigest||p.dependencyDigest!==dependencyDigest||
   p.dataRevision!==dataRevision||p.accessRevision!==accessRevision||
   (bank!==undefined&&!knownBank(bank)))return null;
 const literal=n.parameters?.[periodKey];
 if(!Array.isArray(literal)||literal.length!==1||typeof literal[0]!=='string'||!literal[0].length||literal[0].length>256||
   !isDeepStrictEqual(n,{id:rootId,...signature,parameters:{[periodKey]:literal,[targetKey]:'compare'},
    ...(n.conditions?{conditions:scopeConditions(period,bank)}:{}),visible:true,proof:'true',requestedOutputs:[recognitionResultKey]})||
   bank!==undefined&&!n.conditions||creditModeResultText(output,period,recordedBasisDigest,bank)!==text)return null;
 return freezeRecognitionValue({period,literal:literal[0]});
}
