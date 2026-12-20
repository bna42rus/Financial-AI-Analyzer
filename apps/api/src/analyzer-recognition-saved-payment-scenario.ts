import type { PoolClient } from 'pg';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { invokeRecognitionCalculator } from './analyzer-recognition-calculators.ts';
import { proveSelectedSavedPaymentPlanScenarioSource } from './analyzer-recognition-cash-schedule-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { recognitionNativeCalculator } from './analyzer-recognition-native-calculators.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import { nextPublicationSessionGuard } from './analyzer-next-session-latch.ts';
import { financialTimezone } from './finance-profile.ts';
import { lockExistingFinanceWorkspace } from './finance.ts';
import { readBoundedPaymentScenarioWindow } from './payment-plan.ts';

// A non-publishable witness: no registered saved-plan C04/C09 source, C10
// durable receipt, public Answer variant or startup route invokes this module.
const version='cashneuro-saved-payment-scenario-witness/1';
type Witness=Readonly<{version:typeof version;sourceDigest:string;snapshotDigest:string}>;
type Authorize=(db:PoolClient)=>Promise<void>;
const issued=new WeakMap<Witness,{owner:string;frame:RecognitionExtractionSource['frame']}>();
const native=recognitionNativeCalculator('cash_schedule')!;
const unavailable=(reason:'explicit_terms_required'|'workspace_required'|'source_unavailable'|'plan_empty'|'source_changed')=>
  ({status:'unavailable' as const,reason});

/** An actual current owner callback and existing workspace lock must share
 * the caller's transaction through disclosure. Reread accepts only an opaque
 * in-process witness and reopens the same source, never stored money or text. */
export async function inspectSavedPaymentPlanScenario(db:PoolClient,owner:string,authorize:Authorize,
  source:RecognitionExtractionSource,budget:RecognitionWorkBudget,previous?:Witness){
  const latch=nextPublicationSessionGuard(authorize,owner);
  if(!latch)return unavailable('source_unavailable');
  const selected=proveSelectedSavedPaymentPlanScenarioSource(source,budget);
  if(!selected)return unavailable('explicit_terms_required');
  if(previous){
    const origin=issued.get(previous);
    if(!origin||origin.owner!==owner||!Object.isFrozen(previous)||
       origin.frame.requestId!==source.frame.requestId||origin.frame.basisDigest!==source.frame.basisDigest||
       origin.frame.sourceDigest!==source.frame.sourceDigest)return unavailable('source_changed');
  }
  await authorize(db);
  const workspace=await lockExistingFinanceWorkspace(db,owner);
  if(!workspace)return unavailable('workspace_required');
  await latch(db);
  const timezone=await financialTimezone(db,owner)??'Etc/UTC';
  const access=(await db.query<{revision:string}>('SELECT epoch::text AS revision FROM identity.security_state WHERE user_id=$1',[owner])).rows[0];
  if(!access?.revision)return unavailable('source_unavailable');
  const from=selected.from.value.value,through=selected.through.value.value;
  const current=await readBoundedPaymentScenarioWindow(db,owner,from,through);
  if(!current)return unavailable('source_unavailable');
  const snapshotDigest=recognitionDigest({owner,generation:workspace.generation,revision:workspace.revision,
    accessRevision:access.revision,timezone,from,through,source:current.source});
  const sourceDigest=recognitionDigest(source.evidence.text);
  if(sourceDigest!==source.frame.sourceDigest||previous&&(previous.snapshotDigest!==snapshotDigest||previous.sourceDigest!==sourceDigest))
    return unavailable('source_changed');
  if(!current.events.length)return unavailable('plan_empty');
  const parameters={'calendar.initial':selected.starting.value.value,'calendar.asOf':from,'calendar.through':through,
    'calendar.events':current.events.map(e=>({'calendar.events.date':e.date,
      'calendar.events.kind':e.kind==='inflow'?'income':'expense','calendar.events.amount':e.amountMinor}))};
  let calculation:ReturnType<typeof invokeRecognitionCalculator>;
  try{calculation=invokeRecognitionCalculator(native.key,native.variant,parameters,budget);}
  catch(error){
    if(error instanceof TypeError&&/^CALCULATOR_(?:INPUT_INVALID|CODEC_INVALID|EVENT_OUTSIDE_PERIOD)$/u.test(error.message))return unavailable('source_unavailable');
    throw error;
  }
  if(calculation.kind!=='cash_schedule'||calculation.input.kind!=='cash_schedule'||!Array.isArray(calculation.days))return unavailable('source_unavailable');
  const witness=previous??Object.freeze({version,sourceDigest,snapshotDigest});
  if(!previous)issued.set(witness,{owner,frame:source.frame});
  // The actual plan is a scenario input, not a balance, a payment, or a
  // complete forecast. No source identities or executable references are returned.
  const text='По сохранённому Плану платежей. '+native.render(calculation)+
    ' Начальный остаток задан вами. Это сценарий по записям плана, не фактический остаток, выписка или подтверждение платежа. Реальные счета и обязательства не использованы.';
  await latch(db);
  return {status:'staged' as const,witness,display:freezeRecognitionValue({source:'saved_payment_plan' as const,
    from,through,timezone,text,days:calculation.days,metrics:calculation.metrics})};
}
