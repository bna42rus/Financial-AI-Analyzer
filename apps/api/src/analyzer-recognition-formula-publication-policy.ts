import { exactExpressionReference } from '../../../packages/analyzer/src/next/financial-expression.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { NextRecognitionStaged } from './analyzer-next-store.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

export const formulaMoneyReferencePolicy='exact-nonnegative-minor/1';
const money='financial_expression.formula_money';
const record=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);

// Read policy for an ALREADY authenticated C10 publication. No SQL, raw
// request reinterpretation, provider, financial reread, consumer invocation,
// publication or mutation. Only a visibly materialized consumer can have
// disclosed an old rounded source. A blocked sibling is not such evidence.
export function currentFormulaMoneyPublication(staged:NextRecognitionStaged):boolean{
 const run=staged.execution;
 if(!run?.metrics.materializations)return true;
 const visible=new Map(run.outputs.map(row=>[row.id,row]));
 const needed=new Map<string,(readonly JsonValue[])[]>();
 for(const o of staged.outcomes)for(const n of o.nodes??[]){
  const params=n.parameters;
  if(!params)continue;
  const displayed=visible.get(n.id)?.outputs.find(o=>o.key===recognitionResultKey)?.fact;
  if(!displayed||displayed.quality==='unavailable')continue;
  // These are the C04 destinations of this output, never the description or
  // a label from the user. Match the exact registered result type.
  const cells: (JsonValue|undefined)[]=[params['scenario.base'],params['savings.initialCapital']];
  const vars=params['formula.variables'];
  if(Array.isArray(vars))for(const v of vars)if(record(v))cells.push(v['formula.variables.value']);
  for(const cell of cells)if(record(cell)&&cell.output===money){
   if(typeof cell.ref!=='string'||displayed.provenance.owner!==n.operation||
    !Array.isArray(displayed.provenance.sourceReceipts)||!displayed.provenance.sourceReceipts.length)return false;
   let consumers=needed.get(cell.ref);if(!consumers)needed.set(cell.ref,consumers=[]);
   consumers.push(displayed.provenance.sourceReceipts);
  }
 }
 for(const [id,consumers] of needed){
  const fact=visible.get(id)?.outputs.find(o=>o.key===recognitionResultKey)?.fact;
  if(!fact||fact.quality!=='exact'||fact.provenance.owner!=='financial_expression'||
   fact.provenance.stepId!==id||fact.provenance.locator!=='native_result'||!record(fact.value)||
   fact.value.kind!=='financial_expression'||!Array.isArray(fact.value.metrics))return false;
  const metrics=fact.value.metrics.filter(m=>record(m)&&m.metricId==='formula_money');
  const metric=metrics[0];
  if(metrics.length!==1||!record(metric)||metric.unit!=='money'||typeof metric.value!=='string'||
   !/^(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(metric.value))return false;
  if(Object.hasOwn(fact.provenance,'formulaMoneyReference')){
   const proof=fact.provenance.formulaMoneyReference;
   if(!record(proof)||proof.version!==formulaMoneyReferencePolicy||proof.minor!==metric.value)return false;
  }else{
   // The old MAC proves the content, not whether the then-writer rounded
   // before transferring the value. Check just this producer's signed,
   // materialized mathematical input against the original stored metric.
   try{const exact=exactExpressionReference(fact.value.input);
    if(exact?.unit!=='money'||exact.value!==metric.value)return false;
   }catch(e){if(e instanceof TypeError)return false;throw e;}
  }
  // Match the exact previously consumed C09 scalar rather than assuming
  // any nonempty sourceReceipts list is the relevant connection.
  const {formulaMoneyReference:_version, ...provenance}=fact.provenance;
  const receipt=recognitionDigest({quality:'exact',value:metric.value,type:'money',role:'money',referenceEligible:true,
   provenance:{...provenance,locator:'metric:formula_money',unit:'RUB',encoding:'minor_integer_string'},
   producer:id,output:money,basisDigest:fact.basisDigest});
  if(!consumers.every(digests=>digests.includes(receipt)))return false;
 }
 return true;
}
