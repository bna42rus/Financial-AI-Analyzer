/** Explicit monthly contract scenario. Not a real-bank quotation. Keep
 * principal, normal accrued interest, recalculated interest, previous
 * distributions and closure deductions separate; no lost rate or cashflow. */
import {foldSource} from './source-literals.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {factDisplay} from '../report.ts';
import type {State} from './tasks.ts';
export type DepositSchedule={principalMinor:bigint;months:number;capitalization:boolean;rates:{month:number;annualRateBps:bigint}[];additions:{month:number;minor:bigint}[]};
export type AdvancedDepositCloseInput=DepositSchedule&{elapsedMonths:number;early:{kind:'preserve'}|{kind:'recalculate';annualRateBps:bigint;capitalization:boolean};paidMinor:bigint;feesMinor:bigint;taxMinor:bigint};
export type AdvancedDepositRequest={kind:'ready';input:AdvancedDepositCloseInput}|{kind:'missing';reason:string};
const invalid=():never=>{throw new TypeError('DEPOSIT_CONTRACT_CONDITIONS_INVALID');};
const cap=1_000_000_000_000_000n;
const checked=(n:bigint)=>{if(n<0n||n>cap)invalid();return n;};
const money=(s:string)=>checked(BigInt(parseMoneyLiteral(s)));
const rate=(s:string)=>{const m=/^(\d+(?:[.,]\d{1,2})?)\s*%$/u.exec(s);if(!m)return invalid();const n=BigInt(calculatorRublesMinor(m[1]!));if(n>100000n)return invalid();return n;};
const term=(s:string)=>{const m=/^(\d{1,3})\s+месяц(?:а|ев)?$/u.exec(s);if(!m)return invalid();const n=Number(m[1]);if(n<1||n>600)return invalid();return n;};
const capital=(s:string)=>s==='ежемесячно'?true:s==='нет'?false:invalid();
function scheduled<T>(s:string,parse:(s:string)=>T){
 if(s==='нет')return [];
 const entries=s.split(/\s*\/\s*/u);if(entries.length>120)return invalid();
 return entries.map(x=>{const m=/^(\d{1,3})\s*:\s*(.+)$/u.exec(x);if(!m)return invalid();return {month:Number(m[1]),value:parse(m[2]!)};});
}
function fields(s:string,allowed:readonly string[]){
 const out=new Map<string,string>();
 for(const clause of s.split(/\s*;\s*/u)){
  const key=allowed.find(k=>clause.startsWith(k+' '));if(!key||out.has(key))invalid();
  out.set(key!,clause.slice(key!.length+1).trim());
 }
 return out;
}
const scheduleFields=['начальная сумма','срок','ставки','пополнения','капитализация'] as const;
const closureFields=['прошло','условие закрытия','капитализация при закрытии','уже выплаченные проценты','комиссии','налог'] as const;
// Longest key wins; a shorter shared prefix cannot consume a distinct field.
const allFields=[...scheduleFields,...closureFields].sort((a,b)=>b.length-a.length);
function sourceSchedule(state:State):DepositSchedule|null{
 if(state.failure||state.pending||state.running)return null;
 const active=state.history.find(t=>t.handle===state.active);
 if(active?.kind!=='calculation'||active.goal||active.obligationSource||active.result.kind!=='deposit')return null;
 const p=active.result.input;
 return {principalMinor:checked(BigInt(calculatorRublesMinor(p.principalRubles))),months:p.months,capitalization:p.capitalization,rates:[{month:1,annualRateBps:BigInt(calculatorRublesMinor(p.annualRatePercent))},...(p.rateChanges??[]).map(r=>({month:r.month,annualRateBps:BigInt(calculatorRublesMinor(r.annualRatePercent))}))],additions:Array.from({length:p.months},(_,i)=>({month:i+1,minor:checked(BigInt(calculatorRublesMinor(p.monthlyAdditionRubles??'0')))})).filter(a=>a.minor>0n)};
}
export function advancedDepositRequest(question:string,state:State):AdvancedDepositRequest|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const fresh=/^(?:рассчитай|посчитай) (?:сложное )?досрочное закрытие вклада по месячной модели:\s*(.+)$/u.exec(q);
 const prior=/^(?:рассчитай|посчитай) досрочное закрытие (?:предыдущего|сохраненного) вклада по месячной модели:\s*(.+)$/u.exec(q);
 if(!fresh&&!prior){
  if(/^(?:что выйдет при закрытии вклада раньше,? если ставка менялась и были пополнения|сколько получу при досрочном закрытии вклада с изменениями ставки и пополнениями)$/u.test(q))return {kind:'missing',reason:'Условия договора, график ставок и пополнений не указаны.'};
  return null;
 }
 try{
  const f=fields((fresh??prior)![1]!,prior?closureFields:allFields),get=(name:string)=>{const s=f.get(name);if(s===undefined||!s)return invalid();return s;};
  let plan:DepositSchedule;
  if(prior){const stored=sourceSchedule(state);if(!stored)return {kind:'missing',reason:'Нет совместимого сохранённого расчёта вклада.'};plan=stored;}
  else plan={principalMinor:money(get('начальная сумма')),months:term(get('срок')),capitalization:capital(get('капитализация')),rates:scheduled(get('ставки'),rate).map(r=>({month:r.month,annualRateBps:r.value})),additions:scheduled(get('пополнения'),money).map(r=>({month:r.month,minor:r.value}))};
  const rule=get('условие закрытия');
  let early:AdvancedDepositCloseInput['early'];
  if(rule==='сохраняются начисленные проценты'){if(f.has('капитализация при закрытии'))return invalid();early={kind:'preserve'};}
  else{const m=/^пересчет по (.+)$/u.exec(rule);if(!m)return invalid();early={kind:'recalculate',annualRateBps:rate(m[1]!),capitalization:capital(get('капитализация при закрытии'))};}
  const input={...plan,elapsedMonths:term(get('прошло')),early,paidMinor:money(get('уже выплаченные проценты')),feesMinor:money(get('комиссии')),taxMinor:money(get('налог'))};
  validate(input);return {kind:'ready',input};
 }catch{return {kind:'missing',reason:'Не все условия однозначны или график несовместим с месячной моделью.'};}
}
function validate(p:AdvancedDepositCloseInput){
 if(!Number.isSafeInteger(p.months)||p.months<2||p.months>600||!Number.isSafeInteger(p.elapsedMonths)||p.elapsedMonths<1||p.elapsedMonths>=p.months||p.principalMinor<=0n||typeof p.capitalization!=='boolean')invalid();
 checked(p.principalMinor);checked(p.paidMinor);checked(p.feesMinor);checked(p.taxMinor);
 if(p.rates.length<1||p.rates.length>120||!p.rates.some(r=>r.month===1)||p.additions.length>600)invalid();
 for(const a of [p.rates,p.additions])if(new Set(a.map(r=>r.month)).size!==a.length||a.some(r=>!Number.isSafeInteger(r.month)||r.month<1||r.month>p.months))invalid();
 for(const r of p.rates)if(r.annualRateBps<0n||r.annualRateBps>100000n)invalid();
 for(const a of p.additions)checked(a.minor);
 if(p.early.kind==='recalculate'&&(p.early.annualRateBps<0n||p.early.annualRateBps>100000n||typeof p.early.capitalization!=='boolean'))invalid();
 if(p.capitalization&&p.paidMinor!==0n)invalid();
}
function run(p:DepositSchedule,months:number,rates=p.rates,capitalization=p.capitalization){
 const rateByMonth=new Map(rates.map(r=>[r.month,r.annualRateBps])),additions=new Map(p.additions.map(a=>[a.month,a.minor]));
 let contributed=p.principalMinor,balance=contributed,interest=0n,annual=0n;
 const rows:{month:number;annualRateBps:string;openingMinor:string;interestMinor:string;additionMinor:string;closingMinor:string}[]=[];
 for(let month=1;month<=months;month++){
  annual=rateByMonth.get(month)??annual;const opening=balance,earned=(opening*annual+60000n)/120000n,addition=additions.get(month)??0n;
  interest=checked(interest+earned);contributed=checked(contributed+addition);balance=checked(balance+addition+(capitalization?earned:0n));
  rows.push({month,annualRateBps:String(annual),openingMinor:String(opening),interestMinor:String(earned),additionMinor:String(addition),closingMinor:String(balance)});
 }
 return {contributed,interest,balance,rows,gross:checked(contributed+interest)};
}
export function calculateAdvancedDepositClose(input:AdvancedDepositCloseInput){
 validate(input);
 const normal=run(input,input.elapsedMonths),maturity=run(input,input.months);
 if(input.paidMinor>normal.interest)invalid();
 const early=input.early.kind==='preserve'?normal:run(input,input.elapsedMonths,[{month:1,annualRateBps:input.early.annualRateBps}],input.early.capitalization);
 const payout=early.gross-input.paidMinor-input.feesMinor-input.taxMinor;
 if(payout<0n)invalid();
 return {contributedMinor:String(early.contributed),normalAccruedMinor:String(normal.interest),earlyAccruedMinor:String(early.interest),interestReductionMinor:String(normal.interest-early.interest),previousInterestMinor:String(input.paidMinor),feesMinor:String(input.feesMinor),taxMinor:String(input.taxMinor),payoutMinor:String(payout),totalNetMinor:String(payout+input.paidMinor),plannedMaturityMinor:String(maturity.gross),plannedContributedMinor:String(maturity.contributed),normalRows:normal.rows,earlyRows:early.rows};
}
export function presentAdvancedDepositClose(request:AdvancedDepositRequest){
 const guidance='Укажите начальную сумму, полный срок и прошедшие месяцы, ставки по месяцам, суммы пополнений, капитализацию, правило досрочного пересчёта, уже выплаченные проценты, комиссию и налог. Для ежедневного договора нужны реальные даты и правила банка; месячная модель не является точной выплатой по договору.';
 if(request.kind==='missing')return {clarification:true,text:request.reason+' '+guidance};
 try{
  const v=calculateAdvancedDepositClose(request.input),fmt=(s:string)=>factDisplay(s,'money');
  const schedule=request.input.rates.slice().sort((a,b)=>a.month-b.month).map(r=>r.month+'-й месяц: '+factDisplay(String(r.annualRateBps),'percent')).join('; ');
  return {clarification:false,text:['Досрочное закрытие вклада — месячная модель по заданным условиям, не банковский расчёт.','Ставки исходного графика: '+schedule+'.','Внесено к закрытию: '+fmt(v.contributedMinor)+'. Начислено по обычным условиям к этой дате: '+fmt(v.normalAccruedMinor)+'. Проценты по условию закрытия: '+fmt(v.earlyAccruedMinor)+'. Изменение начисленных процентов (обычные минус досрочные): '+fmt(v.interestReductionMinor)+'.','Уже выплаченные проценты: '+fmt(v.previousInterestMinor)+'. Комиссия: '+fmt(v.feesMinor)+'. Налог: '+fmt(v.taxMinor)+'. К выплате при закрытии: '+fmt(v.payoutMinor)+'. Всего получено с учётом прошлых выплат: '+fmt(v.totalNetMinor)+'.','Плановое окончание: внесено '+fmt(v.plannedContributedMinor)+', итог до налога и комиссий '+fmt(v.plannedMaturityMinor)+'. Будущие пополнения не являются потерянными процентами.','Ставки действуют с начала указанного месяца, пополнения — в конце после начисления, закрытие — после пополнения указанного месяца. Округление процентов ежемесячно до копейки. Условия банка не придуманы, операции и обязательства не изменены.'].join('\n\n')};
 }catch{return {clarification:true,text:'Проверьте совместимость суммы, графика, прежних выплат и удержаний. '+guidance};}
}
