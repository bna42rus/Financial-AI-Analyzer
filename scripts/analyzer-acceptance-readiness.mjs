/** No network, model calls, writes or test account changes. Preparation is
 * distinct from offline execution, live quality and release approval. */
import {loadPublicCasebook,summarizeCasebook} from './analyzer-public-casebook.mjs';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {readAcceptanceFixtureInput} from './analyzer-acceptance-input.ts';
import {fileURLToPath} from 'node:url';
import {coverageUrl,sourceUrl,validateCoverage,r11AcceptanceManifest,loadPublicAcceptanceFixtures} from './analyzer-v2-coverage.mjs';
import {liveAcceptanceDatasets} from './analyzer-acceptance-fixture.ts';

const digest=text=>createHash('sha256').update(text).digest('hex');
const normalizedTurns=scenario=>scenario.turns.map(t=>t.text.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/gu,' ').trim().replace(/[.!?]+$/u,''));
const fingerprint=scenario=>digest(JSON.stringify(normalizedTurns(scenario)));
// A known complete transcript embedded at the beginning of a new transcript
// is not fresh end-to-end evidence. Shared short follow-ups alone do not
// disqualify an otherwise different conversation.
function knownPrefixIndex(scenarios){
 const exact=new Set(),prefixes=new Set();
 for(const scenario of scenarios){
  const turns=normalizedTurns(scenario);
  exact.add(digest(JSON.stringify(turns)));
  for(let n=1;n<turns.length;n++)prefixes.add(digest(JSON.stringify(turns.slice(0,n))));
 }
 return scenario=>{
  const turns=normalizedTurns(scenario),hash=digest(JSON.stringify(turns));
  if(exact.has(hash)||prefixes.has(hash))return true;
  for(let n=1;n<turns.length;n++)if(exact.has(digest(JSON.stringify(turns.slice(0,n)))))return true;
  return false;
 };
}
// Maximum one-to-one assignment, not min(unique IDs, scenarios). A single
// scenario with many IDs cannot compensate for several sharing only one ID.
function distinctAssignments(records,slots){
 const owner=new Map();
 function assign(i,seen){
  for(const id of slots(records[i])){
   if(seen.has(id))continue;
   seen.add(id);
   if(!owner.has(id)||assign(owner.get(id),seen)){owner.set(id,i);return true;}
  }
  return false;
 }
 for(let i=0;i<records.length;i++)assign(i,new Set());
 return owner.size;
}
export function distinctOpenAssignments(records){
 return distinctAssignments(records,r=>r.scenario.links.filter(id=>/^O\d{3}$/u.test(id)));
}
// A transcript that links multiple dialogue IDs is only one full conversation.
// Match each candidate to at most one slot; reserve a second unseen variant.
function dialogueSlots(allowed,variantsPerDialogue){
 return r=>r.scenario.turns.length>=4&&fullVariants.has(r.scenario.variant)
  ?r.scenario.links.filter(id=>allowed.has(id)).flatMap(id=>Array.from({length:variantsPerDialogue},(_,i)=>id+'/'+i))
  :[];
}
export function distinctDialogueAssignments(records,dialogIds,variantsPerDialogue){
 return distinctAssignments(records,dialogueSlots(new Set(dialogIds),variantsPerDialogue));
}
// Both mandatory minima refer to additional distinct scenarios. The same
// transcript can provide evidence for several criteria, but not occupy both
// independent quota slots. The individual counts plus the combined maximum
// establish that a disjoint assignment covering both quotas is possible.
export function distinctIndependentAssignments(records,dialogIds){
 const dialogue=dialogueSlots(new Set(dialogIds),2);
 return distinctAssignments(records,r=>[
  ...(r.scenario.variant==='open'?r.scenario.links.filter(id=>/^O\d{3}$/u.test(id)):[]),
  ...dialogue(r),
 ]);
}
const standardLengths={SD01:3,SD02:4,SD03:3,SD04:3,SD05:3,SD06:3,SD07:3,SD08:3};
const fullVariants=new Set(['baseline','conversational','structural','boundary','open']);
const unique=(values)=>[...new Set(values)];

export function acceptanceReadiness(manifest,publicFixtures,holdout=[],casebook=null){
 if(manifest.version!=='cashneuro-analyzer-r11-acceptance/1'||manifest.paidCalls!==0)throw Error('ACCEPTANCE_MANIFEST_INVALID');
 if(publicFixtures.some(f=>f.corpus!=='public_dev')||holdout.some(f=>f.corpus!=='independent_holdout'&&f.corpus!=='generated_holdout'))throw Error('ACCEPTANCE_CORPUS_KIND_INVALID');
 const refs=publicFixtures.flatMap(f=>f.scenarios.map(s=>({scenario:s,fixture:f.id,sha:f.sha256,fingerprint:fingerprint(s)})));
 const hidden=holdout.filter(f=>f.corpus==='independent_holdout').flatMap(f=>f.scenarios.map(s=>({scenario:s,fixture:f.id,sha:f.sha256,fingerprint:fingerprint(s)})));
 const generated=holdout.filter(f=>f.corpus==='generated_holdout').flatMap(f=>f.scenarios.map(s=>({scenario:s,fixture:f.id,sha:f.sha256,fingerprint:fingerprint(s)})));
 const publicScenarios=refs.map(r=>r.scenario);
 // The authored casebook is also public, including unimplemented oracles.
 if(casebook){
  for(const c of casebook.taskCases)publicScenarios.push({turns:[{text:c.utterance}]});
  for(const d of casebook.dialogues)publicScenarios.push({turns:d.turns.map(text=>({text}))});
 }
 // Exact repeated utterance sequences do not establish an unseen corpus.
 const hiddenCounts=new Map();for(const r of hidden)hiddenCounts.set(r.fingerprint,(hiddenCounts.get(r.fingerprint)??0)+1);
 const overlapsPublic=knownPrefixIndex(publicScenarios),overlapsGenerated=knownPrefixIndex(generated.map(r=>r.scenario));
 const hiddenPrefixes=new Set();
 for(const r of hidden){const turns=normalizedTurns(r.scenario);for(let n=1;n<turns.length;n++)hiddenPrefixes.add(digest(JSON.stringify(turns.slice(0,n))));}
 // If two candidates are nested, count at most the longer full scenario.
 const independentCandidates=hidden.filter(r=>!overlapsPublic(r.scenario)&&!overlapsGenerated(r.scenario)&&hiddenCounts.get(r.fingerprint)===1&&!hiddenPrefixes.has(r.fingerprint));
 const generatedCounts=new Map();for(const r of generated)generatedCounts.set(r.fingerprint,(generatedCounts.get(r.fingerprint)??0)+1);
 const generatedUnique=generated.filter(r=>!overlapsPublic(r.scenario)&&generatedCounts.get(r.fingerprint)===1);
 const links=(id,records=refs)=>records.filter(r=>r.scenario.links.includes(id));
 const variants=id=>unique(links(id).map(r=>r.scenario.variant));
 const missingTaskSlots=manifest.taskSlots.filter(s=>!variants(s.task).includes(s.variant)).map(s=>s.id);
 const fullDialogues=(id,min,records=refs)=>unique(links(id,records).filter(r=>r.scenario.turns.length>=min&&fullVariants.has(r.scenario.variant)).map(r=>r.fingerprint));
 const dialogueGaps=manifest.dialogs.map(d=>({id:d.id,publicFull:fullDialogues(d.id,4).length,unseenFull:fullDialogues(d.id,4,independentCandidates).length})).filter(d=>d.publicFull<1||d.unseenFull<1);
 const standardMissing=manifest.standardQuestions.filter(q=>!links(q.id).length).map(q=>q.id);
 const standardDialogueMissing=manifest.standardDialogs.filter(d=>!fullDialogues(d.id,standardLengths[d.id]??4).length).map(d=>d.id);
 const publicFixtureOpenMissing=manifest.openExamples.filter(x=>!links(x.id).length).map(x=>x.id);
 const mappedTechnicalOpen=manifest.openExamples.filter(x=>!links(x.id).length&&x.technical?.some(e=>e.coverage==='complete')).map(x=>x.id);
 const openMissing=publicFixtureOpenMissing.filter(id=>!mappedTechnicalOpen.includes(id));
 const publicDialogueTechnical=manifest.dialogs.filter(d=>!fullDialogues(d.id,4).length&&d.technical?.some(e=>e.coverage==='complete')).map(d=>d.id);
 const publicDialogueMissing=dialogueGaps.filter(d=>!d.publicFull&&!publicDialogueTechnical.includes(d.id)).map(d=>d.id);
 const openCandidates=independentCandidates.filter(r=>r.scenario.variant==='open'&&r.scenario.links.some(id=>/^O\d{3}$/u.test(id)));
 const independentOpenCount=distinctOpenAssignments(openCandidates);
 const dialogueIds=manifest.dialogs.map(d=>d.id);
 const independentDialogueCount=distinctDialogueAssignments(independentCandidates,dialogueIds,1);
 const independentDialogueWithReserve=distinctDialogueAssignments(independentCandidates,dialogueIds,2);
 const independentCombinedCount=distinctIndependentAssignments(independentCandidates,dialogueIds);
 const requiredCombinedCount=120+2*dialogueIds.length;
 const datasets=unique([...publicFixtures,...holdout].map(f=>f.dataSet));
 const missingLiveDataSets=datasets.filter(d=>!liveAcceptanceDatasets.includes(d));
 const blockers=[];
 if(missingTaskSlots.length)blockers.push('TASK_ORACLES_MISSING');
 if(publicDialogueMissing.length||independentDialogueCount<dialogueIds.length)blockers.push('FULL_DIALOGUE_VARIANTS_MISSING');
 if(independentDialogueWithReserve<2*dialogueIds.length)blockers.push('INDEPENDENT_DIALOGUE_RESERVE_MISSING');
 if(standardMissing.length||standardDialogueMissing.length)blockers.push('STANDARD_BASELINE_MISSING');
 if(openMissing.length)blockers.push('PUBLIC_OPEN_EXAMPLES_MISSING');
 if(independentOpenCount<120)blockers.push('INDEPENDENT_OPEN_FLOOR_MISSING');
 if(independentCombinedCount<requiredCombinedCount)blockers.push('INDEPENDENT_DISTINCT_TOTAL_MISSING');
 if(hidden.length!==independentCandidates.length)blockers.push('HOLDOUT_DUPLICATE_OR_PUBLIC_OVERLAP');
 if(missingLiveDataSets.length)blockers.push('LIVE_DATASET_IMPLEMENTATION_MISSING');
 // A file declaring independent_holdout is not evidence of independent
 // authorship, family coverage, novelty, reviewed gold or current CI.
 blockers.push('INDEPENDENT_REVIEW_AND_OFFLINE_EVIDENCE_REQUIRED','STAGING_PREFLIGHT_REQUIRED');
 return {version:'cashneuro-acceptance-readiness/1',status:'BLOCKED',paidCalls:0,
  scope:'authoring_inventory_only_not_acceptance',blockers,missingTaskSlots,dialogueGaps,standardMissing,standardDialogueMissing,openMissing,publicFixtureOpenMissing,mappedTechnicalOpen,publicDialogueTechnical,publicDialogueMissing,
  independent:{candidateOpenCases:independentOpenCount,requiredOpenCases:120,candidateDialogueAssignments:independentDialogueCount,requiredDialogueAssignments:dialogueIds.length,candidateDialogueAssignmentsWithReserve:independentDialogueWithReserve,requiredDialogueAssignmentsWithReserve:2*dialogueIds.length,candidateCombinedAssignments:independentCombinedCount,requiredCombinedAssignments:requiredCombinedCount,declaredScenarios:hidden.length,uniqueUnseenCandidates:independentCandidates.length,authorship:'NOT_VERIFIED',families:'NOT_VERIFIED',novelty:'NOT_VERIFIED'},
  generated:{declaredScenarios:generated.length,uniqueUnseenCandidates:generatedUnique.length,independentAuthorship:false,countsTowardIndependentFloor:false,oracleReview:'REQUIRED'},
  missingLiveDataSets,stagingDatasetProvisioning:'NOT_VERIFIED',publicFixtures:manifest.publicFixtures};
}

export async function privateFixture(path){return readAcceptanceFixtureInput(path,{requirePrivate:true});}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [mode,...args]=process.argv.slice(2);
 if(!['--report','--require-ready'].includes(mode)||args.some(a=>!a.startsWith('--private-holdout=')||a.length===18)||args.length>50)throw Error('ACCEPTANCE_READINESS_ARGUMENTS');
 const matrix=JSON.parse(await readFile(coverageUrl,'utf8'));
 await validateCoverage(matrix,await readFile(sourceUrl,'utf8'));
 const manifest=await r11AcceptanceManifest(matrix),fixtures=await loadPublicAcceptanceFixtures();
 const holdout=await Promise.all(args.map(a=>privateFixture(a.slice('--private-holdout='.length))));
 const book=await loadPublicCasebook(manifest);
 const report={...acceptanceReadiness(manifest,fixtures,holdout,book),publicAuthoring:summarizeCasebook(book)};
 console.log(JSON.stringify(report,null,2));
 if(mode==='--require-ready'&&report.status!=='READY')process.exitCode=2;
}
