import { isDeepStrictEqual } from 'node:util';
import { proveExpressionDefinition } from '../../../packages/analyzer/src/next/financial-expression.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-next-store.ts';
import { invokeRecognitionCalculatorDisplay } from './analyzer-recognition-calculators.ts';
import { recognitionCalculatorDescriptors, recognitionExecutionKey, recognitionLeafSignature,
  recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { compileRecognitionPlan, RecognitionExecution, SealedRecognitionPlan, VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { recognitionSlotLayout } from './analyzer-recognition-slots.ts';
import type { RegistrySlot } from './analyzer-recognition-slots.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue, RecognitionSemantic } from './analyzer-recognition-wire.ts';

type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Obligation=Coverage['obligations'][number];
type Span=Readonly<{start:number;end:number}>;
type BoundFormulaVariable=Readonly<{ref:string;output:string}>;
type BindFormulaVariable=(sourceValue:Span,unit:string,index:number)=>BoundFormulaVariable|null;
type FormulaProof=Readonly<{status:'proven';mode:'standalone';frame:RecognitionSourceFrame;expectedTask:JsonObject;
  semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[]}>;
type PlanProof=Parameters<typeof compileRecognitionPlan>[1];
type Receipt=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
const owner='financial_expression';
const leaf=recognitionLeafSignature(owner), key=recognitionExecutionKey(leaf);
const layout=recognitionCalculatorDescriptors().find(([name])=>name===owner)?.[1].variants.find(v=>v.variant==='registered')?.input;
if(!layout)throw new TypeError('ANALYZER_FORMULA_REGISTRY_INVALID');
const witnesses=new WeakMap<FormulaProof,RecognitionExtractionSource>();
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
const domainErrors=new Set(['CALCULATOR_INPUT_INVALID','CUSTOM_FORMULA_ZERO_DENOMINATOR','CUSTOM_FORMULA_DIMENSION_MISMATCH']);
const unresolved=(reason:string)=>({status:'unresolved' as const,reason});
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const form=(a:RecognitionSourceFrame,b:RecognitionSourceFrame)=>a.requestId===b.requestId&&a.sourceDigest===b.sourceDigest&&a.basisDigest===b.basisDigest;

function slot(parent:RegistrySlot,name:string){
  const found=recognitionSlotLayout(parent).find(g=>!g.indexed&&g.members.length===1&&g.members[0]!.name===name);
  if(!found)throw new TypeError('ANALYZER_FORMULA_REGISTRY_INVALID');
  return {key:found.key,shape:found.members[0]!.schema};
}
const fields={name:slot(layout,'formulaName'),expression:slot(layout,'formulaExpression'),
  list:slot(layout,'formulaVariables'),output:slot(layout,'formulaOutput')};
const elem=fields.list.shape.items;
if(!elem)throw new TypeError('ANALYZER_FORMULA_REGISTRY_INVALID');
const members={key:slot(elem,'key'),label:slot(elem,'label'),unit:slot(elem,'unit'),value:slot(elem,'value')};
const memberNames=['key','label','unit','value'] as const;
function at(root:JsonObject,path:readonly (string|number)[]):JsonValue|undefined{
  let value:JsonValue|undefined=root;
  for(const name of path){
    if(value===null||typeof value!=='object'||!Object.hasOwn(value,name))return undefined;
    value=Array.isArray(value)?typeof name==='number'?value[name]:undefined:value[name];
  }
  return value;
}

/** One fully explicit typed formula. Math tokens and annotations are parsed by
 * the native expression grammar: they cannot authorize scope or resolve names
 * in accounts/ledger/history. No model edit is applied to any formula field. */
export function bindRecognitionFormula(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,
 extent?:Span&{id:string},bindVariable?:BindFormulaVariable){
  if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
    !recognitionHasUnfilteredLedgerScope(basis))return unresolved('unavailable_formula_basis');
  try{
    const e=source.evidence,{start,end,id}=extent??{start:0,end:e.text.length,id:'formula'};
    if(e.incomplete.length||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>e.text.length||end<=start)
      return unresolved('unproved_formula_extent');
    budget.tick(end-start+e.lexical.length);
    const references=new Map<number,BoundFormulaVariable>();
    const definition=proveExpressionDefinition(e.text.slice(start,end),bindVariable&&((variable,span,index)=>{
      const link=bindVariable({start:start+span.start,end:start+span.end},variable.unit,index);
      if(!link)return false;
      references.set(index,link);return true;
    }));
    const intent=definition?.spans.intent;
    // The local grammar supplies mathematical ownership; the active dictionary
    // must independently seal the exact arithmetic intent. A leading "объясни
    // и посчитай" is two actions, not a pure calculation for this lane.
    if(!definition||!intent||!e.lexical.some(x=>x.kind==='action'&&x.key==='compute'&&!x.quoted&&
      x.start===start+intent.start&&x.end===start+intent.end))
      return unresolved('unproved_formula_definition');
    const {input,spans,assignments}=definition, entries:Obligation[]=[];
    const add=(path:(string|number)[],value:JsonValue,span:Span,role:string,unit:string|null=null,kind:Obligation['atom']['kind']='parameter')=>{
      entries.push({id:id+':'+entries.length,atom:{branch:id,owner,kind,path,normalized:value,role,unit,polarity:'positive',scope:'hypothetical'},
        start:start+span.start,end:start+span.end});
    };
    add(['action'],leaf.action,intent,'arithmetic_calculation',null,'intent');
    add(['subject'],leaf.subject,spans.operation,'typed_subject',null,'subject');
    add(['operation'],leaf.operation!,spans.operation,'registry_operation',null,'operation');
    const parameters:JsonObject={[fields.name.key]:input.formulaName,[fields.expression.key]:input.formulaExpression};
    add(['parameters',fields.name.key],input.formulaName,spans.name,fields.name.key);
    add(['parameters',fields.expression.key],input.formulaExpression,spans.expression,fields.expression.key);
    const variables:JsonObject[]=[];
    for(const [index,{variable,spans,reference}] of assignments.entries()){
      const row:JsonObject={};
      for(const field of memberNames){
        const span=spans[field], member=members[field].key;
        const ref=reference&&field==='value'?references.get(index):undefined;
        const value=ref?{...ref}:variable[field];
        if(!span||value===undefined)return unresolved('missing_formula_variable');
        // The native grammar has verified this decimal exactly. The C04
        // dependent-decimal wire codec requires its canonical non-padded form.
        const canonical=field==='value'&&typeof value==='string'?value.replace(/(\.\d*?[1-9])0+$/u,'$1').replace(/\.0+$/u,'').replace(/^-0$/u,'0'):value;
        row[member]=canonical;
        add(['parameters',fields.list.key,index,member],canonical,span,member,field==='value'||field==='unit'?variable.unit:null,
          ref?'reference':'parameter');
      }
      variables.push(row);
    }
    parameters[fields.list.key]=variables;
    if(input.formulaOutput&&spans.output){
      parameters[fields.output.key]=input.formulaOutput;
      add(['parameters',fields.output.key],input.formulaOutput,spans.output,fields.output.key);
    }
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...leaf,parameters}]}));
    const node:VerifiedRecognitionNode={id,...leaf,visible:true,variant:'registered',proof:'true',parameters};
    const proof:FormulaProof=freezeRecognitionValue({status:'proven',mode:'standalone',frame:source.frame,
      expectedTask:semantic.tasks[0]!,semantic,node,obligations:entries});
    witnesses.set(proof,source);
    if(!verifyRecognitionFormulaCandidate(proof,proof.expectedTask,budget)){witnesses.delete(proof);return unresolved('unproved_formula_coverage');}
    return proof;
  }catch(error){
    if(error instanceof RecognitionWorkLimit)return unresolved('work_limit');
    if(error instanceof TypeError&&error.message==='ANALYZER_SEMANTIC_SCHEMA_INVALID')return unresolved('invalid_formula_semantic');
    throw error;
  }
}
export function verifyRecognitionFormulaCandidate(proof:FormulaProof,candidate:JsonObject,budget:RecognitionWorkBudget){
  const source=witnesses.get(proof);if(!source||!isIssuedRecognitionExtractionSource(source))return false;
  try{
    const payload=JSON.stringify({tasks:[candidate]});budget.tick(payload.length);
    const actual=decodeRecognitionSemantic(payload).tasks[0]!;
    if(!isDeepStrictEqual(actual,proof.expectedTask))return false;
    const claims=proof.obligations.map(o=>({occurrence:o.id,
      atom:{...o.atom,normalized:at(actual,o.atom.path)!},sourceObligations:[o.id]}));
    return compareRecognitionCoverage({original:source.evidence.text,obligations:proof.obligations,claims,
      origins:[],issues:[],hard,grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof==='true';
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return false;throw error;}
}

type Ports=Pick<PlanProof,'verifyNode'|'verifyBinding'>&Pick<RecognitionPlanPorts,'invoke'|'verifyResult'|'verifyOutput'|
  'verifyIndependentOutput'|'validateMaterialized'|'verifyResultBinding'|'materialize'>;
const nativeDescriptor=(d:RecognitionExecution)=>d.key===key&&d.owner===owner&&d.adapter==='calculator';
const mapWire=(value:unknown,budget:RecognitionWorkBudget):JsonValue=>{
  budget.tick();
  if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isSafeInteger(value))return value;
  if(Array.isArray(value))return value.map(v=>mapWire(v,budget));
  if(obj(value))return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,mapWire(v,budget)]));
  throw new TypeError('ANALYZER_FORMULA_NON_WIRE_OUTPUT');
};
/** Request-local native display-only lane. On undefined math, no value or
 * derived reference is certified. The outer coordinator owns access, lease
 * and publication, not this source/math helper. */
export function recognitionFormulaPorts(proofs:readonly FormulaProof[],planNodes?:readonly VerifiedRecognitionNode[]):Ports{
  const source=proofs[0]&&witnesses.get(proofs[0]);
  if(!source||!isIssuedRecognitionExtractionSource(source)||proofs.some(proof=>witnesses.get(proof)!==source))
    throw new TypeError('ANALYZER_UNISSUED_FORMULA');
  return recognitionFormulaGraphPorts(source,proofs.map(proof=>proof.node),(node,budget)=>{
    const proof=proofs.find(proof=>isDeepStrictEqual(proof.node,node));
    return !!proof&&verifyRecognitionFormulaCandidate(proof,proof.expectedTask,budget);
  },planNodes);
}

/** The registered expression adapter, not an authority to accept arbitrary
 * values. Each caller must supply a live, whole-source C04 verifier and all
 * independently proved nodes. Inputs and outputs are still sealed by C09. */
export function recognitionFormulaGraphPorts(source:RecognitionExtractionSource,nodes:readonly VerifiedRecognitionNode[],
 verify:(node:VerifiedRecognitionNode,budget:RecognitionWorkBudget)=>boolean,planNodes=nodes):Ports{
  if(!isIssuedRecognitionExtractionSource(source)||!nodes.length||new Set(planNodes.map(n=>n.id)).size!==planNodes.length||
    !isDeepStrictEqual(planNodes.filter(n=>recognitionExecutionKey(n)===key),nodes))
    throw new TypeError('ANALYZER_UNISSUED_FORMULA');
  const authored=freezeRecognitionValue(structuredClone(nodes));
  const expectedPlanNodes=freezeRecognitionValue(structuredClone(planNodes));
  const formulaIds=new Set(authored.map(node=>node.id));
  const formulaOutputs=authored.map(node=>({ref:node.id,output:recognitionResultKey}));
  const compiled=new WeakMap<SealedRecognitionPlan,Map<string,Receipt>>();
  const verified=new WeakMap<Receipt,SealedRecognitionPlan>();
  const live=(f:RecognitionSourceFrame)=>isIssuedRecognitionExtractionSource(source)&&form(f,source.frame);
  const scope=(plan:SealedRecognitionPlan)=>live(plan)&&isDeepStrictEqual(plan.nodes,expectedPlanNodes)&&
    plan.bindings.length===0&&isDeepStrictEqual(plan.visibleRoots,expectedPlanNodes.map(n=>n.id))&&
    isDeepStrictEqual(plan.plan.outputs.filter(row=>typeof row.ref==='string'&&formulaIds.has(row.ref)),formulaOutputs);
  function stepOK(step:JsonObject,d:RecognitionExecution,plan:SealedRecognitionPlan){
    const sealed=plan.plan.steps.find(row=>row.id===step.id),node=authored.find(n=>n.id===step.id);
    return scope(plan)&&!!sealed&&!!node&&isDeepStrictEqual(step,sealed)&&recognitionStepDescriptor(plan,sealed)===d&&nativeDescriptor(d)&&
      step.operation===key&&obj(step.inputs)&&isDeepStrictEqual(step.inputs,node.parameters);
  }
  const reject=async()=>false;
  return {
    async verifyNode(node,d,frame,budget){return live(frame)&&nativeDescriptor(d)&&authored.some(n=>isDeepStrictEqual(n,node))&&verify(node,budget);},
    verifyBinding:reject, verifyResultBinding:reject, verifyIndependentOutput:reject,
    async materialize(){throw new TypeError('ANALYZER_FORMULA_REFERENCE_UNSUPPORTED');},
    async validateMaterialized(step,d,sources,plan){return sources.length===0&&stepOK(step,d,plan);},
    async invoke(step,d,sources,plan,budget){
      const stepId=String(step.id);
      if(sources.length||!stepOK(step,d,plan)||compiled.get(plan)?.has(stepId))throw new TypeError('ANALYZER_FORMULA_EXECUTION_MISMATCH');
      const issued={stepId,executionKey:key,basisDigest:plan.basisDigest};
      let receipt:Receipt;
      try{
        const {result,text}=invokeRecognitionCalculatorDisplay(key,'registered',step.inputs as JsonObject,budget);
        if(result.kind!==owner||result.input.kind!==owner)throw new TypeError('ANALYZER_FORMULA_OWNER_MISMATCH');
        receipt={...issued,status:'ok',outputs:{[recognitionResultKey]:{quality:'exact',type:'display_result',role:'display',
          referenceEligible:false,value:mapWire(result,budget),provenance:{...source.frame,planDigest:plan.planDigest,
            registryHash:plan.registryHash,inputDigest:recognitionDigest(step),owner,locator:'native_result',renderedText:text}}}};
      }catch(error){
        if(!(error instanceof TypeError)||!domainErrors.has(error.message))throw error;
        receipt={...issued,status:'unavailable',outputs:{[recognitionResultKey]:{quality:'unavailable',reason:error.message}}};
      }
      const result=freezeRecognitionValue(receipt),rows=compiled.get(plan)??new Map<string,Receipt>();
      rows.set(stepId,result);compiled.set(plan,rows);return result;
    },
    async verifyResult(result,input,d,plan){
      if(!stepOK(input,d,plan)||!isDeepStrictEqual(compiled.get(plan)?.get(String(input.id)),result))return false;
      verified.set(result,plan);return true;
    },
    async verifyOutput(fact,descriptor,result,d,plan){
      return live(plan)&&nativeDescriptor(d)&&verified.get(result)===plan&&descriptor.key===recognitionResultKey&&
        descriptor.type==='display_result'&&result.outputs[descriptor.key]===fact&&fact.role==='display'&&
        !fact.referenceEligible&&fact.provenance.owner===owner;
    },
  };
}
