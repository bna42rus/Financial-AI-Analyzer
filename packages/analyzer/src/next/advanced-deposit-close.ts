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
export type AdvancedDepositRequest={kind:'ready';input:AdvancedDepositCloseInput}|{kind:'daily';input:DailyDepositCloseInput}|{kind:'missing';reason:string};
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
const monthlyHeader=/^(?:рассчитай|посчитай) (?:сложное )?досрочное закрытие вклада по месячной модели:\s*(.+)$/u;
const previousMonthlyHeader=/^(?:рассчитай|посчитай) досрочное закрытие (?:предыдущего|сохраненного) вклада по месячной модели:\s*(.+)$/u;
const dailyHeader=/^(?:(?:рассчитай|посчитай|вычисли) (?:сумму при )?(?:досрочном закрытии|досрочное закрытие) вклада|сколько (?:получу|мне выплатят) при досрочном закрытии вклада) (?:по (?:дневной|ежедневной|календарной) модели|по (?:реальным |фактическим )?датам|с ежедневным начислением)\s*:\s*(.+)$/u;
export function advancedDepositRequest(question:string,state:State):AdvancedDepositRequest|null{
 const daily=dailyDepositRequest(question);if(daily)return daily;
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const fresh=monthlyHeader.exec(q),prior=previousMonthlyHeader.exec(q);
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
 if(request.kind==='daily')return presentDailyDepositClose(request.input);
 const guidance='Укажите начальную сумму, полный срок и прошедшие месяцы, ставки по месяцам, суммы пополнений, капитализацию, правило досрочного пересчёта, уже выплаченные проценты, комиссию и налог. Для ежедневного договора нужны реальные даты и правила банка; месячная модель не является точной выплатой по договору.';
 if(request.kind==='missing')return {clarification:true,text:request.reason+' '+guidance};
 try{
  const v=calculateAdvancedDepositClose(request.input),fmt=(s:string)=>factDisplay(s,'money');
  const schedule=request.input.rates.slice().sort((a,b)=>a.month-b.month).map(r=>r.month+'-й месяц: '+factDisplay(String(r.annualRateBps),'percent')).join('; ');
  return {clarification:false,text:['Досрочное закрытие вклада — месячная модель по заданным условиям, не банковский расчёт.','Ставки исходного графика: '+schedule+'.','Внесено к закрытию: '+fmt(v.contributedMinor)+'. Начислено по обычным условиям к этой дате: '+fmt(v.normalAccruedMinor)+'. Проценты по условию закрытия: '+fmt(v.earlyAccruedMinor)+'. Изменение начисленных процентов (обычные минус досрочные): '+fmt(v.interestReductionMinor)+'.','Уже выплаченные проценты: '+fmt(v.previousInterestMinor)+'. Комиссия: '+fmt(v.feesMinor)+'. Налог: '+fmt(v.taxMinor)+'. К выплате при закрытии: '+fmt(v.payoutMinor)+'. Всего получено с учётом прошлых выплат: '+fmt(v.totalNetMinor)+'.','Плановое окончание: внесено '+fmt(v.plannedContributedMinor)+', итог до налога и комиссий '+fmt(v.plannedMaturityMinor)+'. Будущие пополнения не являются потерянными процентами.','Ставки действуют с начала указанного месяца, пополнения — в конце после начисления, закрытие — после пополнения указанного месяца. Округление процентов ежемесячно до копейки. Условия банка не придуманы, операции и обязательства не изменены.'].join('\n\n')};
 }catch{return {clarification:true,text:'Проверьте совместимость суммы, графика, прежних выплат и удержаний. '+guidance};}
}

/** Daily calendar contract. All conventions are explicit; no inferred bank terms.
 * Opening day included, termination day excluded; movements precede accrual.
 * Use one common integer denominator for ACT/365 and ACT/ACT, including leap years.
 */
export type DailyDepositCloseInput={
 principalMinor:bigint;opening:string;maturity:string;closing:string;
 basis:'act365'|'actact';capitalization:'none'|'daily'|'monthly';rounding:'daily'|'at_credit';
 rates:{date:string;annualRateBps:bigint}[];additions:{date:string;minor:bigint}[];withdrawals:{date:string;minor:bigint}[];
 early:{kind:'preserve'}|{kind:'recalculate';annualRateBps:bigint;capitalization:DailyDepositCloseInput['capitalization']};
 paidMinor:bigint;feesMinor:bigint;taxMinor:bigint;
};
const dayMs=86_400_000;
const dayDenom=1_335_900_000n; // 365 * 366 * 10000
const maxDailyTerm=36_600;
function dateLiteral(s:string):string{
 const v=s.trim(),ru=/^(\d{2})\.(\d{2})\.(\d{4})$/u.exec(v);
 const iso=ru?ru[3]+'-'+ru[2]+'-'+ru[1]:v;
 if(!/^(?:(?:19|20|21)\d{2}|2200)-\d{2}-\d{2}$/u.test(iso))return invalid();
 const ms=Date.parse(iso+'T00:00:00.000Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==iso)return invalid();
 return iso;
}
const dayNumber=(s:string)=>Date.parse(dateLiteral(s)+'T00:00:00.000Z')/dayMs;
const isoDay=(day:number)=>new Date(day*dayMs).toISOString().slice(0,10);
const leap=(year:number)=>year%4===0&&(year%100!==0||year%400===0);
function dailyCapital(s:string):DailyDepositCloseInput['capitalization']{
 if(s==='нет'||s==='без капитализации')return 'none';
 if(s==='ежедневно'||s==='ежедневная')return 'daily';
 if(s==='ежемесячно'||s==='ежемесячная')return 'monthly';
 return invalid();
}
function dated<T>(s:string,parse:(s:string)=>T){
 if(s==='нет')return [];
 const entries=s.split(/\s*\/\s*/u);
 if(entries.length>600)return invalid();
 return entries.map(x=>{const m=/^(\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4})\s*:\s*(.+)$/u.exec(x);if(!m)return invalid();return {date:dateLiteral(m[1]!),value:parse(m[2]!)};});
}
const dailyFields=['начальная сумма','дата открытия','дата окончания','дата закрытия','база дней','округление','ставки','пополнения','снятия','капитализация','условие закрытия','капитализация при закрытии','уже выплаченные проценты','комиссии','налог'].sort((a,b)=>b.length-a.length);
const fieldAliases:Readonly<Record<string,string>>={'сумма вклада':'начальная сумма','открытие':'дата открытия','плановое окончание':'дата окончания','досрочное закрытие':'дата закрытия','дневная база':'база дней','график ставок':'ставки','график пополнений':'пополнения','частичные снятия':'снятия','правило закрытия':'условие закрытия','выплачено процентов':'уже выплаченные проценты','комиссия':'комиссии'};
const dailyKeys=[...dailyFields,...Object.keys(fieldAliases)].sort((a,b)=>b.length-a.length);
function dailyFieldMap(body:string){
  const clauses=body.split(/\s*;\s*/u),raw=new Map<string,string>(),f=new Map<string,string>();
  for(const clause of clauses){const key=dailyKeys.find(k=>clause.startsWith(k+' ')||clause.startsWith(k+':')||clause.startsWith(k+'='));if(!key||raw.has(key))return invalid();raw.set(key,clause.slice(key.length).trim());}
  for(const [key,value] of raw){const canonical=fieldAliases[key]??key;if(f.has(canonical))return invalid();f.set(canonical,value.replace(/^[:=]\s*/u,''));}
 return f;
}
export function dailyDepositRequest(question:string):AdvancedDepositRequest|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const header=dailyHeader.exec(q);
 if(!header)return null;
 try{
  const f=dailyFieldMap(header[1]!);
  const get=(name:string)=>{const s=f.get(name);if(!s)return invalid();return s;};
  const b=get('база дней'),basis=b==='act/365'||b==='act/365 fixed'?'act365':b==='act/act'?'actact':invalid();
  const o=get('округление'),rounding=o==='ежедневно'?'daily':o==='при капитализации и выплате'||o==='при начислении на счет и выплате'?'at_credit':invalid();
  const rule=get('условие закрытия');
  let early:DailyDepositCloseInput['early'];
  if(rule==='сохраняются начисленные проценты'){if(f.has('капитализация при закрытии'))return invalid();early={kind:'preserve'};}
  else{const m=/^пересчет по (.+)$/u.exec(rule);if(!m)return invalid();early={kind:'recalculate',annualRateBps:rate(m[1]!),capitalization:dailyCapital(get('капитализация при закрытии'))};}
  const input:DailyDepositCloseInput={principalMinor:money(get('начальная сумма')),opening:dateLiteral(get('дата открытия')),maturity:dateLiteral(get('дата окончания')),closing:dateLiteral(get('дата закрытия')),basis,rounding,capitalization:dailyCapital(get('капитализация')),rates:dated(get('ставки'),rate).map(r=>({date:r.date,annualRateBps:r.value})),additions:dated(get('пополнения'),money).map(r=>({date:r.date,minor:r.value})),withdrawals:dated(get('снятия'),money).map(r=>({date:r.date,minor:r.value})),early,paidMinor:money(get('уже выплаченные проценты')),feesMinor:money(get('комиссии')),taxMinor:money(get('налог'))};
  validateDaily(input);return {kind:'daily',input};
 }catch{return {kind:'missing',reason:'Условия ежедневного расчёта не все указаны или несовместимы.'};}
}
function validateDaily(p:DailyDepositCloseInput){
 const start=dayNumber(p.opening),end=dayNumber(p.maturity),close=dayNumber(p.closing);
 if(!(start<close&&close<end)||end-start>maxDailyTerm||p.principalMinor<=0n||!['act365','actact'].includes(p.basis)||!['none','daily','monthly'].includes(p.capitalization)||!['daily','at_credit'].includes(p.rounding))invalid();
 for(const n of [p.principalMinor,p.paidMinor,p.feesMinor,p.taxMinor])checked(n);
 if(p.rates.length<1||p.rates.length>600||!p.rates.some(r=>dayNumber(r.date)===start))invalid();
 for(const a of [p.rates,p.additions,p.withdrawals]){
  if(a.length>600||new Set(a.map(r=>dayNumber(r.date))).size!==a.length||a.some(r=>{const d=dayNumber(r.date);return d<start||d>=end;}))invalid();
 }
 for(const r of p.rates)if(r.annualRateBps<0n||r.annualRateBps>100000n)invalid();
 for(const a of [...p.additions,...p.withdrawals]){checked(a.minor);if(a.minor===0n)invalid();}
 if(p.early.kind==='recalculate'){
  if(p.early.annualRateBps<0n||p.early.annualRateBps>100000n||!['none','daily','monthly'].includes(p.early.capitalization))invalid();
 }else if(p.early.kind!=='preserve')invalid();
 if(p.capitalization!=='none'&&p.paidMinor!==0n)invalid();
 return {start,end,close};
}
const roundDaily=(n:bigint)=>(n+dayDenom/2n)/dayDenom;
function runDaily(p:DailyDepositCloseInput,until:number,rates=p.rates,capitalization=p.capitalization){
 const start=dayNumber(p.opening),rateMap=new Map(rates.map(r=>[dayNumber(r.date),r.annualRateBps])),addMap=new Map(p.additions.map(a=>[dayNumber(a.date),a.minor])),takeMap=new Map(p.withdrawals.map(a=>[dayNumber(a.date),a.minor]));
 let contributed=p.principalMinor,withdrawn=0n,balance=contributed,credited=0n,pending=0n,annual=0n;
 for(let d=start;d<until;d++){
  annual=rateMap.get(d)??annual;const added=addMap.get(d)??0n,taken=takeMap.get(d)??0n;
  contributed=checked(contributed+added);withdrawn=checked(withdrawn+taken);
  balance=checked(balance+added-taken);
  const iso=isoDay(d),year=Number(iso.slice(0,4)),base=p.basis==='actact'&&leap(year)?366n:365n;
  const numerator=balance*annual*(dayDenom/(base*10000n));
  pending+=p.rounding==='daily'?roundDaily(numerator)*dayDenom:numerator;
  if(capitalization==='daily'||capitalization==='monthly'&&iso.slice(0,7)!==isoDay(d+1).slice(0,7)){
   const earned=roundDaily(pending);credited=checked(credited+earned);balance=checked(balance+earned);pending=0n;
  }
 }
 const interest=checked(credited+roundDaily(pending)),gross=checked(contributed-withdrawn+interest);
 return {contributed,withdrawn,interest,gross};
}
export function calculateDailyDepositClose(p:DailyDepositCloseInput){
 const {start,end,close}=validateDaily(p),normal=runDaily(p,close),maturity=runDaily(p,end);
 if(p.paidMinor>normal.interest)invalid();
 const early=p.early.kind==='preserve'?normal:runDaily(p,close,[{date:isoDay(start),annualRateBps:p.early.annualRateBps}],p.early.capitalization);
 const payout=checked(early.gross-p.paidMinor-p.feesMinor-p.taxMinor);
 return {days:close-start,contributedMinor:String(early.contributed),withdrawnMinor:String(early.withdrawn),normalAccruedMinor:String(normal.interest),earlyAccruedMinor:String(early.interest),interestReductionMinor:String(normal.interest-early.interest),previousInterestMinor:String(p.paidMinor),feesMinor:String(p.feesMinor),taxMinor:String(p.taxMinor),payoutMinor:String(payout),totalNetMinor:String(checked(payout+p.paidMinor+early.withdrawn)),plannedMaturityMinor:String(maturity.gross),plannedContributedMinor:String(maturity.contributed),plannedWithdrawnMinor:String(maturity.withdrawn)};
}
function presentDailyDepositClose(input:DailyDepositCloseInput){
 try{
  const v=calculateDailyDepositClose(input),fmt=(s:string)=>factDisplay(s,'money');
  const capitalText={none:'нет',daily:'ежедневно',monthly:'ежемесячно'};
  return {clarification:false,text:[
   'Досрочное закрытие вклада — расчёт по заданной дневной модели, не банковский расчёт.',
   'Начисление с '+input.opening+' включительно до '+input.closing+' не включительно: '+v.days+' дн. База '+(input.basis==='act365'?'ACT/365 Fixed':'ACT/ACT')+', капитализация '+capitalText[input.capitalization]+', округление '+(input.rounding==='daily'?'ежедневно':'при капитализации и выплате')+'.',
   'Внесено к закрытию: '+fmt(v.contributedMinor)+'. Частично снято: '+fmt(v.withdrawnMinor)+'. Начислено по обычным условиям к этой дате: '+fmt(v.normalAccruedMinor)+'. Проценты по условию закрытия: '+fmt(v.earlyAccruedMinor)+'. Изменение начисленных процентов (обычные минус досрочные): '+fmt(v.interestReductionMinor)+'.',
   'Уже выплаченные проценты: '+fmt(v.previousInterestMinor)+'. Комиссия: '+fmt(v.feesMinor)+'. Налог: '+fmt(v.taxMinor)+'. К выплате при закрытии: '+fmt(v.payoutMinor)+'. Всего получено с учётом прошлых выплат и снятий: '+fmt(v.totalNetMinor)+'.',
   'Плановое окончание '+input.maturity+': внесено '+fmt(v.plannedContributedMinor)+', снято '+fmt(v.plannedWithdrawnMinor)+', остаток с процентами до налога и комиссий '+fmt(v.plannedMaturityMinor)+'.',
   'Ставки и движения действуют до начисления за указанную дату; ежемесячная капитализация производится в последний календарный день месяца. День закрытия и операции этого дня не входят в расчёт. Предыдущие выплаты указаны отдельно от частичных снятий. Иные правила банка требуют другого расчёта. Операции и обязательства не изменены.'
  ].join('\n\n')};
 }catch{return {clarification:true,text:'Проверьте даты, остаток при частичных снятиях, ставки, график и выплаты. Точный результат возможен только по согласованным условиям договора.'};}
}


/** Read any complete set of labelled clauses without inventing fields.
 * Unknown/contradictory literals remain outside this deterministic proof.
 * Numeric validation, conditional requirements and execution belong to the
 * common calculator compiler. Both complete and partial forms use the same
 * literal readers and calendar conventions as the original parser. */
const decimalContract=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
export function literalDepositContractDraft(question:string,state:State){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const daily=dailyHeader.exec(q),monthly=monthlyHeader.exec(q),prior=previousMonthlyHeader.exec(q);
 if(!daily&&!monthly&&!prior)return null;
 const kind=daily?'deposit_contract_daily' as const:'deposit_contract_monthly' as const;
 try{
  const f=daily?dailyFieldMap(daily[1]!):fields((monthly??prior)![1]!,prior?closureFields:allFields);
  const input:Record<string,unknown>={};
  if(prior){
   const p=sourceSchedule(state);if(!p)return null;
   Object.assign(input,{principalRubles:decimalContract(p.principalMinor),months:p.months,capitalizationType:p.capitalization?'monthly':'none',rateSchedule:p.rates.map(e=>({month:e.month,annualRatePercent:decimalContract(e.annualRateBps)})),contributionSchedule:p.additions.map(e=>({month:e.month,amountRubles:decimalContract(e.minor)}))});
  }
  // Explicitly unknown conditions are missing, never zero or default.
  for(const [name,value] of [...f])if(/^(?:неизвестн(?:о|а|ы|ый|ая)|не знаю|не указано|не указана|не указаны|уточню)$/u.test(value))f.delete(name);
  for(const [name,value] of f){
   if(!value)return invalid();
   if(name==='начальная сумма')input.principalRubles=decimalContract(money(value));
   else if(name==='срок')input.months=term(value);
   else if(name==='прошло')input.elapsedMonths=term(value);
   else if(name==='дата открытия')input.openingDate=dateLiteral(value);
   else if(name==='дата окончания')input.maturityDate=dateLiteral(value);
   else if(name==='дата закрытия')input.closingDate=dateLiteral(value);
   else if(name==='база дней')input.dayBasis=value==='act/365'||value==='act/365 fixed'?'act365':value==='act/act'?'actact':invalid();
   else if(name==='округление')input.accrualRounding=value==='ежедневно'?'daily':value==='при капитализации и выплате'||value==='при начислении на счет и выплате'?'at_credit':invalid();
   else if(name==='капитализация'||name==='капитализация при закрытии')input[name==='капитализация'?'capitalizationType':'closeCapitalization']=daily?dailyCapital(value):capital(value)?'monthly':'none';
   else if(name==='ставки')input.rateSchedule=daily?dated(value,rate).map(e=>({date:e.date,annualRatePercent:decimalContract(e.value)})):scheduled(value,rate).map(e=>({month:e.month,annualRatePercent:decimalContract(e.value)}));
   else if(name==='пополнения'||name==='снятия')input[name==='пополнения'?'contributionSchedule':'withdrawalSchedule']=daily?dated(value,money).map(e=>({date:e.date,amountRubles:decimalContract(e.value)})):scheduled(value,money).map(e=>({month:e.month,amountRubles:decimalContract(e.value)}));
   else if(name==='условие закрытия'){
    if(value==='сохраняются начисленные проценты'){if(f.has('капитализация при закрытии'))return invalid();input.closePolicy='preserve';}
    else if(value==='пересчет')input.closePolicy='recalculate';
    else{const m=/^пересчет по (.+)$/u.exec(value);if(!m)return invalid();input.closePolicy='recalculate';input.closeRatePercent=decimalContract(rate(m[1]!));}
   }else if(name==='уже выплаченные проценты')input.paidInterestRubles=decimalContract(money(value));
   else if(name==='комиссии')input.feesRubles=decimalContract(money(value));
   else if(name==='налог')input.taxRubles=decimalContract(money(value));
   else return invalid();
  }
  return {kind,input,prior:!!prior};
 }catch{return null;}
}
