/** Nonactive C04/C09 evidence only. No N32 invocation or C10 publication. */
import {AsyncLocalStorage} from 'node:async_hooks';
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {calculatorMoneyInputMaximumMinor,calculatorRateBasisPoints} from '../../../packages/analyzer/src/calculators.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionStoreContext} from '../src/analyzer-next-store.ts';
import {recognitionCalculatorSlot} from '../src/analyzer-recognition-calculators.ts';
import {recognitionExecutionKey,recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionCatalogSource,isRecognitionCatalogExpenseRootSurface} from '../src/analyzer-recognition-entity-source.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {isIssuedRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerQuery,verifyRecognitionLedgerCandidate} from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionLedgerExecutionPorts} from '../src/analyzer-recognition-ledger-execution.ts';
import {savingsAlternativesLiteral} from '../src/analyzer-recognition-literal.ts';
import {readNamedBarePercent,splitNamedSource,trimNamedSource} from '../src/analyzer-recognition-named-source.ts';
import type {NamedSourceSpan as Span} from '../src/analyzer-recognition-named-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {recognitionHasUnfilteredLedgerScope,readRecognitionLedgerRows} from '../src/analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {HttpError} from '../src/types.ts';

import {calculateDraftOwnedExpenseAlternatives,draftOwnedExpenseSavingsCompositionVersion,draftOwnedExpenseSavingsTarget} from './recognition-owned-expense-savings-math.ts';
import type {ProposedExpenseComponents} from './recognition-owned-expense-savings-math.ts';

export const draftProtectedExpenseVersion='cashneuro-proposal-protected-expense-savings/1' as const;
const blockers=Object.freeze(['NATIVE_SAVINGS_ALTERNATIVES_LITERAL_ONLY','C09_PROTECTED_EXPENSE_REF_NOT_ADMITTED','C10_SOURCED_SAVINGS_NOT_ADMITTED'] as const);
const root='draft-protected-expense-report', ledgerKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const roleNames=['допустимая категория','защищ[её]нная категория','первый процент','второй процент','третий процент'] as const;
const money=/^(?:0|[1-9][0-9]{0,62})$(?![\s\S])/u,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const matchesRole=(value:string)=>roleNames.map((name,i)=>({i,hit:new RegExp('^'+name+'[ \\t\\u00a0\\u202f]*:[ \\t\\u00a0\\u202f]*','iu').exec(value)})).filter(row=>row.hit);
type Category=Readonly<{id:string;name:string;span:Span}>;
type Ledger=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Candidate=Readonly<{version:typeof draftProtectedExpenseVersion;period:Readonly<{start:string;end:string}>;
  savingsRates:readonly {index:number;rate:string;span:Span}[];roles:Readonly<{eligible:Span;protected:Span}>}>;
const issued=new WeakMap<Candidate,Readonly<{source:RecognitionExtractionSource;report:Ledger;eligible:Category;protected:Category}>>();
const used=new WeakSet<Candidate>();

/** Full original. Role fields, not bucket captions or model guesses, bind
 * disjoint named canonical root categories. Unnamed groups stay unapplied. */
export function bindDraftProtectedExpenseSavings(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Candidate|null{
 if(!isIssuedRecognitionCatalogSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  basis.certificate!==recognitionDigest(null)||basis.checkpointHead!==null||basis.checkpointMac!==null||
  !recognitionHasUnfilteredLedgerScope(basis))return null;
 try{
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>1024||syntax.length||incomplete.length||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
  budget.tick(text.length+lexical.length);
  const outline=trimNamedSource(text,0,text.length),end=/[.!?]/u.test(text[outline.end-1]??'')?outline.end-1:outline.end;
  const parts=splitNamedSource(text,{start:outline.start,end},';',6,budget);
  if(parts?.length!==6)return null;
  const [opening,first,...tail]=parts as [Span,Span,...Span[]];
  const lead=/^для условной экономии[ \t\u00a0\u202f]*:[ \t\u00a0\u202f]*/iu.exec(text.slice(first.start,first.end));
  if(!lead)return null;
  const names=new Map<number,Category>(),rates=new Map<number,{index:number;rate:string;span:Span}>(),distinct=new Set<bigint>();
  const entities=lexical.filter(x=>x.kind==='entity');
  for(const field of [{start:first.start+lead[0].length,end:first.end},...tail]){
   const roles=matchesRole(text.slice(field.start,field.end));
   if(roles.length!==1)return null;
   const {i,hit}=roles[0]!,span={start:field.start+hit![0].length,end:field.end},raw=text.slice(span.start,span.end);
   if(i<2){
    const full=entities.filter(x=>x.start===span.start&&x.end===span.end),e=full[0];
    if(names.has(i)||full.length!==1||!e||e.key!=='category'||!e.entityRef||!uuid.test(e.entityRef)||!raw||raw.length>120||
      raw.trim()!==raw||uuid.test(raw)||!isRecognitionCatalogExpenseRootSurface(source,e,budget))return null;
    names.set(i,{id:e.entityRef,name:raw,span});
   }else{
    const index=i-2,slot=recognitionCalculatorSlot(savingsAlternativesLiteral.executionKey,'registered',[savingsAlternativesLiteral.role,index],budget);
    const value=readNamedBarePercent(source,span,budget)?.value;
    if(rates.has(index)||slot?.slot.type!=='percentage'||slot.slot.unit!=='percent'||value===undefined||slot.decode(value)!==value)return null;
    const bps=calculatorRateBasisPoints(value);
    if(bps<0n||bps>10_000n||distinct.has(bps))return null;
    distinct.add(bps);rates.set(index,{index,rate:value,span});
   }
  }
  const eligible=names.get(0),protectedCategory=names.get(1);
  if(!eligible||!protectedCategory||eligible.id===protectedCategory.id||rates.size!==3||entities.some(x=>x.quoted||
    ![eligible,protectedCategory].some(row=>x.start>=row.span.start&&x.end<=row.span.end)))return null;
  const report=bindRecognitionLedgerQuery(source,basis,budget,{...opening,id:root},'explicit_grouped_comparison');
  if(report.status!=='proven'||report.mode!=='category_groups'||!verifyRecognitionLedgerCandidate(report,report.expectedTask,budget)||
    !same(report.node.parameters,{'analysis.metric':'expenses','analysis.grouping':'category'})||
    !same(report.node.requestedOutputs,[recognitionResultKey]))return null;
  const rows=readRecognitionLedgerRows(report.node.conditions?.rows);
  if(!rows||rows.bank||typeof rows.period.start!=='string'||typeof rows.period.end!=='string')return null;
  const result=freezeRecognitionValue({version:draftProtectedExpenseVersion,period:{start:rows.period.start,end:rows.period.end},
    roles:{eligible:eligible.span,protected:protectedCategory.span},savingsRates:[rates.get(0)!,rates.get(1)!,rates.get(2)!]});
  issued.set(result,{source,report,eligible,protected:protectedCategory});return result;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError&&
   ['ANALYZER_CALCULATOR_CODEC_INVALID','CALCULATOR_INPUT_INVALID'].includes(error.message))return null;throw error;}
}

type Partition=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionLedgerExecutionPorts>['readVerifiedExactExpenseCategoryPartition']>>>;
/** Pure conservation on a verified partition, never proof that it is owned,
 * complete, or actually reducible. IDs select rows; captions only validate. */
export function partitionDraftExpenseBase(p:Pick<Partition,'metric'|'totalMinor'|'rows'>,eligible:string,protectedId:string,budget:RecognitionWorkBudget){
 if(p.metric!=='expenses'||!uuid.test(eligible)||!uuid.test(protectedId)||eligible===protectedId||
   !money.test(p.totalMinor)||!p.rows.length||p.rows.length>50)return null;
 const keys=new Set<string>();let allowed:bigint|undefined,locked:bigint|undefined,untouched=0n;
 for(const row of p.rows){
  budget.tick();
  if(keys.has(row.key)||!(uuid.test(row.key)||row.key==='uncategorized')||!money.test(row.amountMinor))return null;
  keys.add(row.key);const value=BigInt(row.amountMinor);
  if(row.key===eligible)allowed=value;
  else if(row.key===protectedId)locked=value;
  else untouched+=value;
 }
 // A missing selected group is intentionally not an input, even if an
 // independent full statement might authorize a no-operations message.
 if(!allowed||allowed>calculatorMoneyInputMaximumMinor||locked===undefined||(allowed+locked+untouched).toString()!==p.totalMinor)return null;
 return Object.freeze({eligibleMinor:allowed.toString(),protectedMinor:locked.toString(),unassignedMinor:untouched.toString(),totalMinor:p.totalMinor});
}

type Context=Pick<NextRecognitionStoreContext,'basis'|'environment'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
/** Inspect only an authenticated, display-only C09 group. At finalization the
 * typed category identities, contributor and calendar proofs are checked with
 * the same guarded connection; no second aggregate, calculator, Ref or write. */
export async function inspectDraftProtectedExpenseSavings(candidate:Candidate,source:RecognitionExtractionSource,context:Context,budget:RecognitionWorkBudget){
 const g=issued.get(candidate),basis=context.basis;
 const live=()=>g?.source===source&&isIssuedRecognitionExtractionSource(source)&&source.frame.requestId===context.environment.requestId&&source.frame.basisDigest===recognitionDigest(basis);
 if(!live()||!g||used.has(candidate)||!context.readExactLedgerCalendar||typeof basis.ownerId!=='string')return null;
 const owner=basis.ownerId;
 try{
  const extraction=await context.readRecognitionExtraction(budget);
  if(extraction.status!=='issued'||extraction.source!==source||used.has(candidate))return null;
  used.add(candidate);
  const tx=new AsyncLocalStorage<PoolClient>();
  const within:Context['within']=action=>{
   const db=tx.getStore();return db?action(db):context.within(action);
  };
  const ledger=recognitionLedgerExecutionPorts({...context,within},false,false,undefined,undefined,undefined,undefined,undefined,source);
  const current=async()=>live()&&await within(async()=>true)&&live(),denied=async()=>false;
  const {node,expectedTask}=g.report;
  const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:[node],bindings:[]},{current,verifyBinding:denied,
   async verifyNode(actual,d,frame,work){return live()&&same(actual,node)&&frame.requestId===source.frame.requestId&&
    frame.basisDigest===source.frame.basisDigest&&frame.sourceDigest===source.frame.sourceDigest&&d.owner==='ledger'&&d.key===ledgerKey&&
    verifyRecognitionLedgerCandidate(g.report,expectedTask,work);}},budget);
  if(!envelope)return null;
  const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);
  const observed=await executeRecognitionPlan(envelope,{...ledger,current,claimExecution:current,verifyResultBinding:denied,
   async materialize(){throw new TypeError('DRAFT_PROTECTED_SAVINGS_HAS_NO_REF');},
   async validateMaterialized(actual,d,links,p){return p===envelope&&d===descriptor&&!links.length&&same(step,actual);},classifyError:async()=> 'global'},budget);
  const fact=observed.outputs[0]?.outputs[0]?.fact;
  if(observed.status!=='ok'||observed.metrics.invocations!==1||observed.metrics.materializations!==0||fact?.quality!=='exact'||fact.referenceEligible)return null;
  let attempted=false;
  // Both projections use exactly the same once-only transaction. Selection,
  // exact manifest and source facts never leave it as executable operands.
  const finish=async<T>(project:(proof:Readonly<{receiptDigest:string;evidence:Readonly<{
   period:Candidate['period'];eligibleDigest:string;protectedDigest:string;unassignedDigest:string;totalDigest:string;manifestDigest:string;
  }>}>,partition:ProposedExpenseComponents)=>T)=>{
   if(attempted||!live())return null;
   attempted=true;
   try{
    const result=await context.within(db=>tx.run(db,async()=>{
     budget.tick();
     const ids=[g.eligible.id,g.protected.id].sort();
     const rows=(await db.query<{id:string;name:string}>(`SELECT id,name FROM finance.category
      WHERE user_id=$1 AND id=ANY($2::uuid[]) AND role='expense' AND NOT hidden AND parent_id IS NULL ORDER BY id FOR SHARE`,[owner,ids])).rows;
     if(rows.length!==2||![g.eligible,g.protected].every(value=>rows.some(row=>row.id===value.id&&row.name===value.name)))return null;
     const p=await ledger.readVerifiedExactExpenseCategoryPartition(envelope,budget);
     if(!p||p.window.from!==candidate.period.start||
       new Date(Date.parse(p.window.through)+86_400_000).toISOString().slice(0,10)!==candidate.period.end||
       ![g.eligible,g.protected].every(value=>p.rows.some(row=>row.key===value.id&&row.label===value.name))||!live())return null;
     const partition=partitionDraftExpenseBase(p,g.eligible.id,g.protected.id,budget);
     if(!partition)return null;
     const evidence={period:candidate.period,eligibleDigest:recognitionDigest(partition.eligibleMinor),protectedDigest:recognitionDigest(partition.protectedMinor),
      unassignedDigest:recognitionDigest(partition.unassignedMinor),totalDigest:recognitionDigest(partition.totalMinor),manifestDigest:p.manifestDigest};
     const receiptDigest=recognitionDigest({version:draftProtectedExpenseVersion,frame:source.frame,plan:envelope.planDigest,roles:candidate.roles,
       rates:candidate.savingsRates,selectedCategoryDigest:recognitionDigest([g.eligible.id,g.protected.id]),partition:evidence,
       contributor:p.contributorDigest,transactions:p.transactionsDigest,files:p.statementFilesDigest});
     budget.tick();
     const value=project({evidence,receiptDigest},partition);
     budget.tick();return live()?value:null;
    }));
    budget.tick();return live()?result:null;
   }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof HttpError&&[401,403,404,409].includes(error.status))return null;throw error;}
  };
  return Object.freeze({metrics:observed.metrics,
   verifyPartition:()=>finish(({evidence,receiptDigest})=>freezeRecognitionValue({version:draftProtectedExpenseVersion,
    status:'partition_confirmed_calculation_held' as const,blockers,evidence,receiptDigest})),
   async verifyHypotheticalComposition(destination:unknown,activeSource:RecognitionExtractionSource,activeContext:Context){
    if(destination!==draftOwnedExpenseSavingsTarget||activeSource!==source||activeContext!==context)return null;
    return finish(({evidence,receiptDigest},partition)=>{
     // This role is issued only here, by the current exact D35 C09 receipt in
     // the guarded transaction. It cannot be constructed from a string,
     // result.display, current bank balance, or a previous/copyable proof.
     const operand=Object.freeze({format:draftOwnedExpenseSavingsTarget,partition,receiptDigest});
     const result=calculateDraftOwnedExpenseAlternatives(operand.partition,candidate.savingsRates,budget);
     if(!result)return null;
     return freezeRecognitionValue({version:draftOwnedExpenseSavingsCompositionVersion,status:'prototype_calculated_not_published' as const,
      destination:operand.format,period:evidence.period,sourceReceiptDigest:operand.receiptDigest,
      compositionDigest:recognitionDigest({version:draftOwnedExpenseSavingsCompositionVersion,source:operand.receiptDigest,
       destination:operand.format,frame:source.frame,rates:candidate.savingsRates,result}),result});
    });
   },
  });
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof HttpError&&[401,403,404,409].includes(error.status))return null;throw error;}
}
