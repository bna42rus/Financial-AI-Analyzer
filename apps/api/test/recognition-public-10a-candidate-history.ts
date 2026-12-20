import {isDeepStrictEqual as same} from 'node:util';
import type {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {publicCandidateLiteralPercent} from './recognition-public-10a-candidate-percent.ts';
type Evidence=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>['evidence'];
const rate=/^(?:а )?теперь (0|[1-9][0-9]{0,2})% от той же суммы[.?!]?$(?![\s\S])/iu;
const subtraction=/^от результата вычти (0|[1-9][0-9]{0,11}) (?:рублей|рубля|рубль|₽)[.?!]?$(?![\s\S])/iu;
const rub=(minor:bigint)=>String(minor/100n)+(minor%100n===0n?'':'.'+String(minor%100n).padStart(2,'0').replace(/0$/u,''));
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);

/** A measurement of the actual original three-turn evidence, not the oracle.
 * The application was already sent the whole utterances in original order. */
export function inspectPublicCandidateHistoryDifference(texts:readonly string[],e:Evidence,effects:boolean,priorBound:boolean){
 const [first,second,third]=texts;
 const literal=first&&publicCandidateLiteralPercent(first), percent=second&&rate.exec(second), minus=third&&subtraction.exec(third);
 if(!literal||!percent||!minus||BigInt(percent[1]!)>100n)return null;
 const share=BigInt(literal.baseMinor)*BigInt(percent[1]!)/100n,deduct=BigInt(minus[1]!)*100n;
 const {request,visibleResponse:{body},stageJournal,plan,semantic,execution}=e;
 const [pin,step]=plan?.plan.steps??[],[output]=execution?.outputs??[];
 const b=plan?.bindings[0],params=semantic?.semantic.tasks[0]?.parameters,a=step?.inputs,result=body.answer.calculation;
 const source=rec(params)?params['formula.operandA']:undefined;
 if(!effects||!priorBound||request.text!==third||!stageJournal.localRouteTrace||stageJournal.observedCallReceipts||stageJournal.observedReservations||
  body.result.status!=='ok'||body.result.understandingCalls!==0||body.answer.mode!=='deterministic'||
  !pin||pin.action!=='read'||pin.source!=='exec:read:report:history_pin'||pin.inputs!==undefined||
  !step||step.action!=='compute'||step.operation!=='exec:compute:financial_concept:custom_formula_money'||!rec(a)||
  plan?.plan.steps.length!==2||plan.bindings.length!==1||!same(plan.plan.outputs,[{ref:step.id,output:'result.display'}])||
  !same(source,{ref:'h1',output:'percentage.share'})||!same(a['formula.operandA'],{ref:pin.id,output:'history.value'})||
  a['formula.operation']!=='difference'||a['formula.operandB']!==String(deduct)||!b||b.producer!==pin.id||b.consumer!==step.id||
  b.output!=='history.value'||!same(b.path,['inputs','formula.operandA'])||!same(execution?.metrics,{invocations:2,materializations:1})||
  execution?.outputs.length!==1||output?.outputs.length!==1||output.id!==step.id||output.status!=='ok'||
  output.outputs[0]?.key!=='result.display'||output.outputs[0].fact.quality!=='exact'||output.outputs[0].fact.referenceEligible||
  !same(result,output.outputs[0].fact.value)||!result||result.kind!=='custom_formula_money'||!('metrics'in result)||
  !same(result.input,{kind:'custom_formula_money',formulaName:'Разница',formulaOperation:'difference',operandARubles:rub(share),
    operandBRubles:rub(deduct)})||result.metrics[0]?.unit!=='money'||result.metrics[0]?.value!==String(share-deduct))
  return 'TYPED_PREVIOUS_SHARE_DIFFERENCE_DISAGREES' as const;
 return 'TYPED_PREVIOUS_SHARE_AND_SIGNED_MINOR_UNITS_AGREE_NOT_GRADED' as const;
}
