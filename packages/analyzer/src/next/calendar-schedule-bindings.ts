/** Typed schedules are not scalar money facts. Amounts come exclusively
 * from the deterministic source calculator, never from model-supplied rows. */
import {calculateFinancial} from '../calculators.ts';
import type {CalculatorInput,CalculatorResult} from '../calculators.ts';
import {runtimeCalendarScheduleFacts,recurringDay} from '../cashflow-calendar.ts';
import type {CalendarEntry,CalendarScheduleAnchor} from '../cashflow-calendar.ts';
import {dateFact} from '../../../finance-core/src/model.ts';
import type {Fact} from '../report.ts';
import type {CompositionDraftSection,CompositionSection,CompositionResult} from './tasks.ts';
import type {CompositionBinding} from './composition-bindings.ts';

const bad=():never=>{throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');};
const unavailable=():never=>{throw new TypeError('TASK_COMPOSITION_FACT_UNAVAILABLE');};
const identity=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const key=(step:string,fact:string)=>JSON.stringify([step,fact]);
const cash=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
export function supportsCalendarSchedule(section:CompositionDraftSection,fact:string){
 if(section.kind==='read'||section.kind==='pending_read'||section.kind==='explanation'||section.kind==='monthly_report'||section.kind==='savings_review'||section.kind==='unavailable'||section.kind==='refund_cohort'||section.kind==='specialized_read'||section.kind==='blocked'||section.kind==='goal'||section.kind==='contract_terms'||section.kind==='public_bank_scenario')return false;
 if(section.kind==='loan')return fact==='payment_schedule'&&section.inputs.length===1;
 if(section.kind==='pending_loan'||section.kind==='bound_loan')return fact==='payment_schedule'&&!!section.input.payment;
 const kind=section.kind==='bound_calculation'?section.calculator:section.input.kind;
 if(fact==='deposit_opening')return kind==='deposit';
 if(fact==='payment_schedule')return kind==='loan_term';
 if(fact==='contribution_schedule')return ['deposit','savings_goal','goal_term','savings_schedule'].includes(kind);
 return fact==='deposit_maturity'&&kind==='deposit'&&(section.kind==='bound_calculation'?section.input.capitalization===true:section.input.kind==='deposit'&&section.input.capitalization);
}
function sourceCalculation(source:CompositionSection,result:CompositionResult,fact:string,executed?:ReadonlySet<CompositionResult>):CalculatorResult{
 if(!supportsCalendarSchedule(source,fact)||source.key!==result.key||source.kind!==result.kind)return unavailable();
 let input:CalculatorInput,reported:CalculatorResult;
 if(source.kind==='loan'&&result.kind==='loan'&&source.inputs.length===1&&result.results.length===1){input=source.inputs[0]!;reported=result.results[0]!;}
 else if(source.kind==='calculation'&&result.kind==='calculation'){input=source.input;reported=result.result;}
 else if((source.kind==='bound_calculation'&&result.kind==='bound_calculation')||(source.kind==='bound_loan'&&result.kind==='bound_loan')){input=result.result.input;reported=result.result;}
 else return unavailable();
 if(executed?.has(result)&&'rows' in reported)return reported;
 const actual=calculateFinancial(input);
 if(actual.kind!==reported.kind||!('rows'in actual)||!('rows'in reported)||JSON.stringify(actual.rows)!==JSON.stringify(reported.rows))return unavailable();
 if(actual.kind==='deposit'&&reported.kind==='deposit'&&actual.endingMinor!==reported.endingMinor)return unavailable();
 return actual;
}
function anchorDay(anchor:CalendarScheduleAnchor,offset:number):string{
 dateFact({precision:'day',date:anchor.firstDate});
 if(anchor.dayRule!=='anchor'&&anchor.dayRule!=='end_of_month')return bad();
 const first=recurringDay(anchor.firstDate,0,anchor.dayRule);
 if(first!==anchor.firstDate)return bad();
 const d=recurringDay(anchor.firstDate,offset,anchor.dayRule);return d??bad();
}
function rowsFor(result:CalculatorResult,anchor:CalendarScheduleAnchor):{month:number;amount:bigint;kind:CalendarEntry['kind']}[]{
 if(anchor.fact==='payment_schedule'){
  if(result.kind==='loan')return result.rows.map(r=>({month:r.month,amount:BigInt(r.paymentMinor)+BigInt(r.extraMinor),kind:'mandatory'}));
  if(result.kind==='loan_term'&&'metrics'in result)return result.rows.map(r=>({month:r.month,amount:BigInt(r.amountMinor),kind:'mandatory'}));
 }else if(anchor.fact==='contribution_schedule'){
  if(result.kind==='deposit')return result.rows.map(r=>({month:r.month,amount:BigInt(r.additionMinor),kind:'savings'}));
  if((result.kind==='savings_goal'||result.kind==='goal_term'||result.kind==='savings_schedule')&&'metrics'in result)return result.rows.map(r=>({month:r.month,amount:BigInt(r.amountMinor),kind:'savings'}));
 }else if(anchor.fact==='deposit_opening'&&result.kind==='deposit'){
  return [{month:1,amount:BigInt(result.rows[0]!.openingMinor),kind:'savings'}];
 }else if(anchor.fact==='deposit_maturity'&&result.kind==='deposit'&&result.input.capitalization){
  return [{month:1,amount:BigInt(result.endingMinor),kind:'income'}];
 }
 return unavailable();
}
export function resolveCalendarSchedules(raw:Record<string,unknown>,bindings:readonly CompositionBinding[],previous:readonly CompositionSection[],results:readonly CompositionResult[],executed?:ReadonlySet<CompositionResult>){
 const {scheduleAnchors,manualEntries,entries,...rest}=raw;
 if(entries!==undefined||!Array.isArray(scheduleAnchors)||scheduleAnchors.length!==bindings.length||manualEntries!==undefined&&!Array.isArray(manualEntries)||typeof rest.asOf!=='string'||typeof rest.through!=='string')return bad();
 const asOf=rest.asOf,through=rest.through;
 dateFact({precision:'day',date:asOf});dateFact({precision:'day',date:through});
 const anchors=scheduleAnchors as CalendarScheduleAnchor[],byKey=new Map(anchors.map(a=>[key(a.step,a.fact),a]));
 if(byKey.size!==anchors.length||new Set(bindings.map(b=>key(b.step,b.fact))).size!==bindings.length)return bad();
 const selected=new Set<string>(),output:CalendarEntry[]=structuredClone((manualEntries??[]) as CalendarEntry[]),facts:Fact[]=[];
 // A source label is reserved for its entire series, even on dates with zero
 // payments. Distinct instruments and manually entered streams must not collide.
 const manualLabels=new Set(output.map(e=>identity(e.label)));
 for(const binding of bindings){
  const anchor=byKey.get(key(binding.step,binding.fact)),index=previous.findIndex(s=>s.key===binding.step),source=previous[index],result=results[index];
  if(!anchor||!source||!result||binding.field!=='entries'||!(runtimeCalendarScheduleFacts as readonly string[]).includes(binding.fact)||typeof anchor.label!=='string'||anchor.label.length>80||!identity(anchor.label)||selected.has(identity(anchor.label))||manualLabels.has(identity(anchor.label)))return bad();
  selected.add(identity(anchor.label));
  const first=anchorDay(anchor,0);if(first<asOf||first>through)return bad();
  const actual=sourceCalculation(source,result,binding.fact,executed),rows=rowsFor(actual,anchor);
  if(actual.kind==='deposit'){
   const opening=byKey.get(key(binding.step,'deposit_opening')),contribution=byKey.get(key(binding.step,'contribution_schedule')),maturity=byKey.get(key(binding.step,'deposit_maturity'));
   if(maturity){
    // Historical receipts can lack a capital-origin declaration. Their
    // scenario remains conditional, never proof that the plan is complete.
    if(maturity.funding===undefined&&!opening)rest.planCoverage='partial';
    if(maturity.funding==='new_opening'&&!opening||maturity.funding==='already_funded'&&opening)return bad();
    if(contribution&&anchorDay(contribution,actual.rows.length-1)!==anchorDay(maturity,0))return bad();
    if(!contribution&&actual.rows.some(r=>BigInt(r.additionMinor)>0n))return bad();
   }
   if(opening){
    const opened=anchorDay(opening,0);
    const periodDate=(month:number,rule:CalendarScheduleAnchor['dayRule'])=>{
     if(rule==='anchor')return recurringDay(opened,month,'anchor')??bad();
     if(opened.endsWith('-01'))return recurringDay(opened,month-1,'end_of_month')??bad();
     if(recurringDay(opened,0,'end_of_month')!==opened)return bad();
     return recurringDay(opened,month,'end_of_month')??bad();
    };
    if(contribution)for(let i=0;i<actual.rows.length;i++)if(anchorDay(contribution,i)!==periodDate(i+1,contribution.dayRule))return bad();
    if(maturity&&anchorDay(maturity,0)!==periodDate(actual.rows.length,contribution?.dayRule??maturity.dayRule))return bad();
    if(!contribution&&rest.planCoverage==='declared_complete'&&actual.rows.some(r=>BigInt(r.additionMinor)>0n))return bad();
   }
  }
  let count=0;
  for(const row of rows){
   if(row.amount<0n||!Number.isInteger(row.month)||row.month<1)return bad();
   const date=anchorDay(anchor,row.month-1);
   if(date>through)break;
   if(!row.amount)continue;
   output.push({label:anchor.label,kind:row.kind,certainty:row.kind==='income'?'conditional':'confirmed',amountRubles:cash(row.amount),firstDate:date,repeat:'once'});
   count++;if(output.length>120)return bad();
  }
  const evidence=result.kind==='bound_calculation'||result.kind==='bound_loan'?[...new Map(result.facts.flatMap(f=>f.monthlyFlowEvidence??[]).map(e=>[JSON.stringify(e),e])).values()]:[];
  facts.push({ref:'s'+(index+1)+'.'+binding.fact,label:'События графика «'+anchor.label+'» в пределах календаря',value:String(count),display:String(count),unit:'count',...(evidence.length?{monthlyFlowEvidence:evidence}:{})});
 }
 return {raw:{...rest,entries:output},facts};
}
