import {scalarSource} from './scalar-proof.ts';
import {conversationPolicy,topicExcerpt,type TopicCandidate} from './conversation-policy.ts';
import {evidencePlan} from './evidence-plan.ts';
import {closedWindow} from './advice-basis.ts';
import {inputEvidence,conversationalLink,type Known} from './input-evidence.ts';
export type {Known} from './input-evidence.ts';
import {foreignGoalUnit} from '../next/goal-context.ts';
import {foldSource} from '../next/source-literals.ts';
import {historicalMonthLabel,historicalReadPeriodFacts as periodFacts} from '../next/period.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {calculatorRublesMinor,calculatorCapabilities} from '../calculators.ts';
import {readCapability,type Query} from '../registry.ts';
import {canonicalQuery} from '../next/financial-equality.ts';
import type {Environment} from '../next/tasks.ts';
import type {NewFact} from './facts.ts';
import type {AgentMemo} from './answer.ts';

const labels:Record<string,string>={downPaymentRubles:'Первоначальный взнос для покупки',unassignedMoney:'Указанная сумма с неустановленной ролью',targetRubles:'Цель накопления',initialRubles:'Уже накоплено',priceRubles:'Цена покупки',monthlyIncomeRubles:'Доход в месяц',monthlyLivingRubles:'Расходы на жизнь в месяц',months:'Срок в месяцах',annualRatePercent:'Заданная условная ставка',incomeBasis:'Основание дохода',risk_preference:'Отношение к риску',liquidity:'Потребность в свободном доступе',profession:'Профессия'};
const yearWindow=(d:string)=>{const end=new Date(d.slice(0,7)+'-01T00:00:00.000Z'),start=new Date(end);start.setUTCFullYear(start.getUTCFullYear()-1);end.setUTCDate(0);return {from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};};
export const consultationIntent=(q:string)=>/(?:как (?:мне |нам |лучше )?(?:накопить|собрать|сэкономить|сократить|достичь|поступить|распорядиться)|помоги(?:те)? (?:накопить|выбрать|решить|спланировать)|посоветуй|посоветуйте|что (?:выгоднее|предпочесть|лучше делать)|предложи(?:те)? (?:стратеги|план|вариант)|какие (?:есть )?(?:варианты|стратегии)|как бы (?:ты|вы) поступил|дай совет|как (?:мне |нам )?это сделать|что (?:мне |нам )?делать)/iu.test(q);
// A typed continuation is created only for an operand of a calculator
// actually described in this conversation. The money type alone never makes
// an answer to a deposit question a principal for an unrelated loan.
export function operandField(key:string){
 const m=/^input:([a-z][a-z0-9_]{0,40}):([a-z][A-Za-z0-9]{0,60})$/u.exec(key);if(!m)return;
 const cap=calculatorCapabilities.find(c=>c.kind===m[1]);const name=m[2]!;
 if(!cap||!(cap.schema.required as readonly string[]).includes(name)||!Object.hasOwn(cap.schema.properties,name))return;
 const unit=name.endsWith('Rubles')?'money':name.endsWith('Percent')?'percent':name==='months'||name.endsWith('Months')?'months':null;
 return unit?{calculator:cap.kind,name,unit} as const:undefined;
}
function operandReply(key:string,q:string):Known|undefined{
 const spec=operandField(key);if(!spec||q.length>75||foreignGoalUnit(q))return;
 const s=foldSource(q).replace(/[.!?]+$/u,'');let value:string;
 try{if(spec.unit==='money')value=parseMoneyLiteral(s);
  else if(spec.unit==='percent'){const n=/^(\d+(?:[.,]\d{1,2})?)\s*%?(?: годовых)?$/u.exec(q.trim().replace(/[.!?]+$/u,''));if(!n)return;value=calculatorRublesMinor(n[1]!);}
  else{const n=/^(?:на |за )?(\d{1,3})(?: (мес\p{L}*|год\p{L}*|лет))?$/u.exec(s);if(!n)return;value=String(+n[1]!*(n[2]&&!n[2].startsWith('мес')?12:1));if(+value<1||+value>600)return;}
 }catch{return;}
 return {field:key,value,unit:spec.unit,quote:q};
}
export function prepareAgentContext(env:Environment,memo?:AgentMemo,lockedQuery?:Query,modelOwnsTopic=false){
 const q=env.question;
 const operand=memo?.field?operandReply(memo.field,q):undefined;
 const zeroReply=memo?.field==='initial_savings'&&memo.date===env.date&&/^(?:(?:начального (?:взноса|капитала)|накоплений|сбережений)(?: у (?:меня|нас))? )?(?:пока |еще )?нет[.!]?$/u.test(foldSource(q.split(/[.!?]/u)[0]!));
 const pendingReply=!!operand||zeroReply||!!memo?.field&&memo.date===env.date&&q.length<=100&&(memo.field==='horizon'?/^(?:на |за )?(?:[0-9]+|один|два|три|четыре|пять|шесть|семь|восемь|девять|десять)\s+(?:мес|год|лет)/iu.test(q.trim()):(()=>{try{parseMoneyLiteral(q.trim().replace(/[.!?]+$/u,''));return true;}catch{return false;}})());
 const parsed=inputEvidence(q),active=!!memo&&memo.accessRevision===env.accessRevision&&memo.globalRevision===env.global.revision;
 const amountRoleReply=!!memo&&memo.field==='amount_role'&&memo.known.filter(v=>v.field==='unassignedMoney').length===1&&/^(?:(?:эта сумма|эти деньги|это|они) )?(?:(?:уже (?:есть|накоплен[аы]?|отложен[аы]?)|еще (?:нет|предстоит накопить)))[.!]?$/iu.test(foldSource(q));
 const access=conversationPolicy(q),intent=evidencePlan(q),declined=access.deny||!!memo?.privateReadsDeclined&&!access.reset&&!intent.history;
 const topicEligible=active&&!access.reset&&!declined&&!intent.unavailable&&!intent.generic;
 const sameVersions=!!memo&&memo.dataRevision===env.dataRevision&&memo.date===env.date;
 // A revision is objective only when it has a single prior, actually published
 // duration to change and an explicit relative operand in this message. The
 // active-scenario builder separately revalidates input money, span and units.
 const durationDelta=sameVersions&&memo.facts?.some(f=>(f.outputKey==='baseline_duration'||f.outputKey==='active_duration')&&f.unit==='months'&&memo.answer.includes(f.display))&&/(?:^|\s)на (?:полгода|год|(?:[0-9]{1,2}|один|два|три|четыре|пять|шесть) месяц\p{L}*) (?:раньше|позже)(?:[\s?!.;,]|$)/iu.test(q)&&!parsed.known.some(k=>k.unit==='money')&&!parsed.unknown.length;
 const asksTerm=scalarSource(q)==='duration';
 const fillsGoal=!!memo&&sameVersions&&asksTerm&&!memo.selection&&memo.known.filter(k=>k.field==='targetRubles'&&!k.conditional).length===1&&!parsed.unknown.length&&!parsed.known.some(k=>k.field==='targetRubles'||k.field==='priceRubles')&&['monthlyIncomeRubles','monthlyLivingRubles','initialRubles'].every(f=>parsed.known.filter(k=>k.field===f&&!k.conditional).length===1);
 const continuation=topicEligible&&
  (amountRoleReply||(memo.status==='clarify'||memo.status==='partial'&&!!memo.field)&&pendingReply||durationDelta||fillsGoal||!modelOwnsTopic&&conversationalLink(q,memo,parsed.known));
 const fresh=!!memo&&memo.dataRevision===env.dataRevision;
 const candidate:TopicCandidate|null=topicEligible&&fresh&&memo.date===env.date&&!continuation?{kind:'previous_user_topic_not_bound',question:topicExcerpt(memo.topicParent??memo.rootQuestion??memo.question),...(memo.question!==(memo.topicParent??memo.rootQuestion??memo.question)?{lastQuestion:topicExcerpt(memo.question)}:{})}:null;
 // Only literal user conditions are independent of ledger revisions. Never
 // replay an old observation, total or an old rendered financial answer.
 const known=new Map<string,Known>();if(continuation){for(const k of memo.known)if((!k.conditional||k.field==='annualRatePercent'&&k.unit==='percent'&&!/(?:без процент|без ставк|не (?:используй|бери)|забудь|другой (?:продукт|расчет)|новая цель)/iu.test(q))&&k.field!=='unassignedMoney')known.set(k.field,k);if(operand)known.set(operand.field,operand);}
 if(continuation&&zeroReply)known.set('initialRubles',{field:'initialRubles',unit:'money',value:'0',quote:q.split(/[.!?]/u)[0]!});
 if(continuation&&amountRoleReply&&memo){const amount=memo.known.find(v=>v.field==='unassignedMoney')!;const f=/уже/iu.test(q)?'initialRubles':'targetRubles';if(!known.has(f))known.set(f,{...amount,field:f,quote:amount.quote+'; '+q});}
 const byRole=new Map<string,Known[]>();for(const k of parsed.known)if(Object.hasOwn(labels,k.field))byRole.set(k.field,[...(byRole.get(k.field)??[]),k]);
 if(continuation&&known.has('targetRubles')&&!byRole.has('initialRubles')&&/(?:начальн[а-я]* (?:взнос[а-я]*|капитал[а-я]*)|накоплен[а-я]*|сбережени[а-я]*|отложенн[а-я]* денег)(?: у (?:меня|нас))? (?:пока |еще )?нет(?:[.!?,]|$)/iu.test(q))
  byRole.set('initialRubles',[{field:'initialRubles',unit:'money',value:'0',quote:q.split(/[.!?]/u)[0]!}]);
 // The original missing field is bound to this chat and data revision.
 // A bare number is not silently assigned when no such question was asked.
 if(continuation&&memo&&(memo.status==='clarify'||memo.status==='partial')&&memo.field&&!foreignGoalUnit(q)){
  const reply=foldSource(q).replace(/[.!?]+$/u,'');
  const moneyRole:Record<string,string>={net_income:'monthlyIncomeRubles',living_expenses:'monthlyLivingRubles',initial_savings:'initialRubles',goal_amount:'targetRubles'};
  if(memo.field==='horizon'){
   const numbers:Record<string,string>={один:'1',одного:'1',два:'2',двух:'2',три:'3',трех:'3',четыре:'4',пять:'5',шесть:'6',семь:'7',восемь:'8',девять:'9',десять:'10'};
   const t=/^(?:на |за )?(\d{1,3}) (месяц(?:а|ев)?|мес|года?|лет)$/u.exec(reply.split(' ').map(w=>numbers[w]??w).join(' '));
   if(t){const n=Number(t[1])*(t[2]!.startsWith('мес')?1:12);if(n>0&&n<=600)known.set('months',{field:'months',value:String(n),unit:'months',quote:q});}
  }else if(Object.hasOwn(moneyRole,memo.field)&&reply.length<70){
   try{const role=moneyRole[memo.field]!;const value=parseMoneyLiteral(reply);if(BigInt(value)>=0n){
    known.set(role,{field:role,value,unit:'money',quote:q});if(memo.field==='net_income')known.set('incomeBasis',{field:'incomeBasis',value:'На руки',unit:'text',quote:q});
   }}catch{/* Original question stays in context. */}
  }else if(['risk_preference','profession','liquidity'].includes(memo.field)&&q.length<=100&&!/[<>@]|https?:/iu.test(q))known.set(memo.field,{field:memo.field,value:q,quote:q,unit:'text'});
 }
 const conflicts:string[]=[];for(const [role,rows] of byRole){if(rows.length!==1){known.delete(role);conflicts.push(role);}else known.set(role,rows[0]!);}
 let selectedPriorWindow=false,calendarUnresolved=false;
 const queryList:{label:string;query:Query;exploratory?:boolean}[]=[],add=(label:string,query:Query,exploratory=true)=>{const normalized=readCapability.parse(query);if(!queryList.some(x=>canonicalQuery(x.query)===canonicalQuery(normalized)))queryList.push({label,query:normalized,exploratory});};
 if(lockedQuery)add('По явно установленным условиям запроса',lockedQuery,false);
 const global=env.global.filter,periods=(()=>{try{return (()=>{const bound=continuation&&sameVersions&&memo?.periods?.length===1?memo.periods[0]!.period:global;const current=periodFacts(q,env.date,bound);const rel=closedWindow(q,env.date);if(rel&&!current.length)return [rel];if(current.length||!memo)return current;
 if(!continuation){if(!modelOwnsTopic||!candidate||!sameVersions||!memo.periods?.length)return current;selectedPriorWindow=true;return memo.periods;}
 if(memo.periods?.length)return memo.periods;const root=memo.rootQuestion??memo.question;const old=periodFacts(root,env.date,global),r=closedWindow(root,env.date);return old.length?old:r?[r]:[];})().filter(p=>p.period.from&&p.period.through).slice(0,4);}catch(error){if(error instanceof TypeError&&/^TASK_PERIOD_/u.test(error.message))calendarUnresolved=true;return [];}})();
 // These are offered *labelled* evidence windows, not a guessed answer to an
 // unresolved date. Respect active account/category scope on every query.
 const windows=calendarUnresolved?[]:periods.length?periods.map(p=>({label:historicalMonthLabel(p.source,p.period),from:p.period.from!,through:p.period.through!})):
  global.from||global.through?[{label:'активный период',from:global.from,through:global.through}]:[{label:'последние двенадцать завершённых месяцев',...yearWindow(env.date)}];
 const inherited=(continuation||modelOwnsTopic&&topicEligible&&sameVersions&&!!candidate)&&memo?.selection?memo.selection:null;
 // Only merge restrictions, never take their union. A changed dataset requires
 // reselection of owner entities; a stale selection is not a blank selection.
 const exactScope=lockedQuery&&Object.keys(lockedQuery.filter).some(k=>!['from','through'].includes(k));
 for(const w of (exactScope?[]:windows))for(const [metric,label] of [['income','Доходы'],['expenses','Расходы']] as const){
  // An explicit question selects a period, but cannot silently widen an active global filter.
  const from=w.from&&global.from?(w.from>global.from?w.from:global.from):w.from??global.from;
  const through=w.through&&global.through?(w.through<global.through?w.through:global.through):w.through??global.through;
  if(from&&through&&from>through)continue;
  const filter={...global,...(from?{from}:{}),...(through?{through}:{})};
  add(label+' · '+w.label,{name:'query_finances',metric,grouping:'none',comparison:'none',filter});
  add(label+' по месяцам · '+w.label,{name:'query_finances',metric,grouping:'time',comparison:'none',filter});
 }
 let inheritedBlocked=!!(memo?.scopeNotReusable||memo?.selection&&!inherited)&&!access.reset&&!lockedQuery;
 if(inheritedBlocked)queryList.length=0;
 if(inherited){if(!fresh){queryList.length=0;inheritedBlocked=true;}else{
  const filters=Object.entries(inherited.filter).filter(([k])=>k!=='from'&&k!=='through');
  const q2=queryList.flatMap(item=>{const f={...item.query.filter} as Record<string,unknown>;
   for(const [k,v] of filters){if(Object.hasOwn(f,k)&&JSON.stringify(f[k])!==JSON.stringify(v))return [];f[k]=v;}
   return [{...item,exploratory:false,query:readCapability.parse({...item.query,filter:f}),label:item.label+' · '+inherited.label}];});
  queryList.splice(0,queryList.length,...q2);inheritedBlocked=!q2.length;
 }}
 if(calendarUnresolved)queryList.length=0;
 return {calendarUnresolved,selectedPriorWindow,periods:periods.map(v=>({source:v.source,period:v.period})),inherited,inheritedBlocked,unassigned:parsed.unknown,known:[...known.values()],conflicts,periodKnown:periods.length>0||!!(global.from&&global.through),issuedQueries:queryList,privateReadsDeclined:declined,contextCandidate:candidate,previous:continuation?{question:memo!.rootQuestion??memo!.question,lastQuestion:memo!.question,...(fresh&&memo!.topicParent?{userTopic:memo!.topicParent}:{}),answer:null,field:memo!.field??null}:null};
}
export function knownInput(k:Known):NewFact{
 const op=operandField(k.field);
 if(op&&k.unit===op.unit)return {label:op.unit==='money'?'Указанная сумма для расчёта':op.unit==='percent'?'Указанный процент для расчёта':'Указанный срок для расчёта',unit:op.unit,value:k.value,sourceKind:'user',coverage:'exact',dependencies:[],sourceRefs:[],bindFields:[op.name],bindKind:op.calculator};
 if(!Object.hasOwn(labels,k.field)||!['money','months','percent','text'].includes(k.unit))throw new TypeError('AGENT_LOCKED_FACT_INVALID');
 return {meaning:k.field==='targetRubles'?'goal':k.field==='initialRubles'?'stock':k.field.startsWith('monthly')?'flow':'input',label:labels[k.field]!,unit:k.unit as NewFact['unit'],value:k.value,sourceKind:'user',coverage:k.conditional||k.estimate?'conditional':'exact',dependencies:[],sourceRefs:[],bindFields:k.unit==='text'||k.field==='unassignedMoney'?[]:[k.field]};
}
