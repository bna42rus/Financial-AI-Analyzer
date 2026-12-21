import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import type {RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {pgRevision,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

export const recognitionDurableScopedCompoundManifestVersion='cashneuro-recognition-scoped-compound-durable-manifest/1';
export const recognitionDurableScopedCompoundAnswerVersion='cashneuro-recognition-scoped-compound-durable-answer/1';
export type RecognitionDurableScopedCompoundAnswer=Readonly<{
 version:typeof recognitionDurableScopedCompoundAnswerVersion;
 sections:readonly [
  Readonly<{kind:'certified_ledger_total';metric:'expenses'|'income';
   period:Readonly<{start:string;end:string}>;totalMinor:string;count:number}>,
  Readonly<{kind:'public_catalog_definition';concept:string;definition:string}>,
 ];
}>;
export type RecognitionDurableScopedCompoundSettlementPins=Readonly<{
 bindingVersion:string;bindingDigest:string;settlementDigest:string;requestFingerprint:string;quoteWireDigest:string;callFingerprint:string;
 bindingScopeDigest:string;acceptedSemanticDigest:string;
}>;
export type RecognitionDurableScopedCompoundManifest=Readonly<{
 version:typeof recognitionDurableScopedCompoundManifestVersion;frame:RecognitionSourceFrame;partitionDigest:string;
 outerPlanDigest:string;registryHash:string;publicationScopeDigest:string;settlement:RecognitionDurableScopedCompoundSettlementPins;
 native:Readonly<{role:'certified_ledger_total';nodeId:string;planDigest:string;receiptDigest:string;windowDigest:string;
  contributorDigest:string;transactionsDigest:string;statementFilesDigest:string}>;
 glossary:Readonly<{role:'public_catalog_definition';nodeId:string;planDigest:string;sourceDigest:string;receiptDigest:string;definitionDigest:string}>;
 canonicalAnswerDigest:string;resultDigest:string;
}>;
const record=(o:unknown,keys:readonly string[]):o is Record<string,unknown>=>!!o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&
 Reflect.ownKeys(o).length===keys.length&&keys.every(k=>{
  const d=Object.getOwnPropertyDescriptor(o,k);
  return !!d?.enumerable&&Object.hasOwn(d,'value');
 });
const digest=(o:unknown):o is string=>typeof o==='string'&&o.length===64&&/^[0-9a-f]{64}$/u.test(o);
const minor=(o:unknown):o is string=>typeof o==='string'&&/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u.test(o);
const frame=(o:unknown):o is Record<string,unknown>&RecognitionSourceFrame=>record(o,['requestId','sourceDigest','basisDigest'])&&
 typeof o.requestId==='string'&&o.requestId.length===36&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(o.requestId)&&digest(o.sourceDigest)&&digest(o.basisDigest);
const two=(o:unknown):o is [unknown,unknown]=>Array.isArray(o)&&Object.getPrototypeOf(o)===Array.prototype&&o.length===2&&
 Reflect.ownKeys(o).length===3&&['0','1'].every(k=>{
  const d=Object.getOwnPropertyDescriptor(o,k);return !!d?.enumerable&&Object.hasOwn(d,'value');
 });
const scopeKeys=['ownerId','chatId','chatEpoch','generation','timezone','accessRevision','dataRevision','erasureRevision','globalRevision',
 'globalSnapshotDigest'] as const;
export function recognitionDurableScopedCompoundScopeDigest(basis:JsonObject){
 if(basis.registryHash!==recognitionWire.registryHash||basis.registryVersion!==recognitionWire.registry.version||
    basis.checkpointHead!==null||basis.checkpointMac!==null||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
    !['ownerId','chatId','chatEpoch','generation','timezone'].every(key=>typeof basis[key]==='string'&&basis[key].length>0)||
    ![basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision))return null;
 return recognitionDigest({version:recognitionDurableScopedCompoundManifestVersion,...Object.fromEntries(scopeKeys.map(k=>[k,basis[k]!]))});
}

/** Untrusted wire/data consistency only. A matching digest does not
 * authenticate a session, provider settlement, ledger or saved result and
 * cannot reissue an execution capability. A cold C10 reader may call it
 * only in addition to authenticating its stored marker and rechecking the
 * owner, immutable joined dispatch and current statement/contributor pins. */
export function matchesRecognitionDurableScopedCompoundPresentation(manifest:unknown,answer:unknown,basis:JsonObject):boolean{
 if(!record(manifest,['version','frame','partitionDigest','outerPlanDigest','registryHash','publicationScopeDigest','settlement',
  'native','glossary','canonicalAnswerDigest','resultDigest'])||manifest.version!==recognitionDurableScopedCompoundManifestVersion||
  !frame(manifest.frame)||manifest.frame.basisDigest!==recognitionDigest(basis)||
  manifest.registryHash!==recognitionWire.registryHash||!digest(manifest.publicationScopeDigest)||
  manifest.publicationScopeDigest!==recognitionDurableScopedCompoundScopeDigest(basis)||
  ![manifest.partitionDigest,manifest.outerPlanDigest,manifest.canonicalAnswerDigest,manifest.resultDigest].every(digest))return false;
 const {settlement,native,glossary}=manifest;
 if(!record(settlement,['bindingVersion','bindingDigest','settlementDigest','requestFingerprint','quoteWireDigest','callFingerprint',
  'bindingScopeDigest','acceptedSemanticDigest'])||settlement.bindingVersion!=='cashneuro-recognition-scoped-interpretation-test/1'||
    ![settlement.bindingDigest,settlement.settlementDigest,settlement.requestFingerprint,settlement.quoteWireDigest,
      settlement.callFingerprint,settlement.acceptedSemanticDigest].every(digest)||
    settlement.bindingScopeDigest!==recognitionDigest([basis.ownerId!,basis.chatId!,basis.chatEpoch!,basis.generation!])||
    !record(native,['role','nodeId','planDigest','receiptDigest','windowDigest','contributorDigest','transactionsDigest','statementFilesDigest'])||
    native.role!=='certified_ledger_total'||native.nodeId!=='finance'||
    ![native.planDigest,native.receiptDigest,native.windowDigest,native.contributorDigest,native.transactionsDigest,native.statementFilesDigest].every(digest)||
    !record(glossary,['role','nodeId','planDigest','sourceDigest','receiptDigest','definitionDigest'])||
    glossary.role!=='public_catalog_definition'||glossary.nodeId!=='definition'||
    ![glossary.planDigest,glossary.sourceDigest,glossary.receiptDigest,glossary.definitionDigest].every(digest)||
    glossary.sourceDigest===manifest.frame.sourceDigest||native.planDigest===glossary.planDigest||
    [native.planDigest,glossary.planDigest].includes(manifest.outerPlanDigest))return false;
 if(!record(answer,['version','sections'])||answer.version!==recognitionDurableScopedCompoundAnswerVersion||!two(answer.sections))return false;
 const [total,definition]=answer.sections;
 if(!record(total,['kind','metric','period','totalMinor','count'])||total.kind!=='certified_ledger_total'||
    total.metric!=='expenses'&&total.metric!=='income'||!minor(total.totalMinor)||
    typeof total.count!=='number'||!Number.isSafeInteger(total.count)||total.count<0||
    !record(total.period,['start','end'])||typeof total.period.start!=='string'||typeof total.period.end!=='string'||
    total.period.start>=total.period.end||
    !record(definition,['kind','concept','definition'])||definition.kind!=='public_catalog_definition'||
    typeof definition.concept!=='string'||typeof definition.definition!=='string')return false;
 try{
  dateFact({precision:'day',date:total.period.start});dateFact({precision:'day',date:total.period.end});
  const registered=findFinancialGlossaryTerm(definition.concept);
  if(!registered||registered.term!==definition.concept||registered.definition!==definition.definition||
     glossary.definitionDigest!==recognitionDigest(definition.definition)||manifest.canonicalAnswerDigest!==recognitionDigest(answer))return false;
  const {resultDigest,...pinned}=manifest;return resultDigest===recognitionDigest(pinned);
 }catch{return false;}
}
