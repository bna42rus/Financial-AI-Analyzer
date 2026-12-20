/** Independent structural adjudication of protected public 10A observations.
 * The capture already required the real HTTP/DB test observer; this verifies
 * its exact typed structure, not the operator's identity or economic intent. */
import Ajv2020 from 'ajv/dist/2020.js';
import type { AnySchema } from 'ajv';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { maxStatementCoverageDays } from '../../../packages/finance-core/src/statement-coverage.ts';
import { grade10ANativePlan,isNative10ASurface,native10ALeaf } from './recognition-public-10a-native.ts';
import type { Native10AExpected } from './recognition-public-10a-native.ts';
import { grade10ANativeExecutionFact } from './recognition-public-10a-native-facts.ts';
import { recognitionExecutionDescriptors, recognitionExecutionKey, recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonValue } from '../src/analyzer-recognition-wire.ts';
import { isRecognitionLedgerSumMetric } from '../src/analyzer-recognition-read-contract.ts';

export const public10aSchemaPins=Object.freeze({
  semantic: '1a061e00c5ff5334468d113b7e6dd35d6ba52251df09dbf4f3e6362ce2da8df0',
  plan: '2ac4430b29a3a53baa36753c219a613490328c772cef731c4cf30f78a24801ee',
});
type Grade='PASS'|'FAIL'|'NOT_RUN';
type Verdict=Readonly<{semantic_schema:Grade;plan_types_graph:Grade;execution_facts?:Exclude<Grade,'NOT_RUN'>}>;
type RecordLike=Record<string,unknown>;
const obj=(x:unknown):x is RecordLike=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const has=(x:RecordLike,k:string)=>Object.hasOwn(x,k);
const fields=(x:unknown,keys:readonly string[]):x is RecordLike=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>has(x,k));
const flat=(x:readonly unknown[])=>x.every(obj);
const hash=(x:unknown)=>recognitionDigest(x as JsonValue);
const invalid=()=>{throw Error('PUBLIC_10A_SCHEMA_SOURCE_MISMATCH');};

export function public10aStructureValidators(bytes:Readonly<{semantic:Uint8Array;plan:Uint8Array}>) {
  const ajv=new Ajv2020({strictTypes:false,ownProperties:true});
  const read=(name:keyof typeof bytes, runtime:AnySchema)=>{
    const payload=bytes[name];
    if(createHash('sha256').update(payload).digest('hex')!==public10aSchemaPins[name])return invalid();
    const raw=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(payload)) as AnySchema;
    if(hash(raw)!==hash(runtime))return invalid();
    return ajv.compile(raw);
  };
  return Object.freeze({semantic:read('semantic',recognitionWire.semanticSchema),plan:read('plan',recognitionWire.planSchema)});
}
type Validators=ReturnType<typeof public10aStructureValidators>;

const absent:Verdict={semantic_schema:'NOT_RUN',plan_types_graph:'NOT_RUN'};
const execs=new Map(recognitionExecutionDescriptors().filter(d=>d.owner==='ledger'&&!d.internal)
  .map(d=>[recognitionExecutionKey(d.signature), d]));
const sumKey='exec:compute:report:sum',meanKey='exec:compute:report:mean';
const totalKey='report.total';
const signature=(x:RecordLike)=>typeof x.action==='string'&&typeof x.subject==='string'&&typeof x.operation==='string'?
  recognitionExecutionKey({action:x.action,subject:x.subject,operation:x.operation}):null;
const identifier=(x:unknown):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$/u.test(x);
function completePeriod(rows:unknown){
  if(!fields(rows,['field','op','value'])||rows.field!=='period'||rows.op!=='eq'||!fields(rows.value,['start','end']))return false;
  const {start,end}=rows.value;
  if(typeof start!=='string'||typeof end!=='string'||start>='9999-12-31'||start<'0001-01-01'||start>=end)return false;
  try{
    dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});
    const length=(Date.parse(end)-Date.parse(start))/86_400_000;
    return Number.isSafeInteger(length)&&length>0&&length<=maxStatementCoverageDays;
  }catch{return false;}
}

/** Independently re-derive the exact field and output layout for the currently
 * observed direct ledger roots. Other registry operations, context recipes,
 * blocked/pruned graphs, and any real bindings require their own typed oracle. */
function directLedgerSteps(tasks:readonly RecordLike[],nodes:readonly RecordLike[]){
  const steps:RecordLike[]=[],outputs:{ref:string;output:string}[]=[];
  for(const [i,t] of tasks.entries()){
    const n=nodes[i]!, key=signature(t), id=n.id;
    if(key!==sumKey&&key!==meanKey)return null;
    const desc=execs.get(key);
    if(!desc||desc.adapter!=='ledger'||!identifier(id))return false;
    const {id:semanticId,...task}=t;
    if(!fields(task,['action','subject','operation','parameters','conditions'])||!fields(n,
      ['id','action','subject','operation','visible','proof','parameters','conditions','requestedOutputs'])||
      (semanticId===undefined?tasks.length!==1:semanticId!==id)||n.visible!==true||n.proof!=='true'||
      signature(n)!==key||!same(n.parameters,t.parameters)||!same(n.conditions,t.conditions)||
      !fields(n.conditions,['rows'])||!completePeriod(n.conditions.rows))return false;
    const mean=key===meanKey,p=n.parameters,metric=obj(p)?p['analysis.metric']:null;
    // Grouped ledger output has a different terminal selection and result
    // policy. Its schema can be proven, but not this direct leaf's graph.
    if(!mean&&(metric==='expenses'||metric==='income')&&same(p,{'analysis.metric':metric,'analysis.grouping':'category'}))
      return same(n.requestedOutputs,[recognitionResultKey])?null:false;
    if(mean?(!same(p,{'analysis.metric':'expenses','analysis.calendarDailyMean':true})):
        (!isRecognitionLedgerSumMetric(metric)||!same(p,{'analysis.metric':metric})||
           !desc.outputs.some(o=>o.key===totalKey&&o.type==='quantity_from_metric')))return false;
    const output=mean?recognitionResultKey:totalKey;
    if(!same(n.requestedOutputs,[output]))return false;
    steps.push({id,action:'compute',operation:key,inputs:{...(p as RecordLike),rows:n.conditions.rows}});
    outputs.push({ref:id,output});
  }
  return {steps,outputs};
}

/** Missing evidence stays NOT_RUN. Schema-valid wire text is not proof of
 * intent_roles, source_completeness, execution correctness or side effects. */
export function grade10AStructures(input:Readonly<{
  semantic?:unknown;plan?:unknown;stageJournal?:unknown;execution?:unknown;visibleResponse?:unknown;request?:unknown;
}>, validators:Validators,expectedProfile?:Native10AExpected):Verdict {
  const {semantic:s,plan:p,stageJournal:journal,execution,visibleResponse}=input;
  if(s===undefined||p===undefined||execution===undefined||journal===undefined||visibleResponse===undefined)return absent;
  if(!obj(s)||!obj(p)||!obj(journal)||!obj(execution)||!obj(visibleResponse)||!obj(visibleResponse.body)||
    !obj(visibleResponse.body.result)||!obj(journal.publication)||!Array.isArray(journal.outcomes)||!flat(journal.outcomes)||
    !Array.isArray(p.nodes)||!flat(p.nodes))return {semantic_schema:'FAIL',plan_types_graph:'FAIL'};
  if((s.mode!=='standalone'&&s.mode!=='category_groups')||journal.observedLane!=='local')return absent;
  const pub=journal.publication,reply=visibleResponse.body,result=reply.result as RecordLike,nodes=p.nodes;
  const proofRows=s.sourceProofs;
  try {
    if(journal.requestState!=='completed'||result.replayed!==false||result.historical!==false||visibleResponse.httpStatus!==200||
      reply.id!==pub.requestId||s.stage!=='verified_local_semantic'||p.stage!=='compiled_plan'||
      [s,p].some(a=>['requestId','basisDigest','sourceDigest'].some(k=>a[k]!==pub[k]))||
      !obj(p.plan)||p.registryHash!==recognitionWire.registryHash||
      p.planDigest!==pub.planDigest||p.planDigest!==result.planDigest||hash(p.plan)!==p.planDigest||
      hash({reply,staged:{outcomes:journal.outcomes,execution,planDigest:p.planDigest}})!==pub.resultDigest||
      !same(nodes,journal.outcomes.flatMap(o=>Array.isArray(o.nodes)?o.nodes:[]))||
      !Array.isArray(proofRows)||!flat(proofRows)||!proofRows.length||proofRows.length!==nodes.length||
      !same(s.sourceProof,proofRows[0])||!same(p.sourceProof,s.sourceProof)||!same(p.sourceProofs,proofRows)||
      proofRows.some((x,i)=>!same(x.node,nodes[i])))return {semantic_schema:'FAIL',plan_types_graph:'FAIL'};
    if(!validators.semantic(s.semantic)||!obj(s.semantic)||!Array.isArray(s.semantic.tasks)||
       !flat(s.semantic.tasks)||!same(s.semantic.tasks,proofRows.map(r=>r.expectedTask)))
      return {semantic_schema:'FAIL',plan_types_graph:'NOT_RUN'};
    const native=nodes.length===1&&s.semantic.tasks.length===1?native10ALeaf(nodes[0]!):undefined;
    if(Object.keys(s.semantic).length!==1||
       (native?!isNative10ASurface(native,s.semantic.tasks[0]!):s.semantic.tasks.some((t,i)=>signature(t)!==signature(nodes[i]!))))
      return absent;
    const semantic_schema:Grade='PASS';
    if(!Array.isArray(p.bindings)||!Array.isArray(p.blocked)||!Array.isArray(p.pruned))
      return {semantic_schema,plan_types_graph:'FAIL'};
    if(p.bindings.length||p.blocked.length||p.pruned.length||
       journal.outcomes.some(o=>o.status!=='semantic_ready'&&o.status!=='interpreted_needs_compilation'))
      return {semantic_schema,plan_types_graph:'NOT_RUN'};
    if(native){
      if(!validators.plan(p.plan))return {semantic_schema,plan_types_graph:'FAIL'};
      if(execution.status!=='ok'||result.status!=='ok'||result.historical!==false)return {semantic_schema,plan_types_graph:'NOT_RUN'};
      let facts: {execution_facts?:Exclude<Grade,'NOT_RUN'>}={};
      const gradeFacts=s.mode==='standalone'&&journal.observedCallReceipts===0&&journal.observedReservations===0&&result.understandingCalls===0;
      const plan_types_graph=grade10ANativePlan({entry:native,task:s.semantic.tasks[0]!,node:nodes[0]!,
        proof:proofRows[0]!,request:input.request,published:pub,plan:p,execution,answer:reply.answer,expected:expectedProfile},
        gradeFacts?(owner,params,actual,expected)=>{
          const status=grade10ANativeExecutionFact(owner,params,actual,expected);
          if(status!=='NOT_RUN')facts={execution_facts:status};
        }:undefined);
      return {semantic_schema,plan_types_graph,...facts};
    }
    const expected=directLedgerSteps(s.semantic.tasks,nodes);
    if(expected===null)return {semantic_schema,plan_types_graph:'NOT_RUN'};
    if(!expected||!validators.plan(p.plan)||!same(p.plan,expected)||
       !same(p.visibleRoots,expected.outputs.map(o=>o.ref))||new Set(expected.outputs.map(o=>o.ref)).size!==expected.outputs.length||
       !Array.isArray(execution.nodeStates)||!Array.isArray(execution.outputs)||!flat(execution.outputs)||
       execution.nodeStates.length!==expected.outputs.length||execution.outputs.length!==expected.outputs.length)
      return {semantic_schema,plan_types_graph:'FAIL'};
    for(const [i,want] of expected.outputs.entries()){
      const r=execution.outputs[i]!,state=execution.nodeStates[i];
      if(r.id!==want.ref||!same(state,[r.id,r.status])||!Array.isArray(r.outputs)||r.outputs.length!==1||
         !obj(r.outputs[0])||r.outputs[0].key!==want.output||!obj(r.outputs[0].fact))
        return {semantic_schema,plan_types_graph:'FAIL'};
      const f=r.outputs[0].fact,n=nodes[i]!;
      if(f.quality==='unavailable')return {semantic_schema,plan_types_graph:'NOT_RUN'};
      if((f.quality!=='exact'&&f.quality!=='partial')||r.status!==(f.quality==='exact'?'ok':'partial')||
        f.producer!==want.ref||f.output!==want.output||f.basisDigest!==pub.basisDigest||!obj(f.provenance)||
        f.provenance.owner!=='ledger'||f.provenance.stepId!==want.ref||f.provenance.planDigest!==p.planDigest||
        f.provenance.basisDigest!==pub.basisDigest||f.provenance.registryHash!==p.registryHash||
        f.provenance.metric!==(n.parameters as RecordLike)['analysis.metric']||
        !same(f.provenance.period,((n.conditions as RecordLike).rows as RecordLike).value)||
        f.type!==(want.output===totalKey?'money':'display_result')||
        f.role!==(want.output===totalKey?'money':'display')||
        f.referenceEligible!==(want.output===totalKey&&f.quality==='exact'))
        return {semantic_schema,plan_types_graph:'FAIL'};
    }
    const status=execution.outputs.some(r=>r.status==='partial')?'partial':'ok';
    if(execution.status!==status||result.status!==status)return {semantic_schema,plan_types_graph:'FAIL'};
    return {semantic_schema,plan_types_graph:'PASS'};
  }catch{return {semantic_schema:'FAIL',plan_types_graph:'FAIL'};}
}
