import { isDeepStrictEqual as same } from 'node:util';
import { registryVersion } from '../../../packages/analyzer/src/registry.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { proveRecognitionLoanRateCadenceSource, proposeRecognitionLoanRateCadenceCompletion } from './analyzer-recognition-calculator-binding.ts';
import type { RecognitionCalculatorClarificationCompletion } from './analyzer-recognition-calculator-binding.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { recognitionNativeCalculator } from './analyzer-recognition-native-calculators.ts';
import type { recognitionPublicationReader } from './analyzer-recognition-publication-reader.ts';
import { isRecognitionCheckpoint, loanRateCadenceClarificationVersion, pgRevision, recognitionCheckpointVersion, recognitionHasUnfilteredLedgerScope,recognitionPercentageEditVersion,recognitionDepositCapitalizationChoice } from './analyzer-recognition-read-contract.ts';
import type { RecognitionCheckpoint } from './analyzer-recognition-read-contract.ts';
import { freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

type Prior = NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
type Obj = Record<string,unknown>;
const obj = (v:unknown):v is Obj => !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const keys = (v:unknown, names:readonly string[]) => obj(v) && Object.keys(v).length === names.length && names.every(k=>Object.hasOwn(v,k));
const one = <T>(a:readonly T[] | undefined) => Array.isArray(a) && a.length === 1 ? a[0] as T : undefined;
const stamp = (s:unknown):s is string => typeof s === 'string' && s.length === 24 &&
 Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
const scopeFields = ['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision',
 'globalRevision','globalScope','globalSnapshotDigest','timezone','certificate','anchorAt','periodStart',
 'registryVersion','registryHash','semanticHash','planHash','promptHash','policyVersion'] as const;
const fields = [...scopeFields,'checkpointHead','checkpointMac','asOf'];
const amountLiteral=(v:unknown)=>typeof v==='string' && /^(?:0|[1-9][0-9]{0,15})$(?![\s\S])/u.test(v);
const dateLiteral=(v:unknown)=>typeof v==='string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u.test(v);

// This is an interpreter, NOT a signature verifier or an authorization API. Both
// rows must come from the already authorized, workspace-locked C10 transaction:
// savedContext -> reader.readPublicationHead(db, active), and the current claim's
// own recognitionBasis(..., true). Never pass request JSON, a cached historical
// parent, or a separately looked up message. Repeat inside the final C10 fence.
export function matchesCurrentRecognitionNativeParentBasis(prior:Prior,active:RecognitionCheckpoint,b:JsonObject,verifiedCadence=false,typedPercentageParent=false,
 verifiedOwnedDepositChoice=false){
 const r=prior.recordedBasis,e=prior.expected;
 if(!isRecognitionCheckpoint(active)||!same(active,prior.checkpoint)||!keys(b,fields)||
  !keys(r,verifiedCadence?[...fields,'clarificationTargetDigest','clarificationProtocol']:typedPercentageParent?[...fields,'depositEdit']:
   verifiedOwnedDepositChoice?[...fields,'ownedChoiceVersion','ownedChoiceTargetDigest']:fields)||
  verifiedOwnedDepositChoice&&(verifiedCadence||typedPercentageParent||r.ownedChoiceVersion!==recognitionDepositCapitalizationChoice||
   e.ownedChoiceVersion!==recognitionDepositCapitalizationChoice||typeof r.ownedChoiceTargetDigest!=='string'||
   r.ownedChoiceTargetDigest!==e.ownedChoiceTargetDigest)||
  typedPercentageParent&&(verifiedCadence||r.depositEdit!==recognitionPercentageEditVersion||e.depositEdit!==recognitionPercentageEditVersion)||
  b.checkpointHead!==active.head||b.checkpointMac!==active.mac||e.recognitionScopeVersion!==1||
  (verifiedCadence?
   e.clarificationProtocol!==loanRateCadenceClarificationVersion||r.clarificationProtocol!==e.clarificationProtocol||
   typeof e.clarificationTargetDigest!=='string'||r.clarificationTargetDigest!==e.clarificationTargetDigest:
   e.clarificationTargetDigest!==undefined||e.clarificationProtocol!==undefined)||prior.hasDependencies!==false||
  prior.callState!==undefined||prior.currentLedgerWindowPolicy!==true||prior.currentPeriodComparisonPolicy!==true||
  !scopeFields.every(k=>r[k]===b[k])||r.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(r)||
  !pgRevision(r.dataRevision)||!pgRevision(r.accessRevision)||!pgRevision(r.erasureRevision)||
  r.dataRevision!==e.dataRevision||r.accessRevision!==e.accessRevision||r.erasureRevision!==e.erasureRevision||
  r.globalRevision!==e.globalRevision||r.timezone!==e.timezone||r.checkpointHead!==e.checkpointHead||r.checkpointMac!==e.checkpointMac||
  !stamp(b.asOf)||!stamp(r.asOf)||r.asOf!==prior.recordedAt||r.asOf>b.asOf||
  r.registryVersion!==recognitionWire.registry.version||r.registryHash!==recognitionWire.registryHash||
  r.semanticHash!==recognitionWire.semanticHash||r.planHash!==recognitionWire.planHash||
  r.promptHash!==recognitionWire.promptHash||r.policyVersion!==recognitionWire.bytePolicy.version)return false;
 return recognitionDigest(r)===prior.recordedBasisDigest;
}

/** A bounded display DTO only. The caller must additionally prove that the
 * signed cash calculation exactly represents these Plan inputs and that the
 * new question was admitted as an inspection. No historical text, financial
 * Ref, permission, plan reissuance, calculation, model or DB call here. */
export function currentRecognitionCashScheduleParent(prior:Prior | null,active:RecognitionCheckpoint | null,basis:JsonObject){
 if(!prior||!active||!matchesCurrentRecognitionNativeParentBasis(prior,active,basis))return null;
 const {stored}=prior, {reply,staged}=stored;
 if(!keys(stored,['reply','staged'])||!keys(staged,['planDigest','execution','outcomes'])||
  !keys(reply,['id','answer','quota','result'])||reply.id!==active.head||
  !keys(reply.answer,['registryVersion','generation','revision','computedAt','mode','text','calculation'])||
  reply.answer.registryVersion!==registryVersion||reply.answer.mode!=='deterministic'||reply.answer.generation!==basis.generation||
  reply.answer.revision!==basis.dataRevision||reply.answer.computedAt!==prior.recordedAt||typeof reply.answer.text!=='string'||
  reply.answer.text.length>100000||!reply.answer.text.trim())return null;
 const cap=recognitionNativeCalculator('cash_schedule'), n=one(one(staged.outcomes)?.nodes),branch=one(staged.outcomes);
 if(!cap?.displayOnly||!keys(branch,['id','status','nodes'])||branch?.id!=='request'||branch.status!=='semantic_ready'||
  !n||!obj(n.parameters)||!same(n,{id:'calculator',...cap.leaf,visible:true,variant:cap.variant,proof:'true',
   parameters:n.parameters,requestedOutputs:[recognitionResultKey]}))return null;
 const p=n.parameters, events=p['calendar.events'];
 if(!keys(p,['calendar.initial','calendar.asOf','calendar.through','calendar.events'])||
  !amountLiteral(p['calendar.initial'])||!dateLiteral(p['calendar.asOf'])||!dateLiteral(p['calendar.through'])||
  !Array.isArray(events)||events.length<1||events.length>64||
  !events.every(x=>obj(x)&&keys(x,['calendar.events.date','calendar.events.kind','calendar.events.amount'])&&
   dateLiteral(x['calendar.events.date'])&&amountLiteral(x['calendar.events.amount'])&&
   (x['calendar.events.kind']==='income'||x['calendar.events.kind']==='expense')))return null;
 const step={id:n.id,action:n.action,operation:cap.key,inputs:p}, output=recognitionResultKey;
 const planDigest=recognitionDigest({steps:[step],outputs:[{ref:n.id,output}]});
 const execution=staged.execution, root=one(execution?.outputs), selected=one(root?.outputs), fact=selected?.fact;
 if(staged.planDigest!==planDigest||!same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest,
  replayed:false,asOfRevision:basis.dataRevision,historical:false,understandingCalls:0})||
  !keys(execution,['status','outputs','nodeStates','metrics'])||execution?.status!=='ok'||
  !same(execution.metrics,{invocations:1,materializations:0})||!same(execution.nodeStates,[[n.id,'ok']])||
  !keys(root,['id','status','outputs'])||root?.status!=='ok'||root.id!==n.id||
  !keys(selected,['key','fact'])||selected?.key!==output||fact?.quality!=='exact'||!obj(fact.value))return null;
 const calculation=fact.value;
 if(!keys(calculation,['version','kind','input','title','metrics','rows','days','assumptions'])||
  calculation.version!=='cashneuro-scenario/1'||calculation.kind!==cap.owner||!obj(calculation.input)||
  calculation.input.kind!==cap.owner||!same(calculation,reply.answer.calculation)||
  !same(fact,{quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:calculation,
   producer:n.id,output,basisDigest:prior.recordedBasisDigest,provenance:{basisDigest:prior.recordedBasisDigest,
    planDigest,registryHash:recognitionWire.registryHash,stepId:n.id,owner:cap.owner,variant:cap.variant,
    inputDigest:recognitionDigest(step),calculatorVersion:calculation.version,sourceReceipts:[],locator:'native_result'}}))return null;
 return freezeRecognitionValue(structuredClone({parameters:p,calculation}));
}

type CadenceWitness=Readonly<{version:'current-loan-cadence/1'}>;
const issuedCadence=new WeakMap<CadenceWitness,Readonly<{
 prior:Prior;original:RecognitionExtractionSource;reply:RecognitionExtractionSource;node:RecognitionCalculatorClarificationCompletion['node'];
}>>();
/** Reprove the two scoped signed sources before allowing the C06 native
 * loan shape. Both rows MUST come from the locked authenticated reader.
 * A consumed clarification is history, not a resumable request here. */
export function proveRecognitionLoanScheduleCadenceLineage(
 prior:Prior,question:Prior,original:RecognitionExtractionSource,reply:RecognitionExtractionSource,budget:RecognitionWorkBudget,
):CadenceWitness|null{
 const b=prior.recordedBasis,e=prior.expected,q=question.recordedBasis;
 const pin=question.checkpoint,gap=one(question.stored.staged.outcomes)?.pendingClarification;
 const eqFrame=(s:RecognitionExtractionSource,p:Prior)=>isIssuedRecognitionExtractionSource(s)&&
  s.frame.requestId===p.checkpoint.head&&s.frame.sourceDigest===p.recordedSourceDigest&&s.frame.basisDigest===p.recordedBasisDigest&&
  s.evidence.text.length===p.recordedSourceLength;
 if(e.clarificationProtocol!==loanRateCadenceClarificationVersion||!gap||gap.version!==loanRateCadenceClarificationVersion||
  !isRecognitionCheckpoint(pin)||pin.head===prior.checkpoint.head||pin.head!==b.checkpointHead||pin.mac!==b.checkpointMac||
  pin.head!==e.checkpointHead||pin.mac!==e.checkpointMac||question.hasDependencies!==false||question.callState!==undefined||
  !question.currentLedgerWindowPolicy||!question.currentPeriodComparisonPolicy||question.stored.staged.planDigest!==null||
  question.stored.staged.execution!==null||!scopeFields.every(k=>q[k]===b[k])||
  !eqFrame(original,question)||!eqFrame(reply,prior))return null;
 const first=proveRecognitionLoanRateCadenceSource(original,q,budget);
 if(first.status!=='loan_rate_cadence_source_proof'||!same(first.proof,gap)||recognitionDigest(first.proof)!==e.clarificationTargetDigest)return null;
 const completed=proposeRecognitionLoanRateCadenceCompletion(first.proof,question.recordedSourceLength,q,reply,b,budget);
 if(completed.status!=='completion_proposed')return null;
 const witness:CadenceWitness=Object.freeze({version:'current-loan-cadence/1'});
 issuedCadence.set(witness,{prior,original,reply,node:completed.completion.node});
 return witness;
}

/** One authenticated, visible native loan. The caller must pass the active
 * head from the locked current conversation and the server's live basis;
 * never pass a client-selected message or a detached historical row. */
export function currentRecognitionLoanScheduleParent(prior:Prior|null,active:RecognitionCheckpoint|null,basis:JsonObject,witness?:CadenceWitness){
 const cadence=witness?issuedCadence.get(witness):undefined;
 if(!prior||!active||(witness&&(!cadence||cadence.prior!==prior||!isIssuedRecognitionExtractionSource(cadence.original)||
  !isIssuedRecognitionExtractionSource(cadence.reply)))||!matchesCurrentRecognitionNativeParentBasis(prior,active,basis,!!cadence))return null;
 const {stored}=prior,{reply,staged}=stored;
 if(!keys(stored,['reply','staged'])||!keys(staged,['planDigest','execution','outcomes'])||
  !keys(reply,['id','answer','quota','result'])||reply.id!==active.head||
  !keys(reply.answer,['registryVersion','generation','revision','computedAt','mode','text','calculation'])||
  reply.answer.registryVersion!==registryVersion||reply.answer.mode!=='deterministic'||reply.answer.generation!==basis.generation||
  reply.answer.revision!==basis.dataRevision||reply.answer.computedAt!==prior.recordedAt||
  typeof reply.answer.text!=='string'||!reply.answer.text.trim()||reply.answer.text.length>100000)return null;
 const cap=recognitionNativeCalculator('loan'),branch=one(staged.outcomes),n=one(branch?.nodes);
 if(!cap||cap.displayOnly||!keys(branch,['id','status','nodes'])||branch?.id!=='request'||branch.status!=='semantic_ready'||
  !n||!obj(n.parameters)||!same(n,{id:'calculator',...cap.leaf,visible:true,variant:cap.variant,proof:'true',
   parameters:n.parameters})||(cadence&&!same(n,cadence.node)))return null;
 const step={id:n.id,action:n.action,operation:cap.key,inputs:n.parameters},output=recognitionResultKey;
 const planDigest=recognitionDigest({steps:[step],outputs:[{ref:n.id,output}]});
 const execution=staged.execution,root=one(execution?.outputs),selected=one(root?.outputs),fact=selected?.fact;
 if(staged.planDigest!==planDigest||!same(reply.result,{version:recognitionCheckpointVersion,status:'ok',planDigest,
  replayed:false,asOfRevision:basis.dataRevision,historical:false,understandingCalls:0})||
  !keys(execution,['status','outputs','nodeStates','metrics'])||execution?.status!=='ok'||
  !same(execution.metrics,{invocations:1,materializations:0})||!same(execution.nodeStates,[[n.id,'ok']])||
  !keys(root,['id','status','outputs'])||root?.status!=='ok'||root.id!==n.id||
  !keys(selected,['key','fact'])||selected?.key!==output||fact?.quality!=='exact'||!obj(fact.value))return null;
 const calculation=fact.value;
 if(calculation.version!=='cashneuro-calculator/1'||calculation.kind!=='loan'||!same(calculation,reply.answer.calculation)||
  !same(fact,{quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:calculation,
   producer:n.id,output,basisDigest:prior.recordedBasisDigest,provenance:{basisDigest:prior.recordedBasisDigest,
    planDigest,registryHash:recognitionWire.registryHash,stepId:n.id,owner:cap.owner,variant:cap.variant,
    inputDigest:recognitionDigest(step),calculatorVersion:calculation.version,sourceReceipts:[],locator:'native_result'}}))return null;
 return {parameters:n.parameters,calculation,planDigest} as const;
}
