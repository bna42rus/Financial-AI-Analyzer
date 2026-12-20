/** A small, independent diagnostic for a complete literal share question.
 * The source is not an oracle entry; only the unchanged utterance is sent to
 * the API. This verifies a captured signed result, never grades 10A. */
import {isDeepStrictEqual as same} from 'node:util';
import type {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';

type Evidence=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>['evidence'];
export const literalPercentDiagnosticLane='LOCAL_LITERAL_PERCENT_HTTP_DIAGNOSTIC_ONLY';
const literal=/^(?:посчитай|рассчитай) (0|[1-9][0-9]{0,2})% от (0|[1-9][0-9]{0,12}) (?:рублей|рубля|рубль|₽)[.?!]?$(?![\s\S])/iu;
export function publicCandidateLiteralPercent(source:string){
 const row=source.length<=96?literal.exec(source):null;
 if(!row)return null;
 const percent=row[1]!,rubles=row[2]!,rate=BigInt(percent);
 if(rate>100n)return null;
 const minor=BigInt(rubles)*100n;
 // Whole RUB and a whole percent make the product integral in kopecks.
 return {percent,rubles,baseMinor:String(minor),shareMinor:String(minor*rate/100n)};
}

export function inspectPublicCandidateLiteralPercent(source:string,evidence:Evidence,effectsCaptured:boolean){
 return inspectBoundPercentage(source,evidence,effectsCaptured,publicCandidateLiteralPercent(source),false);
}

// Independent checker for the public whole-unit dialogue slice. It receives
// both unchanged utterances after publication; neither is rewritten into a
// server request, and the archive oracle is not loaded by this function.
export function inspectPublicCandidateSameBasePercent(original:string,edit:string,evidence:Evidence,effectsCaptured:boolean,priorBound:boolean){
 const prior=publicCandidateLiteralPercent(original),m=/^(?:а )?теперь (0|[1-9][0-9]{0,2})% от (?:той же|этой же|прежней|исходной) (?:суммы|базы)[.?!]?$(?![\s\S])/iu.exec(edit);
 if(!prior||!m||BigInt(m[1]!)>100n)return null;
 if(!priorBound)return 'ORIGINAL_BASE_PREDECESSOR_NOT_BOUND' as const;
 return inspectBoundPercentage(edit,evidence,effectsCaptured,{...prior,percent:m[1]!,shareMinor:String(BigInt(prior.baseMinor)*BigInt(m[1]!)/100n)},true);
}
function inspectBoundPercentage(source:string,evidence:Evidence,effectsCaptured:boolean,expected:ReturnType<typeof publicCandidateLiteralPercent>,typed:boolean){
 const {execution,plan,semantic,stageJournal,request,visibleResponse,selectionCoverage}=evidence;
 if(!expected||!execution||!plan||!semantic||!stageJournal.localRouteTrace)
  return 'TYPED_LITERAL_EVIDENCE_NOT_CAPTURED' as const;
 const {answer,result}=visibleResponse.body;
 const root=execution.outputs[0],entry=root?.outputs[0],fact=entry?.fact;
 const id=root?.id;
 const step={id,action:'compute',operation:'exec:compute:financial_concept:percentage',
  inputs:{'scenario.base':expected.baseMinor,'scenario.percent':expected.percent}};
 if(!effectsCaptured||request.text!==source||selectionCoverage||!root||!entry||!id||result.status!=='ok'||
  execution.status!=='ok'||execution.outputs.length!==1||root.status!=='ok'||root.outputs.length!==(typed?2:1)||
  !same(execution.nodeStates,[[id,'ok']])||!same(execution.metrics,{invocations:1,materializations:0})||
  !same(plan.plan,{steps:[step],outputs:(typed?[recognitionResultKey,'percentage.share']:[recognitionResultKey]).map(output=>({ref:id,output}))})||
  entry.key!==recognitionResultKey||!fact||fact.quality!=='exact'||fact.type!=='display_result'||
  fact.role!=='display'||fact.referenceEligible!==false||fact.provenance.owner!=='percentage'||
  fact.provenance.locator!=='native_result'||!same(fact.provenance.sourceReceipts,[])||
  answer.mode!=='deterministic'||!same(answer.calculation,fact.value)||
  ['query','proposal','widget','report'].some(k=>Object.hasOwn(answer,k)))
  return 'TYPED_LITERAL_EVIDENCE_DISAGREES' as const;
 if(typed){
  const scalar=root.outputs[1]?.fact;
  if(root.outputs[1]?.key!=='percentage.share'||!scalar||scalar.quality!=='exact'||scalar.type!=='money'||scalar.role!=='money'||
   !scalar.referenceEligible||scalar.value!==expected.shareMinor||scalar.provenance.owner!=='percentage'||
   scalar.provenance.unit!=='RUB'||scalar.provenance.locator!=='metric:share')
   return 'TYPED_LITERAL_EVIDENCE_DISAGREES' as const;
 }
 const calculation=answer.calculation;
 if(!calculation||calculation.kind!=='percentage'||!('metrics'in calculation)||
  !same(calculation.input,{kind:'percentage',baseRubles:expected.rubles,percent:expected.percent})||
  calculation.metrics.length!==2||calculation.metrics[0]?.unit!=='money'||calculation.metrics[0].value!==expected.baseMinor||
  calculation.metrics[1]?.unit!=='money'||calculation.metrics[1].metricId!=='share'||calculation.metrics[1].value!==expected.shareMinor)
  return 'TYPED_LITERAL_EVIDENCE_DISAGREES' as const;
 return 'SOURCE_AND_SIGNED_MINOR_UNITS_AGREE_NOT_GRADED' as const;
}
