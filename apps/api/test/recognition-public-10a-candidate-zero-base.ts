import {isDeepStrictEqual as same} from 'node:util';
import type {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
type Evidence=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>['evidence'];
export const literalZeroBaseDiagnosticLane='LOCAL_ZERO_BASE_HTTP_DIAGNOSTIC_ONLY';

// Independent checker for the public single-turn component. It does not import
// the production grammar, renderer or calculator and never loads expectations.
const literal=/^(?:рост|изменение) с 0 до (0|[1-9][0-9]{0,11}) (?:рублей|рубля|рубль|₽) в процентах[.?!]?$(?![\s\S])/iu;
export function publicCandidateLiteralZeroBase(text:string){
 const m=text.length<=110?literal.exec(text):null;
 if(!m)return null;
 return {endRubles:m[1]!,absoluteMinor:String(BigInt(m[1]!)*100n)};
}

export function inspectPublicCandidateLiteralZeroBase(text:string,evidence:Evidence,effectsCaptured:boolean){
 const expected=publicCandidateLiteralZeroBase(text),{request,stageJournal,plan,semantic,execution,visibleResponse:{body}}=evidence;
 if(!expected||!execution||!plan||!semantic||!stageJournal.localRouteTrace)return 'TYPED_ZERO_BASE_EVIDENCE_NOT_CAPTURED' as const;
 const {report}=body.answer,[money,relative]=execution.outputs,[abs,rel]=plan.plan.steps;
 if(!effectsCaptured||request.text!==text||body.result.status!=='partial'||body.result.understandingCalls!==0||body.answer.mode!=='deterministic'||
  evidence.selectionCoverage||!abs||!rel||!money||!relative||execution.outputs.length!==2||plan.bindings.length||plan.plan.steps.length!==2||
  !same(plan.plan.outputs,[{ref:abs.id,output:'result.display'},{ref:rel.id,output:'result.display'}])||
  !same(execution.metrics,{invocations:2,materializations:0})||!same(execution.nodeStates,[[abs.id,'ok'],[rel.id,'unavailable']])||
  !same(semantic.semantic.tasks.map(row=>row.operation),['financial_expression','financial_expression'])||
  abs.operation!=='exec:compute:financial_concept:financial_expression'||rel.operation!==abs.operation||
  money.id!==abs.id||relative.id!==rel.id||money.status!=='ok'||relative.status!=='unavailable'||
  !same(relative.outputs,[{key:'result.display',fact:{quality:'unavailable',reason:'CUSTOM_FORMULA_ZERO_DENOMINATOR'}}])||
  money.outputs.length!==1||money.outputs[0]?.key!=='result.display'||report?.sections.length!==2||
  report.sections[1]?.error?.code!=='UNAVAILABLE'||Object.hasOwn(report.sections[1],'calculation'))return 'TYPED_ZERO_BASE_EVIDENCE_DISAGREES' as const;
 const share=money.outputs[0].fact,calculation=report.sections[0]?.calculation;
 if(share.quality!=='exact'||share.type!=='display_result'||share.referenceEligible!==false||share.provenance.owner!=='financial_expression'||
  !calculation||calculation.kind!=='financial_expression'||!same(calculation,share.value)||!('metrics'in calculation)||
  calculation.metrics.length!==1||calculation.metrics[0]?.metricId!=='formula_money'||calculation.metrics[0].unit!=='money'||
  calculation.metrics[0].value!==expected.absoluteMinor)return 'TYPED_ZERO_BASE_EVIDENCE_DISAGREES' as const;
 const a=abs.inputs,b=rel.inputs;
 if(!a||typeof a!=='object'||Array.isArray(a)||!b||typeof b!=='object'||Array.isArray(b))
  return 'TYPED_ZERO_BASE_EVIDENCE_DISAGREES' as const;
 const absInput=a['formula.variables'],relInput=b['formula.variables'];
 if(!Array.isArray(absInput)||absInput.length!==2||!same(absInput,relInput)||
  !same(absInput.map(v=>v&&typeof v==='object'&&!Array.isArray(v)?[v['formula.variables.unit'],v['formula.variables.value']]:null),
   [['money','0'],['money',expected.endRubles]])||a['formula.expression']!=='b-a'||b['formula.expression']!=='(b-a)/a'||
  b['formula.outputUnit']!=='percent')return 'TYPED_ZERO_BASE_EVIDENCE_DISAGREES' as const;
 return 'EXACT_ABSOLUTE_AND_UNDEFINED_RELATIVE_NOT_GRADED' as const;
}
