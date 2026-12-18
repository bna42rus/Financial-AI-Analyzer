/** Test tooling only. Catalogue -> compiled visible root -> actual returned fact.
 * No prompts, IDs, financial facts, test names or timings leave the accumulator.
 * This is reachability, not financial correctness or a release authorization. */
import { recognitionCalculatorDescriptors, recognitionExecutionDescriptors, recognitionExecutionKey } from '../apps/api/src/analyzer-recognition-catalogue.ts';
import { isDeliveredRecognitionHttpStages } from '../apps/api/src/analyzer-recognition-engine.ts';
import type { RecognitionHttpStageObservation } from '../apps/api/src/analyzer-recognition-engine.ts';
import type { NextRecognitionStaged } from '../apps/api/src/analyzer-next-store.ts';
import { recognitionWire } from '../apps/api/src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../apps/api/src/analyzer-recognition-wire.ts';

type Lane = 'local' | 'synthetic_parser';
type Outcome = 'compiled' | 'exact' | 'partial' | 'no_verified_value';
type Decl = Readonly<{ key: string; owner: string; variant: string | null; internal: boolean }>;
const cell = (key: string, variant: string | null) => JSON.stringify([key, variant]);
const bad = (): never => { throw Error('RECOGNITION_RELEASE_COVERAGE_INVALID'); };

export function declaredRecognitionVariants(): Decl[] {
 const leaves = new Map(recognitionCalculatorDescriptors());
 const rows = recognitionExecutionDescriptors().flatMap(d => {
  const key = recognitionExecutionKey(d.signature);
  const variants = d.adapter === 'calculator' ? leaves.get(d.owner)?.variants.map(v => v.variant) : [null];
  if (!variants?.length) return bad();
  return variants.map(variant => ({ key, variant, owner: d.owner, internal: d.internal }));
 }).sort((a,b) => cell(a.key,a.variant).localeCompare(cell(b.key,b.variant),'en'));
 if (!rows.length || new Set(rows.map(r => cell(r.key,r.variant))).size !== rows.length) return bad();
 return rows;
}

/** Do not infer proof of untested parameters or unseen variants from an exact
 * leaf. Count compile, exact and partial separately; counterfactual mock-only
 * receipts must never increase local coverage. Output labels come from the
 * pinned catalogue, never from free text supplied by an observation. */
export function coverageLanes(rows: readonly Decl[]) {
 const by = new Map(rows.map(row => [cell(row.key,row.variant),row]));
 const bins = {local:new Map<string,Set<Outcome>>(),synthetic_parser:new Map<string,Set<Outcome>>()};
 const roots = {local:0,synthetic_parser:0};
 return {
  note(lane: Lane, key: string, variant: string | null, outcome: Outcome) {
   const id=cell(key,variant);
   if (!Object.hasOwn(bins,lane) || !by.has(id) || !['compiled','exact','partial','no_verified_value'].includes(outcome))return bad();
   const outcomes=bins[lane].get(id)??new Set();
   outcomes.add('compiled');outcomes.add(outcome);bins[lane].set(id,outcomes);roots[lane]++;
  },
  summary() {
   const lanes = (lane: Lane) => {
    const seen=bins[lane], list=(which:Outcome)=>rows.filter(r=>seen.get(cell(r.key,r.variant))?.has(which)).map(({key,variant})=>({key,variant}));
    return {observedVisibleRootInstances:roots[lane],compiled:list('compiled'),exact:list('exact'),partial:list('partial'),
      noVerifiedValue:list('no_verified_value'),
      notObservedExactVisible:rows.filter(r=>!r.internal&&!seen.get(cell(r.key,r.variant))?.has('exact')).map(({key,variant})=>({key,variant}))};
   };
   return {local:lanes('local'),synthetic_parser:lanes('synthetic_parser')};
  }
 };
}
let active: ReturnType<typeof coverageLanes> | undefined;
export function beginCoverage() {
 if (active) return bad();
 const rows=declaredRecognitionVariants();
 const bin=active=coverageLanes(rows);
 return {finish(){
  if(active!==bin)return bad(); active=undefined;
  return {registered:{publicSignatures:new Set(rows.filter(r=>!r.internal).map(r=>r.key)).size,
   publicSignaturesAndVariants:rows.filter(r=>!r.internal).length,internalSignatures:new Set(rows.filter(r=>r.internal).map(r=>r.key)).size,
   calculatorOwners:recognitionCalculatorDescriptors().length,calculatorVariants:recognitionCalculatorDescriptors().reduce((n,[,d])=>n+d.variants.length,0)},
   visible:bin.summary()};
 }};
}

/** Called only AFTER test fixture validates HTTP reply, authenticated PostgreSQL
 * journal, genuine delivered stages, source/Plan/result hashes and dispatch count.
 * It cannot import a saved JSON "pass". Partial/unavailable remain distinct. */
export function recordDeliveredCoverage(lane: Lane, stages: readonly RecognitionHttpStageObservation[], staged: NextRecognitionStaged) {
 if(!active||!stages.length)return;
 if(!isDeliveredRecognitionHttpStages(stages))return bad();
 const plan=stages.find(s=>s.stage==='compiled_plan');
 const semantic=stages.find(s=>s.stage===(lane==='local'?'verified_local_semantic':'verified_synthetic_semantic'));
 if(!plan||!semantic)return;
 if(plan.registryHash!==recognitionWire.registryHash||plan.planDigest!==staged.planDigest||!staged.execution)return bad();
 const state=new Map(staged.execution.nodeStates.map(([id,status])=>[id!,status!] as const));
 for(const id of plan.visibleRoots) {
  const step: JsonObject | undefined=plan.plan.steps.find(s=>s.id===id);
  if(!step)continue; // a pruned/blocked root was never compiled into an executable step.
  const node=plan.nodes.find(n=>n.id===id);
  const key=node&&recognitionExecutionKey(node);
  const field=step.action==='read'?'source':step.action==='explain'?'subject':'operation';
  if(!node||!key||!node.visible||step[field]!==key||plan.pruned.includes(id)||plan.blocked.includes(id))return bad();
  const root=staged.execution.outputs.find(r=>r.id===id);
  const required=plan.plan.outputs.filter(r=>r.ref===id).map(r=>r.output);
  if(!root||root.status!==state.get(id)||!required.length||required.length!==root.outputs.length||
      root.outputs.some((o,i)=>o.key!==required[i]))return bad();
  for(const entry of root.outputs) {
   const f=entry.fact;
   if(f.quality!=='unavailable'&&(f.producer!==id||f.output!==entry.key||f.basisDigest!==plan.basisDigest))return bad();
  }
  const exact=root.status==='ok'&&root.outputs.every(o=>o.fact.quality==='exact');
  const anyFact=root.outputs.some(o=>o.fact.quality!=='unavailable');
  active.note(lane,key,node.variant??null,exact?'exact':anyFact?'partial':'no_verified_value');
 }
}
