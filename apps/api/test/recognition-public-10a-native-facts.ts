/** Offline-only test adjudicator for complete native financial fact
 * profiles in pinned public 10A fixtures. The caller passes the actual signed
 * terminal fact only after authentic capture and exact native Plan validation.
 * This module never runs a calculator or accepts a route as proof. */
import { evaluateChecks } from '../../../scripts/analyzer-acceptance-fixture.ts';
import type { Native10AExpected } from './recognition-public-10a-native.ts';

type Obj=Record<string,unknown>;
type Grade='PASS'|'FAIL'|'NOT_RUN';
const field='answer.calculation.';
const obj=(o:unknown):o is Obj=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
const fields=(o:unknown,names:readonly string[]):o is Obj=>obj(o)&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k));
const digits=/^(?:0|[1-9][0-9]{0,30})$(?![\s\S])/u;
const minor=(x:unknown)=>typeof x==='string'&&digits.test(x)?BigInt(x):null;
const months=(x:unknown):x is number=>typeof x==='number'&&Number.isInteger(x)&&x>=1&&x<=600;
const payment=(x:unknown)=>x==='annuity'||x==='differentiated';
const exactAnnualBps=(value:unknown)=>{
 if(typeof value!=='string')return null;
 const parsed=/^(0|[1-9][0-9]{0,3})(?:\.([0-9]{1,2}))?$(?![\s\S])/u.exec(value);
 return parsed ? BigInt(parsed[1]!)*100n+BigInt((parsed[2]??'').padEnd(2,'0')) : null;
};

// Stage 8 §4.3–4.4: fixed, equal months. Check each published row using
// exact integer conservation and an independent half-up ratio identity.
// This is an evidence predicate, not an alternative runtime calculator.
const annualMinorDenominator=120_000n; // 12 months × 10,000 basis points.
const monthRate=(opening:bigint,annualBps:bigint)=>
 (2n*opening*annualBps+annualMinorDenominator)/(2n*annualMinorDenominator);
const depositNames=['endingMinor','interestMinor'] as const;
const loanNames=['principalMinor','regularPaymentMinor','interestMinor','totalPaidMinor'] as const;
const commonShape=['version','kind','input','rows','assumptions'];
const depositShape=[...commonShape,...depositNames,'contributedMinor'];
const loanShape=[...commonShape,...loanNames,'months','interestSavedMinor','monthsSaved','unappliedPrepayments'];
const hasAssumptions=(value:unknown)=>Array.isArray(value)&&value.length>0&&value.length<=8&&
 value.every(v=>typeof v==='string'&&v.trim().length>0&&v.length<=2000);


function expectations(expected:Native10AExpected,names:readonly string[],closingPath?:string){
 // All financial result assertions in this approved profile must have exact
 // typed mappings. Unknown output paths or ambiguous duplicates cannot pass.
 if(expected.checks.some(c=>!c.path.startsWith(field)&&!(c.path==='answer.proposal'&&c.op==='absent')))return null;
 const outputChecks=expected.checks.filter(c=>c.path.startsWith(field)&&c.path!==field+'kind'&&
  !c.path.startsWith(field+'input.'));
 const needed=[...names.map(n=>field+n),...(closingPath?[field+'rows',closingPath]:[])];
 const map=new Map(outputChecks.map(c=>[c.path,c]));
 if(map.size!==needed.length||map.size!==outputChecks.length||needed.some(k=>!map.has(k)))return null;
 for(const name of names){const c=map.get(field+name)!;if(c.op!=='eq'||minor(c.value)===null)return null;}
 if(closingPath){
  const count=map.get(field+'rows')!,closing=map.get(closingPath)!;
  if(count.op!=='length'||!months(count.value)||closing.op!=='eq'||closing.value!=='0')return null;
 }
 return map;
}
function eqInput(expected:Native10AExpected,name:string,predicate:(x:unknown)=>boolean){
 const rows=expected.checks.filter(c=>c.path===field+'input.'+name);
 return rows.length===1&&rows[0]!.op==='eq'&&predicate(rows[0]!.value);
}
function provenDeposit(result:Obj,initial:bigint,term:number,annualBps:bigint,capitalization:boolean){
 if(!Array.isArray(result.rows)||result.rows.length!==term||minor(result.contributedMinor)!==initial)return false;
 let balance=initial,interest=0n;
 for(const [i,row] of result.rows.entries()){
  if(!fields(row,['month','openingMinor','interestMinor','additionMinor','closingMinor'])||row.month!==i+1||
      minor(row.openingMinor)!==balance||row.additionMinor!=='0')return false;
  const earned=minor(row.interestMinor);
  if(earned===null||earned!==monthRate(balance,annualBps))return false;
  interest+=earned;
  if(capitalization)balance+=earned;
  if(minor(row.closingMinor)!==balance)return false;
 }
 return minor(result.interestMinor)===interest&&minor(result.endingMinor)===initial+interest&&
   minor(result.endingMinor)===balance+(capitalization?0n:interest);
}
function provenZeroLoan(result:Obj,initial:bigint,term:number){
 if(!Array.isArray(result.rows)||result.rows.length!==term||result.months!==term||
    minor(result.principalMinor)!==initial||result.interestMinor!=='0'||minor(result.totalPaidMinor)!==initial||
    result.interestSavedMinor!=='0'||result.monthsSaved!==0||!Array.isArray(result.unappliedPrepayments)||result.unappliedPrepayments.length!==0)return false;
 const periodic=initial/BigInt(term); // Profile requires exact division below, not a rounding-policy guess.
 if(minor(result.regularPaymentMinor)!==periodic)return false;
 let balance=initial;
 for(const [i,row] of result.rows.entries()){
  if(!fields(row,['month','openingMinor','annualRateBps','interestMinor','principalMinor','paymentMinor',
     'extraMinor','unusedExtraMinor','closingMinor'])||row.month!==i+1||row.annualRateBps!==0||
     minor(row.openingMinor)!==balance||row.interestMinor!=='0'||minor(row.principalMinor)!==periodic||
     minor(row.paymentMinor)!==periodic||row.extraMinor!=='0'||row.unusedExtraMinor!=='0')return false;
  balance-=periodic;
  if(minor(row.closingMinor)!==balance)return false;
 }
 return balance===0n;
}

const savingsInput=['targetRubles','initialRubles','annualRatePercent','months'] as const;
const savingsMetrics=[['target','money'],['monthly_addition','money'],['months','count'],['ending','money']] as const;
const metricValuePath=(i:number)=>field+'metrics.'+i+'.value';
const rubles=(x:unknown)=>typeof x==='string'&&/^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,2})?$(?![\s\S])/u.test(x);

/** A pinned oracle must independently assert both recurring amount and final
 * balance, plus the horizon. Two legacy formats express this contract: a
 * compact row-count assertion and the fully typed input/metric bundle. */
function hasSavingsOracle(expected:Native10AExpected){
 const map=new Map(expected.checks.map(c=>[c.path,c]));
 if(map.size!==expected.checks.length||map.get(field+'kind')?.value!=='savings_goal'||
    map.get(field+'kind')?.op!=='eq'||map.get('answer.proposal')?.op!=='absent')return false;
 for(const i of [1,3]){
  const c=map.get(metricValuePath(i));
  if(!c||c.op!=='eq'||minor(c.value)===null)return false;
 }
 if(map.size===5){
  const count=map.get(field+'rows');
  return count?.op==='length'&&months(count.value);
 }
 if(map.size!==10||!eqInput(expected,'targetRubles',rubles)||!eqInput(expected,'initialRubles',rubles)||
    !eqInput(expected,'annualRatePercent',x=>exactAnnualBps(x)===0n)||!eqInput(expected,'months',months))return false;
 const target=map.get(metricValuePath(0)),term=map.get(metricValuePath(2));
 return target?.op==='eq'&&minor(target.value)!==null&&term?.op==='eq'&&
  typeof term.value==='string'&&/^[1-9][0-9]{0,2}$/u.test(term.value)&&months(Number(term.value));
}

function provenFixedZeroGoal(params:Obj,actual:Obj,expected:Native10AExpected):Grade {
 const input=actual.input;
 if(!fields(params,['savings.target','savings.initialCapital','savings.annualRate','savings.months'])||
    !fields(input,['kind',...savingsInput])||params['savings.annualRate']!=='0'||exactAnnualBps(input.annualRatePercent)!==0n||
    !hasSavingsOracle(expected))return 'NOT_RUN';
 const term=input.months,target=minor(params['savings.target']),initial=minor(params['savings.initialCapital']);
 if(!months(term)||target===null||initial===null)return 'FAIL';
 if(!fields(actual,[...commonShape,'metrics','title'])||!hasAssumptions(actual.assumptions)||
    typeof actual.title!=='string'||!actual.title.trim()||!Array.isArray(actual.metrics)||
    actual.metrics.length!==savingsMetrics.length||!Array.isArray(actual.rows)||actual.rows.length!==term)return 'FAIL';
 for(const [i,[id,unit]] of savingsMetrics.entries()){
  const m=actual.metrics[i];
  if(!fields(m,['metricId','label','value','unit'])||m.metricId!==id||m.unit!==unit||
     typeof m.label!=='string'||!m.label.trim()||m.label.length>2000||minor(m.value)===null)return 'FAIL';
 }
 const recurring=minor(actual.metrics[1]!.value);
 if(recurring===null||minor(actual.metrics[0]!.value)!==target||minor(actual.metrics[2]!.value)!==BigInt(term))return 'FAIL';
 let balance=initial;
 for(const [i,row] of actual.rows.entries()){
  if(!fields(row,['month','amountMinor','closingMinor'])||row.month!==i+1||minor(row.amountMinor)!==recurring)
    return 'FAIL';
  balance+=recurring;
  if(minor(row.closingMinor)!==balance)return 'FAIL';
 }
 // Exact integer certificate: the published recurrence reaches the target,
 // but one kopeck less in every payment would miss it. This independently
 // verifies minimality without invoking the runtime solver or a model.
 if(minor(actual.metrics[3]!.value)!==balance||balance<target||
    recurring>0n&&balance-BigInt(term)>=target)return 'FAIL';
 return evaluateChecks({answer:{calculation:actual}},expected.checks,{orderedPointValues:true}).length?'FAIL':'PASS';
}

/** Never read substitute public fields, rendered text, currencies or optional
 * defaults. Fixed schedule families with missing or incomplete frozen economic
 * expectations (or variants outside these independent predicates) stay unrun. */
export function grade10ANativeExecutionFact(owner:string,params:Obj,actual:Obj,expected:Native10AExpected):Grade {
 if(expected.status!=='completed')return 'NOT_RUN';
 if(owner==='savings_goal')return provenFixedZeroGoal(params,actual,expected);
 if(owner!=='loan'&&owner!=='deposit')return 'NOT_RUN';
 const actualInput=actual.input;
 const option=owner==='deposit'?'capitalization':'payment';
 if(!fields(params,[owner+'.principal',owner+'.annualRate',owner+'.months',owner+'.'+option])||
    !fields(actualInput,['kind','principalRubles','annualRatePercent','months',option]))return 'NOT_RUN';
 const term=actualInput.months;
 const initial=minor(params[owner+'.principal']),annualBps=exactAnnualBps(actualInput.annualRatePercent);
 if(!months(term)||initial===null||initial===0n||annualBps===null)return 'NOT_RUN';
 if(owner==='deposit'){
  const exp=expectations(expected,depositNames);
  if(!exp||!eqInput(expected,'months',months)||!eqInput(expected,'capitalization',x=>typeof x==='boolean')||
     typeof actualInput.capitalization!=='boolean')return 'NOT_RUN';
  return fields(actual,depositShape)&&hasAssumptions(actual.assumptions)&&depositNames.every(n=>actual[n]===exp.get(field+n)!.value)&&
    provenDeposit(actual,initial,term,annualBps,actualInput.capitalization)?'PASS':'FAIL';
 }
 if(annualBps!==0n||initial%BigInt(term)!==0n||!payment(actualInput.payment)||!eqInput(expected,'payment',payment))return 'NOT_RUN';
 const count=expected.checks.filter(c=>c.op==='length'&&c.path===field+'rows');
 if(count.length!==1||!months(count[0]!.value))return 'NOT_RUN';
 const closing=field+'rows.'+(count[0]!.value-1)+'.closingMinor',exp=expectations(expected,loanNames,closing);
 if(!exp||exp.get(field+'interestMinor')!.value!=='0')return 'NOT_RUN';
 return fields(actual,loanShape)&&hasAssumptions(actual.assumptions)&&loanNames.every(n=>actual[n]===exp.get(field+n)!.value)&&term===count[0]!.value&&
   provenZeroLoan(actual,initial,term)?'PASS':'FAIL';
}
