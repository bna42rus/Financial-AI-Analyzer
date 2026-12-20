/** Test-only opening-turn diagnostic: same closed date range under archive
 * and runtime clocks, not the same instant or proof of statement coverage. */
import {isDeepStrictEqual as same} from 'node:util';
import type {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import type {CandidateInput} from './recognition-public-10a-candidate-input.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';

type Evidence=Awaited<ReturnType<Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>>>['evidence'];
const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
const day='(?:[1-9]|[12][0-9]|3[01])';
const range='с ('+day+') по ('+day+') ('+months.join('|')+') включительно';
const forms=[new RegExp('^расходы '+range+'[.]?$(?![\\s\\S])','iu'),
 new RegExp('^'+range+': сколько потратил(?:а)?[?!\\.]?$(?![\\s\\S])','iu')];
const clockFormat = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'});
const iso=/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u;
const msDay=86_400_000;
const dayValue=(s:string)=>iso.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function publicCandidateClosedExpenseWindow(source:string,clock:string,timezone:string){
 if(typeof source!=='string'||source.length>96||timezone!=='Europe/Moscow'||typeof clock!=='string'||
   !/^20[0-9]{2}-[0-9]{2}-[0-9]{2}T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](?:\.[0-9]{3})?(?:Z|\+03:00)$/u.test(clock)||
   !dayValue(clock.slice(0,10))||!Number.isFinite(Date.parse(clock)))return null;
 const match=forms.map(re=>re.exec(source)).find(Boolean);
 if(!match)return null;
 const today=clockFormat.format(new Date(clock)),[y,m]=today.split('-'),month=months.indexOf(match[3]!.toLowerCase())+1;
 const year=Number(y)-(month>Number(m)?1:0),prefix=String(year)+'-'+String(month).padStart(2,'0')+'-';
 const from=prefix+match[1]!.padStart(2,'0'),through=prefix+match[2]!.padStart(2,'0');
 if(from>through||through>=today||!dayValue(from)||!dayValue(through))return null;
 return {from,through,exclusiveEnd:new Date(Date.parse(through)+msDay).toISOString().slice(0,10)};
}

export function publicCandidateArchiveClosedExpense(source:string,fixture:CandidateInput){
 const window=publicCandidateClosedExpenseWindow(source,fixture.clock,fixture.timezone);
 const coverage=fixture.coverage.length===1?fixture.coverage[0]?.split('/'):null;
 if(!window||fixture.currency!=='RUB'||coverage?.length!==2||!dayValue(coverage[0]!)||!dayValue(coverage[1]!)||
   coverage[0]!>window.from||coverage[1]!<window.through)return null;
 // Only an uncomplicated observed on-book expense sum. Do not silently
 // drop a refund, transfer, allocation, or malformed row to fit this driver.
 const rows=fixture.rows.filter(r=>r.day>=window.from&&r.day<=window.through),labels=rows.map(r=>r.id).sort();
 if(!rows.length||new Set(labels).size!==rows.length||rows.some(r=>r.role!=='expense'||!Number.isSafeInteger(r.signedRubles)||
  r.signedRubles>=0||!dayValue(r.day)||r.category==='own'||r.category==='salary')||
  fixture.links.transfer.some(id=>labels.includes(id)))return null;
 let laterRefunds=0;
 for(const [refund,parent] of Object.entries(fixture.links.refund)){
  if(labels.includes(refund))return null;
  if(!labels.includes(parent))continue;
  const debit=rows.find(r=>r.id===parent),credit=fixture.rows.find(r=>r.id===refund);
  // A later original refund is a different dated movement. Keep its explicit
  // link in the seed, but require it not to reduce this prior closed window.
  if(!credit||credit.role!=='refund'||credit.bank!==debit?.bank||!dayValue(credit.day)||credit.day<=window.through||
    !Number.isSafeInteger(credit.signedRubles)||credit.signedRubles<=0)return null;
  laterRefunds++;
 }
 const amount=rows.reduce((total,row)=>total-BigInt(row.signedRubles)*100n,0n);
 return {window,labels,sum:String(amount),laterRefunds};
}

export function inspectPublicCandidateClosedExpense(source:string,fixture:CandidateInput,e:Evidence,effects:boolean,
  firstSignedHead:boolean,homeLabel:(id:string)=>string|undefined,foreignId:(id:string)=>boolean){
 const wanted=publicCandidateArchiveClosedExpense(source,fixture);
 if(!wanted)return 'ARCHIVE_WINDOW_NOT_SUPPORTED' as const;
 const {request,visibleResponse:{body},stageJournal:j,plan,semantic,execution,selectionCoverage:s}=e;
 const current=publicCandidateClosedExpenseWindow(source,request.clock,request.timezone);
 if(!current||!same(current,wanted.window))return 'RUNTIME_AND_ARCHIVE_WINDOW_DIFFERENT' as const;
 if(!effects||!firstSignedHead||!plan||!semantic||!execution||!s||!j.localRouteTrace)
  return 'SIGNED_OBSERVED_WINDOW_NOT_CAPTURED' as const;
 const [root]=execution.outputs,[step]=plan.plan.steps,[task]=semantic.semantic.tasks;
 const output=root?.outputs[0],fact=output?.fact,query=body.answer.query,analysis=body.answer.analysis;
 const labels=s.operationIds.map(id=>foreignId(id)?undefined:homeLabel(id));
 const w=wanted.window,expectedConditions={rows:{field:'period',op:'eq',value:{start:w.from,end:w.exclusiveEnd}}};
 if(request.text!==source||j.observedCallReceipts||j.observedReservations||body.result.understandingCalls!==0||
   body.result.replayed||body.result.status!=='partial'||body.answer.mode!=='deterministic'||
   !body.answer.text.includes('Полнота выписок не подтверждена')||
   ['calculation','proposal','widget','result','report'].some(k=>Object.hasOwn(body.answer,k))||
   !query||query.metric!=='expenses'||query.grouping!=='none'||query.comparison!=='none'||!same(query.filter,{from:w.from,through:w.through})||
   analysis?.statistic!=='sum'||analysis.unit!=='money'||analysis.value!==wanted.sum||analysis.sum!==wanted.sum||analysis.count!==labels.length||
   !step||step.action!=='compute'||step.operation!=='exec:compute:report:sum'||task?.action!=='compute'||
   task.subject!=='report'||task.operation!=='sum'||!same(task.parameters,{'analysis.metric':'expenses'})||
   !same(step.inputs,{'analysis.metric':'expenses',...expectedConditions})||!same(task.conditions,expectedConditions)||
   plan.plan.steps.length!==1||plan.bindings.length||!same(plan.plan.outputs,[{ref:step.id,output:'report.total'}])||
   execution.status!=='partial'||!same(execution.metrics,{invocations:1,materializations:0})||execution.outputs.length!==1||
   !root||root.id!==step.id||root.status!=='partial'||root.outputs.length!==1||output?.key!=='report.total'||fact?.quality!=='partial'||
   fact.type!=='money'||fact.value!==wanted.sum||fact.provenance.owner!=='ledger'||fact.provenance.unit!=='RUB'||fact.provenance.scope!=='known_workspace_accounts'||
   fact.provenance.metricContributorsDigest!==s.digest||fact.provenance.queryDigest!==recognitionDigest(query)||
   s.binding.from!==w.from||s.binding.through!==w.through||s.binding.metric!=='expenses'||s.binding.statistic!=='sum'||
   s.binding.bankId!==undefined||s.binding.sum!==wanted.sum||labels.some(x=>x===undefined)||!same(labels.sort(),wanted.labels))
  return 'SIGNED_OBSERVED_WINDOW_OR_ROWS_DISAGREE' as const;
 return 'SIGNED_OBSERVED_EXPENSES_NOT_GRADED' as const;
}
