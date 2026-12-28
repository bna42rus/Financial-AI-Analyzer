import {foldSource} from '../next/source-literals.ts';
import type {AgentMemo} from './answer.ts';
import type {Known} from './context.ts';
import type {AgentBasis,AgentFacts,FactRef} from './facts.ts';
export type AdvisoryTask='expense-categories'|'recurring-expense'|'reserve-flow'|'credit-components'|'debt-reserve'|'income-stress'|'debt-compare';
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
 const s=foldSource(q);if(!m||m.date!==day||m.scopeHash!==scopeHash||m.globalRevision!==b.globalRevision||m.dataRevision!==b.dataRevision||m.accessRevision!==b.accessRevision||!/^а (?:если|теперь)|^если|^на |^что если/u.test(s)||/(?:вместо|не раньше|или|еще на|после |другую цель|больше доход|ставк|под процент|другой вариант)/u.test(s))return;
 const hits=[...s.matchAll(/(?:на (полгода|год)|на (\d{1,2}|один|два|три|четыре|пять|шесть|двенадцать) месяц\p{L}*) (раньше|позже)/gu)];if(hits.length!==1)return;
 // Do not interpret simultaneous amount/role/rate changes as a pure shift.
 if((s.match(/\d+/gu)??[]).length>(hits[0]![2]?.match(/^\d+$/u)?1:0)||/(?:рубл|тысяч|млн|миллион|удво|вдвое|втрое|(?:больше|меньше) (?:доход|трат)|пополам)/u.test(s))return;
 const prior=(m.facts??[]).filter(f=>f.unit==='months'&&f.sourceKind==='calculation');if(prior.length!==1||!prior[0]!.label.includes('базовый сценарий')||!m.answer.includes(prior[0]!.display))return;
 const f=(role:string)=>known.find(k=>k.field===role),labels=['targetRubles','initialRubles','monthlyIncomeRubles','monthlyLivingRubles'];
 if(labels.some(k=>!f(k)||f(k)!.value!==m.known.find(o=>o.field===k)?.value)||f('annualRatePercent')&&f('annualRatePercent')!.value!=='0'||f('incomeBasis')?.value!=='На руки')return;
 const shift=hits[0]![1]==='полгода'?6:hits[0]![1]==='год'?12:months[hits[0]![2]!]??Number(hits[0]![2]);
 const target=Number(prior[0]!.value)+(hits[0]![3]==='раньше'?-shift:shift);if(!Number.isSafeInteger(target)||shift<1||target<1||target>600)return;
 const rem=BigInt(f('targetRubles')!.value)-BigInt(f('initialRubles')!.value),flow=BigInt(f('monthlyIncomeRubles')!.value)-BigInt(f('monthlyLivingRubles')!.value);if(rem<=0n||flow<=0n)return;
 const base=(rem+flow-1n)/flow;if(base!==BigInt(prior[0]!.value))return;
 const monthly=(rem+BigInt(target)-1n)/BigInt(target),deps=refs.filter(r=>labels.includes(r.field)).map(r=>r.ref);
 for(const [label,unit,val] of [['Исходный срок', 'months',base],['Новый срок','months',BigInt(target)],['Нужное пополнение в месяц','money',monthly],['Изменение ежемесячного взноса','money',monthly-flow]] as const)facts.add(b,{label,unit,value:String(val),sourceKind:'calculation',coverage:'conditional',dependencies:deps,sourceRefs:[]});
 return true;
}
