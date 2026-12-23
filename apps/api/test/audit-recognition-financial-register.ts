/** Diagnostic, not 10A/10B. Read only the pinned open package, never model-
 * graded. The proposition being tested is deliberately narrow: one fresh,
 * server-only, empty-workspace question whose original oracle actually names
 * a native top-level calculator. Do not infer an oracle from a case title. */
import assert from 'node:assert/strict';
import {withPinned10AInputs} from '../../../scripts/run-recognition-public-10a.mjs';
import {loadRecognitionRegression} from '../../../scripts/analyzer-recognition-regression.ts';
import {evaluateChecks} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionCalculatorDescriptors} from '../src/analyzer-recognition-catalogue.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
import {invokeRecognitionCalculatorForReferences} from '../src/analyzer-recognition-calculators.ts';
import {recognitionNativeCalculator} from '../src/analyzer-recognition-native-calculators.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
const args=process.argv.slice(2);assert.equal(args.length,1);const all=withPinned10AInputs(args[0]!,dir=>loadRecognitionRegression(dir));
const descriptors=new Map(recognitionCalculatorDescriptors()),owners=new Set(descriptors.keys());
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',
 globalSnapshotDigest:'a'.repeat(64),accessRevision:'synthetic-access',dataRevision:'synthetic-data',checkpointHead:null,checkpointMac:null};
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
let anyOracle=0,allTurns=0,early=0,matchedGold=0,wrongOwner=0;
const original=new Set<string>(),matched=new Set<string>(),rows:{case:string;fixture:string;owner:string;detail:string;assertions:number;satisfied:number;variant?:string}[]=[];
for(const r of all){
 assert.equal(r.fixture.corpus,'public_dev');const checks=r.expected.checks,kinds=checks.filter(c=>c.op==='eq'&&/^(?:answer\.calculation|answer\.report\.sections\.\d+\.calculation)(?:\.input)?\.kind$/u.test(c.path)&&typeof c.value==='string'&&owners.has(c.value));
 for(const k of kinds)original.add(String(k.value));if(kinds.length)anyOracle++;
 const simple=[...new Set(kinds.filter(c=>c.path==='answer.calculation.kind'||c.path==='answer.calculation.input.kind').map(c=>String(c.value)))];
 if(simple.length!==1||r.fixture.dataSet!=='empty_workspace'||r.fixture.execution!==undefined||r.expected.route!=='server')continue;
 allTurns++;if(r.turn!==1)continue;early++;
 const owner=simple[0]!,gold=checks.filter(c=>c.path==='answer.calculation'||c.path.startsWith('answer.calculation.')),base={case:r.caseId,fixture:r.fixture.sha256,owner,assertions:gold.length};
 const text=r.expected.text,frame={requestId:'public-original-finance',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const source=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
 if(source.status!=='issued'){rows.push({...base,detail:'NO_EXTRACTION',satisfied:0});continue;}
 try{
  const proof=bindRecognitionCalculatorQuery(source.source,basis,budget());if(proof.status!=='proven'){rows.push({...base,detail:'NO_SINGLE_NATIVE_SOURCE',satisfied:0});continue;}
  const cap=recognitionNativeCalculator(String(proof.node.operation));if(!cap||!proof.node.variant||!proof.node.parameters){rows.push({...base,detail:'OTHER_ADAPTER',satisfied:0});continue;}
  const {result}=invokeRecognitionCalculatorForReferences(cap.key,proof.node.variant,proof.node.parameters,budget());if(result.kind!==owner)wrongOwner++;
  const bad=evaluateChecks({answer:{calculation:result}},gold);if(!bad.length){matchedGold++;matched.add(result.kind+'.'+proof.node.variant);}
  rows.push({...base,detail:bad.length?'NATIVE_RESULT_DIFFERS':'CALCULATION_ASSERTIONS_MATCH',variant:proof.node.variant,satisfied:gold.length-bad.length});
 }catch{rows.push({...base,detail:'OUTSIDE_NATIVE_DOMAIN',satisfied:0});}finally{retireRecognitionExtractionSource(source.source);}
}
const byStatus=Object.fromEntries([...new Set(rows.map(r=>r.detail))].sort().map(k=>[k,rows.filter(r=>r.detail===k).length]));
console.log(JSON.stringify({version:'cashneuro-fresh-native-original-diagnostic/1',archive:'e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d',
 frozenVariants:[...descriptors.values()].reduce((s,d)=>s+d.variants.length,0),openMigratedTurns:all.length,anyNativeOracleTurns:anyOracle,
 ownersWithAnyTypedOracle:[...original].sort(),ownersWithoutAnyTypedOracle:[...owners].filter(x=>!original.has(x)).sort(),
 applicableFreshOrContinuation:allTurns,applicableFresh:early,byStatus,matchedGold,wrongOwner,matchedVariants:[...matched].sort(),rows,
 remark:'Only answer.calculation.* predicates in fresh original inputs; not stock HTTP, not general dialogue, not full 10A, T8, or 10B.'}));
