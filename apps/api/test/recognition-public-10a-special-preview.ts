/** Public-only inventory for the isolated legacy proposal/revision corpus.
 * Admission is by actual registered source proof + seed profile/sequence,
 * not by a list of example phrases. No fixture or oracle is rewritten. */
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {explicitRecognitionCatalogueChange,cataloguePreviewVersion,recognitionStandaloneCatalogueCandidate} from '../src/analyzer-recognition-proposal-catalog.ts';
import {explicitRecognitionFixedProposal,selectedProposalRelation} from '../src/analyzer-recognition-selected-proposal.ts';
import {explicitRecognitionSelectionAssignment} from '../src/analyzer-recognition-proposal-operand.ts';
import {recognitionStructuredCataloguePreview,recognitionFixedProposalPreview,recognitionProposalDraftOutput,recognitionRelationProposalPreview} from '../src/analyzer-recognition-read-contract.ts';
import {loadPinnedPublic10ARegression} from './recognition-public-10a-selection.ts';
export type PublicSpecialTurn=ReturnType<typeof loadPinnedPublic10ARegression>[number];
export const publicNativePreviewBatchSize=12; // 4 native preview requests + task/chat each; real per-IP limits remain.
export const entitySeedProfile='standard-ledger-isolated-entity-proposals';
const owner=(text:string)=>{
 const standalone=recognitionStandaloneCatalogueCandidate(text);if(standalone)return {kind:standalone.kind==='category_parent_role'?'create_category':standalone.kind,profile:recognitionStructuredCataloguePreview,selection:false,standalone:true,parentRoleRequired:standalone.kind==='category_parent_role'};
 const c=explicitRecognitionCatalogueChange(text);if(c)return {kind:c.kind,profile:cataloguePreviewVersion(c),selection:false,standalone:false,parentRoleRequired:false};
 const f=explicitRecognitionFixedProposal(text);if(f)return {kind:f.kind,profile:selectedProposalRelation(f)?recognitionRelationProposalPreview:recognitionFixedProposalPreview,selection:true,standalone:false,parentRoleRequired:false};
 const a=explicitRecognitionSelectionAssignment(text);return a?{kind:a.kind,profile:recognitionProposalDraftOutput,selection:true,standalone:false,parentRoleRequired:false}:null;
};
export function summarizePublicSpecialPreviewTurn(row:PublicSpecialTurn){
 if(row.fixture.corpus!=='public_dev'||!['isolated_proposal','isolated_revision'].includes(row.fixture.execution??'')||row.expected!==row.scenario.turns[row.turn-1])throw Error('PUBLIC_SPECIAL_10A_PUBLIC_ONLY');
 const t=row.expected,proof=owner(t.text);
 const protectedOracle=t.proposalOracle!==undefined;
 const ownerNeedsParent=proof!==null&&!proof.standalone; // Old bounded draft profiles still preserve a signed list head.
 // The isolated entity fixture consists of direct catalogue commands. Its
 // original common seed is reusable without injecting a hidden preceding
 // turn or signing an unattested statement window.
 const canObserve=row.fixture.execution==='isolated_proposal'&&row.fixture.dataSet==='standard_ledger'&&
  row.fixture.id===entitySeedProfile&&row.scenario.turns.length===1&&row.turn===1&&
  t.route==='server'&&!t.revisionMutation&&!t.revisionQuery&&!t.transportFault&&!t.replayFault&&proof!==null&&!proof.selection;
 const holds=[
  ...(protectedOracle?['ORIGINAL_STRUCTURED_PROPOSAL_ORACLE_REQUIRED']:[]),
  ...(row.fixture.execution==='isolated_revision'?['ORIGINAL_REVISION_MUTATION_REQUIRED']:[]),
  ...(!proof?['NO_PROVED_PREVIEW_SOURCE']:[]),
  ...(proof?.parentRoleRequired?['CURRENT_EXACT_CATALOGUE_PARENT_ROLE_REQUIRED']:[]),
  ...(proof&&proof.selection?['ORIGINAL_SELECTION_MUST_BE_AUTHENTICATED']:[]),
  ...(row.fixture.id!==entitySeedProfile?['SPECIAL_SEED_PROFILE_NOT_REGISTERED']:[]),
  ...(row.scenario.turns.length!==1?['ORIGINAL_SEQUENCE_DRIVER_NOT_REGISTERED']:[]),
  ...(t.route!=='server'?['LOCAL_ROUTE_NOT_DECLARED']:[]),
  ...(ownerNeedsParent&&row.turn===1?['ORIGINAL_FRESH_CHAT_HAS_NO_SIGNED_PARENT']:[]),
  ...(proof?.standalone?['STRUCTURED_STOCK_PREVIEW_VERIFICATION_REQUIRED']:[]),
 ];
 return {caseId:row.caseId,turn:row.turn,fixtureSha256:row.fixture.sha256,execution:row.fixture.execution!,sourceDigest:recognitionDigest(t.text),
  oracleDigest:recognitionDigest(t),expectedStatus:t.status,expectedRoute:t.route,oldChecks:t.checks.length,
  originalProposalOracle:protectedOracle,proof,admission:canObserve?'SUBMIT_ORIGINAL_FRESH_CHAT_DIAGNOSTIC' as const:'NOT_RUN' as const,
  blockers:holds,originalAssertionsCredited:0 as const,caseGrade:'NOT_RUN' as const};
}
export function publicSpecialPreviewInventory(root:string){
 const rows=loadPinnedPublic10ARegression(root);
 if(rows.some(r=>r.fixture.corpus!=='public_dev'))throw Error('PUBLIC_SPECIAL_10A_PUBLIC_ONLY');
 const selected=rows.filter(r=>r.fixture.execution==='isolated_proposal'||r.fixture.execution==='isolated_revision');
 const turns=selected.map(summarizePublicSpecialPreviewTurn),caseIds=(x:typeof turns)=>new Set(x.map(t=>t.caseId)).size;
 const proposals=turns.filter(r=>r.execution==='isolated_proposal'),revisions=turns.filter(r=>r.execution==='isolated_revision');
 if(caseIds(proposals)!==368||proposals.length!==528||caseIds(revisions)!==18||revisions.length!==38)throw Error('PUBLIC_SPECIAL_10A_DENOMINATOR_CHANGED');
 const admitted=turns.filter(t=>t.admission==='SUBMIT_ORIGINAL_FRESH_CHAT_DIAGNOSTIC');
 return {rows:selected,manifest:{version:'cashneuro-public-10a-special-preview-inventory/1',originalCases:caseIds(turns),originalTurns:turns.length,
  proposalCases:caseIds(proposals),proposalTurns:proposals.length,revisionCases:caseIds(revisions),revisionTurns:revisions.length,
  structuredProposalOracleTurns:turns.filter(r=>r.originalProposalOracle).length,sourceProvedTurns:turns.filter(r=>r.proof!==null&&!r.proof.parentRoleRequired).length,sourceCandidateTurns:turns.filter(r=>r.proof!==null).length,
  stockDiagnosticCases:caseIds(admitted),stockDiagnosticTurns:admitted.length,nativePreviewBatchSize:publicNativePreviewBatchSize,nativePreviewBatches:Math.ceil(admitted.length/publicNativePreviewBatchSize),originalAssertionsCredited:0,turns}};
}
export function registerPublicSpecialPreviewCases(root:string){
 const {rows,manifest}=publicSpecialPreviewInventory(root);
 const admitted=manifest.turns.filter(t=>t.admission==='SUBMIT_ORIGINAL_FRESH_CHAT_DIAGNOSTIC');
 if(admitted.length>64||new Set(admitted.map(t=>t.caseId)).size!==admitted.length)throw Error('PUBLIC_SPECIAL_10A_SCOPE_DENIED');
 return {manifest,admitted:admitted.map(a=>{
  const r=rows.find(r=>r.caseId===a.caseId&&r.turn===a.turn);
  if(!r||a.fixtureSha256!==r.fixture.sha256||a.sourceDigest!==recognitionDigest(r.expected.text)||a.oracleDigest!==recognitionDigest(r.expected))throw Error('PUBLIC_SPECIAL_10A_PIN_CHANGED');
  return {original:r,admission:a};
 })};
}
