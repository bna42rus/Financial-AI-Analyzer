import {calculateFinancial} from '../calculators.ts';
import {requiredFinancialMetric} from '../financial-metrics.ts';
import {foldSource} from '../next/source-literals.ts';
import type {AgentMemo} from './answer.ts';
import type {Known} from './context.ts';
import type {AgentBasis,AgentFacts,FactRef} from './facts.ts';
export type AdvisoryTask='liability-capacity'|'expense-categories'|'recurring-expense'|'reserve-flow'|'credit-components'|'debt-reserve'|'income-stress'|'debt-compare';
const months:Record<string,number>={один:1,одного:1,два:2,двух:2,три:3,трех:3,четыре:4,четырех:4,пять:5,пяти:5,шесть:6,шести:6,семь:7,восемь:8,девять:9,десять:10,одиннадцать:11,двенадцать:12,двенадцати:12};
export function closedWindow(q:string,day:string){
 const s=foldSource(q);const hits=[...s.matchAll(/(?:за|по данным за|за период|в течение)\s+(?:последни[ех]\s+)?(\d{1,2}|один|два|три|четыре|пять|шесть|семь|восемь|девять|десять|одиннадцать|двенадцать)\s+(?:завершенн\p{L}*|закрыт\p{L}*|полн\p{L}*)\s+месяц\p{L}*/gu)];
 const tail=hits.length?s.replace(hits[0]![0],''):s;if(/январ|феврал|март|апрел|(?<![а-я])ма[йея](?![а-я])|июн|июл|август|сентябр|октябр|ноябр|декабр|квартал|полугоди/u.test(tail))return;
 if(hits.length!==1||/(?:кроме|исключ|вместо| или |сравни.* с |не за|начиная|до |включая)/u.test(s)||/\b(?:19|20)\d\d\b/u.test(s))return;
 const n=months[hits[0]![1]!]??Number(hits[0]![1]);if(!(n>=1&&n<=36))return;
 const end=new Date(day.slice(0,7)+'-01T00:00:00Z'),start=new Date(end);start.setUTCMonth(start.getUTCMonth()-n);end.setUTCDate(0);return {source:hits[0]![0],months:n,period:{from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)}};
}
export function taskFor(question:string,prior?:string|null):AdvisoryTask|undefined{
 const q=foldSource(question);
 if(prior&&/(?:если|при|в случае)/u.test(q)&&/доход/u.test(q)&&/упад|сниз|сократ|потер/u.test(q)&&taskFor(prior)==='reserve-flow')return 'income-stress';
 if(/(?:сравн|выгод|сопостав)/u.test(q)&&/досрочн|погашен/u.test(q)&&/вклад|депозит/u.test(q))return 'debt-compare';
 if(/досрочн/u.test(q)&&/долг|кредит|погашен/u.test(q)&&/резерв|подушк|запас ликвид/u.test(q))return 'debt-reserve';
 if(/кредит|долг/u.test(q)&&/платеж/u.test(q)&&/процент|основн.*долг/u.test(q))return 'credit-components';
 if(/резерв|подушк/u.test(q)&&/доход/u.test(q)&&/расход/u.test(q)&&/план|хват|запас|пополн/u.test(q))return 'reserve-flow';
 if(/сокра|сниз|уменьш|сэконом/u.test(q)&&/расход|трат/u.test(q))return /повторя|регулярн/u.test(q)?'recurring-expense':'expense-categories';
}
// Only an explicitly household-wide, positive evidence frame may trigger
// automatic reads. Unknown words/identities, exclusions or custom filters
// abstain; this is NOT the grammar that decides whether a user can ask.
const vocab=/^(?:а|в|мне|мои[хм]?|моих|моим|как|на|по|и|из|с|со|за|у|к|до|что|есть|ли|чем|или|то|только|целиком|разниц\p{L}*|помог\p{L}*|можно|каки\p{L}*|где|начн\p{L}*|сам\p{L}*|заметн\p{L}*|категори\p{L}*|крупн\p{L}*|данн\p{L}*|учетом|пополн\p{L}*|ежемесячн\p{L}*|затрагивая|не|обязательн\p{L}*|общ\p{L}*|одн\p{L}*|правильн\p{L}*|стать\p{L}*|истори\p{L}*|посмотр\p{L}*|покаж\p{L}*|запис\p{L}*|объясн\p{L}*|операци\p{L}*|оцен\p{L}*|спланир\p{L}*|план\p{L}*|сократ\p{L}*|сниз\p{L}*|уменьш\p{L}*|расход\p{L}*|трат\p{L}*|платеж\p{L}*|кредит\p{L}*|основн\p{L}*|долг\p{L}*|процент\p{L}*|доход\p{L}*|резерв\p{L}*|запас\p{L}*|подушк\p{L}*|полн\p{L}*|закрыт\p{L}*|завершенн\p{L}*|последни\p{L}*|месяц\p{L}*|повторя\p{L}*|регулярн\p{L}*|три|двенадцать|январ\p{L}*|феврал\p{L}*|март\p{L}*|апрел\p{L}*|ма[йея]|июн\p{L}*|июл\p{L}*|август\p{L}*|сентябр\p{L}*|октябр\p{L}*|ноябр\p{L}*|декабр\p{L}*|год\p{L}*|20\d{2})$/u;
export function mayPrepare(q:string,task:AdvisoryTask|undefined){
 const s=foldSource(q);if(!task||/(?:^| )(?:в|у|по|без) (?:категории|магазине|банку|продавцу|счету|карте|контрагенту)(?: |$)|(?:вместо|исключ|кроме)/u.test(s)||/["';/<>=%]/u.test(s)||/\b(?:0|1\d{2,}|[3-9]\d+)\b/u.test(s)||/(?:^|\s)не (?!затрагивая обязательн)/u.test(s))return false;
 const window=closedWindow(s,'2000-01-01'),words=(window?s.replace(window.source,''):s).match(/[\p{L}\p{N}]+/gu);if(!words?.every(w=>vocab.test(w)))return false;
 return /(?:мо(?:их|им|и) (?:доход|расход|операци|запис)|посмотри(?:те)? (?:мою )?истори|в моих операци)/u.test(s);
}
export function relativeGoal(q:string,m:AgentMemo|undefined,b:AgentBasis,day:string,scopeHash:string,known:Known[],refs:{field:string;ref:FactRef}[],facts:AgentFacts){
 const s=foldSource(q);if(!m||m.date!==day||m.scopeHash!==scopeHash||m.globalRevision!==b.globalRevision||m.dataRevision!==b.dataRevision||m.accessRevision!==b.accessRevision||!/^а (?:если|теперь)|^если|^на |^что если/u.test(s)||/(?:вместо|не раньше|или|после |другую цель|больше доход|ставк|под процент|другой вариант)/u.test(s))return;
 const hits=[...s.matchAll(/(?:на (полгода|год)|на (\d{1,2}|один|два|три|четыре|пять|шесть|двенадцать) месяц\p{L}*) (раньше|позже)/gu)];if(hits.length!==1)return;
 // Do not interpret simultaneous amount/role/rate changes as a pure shift.
 if((s.match(/\d+/gu)??[]).length>(hits[0]![2]?.match(/^\d+$/u)?1:0)||/(?:рубл|тысяч|млн|миллион|удво|вдвое|втрое|(?:больше|меньше) (?:доход|трат)|пополам)/u.test(s))return;
 const saved=m.facts??[],applied=saved.filter(f=>f.outputKey==='active_duration'&&f.sourceKind==='calculation'&&f.meaning==='forecast'&&f.unit==='months');
 const prior=applied.length?applied:saved.filter(f=>f.unit==='months'&&f.sourceKind==='calculation'&&f.outputKey==='baseline_duration');
 if(prior.length!==1||!m.answer.includes(prior[0]!.display))return;
 const f=(role:string)=>known.find(k=>k.field===role),labels=['targetRubles','initialRubles','monthlyIncomeRubles','monthlyLivingRubles'];
 if(labels.some(k=>!f(k)||f(k)!.value!==m.known.find(o=>o.field===k)?.value)||f('annualRatePercent')&&f('annualRatePercent')!.value!=='0'||f('incomeBasis')?.value!=='На руки')return;
 const shift=hits[0]![1]==='полгода'?6:hits[0]![1]==='год'?12:months[hits[0]![2]!]??Number(hits[0]![2]);
 const target=Number(prior[0]!.value)+(hits[0]![3]==='раньше'?-shift:shift);if(!Number.isSafeInteger(target)||shift<1||target<1||target>600)return;
 const rem=BigInt(f('targetRubles')!.value)-BigInt(f('initialRubles')!.value),flow=BigInt(f('monthlyIncomeRubles')!.value)-BigInt(f('monthlyLivingRubles')!.value);if(rem<=0n||flow<=0n)return;
 const base=BigInt(prior[0]!.value);if(base<=0n)return;
 if(!applied.length&&(rem+flow-1n)/flow!==base)return;
 if(applied.length){const priorContrib=saved.filter(f=>f.outputKey==='current_contribution'&&f.sourceKind==='calculation'&&f.meaning==='forecast'&&f.unit==='money');if(priorContrib.length!==1||BigInt(priorContrib[0]!.value)!==(rem+base-1n)/base)return;}
 const monthly=(rem+BigInt(target)-1n)/BigInt(target),deps=refs.filter(r=>labels.includes(r.field)).map(r=>r.ref);
 const resultRefs=[];for(const [label,unit,val,outputKey] of [[applied.length?'Предыдущий действующий срок':'Исходный срок','months',base,'prior_duration'],['Новый срок','months',BigInt(target),'active_duration'],['Нужное пополнение в месяц','money',monthly,'current_contribution'],['Изменение ежемесячного взноса','money',monthly-flow,'contribution_delta']] as const)resultRefs.push(facts.add(b,{label,unit,outputKey,...(outputKey==='active_duration'?{bindFields:['months']}:{}),value:String(val),meaning:'forecast',method:'modelled',sourceKind:'calculation',coverage:'conditional',dependencies:deps,sourceRefs:[]}));
 return {remainingQuestion:s.replace(hits[0]![0],'к уже рассчитанному действующему сроку'),status:'applied' as const,field:'months',before:resultRefs[0]!,current:resultRefs[1]!,results:resultRefs.slice(2)};
}

// A generic saving-goal comparison, not a quoted bank offer. Use only a
// complete same-basis personal baseline and an admissible published term band.
// The alternative is explicitly hypothetical and never changes the goal.
export function compareTargetYield(facts:AgentFacts,b:AgentBasis,known:{field:string;ref:FactRef}[]){
 const all=facts.list(b),base=all.filter(f=>f.sourceKind==='calculation'&&f.unit==='months'&&f.label.includes('базовый сценарий')),cash=all.find(f=>f.label==='Доступное базовое пополнение'&&f.unit==='money'&&f.sourceKind==='calculation');
 if(base.length!==1||!cash||BigInt(cash.value)<=0n||all.some(f=>f.label==='Срок при условном сохранении ставки'))return;
 const term=Number(base[0]!.value);if(term<1||term>600)return;
 const rateLabel='Средневзвешенная ставка: '+(term<=12?'до 1 года':'свыше 1 года');
 const rates=all.filter(f=>f.label===rateLabel&&f.sourceKind==='public'&&f.unit==='percent'&&f.coverage==='conditional'&&f.bindFields?.includes('annualRatePercent')&&f.sourceRefs.length===1);
 const by=(field:string)=>{const k=known.find(k=>k.field===field);return k?facts.get(b,k.ref):undefined;},target=by('targetRubles'),initial=by('initialRubles');
 if(!target||!initial||by('annualRatePercent'))return;
 const rub=(s:string)=>{const n=BigInt(s);return (n/100n)+'.'+String(n%100n).padStart(2,'0');};
 if(rates.length!==1||BigInt(rates[0]!.value)<=0n||BigInt(rates[0]!.value)>10000n){
  // Sensitivity rather than a made-up bank yield: one contribution period
  // earlier, same target/capital, end-of-month contributions and zero yield.
  if(term<=1||all.some(f=>f.label==='Взнос для сокращения срока на месяц'))return;
  const r=calculateFinancial({kind:'savings_goal',targetRubles:rub(target.value),initialRubles:rub(initial.value),months:term-1,annualRatePercent:'0'});
  const amount=requiredFinancialMetric(r,'monthly_addition'),refs=[base[0]!.ref,cash.ref,initial.ref,target.ref];
  if(BigInt(amount)>BigInt(cash.value))facts.add(b,{label:'Взнос для сокращения срока на месяц',unit:'money',value:amount,coverage:'conditional',sourceKind:'calculation',dependencies:refs,sourceRefs:[]});return;
 }
 const rate=rates[0]!,result=calculateFinancial({kind:'goal_term',targetRubles:rub(target.value),initialRubles:rub(initial.value),annualRatePercent:rub(rate.value),monthlyAdditionRubles:rub(cash.value)});
 const months=requiredFinancialMetric(result,'months');if(Number(months)<1||Number(months)>term)return;
 facts.add(b,{label:'Срок при условном сохранении ставки',meaning:'forecast',sourceKind:'calculation',coverage:'conditional',unit:'months',value:months,dependencies:[target.ref,initial.ref,cash.ref,rate.ref],sourceRefs:rate.sourceRefs});
}
