import {grade10ATerminal,grade10AExplicitPresentation} from '../apps/api/test/recognition-public-10a-terminal.ts';
import {gradePublic10aReadEffects} from '../apps/api/test/recognition-public-10a-effects.ts';
import {gradeSealedSelection} from '../apps/api/test/recognition-public-10a-contributors.ts';
import {grade10AStructures,public10aSchemaPins,public10aStructureValidators} from '../apps/api/test/recognition-public-10a-structures.ts';
/** Public stage-10A only. Join exact frozen obligations to privately captured
 * request-scoped persisted HTTP evidence. Neither executes a request nor reads
 * a closed corpus. Process output is aggregate only. */
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {isAbsolute,join,relative,sep} from 'node:path';
import {realpathSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readAcceptanceBytes} from './analyzer-acceptance-input.ts';
import {loadRecognitionRegression,recognitionLegacyAssertions} from './analyzer-recognition-regression.ts';
import {verifyIndependentObservationCapture} from './analyzer-independent-observation.mjs';
import {recognitionDigest,recognitionWire} from '../apps/api/src/analyzer-recognition-wire.ts';
import {nativeBrowserReplayRow,writePublicNativeReplay} from './recognition-public-10a-native-replay.ts';
import {recognitionPublicationVersion} from '../apps/api/src/analyzer-recognition-publication.ts';
import {canonicalFinancial} from '../packages/analyzer/src/next/financial-equality.ts';

const repo=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
const version='cashneuro-public-10a-joined-evidence/1';
const migrationPin='970485b86214b3143ec292667de35138b2f34d8a8571ef9697941de4ca86a061';
const candidatesPin='94ccd2cc79370b88289fce0a1e77af30daced1206df527b5a443adce7f268319';
const validatorPin='401f4a6a12a3d7506d75a54aebd182eaef2df29229939874e522d98aa28d97ae';
const gates=['intent_roles','source_completeness','semantic_schema','scope_context','plan_types_graph',
 'execution_facts','presentation','side_effects','route_receipt'];
const oracleNames=['calendarOracle','selection','dependencySelection','sectionSelections','rowSelections',
 'proposalOracle','revisionMutation','revisionQuery'];
const states=['PASS','FAIL','BLOCKED','NOT_RUN','NEEDS_REVIEW'];
const sha=/^[a-f0-9]{64}$/u,revision=/^[a-f0-9]{40,64}$/u,uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,ks)=>object(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const digest=b=>createHash('sha256').update(b).digest('hex');
const isSha=v=>typeof v==='string'&&sha.test(v);
const invalid=(code='PUBLIC_10A_EVIDENCE_INVALID')=>{throw Error(code);};
const need=(v,code)=>v||invalid(code);
const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const checkout=()=>({sha:git('rev-parse','--verify','HEAD^{commit}'),tree:git('rev-parse','--verify','HEAD^{tree}')});
const outsideRepo=path=>relative(repo,path).startsWith('..'+sep);
function pinned(path,pin,max,{privateFile=false,exactPath=false}={}){
 need(isSha(pin),'PUBLIC_10A_PIN_REQUIRED');
 const input=readAcceptanceBytes(path,max,'PUBLIC_10A_INPUT_UNAVAILABLE');
 if(exactPath)need(input.canonical===path,'PUBLIC_10A_PATH_MISMATCH');
 if(privateFile)need(typeof process.getuid==='function'&&isAbsolute(path)&&input.uid===BigInt(process.getuid())&&
   (input.mode&0o077n)===0n&&outsideRepo(input.canonical),'PUBLIC_10A_PRIVATE_INPUT_REQUIRED');
 need(digest(input.bytes)===pin,'PUBLIC_10A_DIGEST_MISMATCH');
 return input;
}

function source(directory){
 const dir=realpathSync(directory), migration=join(dir,'migration-index.json');
 const sourceIndex=pinned(migration,migrationPin,4_000_000,{exactPath:true}).text;
 const index=JSON.parse(sourceIndex),raw=loadRecognitionRegression(dir,sourceIndex);
 // The loader uses the same pinned bytes, and exact SHA for every fixture.
 const legacy=raw.map(t=>{
  need(t.fixture.corpus==='public_dev'&&new Set(t.expected.checks.map(x=>x.id)).size===t.expected.checks.length);
  return {kind:'migration',turnId:'migration/'+t.caseId+'/'+t.turn,caseId:t.caseId,turn:t.turn,
   scenarioId:t.caseId,fixtureId:t.fixture.id,dataset:t.fixture.dataSet,fixtureSha:t.fixture.sha256,legacy:t,
   text:t.expected.text,probeRequired:t.probeRequired,
   original:t.expected.checks.map(c=>'old:'+c.id),criteria:['legacyStatus',...oracleNames.filter(k=>Object.hasOwn(t.expected,k))]};
 });
 need(index.cases.length===new Set(legacy.map(t=>t.caseId)).size);
 const candidate=JSON.parse(pinned(join(dir,'public-candidate-corpus.json'),candidatesPin,500_000,{exactPath:true}).text);
 need(candidate.version==='cashneuro-acceptance-candidate/1'&&candidate.corpus==='public_dev'&&
  candidate.independent===false&&candidate.cases.length===120&&candidate.dialogues.length===60);
 const candidates=[...candidate.cases,...candidate.dialogues].flatMap(c=>c.turns.map((t,i)=>({
  kind:'direct',turnId:'direct/'+c.id+'/'+(i+1),caseId:c.id,turn:i+1,scenarioId:c.id,fixtureId:'public-candidate-corpus',
  dataset:c.dataset,fixtureSha:candidatesPin,text:t.text,original:[],probeRequired:false,
  criteria:['outcome','sideEffects',...Object.keys(t.expect.facts).sort().map(k=>'fact:'+k)],
 })));
 need(candidates.length===360&&new Set(candidates.map(t=>t.caseId)).size===180);
 const validator=pinned(join(dir,'reference','acceptance_contract.py'),validatorPin,16_000,{exactPath:true}).text;
 return {turns:[...legacy,...candidates],validator,schemaRoot:join(dir,'architecture')};
}

/** The protected fixture observer compares HTTP JSON with the completed DB
 * request and assistant_run row before exporting. This is a digest/identity
 * check of that trusted capture, not authentication of its author or a MAC
 * verification from a copy of the receipt. Reviewed assertion artifacts must
 * be externally pinned independently of runtime output. */
export function bind10AObservation(obligation,row,artifacts,datasetSeal){
 const {request,visibleResponse,stageJournal}=artifacts;
 const p=stageJournal?.publication,v=visibleResponse?.body;
 const isId=value=>typeof value==='string'&&uuid.test(value);
 need(isId(row.requestId)&&[request?.chatId,request?.chatEpoch,request?.generation].every(isId)&&
  typeof request.actor==='string'&&request.actor.length>0&&request.actor.length<=256&&
  Number.isSafeInteger(request.globalRevision)&&request.globalRevision>=0&&
  typeof request.clock==='string'&&Number.isFinite(Date.parse(request.clock))&&
  typeof request.timezone==='string'&&request.timezone.length>0&&request.timezone.length<=80,
  'PUBLIC_10A_SCOPE_MISMATCH');
 const scope=[request.actor,request.chatId,request.chatEpoch,request.generation];
 const scopeDigest=createHash('sha256').update(recognitionPublicationVersion+'/scope\0').update(canonicalFinancial(scope)).digest('hex');
 need(request?.httpRequestId===row.requestId&&request.text===obligation.text&&request.dataset===obligation.dataset&&
  request.fixtureSha256===obligation.fixtureSha&&request.datasetSeal===datasetSeal&&isSha(datasetSeal)&&
  stageJournal?.requestState==='completed'&&p?.version===recognitionPublicationVersion&&p.requestId===row.requestId&&
  p.sourceDigest===recognitionDigest(obligation.text)&&p.scopeDigest===scopeDigest&&
  [p.mac,p.resultDigest,p.basisDigest,p.requestFingerprint,p.dependencyDigest].every(isSha)&&
  Object.hasOwn(p,'planDigest')&&(p.planDigest===null||isSha(p.planDigest))&&visibleResponse.httpStatus===200&&v?.id===row.requestId&&
  v.result?.replayed===false&&p.planDigest===v.result?.planDigest&&row.paidCalls===0&&
  Number.isSafeInteger(stageJournal.observedCallReceipts)&&[0,1].includes(stageJournal.observedCallReceipts)&&
  stageJournal.observedCallReceipts===stageJournal.observedReservations&&
  v.result.understandingCalls===stageJournal.observedCallReceipts,'PUBLIC_10A_OBSERVATION_MISMATCH');
 // A forced parser-probe cannot masquerade as an ordinary turn.
 need(stageJournal.observedLane==='local'&&stageJournal.observedCallReceipts===0||
  stageJournal.observedLane==='synthetic_natural'&&stageJournal.observedCallReceipts===1,'PUBLIC_10A_NATURAL_LANE_REQUIRED');
 if(artifacts.routing&&stageJournal.localRouteTrace)
  need(recognitionDigest(artifacts.routing)===recognitionDigest(stageJournal.localRouteTrace),'PUBLIC_10A_ROUTE_MISMATCH');
 const trace=artifacts.routing??stageJournal.localRouteTrace??null;
 if(trace){
  need(trace.requestId===row.requestId&&trace.dispatches===stageJournal.observedCallReceipts&&
   trace.path===(stageJournal.observedLane==='local'?'local':'model'),'PUBLIC_10A_ROUTE_MISMATCH');
 }
 return {response:v,trace,chat:scope,requestId:row.requestId};
}

const bridge=`
import json,sys
p=json.load(sys.stdin)
scope={}
exec(compile(p['source'],'acceptance_contract.py','exec'),scope)
if list(scope['GATES']) != p['gates']: raise ValueError('GATES')
out=[]
for x in p['items']:
 trace=x.pop('trace')
 verdict=scope['evaluate_turn'](x['expected'],x['assertions'],trace,p['primaryModel'],live=False)
 out.append(verdict)
json.dump(out,sys.stdout)
`;
export function officialVerdicts(source,items,primaryModel){
 need(digest(Buffer.from(source))===validatorPin,'PUBLIC_10A_DIGEST_MISMATCH');
 if(!items.length)return [];
 try{
  const input=JSON.stringify({source,items,primaryModel,gates});
  const result=JSON.parse(execFileSync('python3',['-I','-c',bridge],{input,encoding:'utf8',
   maxBuffer:256_000,timeout:30_000,stdio:['pipe','pipe','pipe']}));
  return need(Array.isArray(result)&&result.length===items.length&&result.every(x=>states.includes(x)),'PUBLIC_10A_REFERENCE_FAILED')&&result;
 }catch{return invalid('PUBLIC_10A_REFERENCE_FAILED');}
}

function identities(target){
 return {sha:target.sha,tree:target.tree,registryHash:recognitionWire.registryHash,semanticHash:recognitionWire.semanticHash,
  planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash};
}
function loadCapture(options,turns,target,schemaRoot) {
 const {manifestPath,manifestSha,indexSha,outputDirectory}=options;
 const manifest=JSON.parse(pinned(manifestPath,manifestSha,16_000,{privateFile:true}).text);
 const actual=identities(target), knownDatasets=new Set(turns.map(t=>t.dataset));
 need(keys(manifest,['version','target','primaryModel','syntheticOnly','migration','candidates','datasetSeals'])&&
   manifest.version==='cashneuro-public-10a-capture-manifest/1'&&manifest.migration===migrationPin&&manifest.candidates===candidatesPin&&
   manifest.syntheticOnly===true&&typeof manifest.primaryModel==='string'&&manifest.primaryModel.length<=256&&
   keys(manifest.target,Object.keys(actual))&&Object.entries(actual).every(([k,v])=>manifest.target[k]===v)&&
   object(manifest.datasetSeals)&&Object.entries(manifest.datasetSeals).every(([d,s])=>knownDatasets.has(d)&&isSha(s)),
   'PUBLIC_10A_MANIFEST_MISMATCH');
 const validators=public10aStructureValidators(Object.fromEntries(Object.entries(public10aSchemaPins)
   .map(([name,pin])=>[name,pinned(join(schemaRoot,name+'.schema.json'),pin,65536,{exactPath:true}).bytes])));
 const expectedTurns=turns.map(({turnId,scenarioId,fixtureId})=>({turnId,scenarioId,fixtureId}));
 verifyIndependentObservationCapture({outputDirectory,targetSha:target.sha,frozenManifestSha256:manifestSha,indexSha256:indexSha,expectedTurns});
 const index=JSON.parse(pinned(join(outputDirectory,'capture-index.json'),indexSha,1_000_000,{privateFile:true,exactPath:true}).text);
 const byId=new Map(turns.map(t=>[t.turnId,t])), accepted=new Map(), histories=new Map(),nativeReplay=[];
 const caseTurnCount=new Map();
 if(options.replayDirectory)for(const t of turns)if(t.kind==='migration')caseTurnCount.set(t.caseId,(caseTurnCount.get(t.caseId)??0)+1);
 for(const entry of index.rows){
  const read=r=>JSON.parse(pinned(join(outputDirectory,r.path),r.sha256,4_000_000,{privateFile:true,exactPath:true}).text);
  const row=read(entry), o=byId.get(row.turnId);
  need(o&&!accepted.has(o.turnId));
  const articulations={};
  for(const key of ['request','visibleResponse','stageJournal','routing','execution','selectionCoverage','semantic','plan','effects']){
   const ref=row.evidence[key];
   if(ref)articulations[key]=read(ref);
  }
  const b=bind10AObservation(o,row,articulations,manifest.datasetSeals[o.dataset]);
  const caseKey=o.kind+'/'+o.caseId,prev=histories.get(caseKey);
  need(!prev&&o.turn===1||prev&&o.turn===prev.turn+1&&JSON.stringify(prev.chat)===JSON.stringify(b.chat),'PUBLIC_10A_DIALOGUE_MISMATCH');
  histories.set(caseKey,{turn:o.turn,chat:b.chat});
  if(o.kind==='migration'&&o.dataset!=='empty_workspace'&&o.legacy.expected.selection!==undefined&&
    articulations.selectionCoverage&&articulations.execution){
   const evidence=articulations.selectionCoverage, journal=articulations.stageJournal;
   const status=gradeSealedSelection(o.legacy.expected.selection,evidence,articulations.execution,
    journal.publication,b.response,articulations.request,manifest.datasetSeals[o.dataset],journal.outcomes,o.dataset);
   if(status!=='NOT_RUN')b.selection={status,evidenceRef:row.evidence.selectionCoverage.sha256};
  }
  b.assertionGrades={};
  const structural=grade10AStructures(articulations,validators,o.kind==='migration'?o.legacy.expected:undefined);
  for(const [id,status] of Object.entries(structural)){
   if(status==='NOT_RUN')continue;
   const artifact=id==='semantic_schema'?'semantic':id==='execution_facts'?'execution':'plan';
   b.assertionGrades[id]={status,evidenceRef:row.evidence[artifact].sha256};
  }
  // A read-only expectation is frozen in the public fixture before any run.
  // Never apply it to isolated changes, proposals, a candidate's own claims,
  // or a frontend report that only says "nothing changed".
  if(o.kind==='migration'&&o.legacy.fixture.execution===undefined&&articulations.effects&&
     o.legacy.expected.checks.some(c=>c.path==='answer.proposal'&&c.op==='absent')){
   const status=gradePublic10aReadEffects(articulations.effects,{
    request:articulations.request,visibleResponse:articulations.visibleResponse,stageJournal:articulations.stageJournal,
    execution:articulations.execution,financialBeforeHash:row.financialBeforeHash,financialAfterHash:row.financialAfterHash,
   });
   if(status!=='NOT_RUN')b.assertionGrades.side_effects={status,evidenceRef:row.evidence.effects.sha256};
  }
  if(o.kind==='migration'){
   const expected=o.legacy.expected;
   const terminal=grade10ATerminal(expected,articulations,structural.plan_types_graph==='PASS');
   if(terminal.status!=='NOT_RUN')b.assertionGrades.legacyStatus={
    status:terminal.status,evidenceRef:row.evidence.stageJournal.sha256,reason:terminal.reason};
   const presentation=grade10AExplicitPresentation(expected,articulations);
   if(presentation!=='NOT_RUN')b.assertionGrades.presentation={
    status:presentation,evidenceRef:row.evidence.visibleResponse.sha256};
  }
  if(options.replayDirectory){
   // The optional bridge must either capture the exact requested supported
   // cohort or refuse the packet; do not silently drop unsupported turns.
   need(o.kind==='migration'&&o.dataset==='empty_workspace'&&o.turn===1&&caseTurnCount.get(o.caseId)===1&&
    articulations.semantic?.mode==='standalone'&&b.trace?.path==='local'&&b.trace.dispatches===0&&
    ['semantic_schema','plan_types_graph','execution_facts','side_effects','legacyStatus'].every(k=>b.assertionGrades[k]?.status==='PASS')&&
    recognitionLegacyAssertions(o.legacy,b.response).every(a=>a.status==='PASS'),'PUBLIC_10A_NATIVE_REPLAY_UNATTESTED');
   const eligible=nativeBrowserReplayRow({caseId:o.caseId,fixtureSha256:o.fixtureSha,request:articulations.request,
    reply:b.response,journal:articulations.stageJournal,execution:articulations.execution,
    visibleResponseSha256:row.evidence.visibleResponse.sha256,stageJournalSha256:row.evidence.stageJournal.sha256});
   need(eligible,'PUBLIC_10A_NATIVE_REPLAY_UNATTESTED');
   nativeReplay.push(eligible);
  }
  b.responseRef=row.evidence.visibleResponse.sha256;
  b.traceRef=row.evidence.routing?.sha256??row.evidence.stageJournal.sha256;
  accepted.set(o.turnId,b);
 }
 return {accepted,primaryModel:manifest.primaryModel,nativeReplay,replaySeal:manifest.datasetSeals.empty_workspace};
}

const zero=()=>Object.fromEntries(states.map(s=>[s,0]));
/** Missing IDs stay NOT_RUN at assertion, turn and case level. A receipt can
 * ground old visible checks and route policy only. Other grades require an
 * actual approved oracle+extractor, not externally supplied PASS strings. */
export function summarize10A(turns,accepted,grade){
 const migration={cases:0,turns:0,observedTurns:0,legacyChecks:zero(),additionalAssertions:zero(),turnStatuses:zero(),caseStatuses:zero()};
 const direct={cases:0,turns:0,observedTurns:0,assertions:zero(),turnStatuses:zero(),caseStatuses:zero()};
 const structuralGates={semantic_schema:zero(),plan_types_graph:zero()};
 const executionFactsGate=zero(),sideEffectsGate=zero(),legacyTerminalGrade=zero(),presentationGate=zero(),terminalReasons={};
 const probe={expected:0,NOT_RUN:0};
 const pending=[],summaries=[];
 const byCase=new Map(),seen=new Set();
 for(const o of turns){
  need(!seen.has(o.turnId)&&new Set([...o.original,...o.criteria,...gates]).size===o.original.length+o.criteria.length+gates.length,
   'PUBLIC_10A_DUPLICATE_OBLIGATION');
  seen.add(o.turnId);
  const report=o.kind==='migration'?migration:direct, b=accepted.get(o.turnId);
  report.turns++;if(b)report.observedTurns++;
  const expected=[...o.original,...o.criteria];
  const old=new Map(b&&o.legacy?recognitionLegacyAssertions(o.legacy,b.response).map(a=>[a.id,a.status]):[]);
  const assertions=[...expected,...gates].map(id=>({
   id,status:old.get(id)??(id==='route_receipt'&&b?.trace?'PASS':id==='selection'&&b?.selection?b.selection.status:b?.assertionGrades?.[id]?.status??'NOT_RUN'),
   evidenceRef:old.has(id)?b.responseRef:(id==='route_receipt'&&b?.trace?b.traceRef:
    id==='selection'&&b?.selection?b.selection.evidenceRef:b?.assertionGrades?.[id]?.evidenceRef??'NOT_RUN'),
  }));
  if(o.probeRequired){probe.expected++;probe.NOT_RUN++;}
  const item={o,report,assertions,verdict:'NOT_RUN'};
  if(b?.trace){pending.push({expected,assertions,trace:b.trace});item.ordinal=pending.length-1;}
  // Exact observed failures remain visible even if a route trace is missing.
  else item.verdict=['FAIL','BLOCKED','NEEDS_REVIEW'].find(s=>assertions.some(a=>a.status===s))??'NOT_RUN';
  summaries.push(item);
 }
 need([...accepted.keys()].every(id=>seen.has(id)),'PUBLIC_10A_UNKNOWN_OBSERVATION');
 const official=grade(pending);
 need(Array.isArray(official)&&official.length===pending.length);
 const rank=['FAIL','BLOCKED','NEEDS_REVIEW','NOT_RUN','PASS'];
 for(const {o,report,assertions,ordinal,verdict} of summaries){
  const result=ordinal===undefined?verdict:official[ordinal];
  need(states.includes(result));
  // A BLOCKED route receipt is not a PASS just because its JSON had a trace.
  if(ordinal!==undefined&&pending[ordinal].trace.delivery==='unknown')assertions.at(-1).status='BLOCKED';
  for(const a of assertions){
   const counts=o.kind==='direct'?direct.assertions:o.original.includes(a.id)?migration.legacyChecks:migration.additionalAssertions;
   counts[a.status]++;if(Object.hasOwn(structuralGates,a.id))structuralGates[a.id][a.status]++;
   if(a.id==='execution_facts')executionFactsGate[a.status]++;
   if(a.id==='side_effects')sideEffectsGate[a.status]++;
   if(a.id==='presentation')presentationGate[a.status]++;
   if(a.id==='legacyStatus'){
    legacyTerminalGrade[a.status]++;
    const reason=accepted.get(o.turnId)?.assertionGrades?.legacyStatus?.reason;
    if(reason)terminalReasons[reason]=(terminalReasons[reason]??0)+1;
   }
  }
  report.turnStatuses[result]++;
  const key=o.kind+'/'+o.caseId,past=byCase.get(key);
  if(!past||rank.indexOf(result)<rank.indexOf(past.result))byCase.set(key,{report,result});
 }
 for(const {report,result} of byCase.values()){report.cases++;report.caseStatuses[result]++;}
 return {migration,direct,structuralGates,executionFactsGate,sideEffectsGate,legacyTerminalGrade,terminalReasons,presentationGate,
  primaryParserProbes:probe,admission:'BLOCKED'};
}

export function inspectPublic10AEvidence(directory,options){
 const clean=()=>need(!git('status','--porcelain','--untracked-files=normal'),'PUBLIC_10A_CLEAN_CHECKOUT_REQUIRED');
 clean();const target=checkout(),{turns,validator,schemaRoot}=source(directory);
 need(revision.test(target.sha)&&revision.test(target.tree));
 const {accepted,primaryModel,nativeReplay,replaySeal}=options?loadCapture(options,turns,target,schemaRoot):{accepted:new Map(),primaryModel:null};
 const details=summarize10A(turns,accepted,items=>officialVerdicts(validator,items,primaryModel));
 clean();need(JSON.stringify(checkout())===JSON.stringify(target),'PUBLIC_10A_CHANGED_CHECKOUT');
 const browserReplay=options?.replayDirectory?writePublicNativeReplay(options.replayDirectory,identities(target),{
  indexSha256:options.indexSha,manifestSha256:options.manifestSha,dataset:'empty_workspace',datasetSeal:replaySeal,
 },nativeReplay):undefined;
 return {version,...identities(target),sources:{migration:migrationPin,candidates:candidatesPin,referenceValidator:validatorPin,stage9Schemas:public10aSchemaPins},
  measurement:'OFFLINE_ONLY',...details,...(browserReplay?{browserReplay}:{})};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const [mode,directory,outputDirectory,indexSha,manifestPath,manifestSha,replayDirectory]=process.argv.slice(2);
  need(mode==='--inventory'&&process.argv.length===4||mode==='--capture'&&(process.argv.length===8||process.argv.length===9&&isAbsolute(replayDirectory)),'PUBLIC_10A_ARGUMENTS');
  console.log(JSON.stringify(inspectPublic10AEvidence(directory,
   mode==='--capture'?{outputDirectory,indexSha,manifestPath,manifestSha,replayDirectory}:undefined),null,2));
  if(mode==='--capture')process.exitCode=2; // Public measurement alone is not release authorization.
 }catch(error){
  const safe=typeof error?.message==='string'&&/^PUBLIC_10A_[A-Z_]+$/u.test(error.message);
  console.error(safe?error.message:'PUBLIC_10A_EVIDENCE_INVALID');process.exitCode=2;
 }
}
