import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isRecognitionCheckpoint,isRecognitionOwnedChoiceVersion,pgRevision,recognitionCheckpointVersion,
 applicationOperationListProfile,recognitionDepositCapitalizationChoice,recognitionLedgerOutputChoice,recognitionCoordinatedLedgerChoice,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import type {Expected,RecognitionCheckpoint,RecognitionOwnedChoiceVersion} from './analyzer-recognition-read-contract.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';
import {readRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionSlotLayout} from './analyzer-recognition-slots.ts';
import {coordinatedLedgerChoiceQuestionVersion,coordinatedLedgerChoiceResolutionVersion,coordinatedLedgerChoiceQuestionNotice,
 coordinatedPublicDefinitionPin,readCoordinatedPublicDefinition,type CoordinatedLedgerChoiceDraft} from './analyzer-recognition-coordinated-ledger-choice-record.ts';
import type {RecognitionLedgerWindows} from './analyzer-recognition-ledger-window.ts';

export type OwnedChoiceLedgerSelector=Readonly<{metric:'income'|'expenses';period:Readonly<{start:string;end:string}>}>;
type DepositDraft=Readonly<{version:typeof recognitionDepositCapitalizationChoice;frame:RecognitionSourceFrame;
 claimsDigest:string;descriptorDigest:string;affirmedAt:Readonly<{start:number;end:number}>;parameters:JsonObject}>;
type LedgerDraft=Readonly<{version:typeof recognitionLedgerOutputChoice;frame:RecognitionSourceFrame;
 claimsDigest:string;selector:OwnedChoiceLedgerSelector;accountsDigest:string}>;
export type OwnedChoiceDraft=DepositDraft|LedgerDraft|CoordinatedLedgerChoiceDraft;
export const ownedLedgerStandaloneVersion='cashneuro-recognition-owned-ledger-list/1' as const;
export const ownedChoiceQuestionReceiptVersion='cashneuro-recognition-owned-choice-question/1' as const;
export const ownedChoiceResolutionReceiptVersion='cashneuro-recognition-owned-choice-resolution/1' as const;
export const ownedChoiceMerchantResolutionReceiptVersion='cashneuro-recognition-owned-choice-merchant-resolution/1' as const;
const MICRO_TTL=900_000_000n;
export type OwnedChoiceQuestion=Readonly<{version:typeof ownedChoiceQuestionReceiptVersion|typeof coordinatedLedgerChoiceQuestionVersion;draft:OwnedChoiceDraft;
 issuedAtUs:string;expiresAtUs:string}>;
export type OwnedChoiceResolution=Readonly<{version:typeof ownedChoiceResolutionReceiptVersion|typeof ownedChoiceMerchantResolutionReceiptVersion|typeof coordinatedLedgerChoiceResolutionVersion;choiceVersion:RecognitionOwnedChoiceVersion;
 frame:RecognitionSourceFrame;parent:RecognitionCheckpoint;targetDigest:string;selection:'monthly'|'total'|'rows'|'merchant_groups';resolvedAtUs:string}>;
export type OwnedLedgerStandalone=Readonly<{version:typeof ownedLedgerStandaloneVersion;draft:LedgerDraft}>;
export type OwnedChoiceRecord=OwnedChoiceQuestion|OwnedChoiceResolution|OwnedLedgerStandalone;
export type RecognitionOwnedChoiceParent=Readonly<{question:OwnedChoiceQuestion;draft:OwnedChoiceDraft;digest:string;
 text:string;basis:JsonObject;checkpoint:RecognitionCheckpoint}>;
type OwnedChoiceOpen=Readonly<{kind:'open';source:RecognitionExtractionSource;draft:OwnedChoiceDraft;version:RecognitionOwnedChoiceVersion}>;
export type RecognitionCompletedDepositChoice=Readonly<{kind:'complete';source:RecognitionExtractionSource;
 version:typeof recognitionDepositCapitalizationChoice;selection:'monthly';parent:RecognitionOwnedChoiceParent;parameters:JsonObject}>;
export type RecognitionCompletedLedgerOutputChoice=Readonly<{kind:'complete';source:RecognitionExtractionSource;
 version:typeof recognitionLedgerOutputChoice|typeof recognitionCoordinatedLedgerChoice;selection:'total'|'rows'|'merchant_groups';parent:RecognitionOwnedChoiceParent;selector:OwnedChoiceLedgerSelector}>;
export type RecognitionStandaloneLedgerRows=Readonly<{kind:'standalone_ledger_rows';version:typeof recognitionLedgerOutputChoice;
 source:RecognitionExtractionSource;draft:LedgerDraft;selector:OwnedChoiceLedgerSelector;selection:'rows'}>;
export type RecognitionOwnedChoiceGrant=OwnedChoiceOpen|RecognitionCompletedDepositChoice|RecognitionCompletedLedgerOutputChoice|RecognitionStandaloneLedgerRows;
const issued=new WeakMap<object,{original?:RecognitionExtractionSource}>();
const openedDrafts=new WeakMap<OwnedChoiceDraft,{source:RecognitionExtractionSource;standalone:boolean}>();
const sealDraft=(draft:OwnedChoiceDraft,source:RecognitionExtractionSource,standalone=false)=>{
 const result=freezeRecognitionValue(draft);openedDrafts.set(result,{source,standalone});return result;
};
const fields=(v:unknown,keys:readonly string[]):v is JsonObject=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&
 Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&d.enumerable&&Object.hasOwn(d,'value');});
const hex=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(x);
const us=(x:unknown):x is string=>typeof x==='string'&&/^[1-9][0-9]{14,18}$(?![\s\S])/u.test(x);
const day=(x:unknown):x is string=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$(?![\s\S])/u.test(x);
const known=['deposit.principal','deposit.annualRate','deposit.months'];
const cap=()=>recognitionNativeCalculator('deposit')!;
export const ownedChoiceMarked=(e:Expected)=>Object.hasOwn(e,'applicationOperationList')||Object.hasOwn(e,'ownedChoiceVersion')||Object.hasOwn(e,'ownedChoiceTargetDigest')||Object.hasOwn(e,'ownedChoiceStandalone')||Object.hasOwn(e,'ownedChoiceMerchantGroups');
export const ownedChoicePin=(e:Expected)=>{
 const pin={version:recognitionCheckpointVersion,head:e.checkpointHead,mac:e.checkpointMac};
 return isRecognitionCheckpoint(pin)?pin:null;
};
const expectedKeys=['checkpointMac','checkpointHead','recognitionScopeVersion','erasureRevision',
 'globalRevision','dataRevision','accessRevision','timezone','ownedChoiceVersion','ownedChoiceTargetDigest','ownedChoiceStandalone','ownedChoiceMerchantGroups','applicationOperationList'];
/** This stamp narrows authority; it cannot grant an archive or a real application binding. */
export const isApplicationOperationListExpected=(e:Expected)=>e.applicationOperationList===applicationOperationListProfile&&
 e.ownedChoiceVersion===recognitionLedgerOutputChoice&&e.ownedChoiceStandalone===true&&e.checkpointHead===null&&e.checkpointMac===null&&
 !Object.hasOwn(e,'ownedChoiceTargetDigest')&&!Object.hasOwn(e,'ownedChoiceMerchantGroups');
export const validOwnedChoiceExpected=(e:Expected)=>isRecognitionOwnedChoiceVersion(e.ownedChoiceVersion)&&e.recognitionScopeVersion===1&&
 pgRevision(e.erasureRevision)&&(!Object.hasOwn(e,'applicationOperationList')||isApplicationOperationListExpected(e))&&Reflect.ownKeys(e).every(k=>typeof k==='string'&&expectedKeys.includes(k))&&
 (!Object.hasOwn(e,'ownedChoiceStandalone')||e.ownedChoiceStandalone===true&&e.ownedChoiceVersion===recognitionLedgerOutputChoice&&
   !Object.hasOwn(e,'ownedChoiceTargetDigest'))&&
 (!Object.hasOwn(e,'ownedChoiceMerchantGroups')||e.ownedChoiceMerchantGroups===true&&
  e.ownedChoiceVersion===recognitionLedgerOutputChoice&&!Object.hasOwn(e,'ownedChoiceStandalone')&&
  Object.hasOwn(e,'ownedChoiceTargetDigest'))&&
 (Object.hasOwn(e,'ownedChoiceTargetDigest')?hex(e.ownedChoiceTargetDigest)&&!!ownedChoicePin(e):e.checkpointHead===null&&e.checkpointMac===null);
export const ownedChoiceLive=(question:OwnedChoiceQuestion,clock:unknown)=>us(clock)&&BigInt(clock)>=BigInt(question.issuedAtUs)&&
 BigInt(clock)<BigInt(question.expiresAtUs);
export async function ownedChoiceClockUs(db:PoolClient):Promise<string>{
 const row=(await db.query<{us:string}>('SELECT ((extract(epoch FROM clock_timestamp()) * 1000000)::bigint)::text AS us')).rows[0];
 if(!us(row?.us))throw new TypeError('RECOGNITION_OWNED_CHOICE_CLOCK');
 return row.us;
}
export function ownedChoiceQuestion(draft:OwnedChoiceDraft,issuedAtUs:string):OwnedChoiceQuestion{
 if(!us(issuedAtUs))throw new TypeError('RECOGNITION_OWNED_CHOICE_CLOCK');
 const version=draft.version===recognitionCoordinatedLedgerChoice?coordinatedLedgerChoiceQuestionVersion:ownedChoiceQuestionReceiptVersion;
 return freezeRecognitionValue({version,draft,issuedAtUs,
  expiresAtUs:String(BigInt(issuedAtUs)+MICRO_TTL)});
}
export const isOwnedChoiceQuestion=(record:OwnedChoiceRecord):record is OwnedChoiceQuestion=>
 record.version===ownedChoiceQuestionReceiptVersion||record.version===coordinatedLedgerChoiceQuestionVersion;
export const ownedChoiceResolutionVersionFor=(version:RecognitionOwnedChoiceVersion,merchant=false)=>
 version===recognitionCoordinatedLedgerChoice?coordinatedLedgerChoiceResolutionVersion:
 merchant?ownedChoiceMerchantResolutionReceiptVersion:ownedChoiceResolutionReceiptVersion;
const stable=(basis:JsonObject)=>{
 const {checkpointMac,checkpointHead,asOf,ownedChoiceTargetDigest,ownedChoiceMerchantGroups,...fields}=basis;
 return fields;
};
export function sameOwnedChoiceBasis(oldBasis:JsonObject,newBasis:JsonObject,version:RecognitionOwnedChoiceVersion){
 return oldBasis.checkpointHead===null&&oldBasis.checkpointMac===null&&newBasis.ownedChoiceVersion===version&&
  same(stable(oldBasis),stable(newBasis))&&typeof oldBasis.asOf==='string'&&typeof newBasis.asOf==='string'&&oldBasis.asOf<=newBasis.asOf;
}
const isBasis=(source:RecognitionExtractionSource,basis:JsonObject)=>isIssuedRecognitionExtractionSource(source)&&
 source.frame.basisDigest===recognitionDigest(basis)&&basis.certificate===recognitionDigest(null)&&basis.globalScope==='unfiltered'&&
 recognitionHasUnfilteredLedgerScope(basis)&&basis.registryHash===recognitionWire.registryHash&&basis.registryVersion===recognitionWire.registry.version;
export const isIssuedRecognitionOwnedChoice=(grant:RecognitionOwnedChoiceGrant)=>{
 const owned=issued.get(grant);
 return !!owned&&isIssuedRecognitionExtractionSource(grant.source)&&
  (grant.kind!=='complete'||!!owned.original&&isIssuedRecognitionExtractionSource(owned.original));
};
export function potentialOwnedChoice(text:string):RecognitionOwnedChoiceVersion|undefined{
 if(text.length>2000)return;
 const deposit=/(?:вклад|депозит)/iu.test(text)&&/капитализац/iu.test(text);
 const ledger=/(?:расход|доход)/iu.test(text);
 return deposit===ledger?undefined:deposit?recognitionDepositCapitalizationChoice:recognitionLedgerOutputChoice;
}
const selectorShape=(o:unknown):o is OwnedChoiceLedgerSelector=>{
 if(!fields(o,['metric','period'])||(o.metric!=='income'&&o.metric!=='expenses')||!fields(o.period,['start','end'])||
   !day(o.period.start)||!day(o.period.end)||o.period.start>=o.period.end)return false;
 const a=Date.parse(o.period.start),b=Date.parse(o.period.end),n=b-a;
 return Number.isFinite(n)&&n>0&&n<=366*86400000&&new Date(a).toISOString().slice(0,10)===o.period.start&&new Date(b).toISOString().slice(0,10)===o.period.end;
};
const depositDescriptor=()=>{
 const role=recognitionSlotLayout(cap().input).find(k=>k.key==='deposit.capitalization');
 const descriptor=role?.members[0]?.schema;
 return role?.required&&role.members.length===1&&!role.indexed&&descriptor?.type==='boolean'&&descriptor.role==='deposit.capitalization'?
  recognitionDigest(descriptor):null;
};
// This denies the first publication too; a correct replay decoder cannot
// undo a disclosure that has already occurred in an initial response.
export function allowedOwnedOperationListAnswer(answer:Answer,grant:RecognitionOwnedChoiceGrant|undefined){
 return !Object.hasOwn(answer,'operationList')||!!grant&&isIssuedRecognitionOwnedChoice(grant)&&
  (grant.version===recognitionLedgerOutputChoice||grant.version===recognitionCoordinatedLedgerChoice)&&grant.kind!=='open'&&grant.selection==='rows';
}
function exactDraft(d:unknown,frame:RecognitionSourceFrame,length:number,budget:RecognitionWorkBudget):d is OwnedChoiceDraft{
 if(!d||typeof d!=='object')return false;
 const x=d as OwnedChoiceDraft;
 if(!same(x.frame,frame)||!hex(x.claimsDigest))return false;
 if(x.version===recognitionLedgerOutputChoice)return fields(x,['version','frame','claimsDigest','selector','accountsDigest'])&&
   selectorShape(x.selector)&&hex(x.accountsDigest);
 if(x.version===recognitionCoordinatedLedgerChoice)return fields(x,['version','frame','claimsDigest','partitionDigest','selector','accountsDigest','alternatives','publicDefinition'])&&
   selectorShape(x.selector)&&hex(x.accountsDigest)&&hex(x.partitionDigest)&&same(x.alternatives,['total','rows'])&&
   !!readCoordinatedPublicDefinition(x.publicDefinition);
 if(x.version!==recognitionDepositCapitalizationChoice||!fields(x,['version','frame','claimsDigest','descriptorDigest','affirmedAt','parameters'])||
  !fields(x.affirmedAt,['start','end'])||!Number.isSafeInteger(x.affirmedAt.start)||!Number.isSafeInteger(x.affirmedAt.end)||
  x.affirmedAt.start<0||x.affirmedAt.start>=x.affirmedAt.end||x.affirmedAt.end>length||
  !hex(x.descriptorDigest)||x.descriptorDigest!==depositDescriptor()||!x.parameters||
  !fields(x.parameters,Object.hasOwn(x.parameters,'deposit.monthlyAddition')?[...known,'deposit.monthlyAddition']:known))return false;
 try{return !!readRecognitionStandaloneCalculatorInput(cap().key,cap().variant,{...x.parameters,'deposit.capitalization':true},budget);}
 catch(error){if(error instanceof TypeError||error instanceof RecognitionWorkLimit)return false;throw error;}
}
export async function buildOwnedChoiceDraft(db:PoolClient,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Promise<OwnedChoiceDraft|null>{
 if(!isBasis(source,basis)||basis.checkpointHead!==null||basis.checkpointMac!==null||Object.hasOwn(basis,'ownedChoiceTargetDigest')||
  Object.hasOwn(basis,'ownedChoiceStandalone')&&(basis.ownedChoiceStandalone!==true||basis.ownedChoiceVersion!==recognitionLedgerOutputChoice))return null;
 if(basis.ownedChoiceVersion===recognitionDepositCapitalizationChoice){
  const calc=await import('./analyzer-recognition-calculator-binding.ts');
  const bound=calc.bindRecognitionCalculatorOrClarification(source,basis,budget,true);
  if(bound.status!=='deposit_frequency_guide')return null;
  const proof=calc.recognitionDepositFrequencyGuideProof(bound.guide,source);
  if(!proof)return null;
  const draft={version:recognitionDepositCapitalizationChoice,frame:source.frame,affirmedAt:bound.guide.frequencyMissingAt,...proof};
  return exactDraft(draft,source.frame,source.evidence.text.length,budget)?sealDraft(draft,source):null;
 }
 if(basis.ownedChoiceVersion===recognitionCoordinatedLedgerChoice){
  if(typeof basis.ownerId!=='string')return null;
  const {bindRecognitionCoordinatedLedgerOutputWithDefinition,readRecognitionCoordinatedLedgerOutputChoiceDraft}=
    await import('./analyzer-recognition-scoped-public-concept.ts');
  const proven=bindRecognitionCoordinatedLedgerOutputWithDefinition(source,basis,budget);
  if(!proven||!readRecognitionCoordinatedLedgerOutputChoiceDraft(proven,source,basis))return null;
  const publicDefinition=coordinatedPublicDefinitionPin(proven.definition.concept,proven.definition.definition,proven.publicSourceDigest);
  if(!publicDefinition)return null;
  const {recognitionProtectedLedgerDatabaseCurrent}=await import('./analyzer-recognition-protected-ledger-view.ts');
  if(!await recognitionProtectedLedgerDatabaseCurrent(db,basis.ownerId))return null;
  const {recognitionLedgerOutputChoiceAccountsDigest}=await import('./analyzer-recognition-ledger-operation-list.ts');
  const accountsDigest=await recognitionLedgerOutputChoiceAccountsDigest(db,basis.ownerId,basis);
  if(!accountsDigest)return null;
  const draft:CoordinatedLedgerChoiceDraft={version:recognitionCoordinatedLedgerChoice,frame:source.frame,selector:proven.selector,
   claimsDigest:proven.claimsDigest,partitionDigest:proven.partitionDigest,alternatives:proven.alternatives,publicDefinition,accountsDigest};
  return exactDraft(draft,source.frame,source.evidence.text.length,budget)?sealDraft(draft,source):null;
 }
 if(basis.ownedChoiceVersion===recognitionLedgerOutputChoice){
  const m=await import('./analyzer-recognition-ledger-output-choice-c06.ts');
  const standalone=basis.ownedChoiceStandalone===true;
  const proof=standalone?m.bindRecognitionExplicitOperationList(source,basis,budget):m.bindRecognitionLedgerOutputChoiceOpening(source,basis,budget);
  if(!proof||typeof basis.ownerId!=='string')return null;
  const accounts=await import('./analyzer-recognition-ledger-operation-list.ts');
  const accountsDigest=await accounts.recognitionLedgerOutputChoiceAccountsDigest(db,basis.ownerId,basis);
  const draft={version:recognitionLedgerOutputChoice,frame:source.frame,selector:proof.selector,claimsDigest:proof.claimsDigest,accountsDigest};
  return exactDraft(draft,source.frame,source.evidence.text.length,budget)?sealDraft(draft,source,standalone):null;
 }
 return null;
}
export const issueOwnedChoiceOpening=(source:RecognitionExtractionSource,draft:OwnedChoiceDraft):OwnedChoiceOpen=>{
 const stamp=openedDrafts.get(draft);
 if(stamp?.source!==source||stamp.standalone||!isIssuedRecognitionExtractionSource(source))throw new TypeError('RECOGNITION_OWNED_CHOICE_SOURCE');
 const open=Object.freeze({kind:'open' as const,version:draft.version,source,draft});
 issued.set(open,{});return open;
};
export function issueOwnedLedgerStandalone(source:RecognitionExtractionSource,draft:OwnedChoiceDraft):RecognitionStandaloneLedgerRows{
 const stamp=openedDrafts.get(draft);
 if(stamp?.source!==source||!stamp.standalone||!isIssuedRecognitionExtractionSource(source)||draft.version!==recognitionLedgerOutputChoice)
  throw new TypeError('RECOGNITION_OWNED_CHOICE_SOURCE');
 const grant=Object.freeze({kind:'standalone_ledger_rows' as const,version:draft.version,draft,source,selector:draft.selector,selection:'rows' as const});
 issued.set(grant,{});return grant;
}
function monthlyReply(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {text,lexical,numbers,wordNumbers,syntax,incomplete}=source.evidence;
 if(text.length>128||numbers.length||wordNumbers.length||syntax.length||incomplete.length||/[\p{Cf}\p{Cs}\r\n]/u.test(text))return false;
 try{budget.tick(text.length+lexical.length);}catch(error){if(error instanceof RecognitionWorkLimit)return false;throw error;}
 if(lexical.some(x=>x.quoted||x.kind==='entity'))return false;
 const body=text.replace(/[ \t\u00a0\u202f]+/gu,' ').trim().toLocaleLowerCase('ru').replace(/\.$/u,'');
 return /^(?:ежемесячно|раз в месяц|каждый месяц|с ежемесячной капитализацией|проценты капитализируются (?:ежемесячно|каждый месяц)|капитализация: (?:ежемесячно|ежемесячная|раз в месяц|каждый месяц))$(?![\s\S])/u.test(body);
}
export async function issueOwnedChoiceReply(db:PoolClient,source:RecognitionExtractionSource,basis:JsonObject,parent:RecognitionOwnedChoiceParent,
 original:RecognitionExtractionSource,budget:RecognitionWorkBudget):Promise<RecognitionOwnedChoiceGrant|null>{
 if(!isBasis(source,basis)||source.frame.requestId===original.frame.requestId||!sameOwnedChoiceBasis(parent.basis,basis,parent.draft.version)||
  parent.digest!==basis.ownedChoiceTargetDigest||parent.checkpoint.head!==basis.checkpointHead||parent.checkpoint.mac!==basis.checkpointMac||
  !same(original.frame,parent.draft.frame))return null;
 const originalDraft=await buildOwnedChoiceDraft(db,original,parent.basis,budget);
 if(!same(originalDraft,parent.draft)||basis.ownedChoiceMerchantGroups!==undefined&&
    (basis.ownedChoiceMerchantGroups!==true||parent.draft.version!==recognitionLedgerOutputChoice))return null;
 let result:RecognitionOwnedChoiceGrant;
 if(parent.draft.version===recognitionDepositCapitalizationChoice){
  if(!monthlyReply(source,budget))return null;
  result=Object.freeze({kind:'complete',version:recognitionDepositCapitalizationChoice,source,parent,selection:'monthly',
   parameters:freezeRecognitionValue({...parent.draft.parameters,'deposit.capitalization':true})});
 }else{
  const {classifyRecognitionLedgerOutputChoiceReply}=await import('./analyzer-recognition-ledger-output-choice-c06.ts');
  const selection=classifyRecognitionLedgerOutputChoiceReply(source,basis,budget);
  if(!selection||parent.draft.version===recognitionCoordinatedLedgerChoice&&selection==='merchant_groups')return null;
  result=Object.freeze({kind:'complete',version:parent.draft.version,source,parent,selection,selector:parent.draft.selector});
 }
 issued.set(result,{original});return result;
}
const ownedLedgerQuestionText='Нужна общая сумма или список операций? Ответьте «сумму» или «список операций».';
export function ownedChoiceQuestionAnswer(draft:OwnedChoiceDraft):Answer|null{
 if(draft.version===recognitionCoordinatedLedgerChoice){
  const definition=readCoordinatedPublicDefinition(draft.publicDefinition);
  return definition?{registryVersion,mode:'clarification',notice:{kind:'clarification',code:coordinatedLedgerChoiceQuestionNotice},
   text:definition+'\n\n'+ownedLedgerQuestionText}:null;
 }
 return draft.version===recognitionDepositCapitalizationChoice?
  {registryVersion,mode:'clarification',notice:{kind:'clarification',code:'ANALYZER_DEPOSIT_CAPITALIZATION_FREQUENCY_REQUIRED'},
   text:'Как часто капитализируются проценты? Если каждый месяц, ответьте «ежемесячно». Для других условий повторите полный запрос.'}:
  {registryVersion,mode:'clarification',notice:{kind:'clarification',code:'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED'},text:ownedLedgerQuestionText};
}
export const ownedChoiceOpeningMatches=(staged:NextRecognitionStaged,answer:Answer,draft:OwnedChoiceDraft)=>
 staged.planDigest===null&&staged.execution===null&&same(staged.outcomes,[{id:'request',status:'clarify',nodes:[]}])&&same(answer,ownedChoiceQuestionAnswer(draft));
export function readOwnedChoiceRecord(value:unknown,expected:Expected,frame:RecognitionSourceFrame,length:number,budget:RecognitionWorkBudget):OwnedChoiceRecord|null{
 if(!validOwnedChoiceExpected(expected))return null;
 if(expected.ownedChoiceStandalone){
  if(!fields(value,['version','draft'])||value.version!==ownedLedgerStandaloneVersion||
   !exactDraft(value.draft,frame,length,budget)||value.draft.version!==recognitionLedgerOutputChoice)return null;
  return value as unknown as OwnedLedgerStandalone;
 }
 if(!expected.ownedChoiceTargetDigest){
  const version=expected.ownedChoiceVersion===recognitionCoordinatedLedgerChoice?coordinatedLedgerChoiceQuestionVersion:ownedChoiceQuestionReceiptVersion;
  if(!fields(value,['version','draft','issuedAtUs','expiresAtUs'])||value.version!==version||
   !us(value.issuedAtUs)||!us(value.expiresAtUs)||BigInt(value.expiresAtUs)!==BigInt(value.issuedAtUs)+MICRO_TTL||
   !exactDraft(value.draft,frame,length,budget)||value.draft.version!==expected.ownedChoiceVersion)return null;
  return value as unknown as OwnedChoiceQuestion;
 }
 if(!fields(value,['version','choiceVersion','frame','parent','targetDigest','selection','resolvedAtUs'])||
   value.version!==ownedChoiceResolutionVersionFor(expected.ownedChoiceVersion!,expected.ownedChoiceMerchantGroups===true)||
   value.choiceVersion!==expected.ownedChoiceVersion||!same(value.frame,frame)||!same(value.parent,ownedChoicePin(expected))||
   value.targetDigest!==expected.ownedChoiceTargetDigest||!us(value.resolvedAtUs)||
   (value.choiceVersion===recognitionDepositCapitalizationChoice?value.selection!=='monthly':expected.ownedChoiceMerchantGroups===true?
    value.selection!=='merchant_groups':value.selection!=='total'&&value.selection!=='rows'))return null;
 return value as unknown as OwnedChoiceResolution;
}

export type OwnedChoiceExecutionProof=Readonly<{transactions:readonly string[];statementFiles:readonly string[];windows?:RecognitionLedgerWindows}>;
export async function ownedChoiceCompletionMatches(grant:RecognitionOwnedChoiceGrant,staged:NextRecognitionStaged,answer:Answer,
 basis:JsonObject,proof:OwnedChoiceExecutionProof,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionOwnedChoice(grant)||grant.kind==='open'||grant.source.frame.basisDigest!==recognitionDigest(basis))return false;
 if(grant.version===recognitionLedgerOutputChoice||grant.version===recognitionCoordinatedLedgerChoice){
  const m=await import('./analyzer-recognition-ledger-operation-list.ts');
  const draft=grant.kind==='standalone_ledger_rows'?grant.draft:grant.parent.draft;
  if(draft.version!==grant.version)return false;
  if(grant.version===recognitionCoordinatedLedgerChoice&&(grant.selection==='merchant_groups'||staged.execution?.status!=='ok'||
     staged.execution.outputs[0]?.outputs[0]?.fact.quality!=='exact'||proof.windows?.length!==1))return false;
  return m.verifyRecognitionLedgerOutputChoicePublication(staged,answer,basis,grant.selector,grant.selection,proof,draft.accountsDigest);
 }
 if(!('parameters' in grant)||proof.transactions.length||proof.statementFiles.length||proof.windows||!fields(answer,['registryVersion','mode','text','calculation']))return false;
 const {exactRecognitionDeposit}=await import('./analyzer-recognition-deposit-edit.ts');
 const checked=exactRecognitionDeposit(staged,answer,grant.source.frame.basisDigest,true,budget);
 return !!checked&&same(checked.parameters,grant.parameters);
}
