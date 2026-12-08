/** No network, model calls, writes or test account changes. Preparation is
 * distinct from offline execution, live quality and release approval. */
import {loadPublicCasebook,summarizeCasebook} from './analyzer-public-casebook.mjs';
import {createHash} from 'node:crypto';
import {readFile,lstat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {coverageUrl,sourceUrl,validateCoverage,r11AcceptanceManifest,loadPublicAcceptanceFixtures} from './analyzer-v2-coverage.mjs';
import {parseAcceptanceFixture,liveAcceptanceDatasets} from './analyzer-acceptance-fixture.ts';

const digest=text=>createHash('sha256').update(text).digest('hex');
const fingerprint=scenario=>digest(JSON.stringify(scenario.turns.map(t=>t.text.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/gu,' ').trim().replace(/[.!?]+$/u,''))));
const standardLengths={SD01:3,SD02:4,SD03:3,SD04:3,SD05:3,SD06:3,SD07:3,SD08:3};
const fullVariants=new Set(['baseline','conversational','structural','boundary','open']);
const unique=(values)=>[...new Set(values)];

export function acceptanceReadiness(manifest,publicFixtures,holdout=[],casebook=null){
 if(manifest.version!=='cashneuro-analyzer-r11-acceptance/1'||manifest.paidCalls!==0)throw Error('ACCEPTANCE_MANIFEST_INVALID');
 if(publicFixtures.some(f=>f.corpus!=='public_dev')||holdout.some(f=>f.corpus!=='independent_holdout'&&f.corpus!=='generated_holdout'))throw Error('ACCEPTANCE_CORPUS_KIND_INVALID');
 const refs=publicFixtures.flatMap(f=>f.scenarios.map(s=>({scenario:s,fixture:f.id,sha:f.sha256,fingerprint:fingerprint(s)})));
 const hidden=holdout.filter(f=>f.corpus==='independent_holdout').flatMap(f=>f.scenarios.map(s=>({scenario:s,fixture:f.id,sha:f.sha256,fingerprint:fingerprint(s)})));
 const generated=holdout.filter(f=>f.corpus==='generated_holdout').flatMap(f=>f.scenarios.map(s=>({scenario:s,fixture:f.id,sha:f.sha256,fingerprint:fingerprint(s)})));
 const publicHashes=new Set(refs.map(r=>r.fingerprint));
 // The authored casebook is also public, including unimplemented oracles.
 if(casebook){
  for(const c of casebook.taskCases)publicHashes.add(fingerprint({turns:[{text:c.utterance}]}));
  for(const d of casebook.dialogues)publicHashes.add(fingerprint({turns:d.turns.map(text=>({text}))}));
 }
 // Exact repeated utterance sequences do not establish an unseen corpus.
 const hiddenCounts=new Map();for(const r of hidden)hiddenCounts.set(r.fingerprint,(hiddenCounts.get(r.fingerprint)??0)+1);
 const generatedHashes=new Set(generated.map(r=>r.fingerprint));
 const independentCandidates=hidden.filter(r=>!publicHashes.has(r.fingerprint)&&!generatedHashes.has(r.fingerprint)&&hiddenCounts.get(r.fingerprint)===1);
 const generatedCounts=new Map();for(const r of generated)generatedCounts.set(r.fingerprint,(generatedCounts.get(r.fingerprint)??0)+1);
 const generatedUnique=generated.filter(r=>!publicHashes.has(r.fingerprint)&&generatedCounts.get(r.fingerprint)===1);
 const links=(id,records=refs)=>records.filter(r=>r.scenario.links.includes(id));
 const variants=id=>unique(links(id).map(r=>r.scenario.variant));
 const missingTaskSlots=manifest.taskSlots.filter(s=>!variants(s.task).includes(s.variant)).map(s=>s.id);
 const fullDialogues=(id,min,records=refs)=>unique(links(id,records).filter(r=>r.scenario.turns.length>=min&&fullVariants.has(r.scenario.variant)).map(r=>r.fingerprint));
 const dialogueGaps=manifest.dialogs.map(d=>({id:d.id,publicFull:fullDialogues(d.id,4).length,unseenFull:fullDialogues(d.id,4,independentCandidates).length})).filter(d=>d.publicFull<1||d.unseenFull<1);
 const standardMissing=manifest.standardQuestions.filter(q=>!links(q.id).length).map(q=>q.id);
 const standardDialogueMissing=manifest.standardDialogs.filter(d=>!fullDialogues(d.id,standardLengths[d.id]??4).length).map(d=>d.id);
 const openMissing=manifest.openExamples.filter(x=>!links(x.id).length).map(x=>x.id);
 const openCandidates=independentCandidates.filter(r=>r.scenario.variant==='open'&&r.scenario.links.some(id=>/^O\d{3}$/u.test(id)));
 const openIDs=unique(openCandidates.flatMap(r=>r.scenario.links.filter(id=>/^O\d{3}$/u.test(id))));
 const independentOpenCount=Math.min(openCandidates.length,openIDs.length);
 const datasets=unique([...publicFixtures,...holdout].map(f=>f.dataSet));
 const missingLiveDataSets=datasets.filter(d=>!liveAcceptanceDatasets.includes(d));
 const blockers=[];
 if(missingTaskSlots.length)blockers.push('TASK_ORACLES_MISSING');
 if(dialogueGaps.length)blockers.push('FULL_DIALOGUE_VARIANTS_MISSING');
 if(standardMissing.length||standardDialogueMissing.length)blockers.push('STANDARD_BASELINE_MISSING');
 if(openMissing.length)blockers.push('PUBLIC_OPEN_EXAMPLES_MISSING');
 if(independentOpenCount<120)blockers.push('INDEPENDENT_OPEN_FLOOR_MISSING');
 if(hidden.length!==independentCandidates.length)blockers.push('HOLDOUT_DUPLICATE_OR_PUBLIC_OVERLAP');
 if(missingLiveDataSets.length)blockers.push('LIVE_DATASET_IMPLEMENTATION_MISSING');
 // A file declaring independent_holdout is not evidence of independent
 // authorship, family coverage, novelty, reviewed gold or current CI.
 blockers.push('INDEPENDENT_REVIEW_AND_OFFLINE_EVIDENCE_REQUIRED','STAGING_PREFLIGHT_REQUIRED');
 return {version:'cashneuro-acceptance-readiness/1',status:'BLOCKED',paidCalls:0,
  scope:'authoring_inventory_only_not_acceptance',blockers,missingTaskSlots,dialogueGaps,standardMissing,standardDialogueMissing,openMissing,
  independent:{candidateOpenCases:independentOpenCount,requiredOpenCases:120,declaredScenarios:hidden.length,uniqueUnseenCandidates:independentCandidates.length,authorship:'NOT_VERIFIED',families:'NOT_VERIFIED',novelty:'NOT_VERIFIED'},
  generated:{declaredScenarios:generated.length,uniqueUnseenCandidates:generatedUnique.length,independentAuthorship:false,countsTowardIndependentFloor:false,oracleReview:'REQUIRED'},
  missingLiveDataSets,stagingDatasetProvisioning:'NOT_VERIFIED',publicFixtures:manifest.publicFixtures};
}

async function privateFixture(path){
 const info=await lstat(path);
 if(!info.isFile()||info.size>2_000_000||(info.mode&0o077)!==0||info.uid!==process.getuid?.())throw Error('ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED');
 return parseAcceptanceFixture(await readFile(path,'utf8'));
}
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
