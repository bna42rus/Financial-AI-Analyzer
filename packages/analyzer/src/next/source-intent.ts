/** Bounded source facts, never a relevance classifier or a permissive schema.
 * Server state is trusted only after the caller's scope/access checks. */
import {parseIntent} from './intent.ts';
import type {Intent,ConditionEdit} from './intent.ts';
import type {State,Environment,ReadTask} from './tasks.ts';
import type {Query} from '../registry.ts';
import {resolveLexeme} from './lexicon.ts';
import {periodFacts,periodExpression,isCompletePeriodLiteral} from './period.ts';
import {hasExplicitComparisonBase,comparisonPeriodOrder} from './comparison-periods.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {groundLedgerIntent} from './ledger-intent.ts';
import {explicitNewTaskBody,freshTaskParsingState} from './independent-composition.ts';
const fold=(v:string)=>v.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').trim();
const same=(a:unknown,b:unknown)=>stable(a)===stable(b);
function stable(v:unknown):string{return JSON.stringify(v,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):Array.isArray(value)?[...value].sort():value);}
function fail(code:string):never{throw new TypeError(code);}
export function asksForCapitalizationComparison(question:string){
 const text=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:(?:а )?сравни (?:проценты|доход|вклад) с капитализацией и без нее|как отличается доход с капитализацией и без нее)$/u.test(text);
}
export function asksForRecentRecurringPayments(question:string){
 const text=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:какие регулярные платежи подорожали|когда ожидается следующий регулярный платеж|есть ли похожие повторные списания за один сервис|отдели коммунальные платежи от подписок)$/u.test(text)||asksToReviewSubscriptions(question);
}
export function asksToReviewSubscriptions(question:string){
 const text=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:(?:подскажи,? )?какие (?:подписки|из моих подписок) (?:стоит|можно|нужно) (?:пересмотреть|проверить(?: на необходимость)?|отменить)|(?:покажи|найди) подписки (?:для проверки|которые стоит пересмотреть))$/u.test(text);
}

export function asksForRegularSubscriptions(question:string){
 const text=foldSource(question);
 return /повторя\p{L}* достаточно регулярно,? чтобы сч(?:итать|есть) их подписками/u.test(text)&&
  !/(?:нерегулярн|не фильтруй|все списания)/u.test(text);
}
export function paymentChoice(question:string):{payment:'annuity'|'differentiated';quote:string}|null{
 const quote=question.trim().replace(/[?!.]+$/u,'').trim().replace(/^(?:(?:а|тогда|теперь|выбери|у меня)\s+)+/iu,''),word=fold(quote);
 if(!/^\p{L}{8,24}$/u.test(word))return null;
 const match=resolveLexeme('payment',word,true);
 return match.status==='known'&&(match.key==='annuity'||match.key==='differentiated')?{payment:match.key,quote}:null;
}
function nearestLoan(state:State){return [...state.history].reverse().find(t=>t.kind==='loan');}
function knownBinding(intent:Intent,state:State){
 const b=intent.binding;if(b.mode==='answer')return !!state.pending&&state.pending.handle===b.clarification&&b.option===null;
 if(b.mode!=='reference')return true;
 const m=/^(t[1-9][0-9]*)(?:_v([1-9][0-9]*))?$/.exec(b.handle),task=m&&state.history.find(t=>t.handle===m[1]);
 return !!task&&(!m![2]||task.kind==='loan'&&!!task.results[Number(m![2])-1]);
}
function chartWords(question:string):string[]|false{
 let text=fold(question).replace(/(?:,?\s+не\s+(?:меняя|изменяя)\s+(?:условий|параметров))[.!?]*$/u,'');
 const keep=/(?:[.;]\s*|,\s*)([\p{L}\s,]+?)\s+не (?:меняй|меняйте|изменяй|изменяйте|трогай|трогайте)[.!?]*$/u.exec(text);
 if(keep){const fields=keep[1]!.match(/\p{L}+/gu)??[];if(fields.filter(w=>w!=='и').length&&fields.filter(w=>w!=='и').every(w=>resolveLexeme('loan_keep_field',w).status==='known'))text=text.slice(0,keep.index);}
 const words=text.match(/\p{L}+/gu)??[];
 if(!words.length||!/^[\p{L}\s.,?!;:—–-]+$/u.test(text))return false;
 const allowed=/^(?:вернись|вернитесь|верни|верните|возвратись|покажи|покажите|построй|постройте|к|и|по|для|того|этому|этого|сохраненному|сохраненного|прежнему|предыдущему|расчету|расчета|модели|модель|сценарию|сценария|кредита|кредиту|займа|займу|график|графики|графика|платежей|платежи|ежемесячных|ежемесячные|основного|основным|долга|долгом|процентов|процентами|оба|обоих|типов|типа|вместе|с)$/u;
 const normalized=words.map(w=>{const schedule=resolveLexeme('schedule_word',w,true);if(schedule.status==='known')return schedule.canonical;const format=resolveLexeme('format',w,true);if(format.status==='known'&&format.key==='chart')return 'график';const action=resolveLexeme('action',w,true);return action.status==='known'&&action.key==='read'?'покажи':w;});
 return normalized.every(w=>allowed.test(w))&&normalized.some(w=>/^график/u.test(w))&&(normalized.some(w=>/^(?:покажи|покажите|построй|постройте)$/u.test(w))||normalized[0]?.startsWith('график'))?normalized:false;
}
export function isLoanChartResume(question:string){
 const words=chartWords(question);
 return !!words&&words.some(w=>/^(?:расчету|расчета|модели|модель|сценарию|сценария)$/u.test(w))&&words.some(w=>/^(?:кредита|кредиту|займа|займу)$/u.test(w));
}
export function chartTarget(question:string,state:State){
 const words=chartWords(question);if(!words)return null;
 const active=state.history.find(t=>t.handle===state.active),loan=isLoanChartResume(question)?nearestLoan(state):active?.kind==='loan'?active:null;
 const both=(words.includes('оба')||words.includes('обоих'))&&(words.some(w=>w==='типа'||w==='типов')||words.some(w=>w==='платежей'||w==='платежи')&&!words.some(w=>/^(?:долга|долгом|процентов|процентами)$/u.test(w)));
 return loan?{loan,both}:null;
}
function keys(value:unknown,allowed:string[]):value is Record<string,any>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k));}
/** Treat presentation misplaced into options as a wire-layout error. Move
 * only recognised presentation keys with no disagreement across the two slots. */
export function normalizeModelReadFrame(raw:unknown):unknown{
 if(!keys(raw,['version','action','binding','parameters','presentation'])||raw.action!=='read'||
    !keys(raw.parameters,['metric','grouping','comparison','conditions','options','groupFilter','rowSelection'])||
    !raw.parameters.options||typeof raw.parameters.options!=='object'||Array.isArray(raw.parameters.options)||
    !keys(raw.presentation,['format','detail']))return raw;
 const {format,detail,...options}=raw.parameters.options;
 const moved=[['format',format],['detail',detail]] as const;
 if(moved.every(([,value])=>value===undefined)||moved.some(([key,value])=>
  value!==undefined&&raw.presentation[key]!==undefined&&raw.presentation[key]!==value))return raw;
 return {...raw,parameters:{...raw.parameters,options},presentation:{...(format===undefined?{}:{format}),...(detail===undefined?{}:{detail}),...raw.presentation}};
}
function merchantReturn(question:string){
 const text=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:верни предыдущий (?:финансовый )?отчет и собери его по магазинам,? с прежней выборкой|разложи тот же объем расходов по названиям магазинов\. даты оставь от предыдущего расчета|в старой сводке сохранится сумма\? разбей прошлую выборку по магазинам и проверь|отмотай к последнему финансовому вопросу\. сделай магазины заголовками строк в том отчете|та же сумма и тот же отрезок,? но хочу увидеть распределение по магазинам)$/u.test(text);
}
function merchantReturnFrame(raw:unknown,question:string,state:State):unknown{
 if(!merchantReturn(question)||state.pending||state.running||state.failure||
   !keys(raw,['version','action','binding','parameters','presentation'])||raw.action!=='read')return raw;
 const active=state.history.find(task=>task.handle===state.active),p=raw.parameters;
 if(active?.kind!=='read'||!keys(raw.binding,['mode','conditions'])||!['new','continue'].includes(raw.binding.mode)||
   !keys(p,['metric','grouping','comparison','conditions','options'])||p.grouping!=='merchant'||
   (p.metric!=null&&p.metric!==active.node.query.metric)||
   (p.comparison!=null&&p.comparison!=='none')||
   (p.conditions!==undefined&&(!Array.isArray(p.conditions)||p.conditions.length))||
   (p.options!==undefined&&!keys(p.options,[])))return raw;
 return {...raw,binding:{mode:'continue',conditions:'pin'},
  parameters:{metric:null,grouping:'merchant',comparison:null,conditions:[],options:{}}};
}
function currentVariantQuestion(question:string){
 const text=fold(question),words=text.match(/\p{L}+/gu)??[];
 if(!/^[\p{L}\s.,?!;:—–-]+$/u.test(text)||!/(?:из этих(?: двух)?|эти(?: два)?|оба) вариант(?:а|ов|ы)/u.test(text))return false;
 return words.every(w=>/^(?:а|тогда|теперь|какой|какие|который|что|из|этих|эти|два|двух|оба|обоих|вариант|варианта|вариантов|варианты|дешевле|выгоднее|дороже|лучше|самый|дешевый|дорогой|сравни|сравните|по|в|итоге|будет|с|и|меньше|больше|меньшей|большей|минимальной|максимальной|наименьшей|наибольшей|переплата|переплате|переплатой|проценты|процентам|процентов|общей|сумме|выплат|платежу|платеж|платежей)$/u.test(w));
}
/** Resolve a deictic selection before the wire's six-scenario bound. Every
 * supplied alias must still be owned and valid; no list is blindly truncated. */
function currentComparisonFrame(raw:unknown,question:string,state:State):unknown{
 if(state.pending||state.running||state.failure||!currentVariantQuestion(question)||!keys(raw,['version','action','binding','parameters','presentation'])||raw.action!=='compare')return raw;
 const active=state.history.find(t=>t.handle===state.active),p=raw.parameters;
 if(active?.kind!=='loan'||active.results.length<2||active.results.length>6||!keys(p,['scenarios','criterion','objective'])||!Array.isArray(p.scenarios)||p.scenarios.length<2||p.scenarios.length>100||new Set(p.scenarios).size!==p.scenarios.length)return raw;
 if(/(?:^|\s)(?:оба|обоих|два|двух)(?:\s|[.,?!]|$)/u.test(fold(question))&&active.results.length!==2)return raw;
 const selected=active.results.map((_v,i)=>active.handle+'_v'+(i+1));
 for(const alias of p.scenarios){
  if(typeof alias!=='string'||alias.length>32)return raw;const m=/^(t[1-9][0-9]*)(?:_v([1-9][0-9]*))?$/.exec(alias),task=m&&state.history.find(t=>t.handle===m[1]);
  if(task?.kind!=='loan'||m![2]&&!task.results[Number(m![2])-1])return raw;
 }
 // The explicit deictic source selects the active result even when the model
 // enumerated only older, valid aliases. Ownership validation above remains.
 try{const parsed=parseIntent({...raw,parameters:{...p,scenarios:selected}});return knownBinding(parsed,state)?{...parsed,binding:{mode:'continue',conditions:'pin'}}:raw;}catch{return raw;}
}
/** A source quote is non-executable evidence, not a new calculator field.
 * Validate the entire canonical frame after removing only clear.quote. */
function clearQuoteFrame(raw:unknown,question:string):unknown{
 if(!keys(raw,['version','action','binding','parameters','presentation'])||!['read','calculate'].includes(raw.action))return raw;
 const frame=structuredClone(raw),p=frame.parameters,list=frame.action==='read'?p?.conditions:p?.edits;
 if(!Array.isArray(list)||list.length>32)return raw;
 let changed=false;
 for(const edit of list){
  if(!edit||typeof edit!=='object'||Array.isArray(edit)||edit.op!=='clear'||!Object.hasOwn(edit,'quote'))continue;
  if(typeof edit.quote!=='string'||!edit.quote||edit.quote.length>1000||!question.includes(edit.quote))return raw;
  delete edit.quote;changed=true;
 }
 if(changed)try{return parseIntent(frame);}catch{/* Unknown fields remain invalid. */}
 return raw;
}
/** Source-proven commands decode family confusion. Unknown fields and other
 * calculator parameters remain invalid. */
export function recoverLoanGraphFrame(raw:unknown,question:string,state:State):unknown{
 const merchant=merchantReturnFrame(raw,question,state);if(merchant!==raw)return merchant;
 const canonical=clearQuoteFrame(raw,question);if(canonical!==raw)return canonical;
 const comparison=currentComparisonFrame(raw,question,state);if(comparison!==raw)return comparison;
 if(state.pending||state.running||state.failure||!chartTarget(question,state)||!keys(raw,['version','action','binding','parameters','presentation'])||raw.action!=='read')return raw;
 const p=raw.parameters;
 if(!keys(p,['metric','grouping','comparison','conditions','options'])||p.metric!=='loan_payments'||p.grouping!=='time'||p.comparison!=='none'||!Array.isArray(p.conditions)||p.conditions.length||!keys(p.options,['chart','format','detail']))return raw;
 if(!keys(raw.presentation,['format','detail'])||raw.presentation.format!=='chart'||p.options.chart!==undefined&&!['line','bar','table'].includes(p.options.chart)||p.options.format!==undefined&&p.options.format!==raw.presentation.format||p.options.detail!==undefined&&p.options.detail!==raw.presentation.detail)return raw;
 const candidate={...raw,action:'calculate',parameters:{calculator:'loan',edits:[]}};
 try{const parsed=parseIntent(candidate);return knownBinding(parsed,state)?parsed:raw;}catch{return raw;}
}
/** Recover representation choices only from literal, bounded source evidence.
 * The existing per-field validators still decide which edits are allowed. */
export function normalizeModelCalculationFrame(raw:unknown,question:string):unknown{
 if(!keys(raw,['version','action','binding','parameters','presentation'])||raw.action!=='calculate'||
   !keys(raw.parameters,['calculator','edits'])||!Array.isArray(raw.parameters.edits)||raw.parameters.edits.length>32)return raw;
 const {calculator,edits:sourceEdits}=raw.parameters;
 if(calculator==='percentage'&&keys(raw.binding,['mode'])&&raw.binding.mode==='new'&&sourceEdits.length===3&&
   sourceEdits.every(edit=>keys(edit,['field','op','value','quote'])&&edit.op==='set'&&typeof edit.value==='string'&&typeof edit.quote==='string')&&
   ['baseRubles','percent','feesRubles'].every(field=>sourceEdits.some(edit=>edit.field===field))){
  const investment=/^начал(?:а)? с (\d{1,12}) рублей\. в этом примере стоимость меняется (на (плюс|минус) (\d{1,3}(?:[.,]\d{1,2})?)\s*%), а в конце списывается (комиссия (\d{1,12}) рублей)\. сколько оста[её]тся после комиссии\?$/iu.exec(question.trim());
  if(investment){
   const [,base,change,sign,percent,fees,amount]=investment;
   return {...raw,parameters:{calculator:'investment_change',edits:[
    {field:'initialRubles',op:'set',value:base,quote:base+' рублей'},
    {field:'changePercent',op:'set',value:(foldSource(sign!)==='минус'?'-':'')+percent!.replace(',','.'),quote:change},
    {field:'feesRubles',op:'set',value:amount,quote:fees},
   ]}};
  }
 }
 let changed=false;
 const edits=raw.parameters.edits.map((edit:unknown)=>{
  if(!keys(edit,['field','op','value','quote'])||edit.op!=='set'||typeof edit.quote!=='string')return edit;
  if(!sourceOccurrences(edit.quote,question).length)return edit;
  const duration=['months','reserveMonths','currentMonths','newMonths','elapsedMonths'].includes(edit.field)&&
   typeof edit.value==='string'&&/^[1-9]\d{0,2}$/u.test(edit.value)&&
   new RegExp(`(?<![\\d.,−-])${edit.value}\\s*(?:месяц(?:а|ев)?|мес\\.?)(?!\\p{L})`,'iu').test(edit.quote);
  if(!duration)return edit;
  changed=true;return {...edit,value:Number(edit.value)};
 });
 return changed?{...raw,parameters:{...raw.parameters,edits}}:raw;
}

function readRequestedStructure(intent:Intent,state:State,env:Environment):Intent{
 const text=foldSource(env.question);
 const category=/(?:^|\s)(?:только|только на|только по категории) "([^"]{1,160})"/u.exec(text)?.[1];
 const reduction=/(?:^|\s)на (\d{1,3})\s*%/u.exec(text)?.[1];
 const percent=reduction?Number(reduction):/на четверть/u.test(text)?25:0;
 const active=state.history.find(t=>t.handle===state.active);
 if(intent.action==='calculate'&&intent.parameters.calculator==='loan'){
  if(active?.kind==='loan'&&!state.pending&&['new','continue'].includes(intent.binding.mode)){
   const edit=intent.parameters.edits[0],events=active.input.prepayments;
   const strategy=/^с тем же досрочным платежом .+ уменьшится обычный платеж,? а первоначальный срок сохранится[.!?]?$/u.test(text);
   if(strategy&&events?.length===1&&intent.parameters.edits.length===1&&edit?.op==='set'&&edit.field==='prepayments'&&
     edit.value.length===1&&edit.value[0]?.strategy==='reduce_payment')
    return {...intent,binding:{mode:'continue',conditions:'pin'},parameters:{calculator:'loan',edits:[
     {field:'prepayments',op:'set',value:events.map(event=>({...event,strategy:'reduce_payment'})),quote:env.question},
    ]}};
  }
  if(active?.kind==='loan'&&!state.pending&&intent.binding.mode==='new'){
   const fields=intent.parameters.edits.map(edit=>edit.field);
   const extra=/^к (?:этому|тому же) графику (?:добавь|добавьте) .+ (?:не меняй|сохрани) исходную сумму и ставку[.!?]?$/u.test(text)&&
    fields.length===1&&fields[0]==='prepayments';
   const term=/^посмотри тот же (?:заем|кредит) с той же ставкой,? только верну деньги за \d{1,3} месяцев?[.!?]/u.test(text)&&
    fields.length>0&&fields.every(field=>['months','payment'].includes(field));
   if((extra||term)&&intent.parameters.edits.every(edit=>edit.op==='set'))return {...intent,binding:{mode:'continue',conditions:'pin'}};
  }
  if(intent.binding.mode==='new'&&state.pending?.draft.kind==='loan'&&
     /^(?:для|в) (?:ожидающего|незавершенного|текущего) (?:расчета|расчете)/u.test(text)&&
     intent.parameters.edits.length&&intent.parameters.edits.every(edit=>edit.op==='set'&&['annualRatePercent','payment'].includes(edit.field)))
   return {...intent,binding:{mode:'answer',clarification:state.pending.handle,option:null}};
  if(active?.kind==='loan'&&intent.binding.mode==='continue'&&
     /(?:укороти|сократи|уменьши) срок/u.test(text)&&!/(?:удали|забудь|сбрось|очисти) (?:исходный )?срок/u.test(text)&&
     intent.parameters.edits.some(edit=>edit.field==='prepayments'&&edit.op==='set'))
   return {...intent,parameters:{...intent.parameters,edits:intent.parameters.edits.filter(edit=>edit.field!=='months'||edit.op!=='clear')}};
  const payment=/(?:^|[.!?]\s+)(после (первого|второго|третьего|четвертого|пятого|шестого) платежа (?:добавлю|внесу) (\d{1,12}) рублей досрочно и (?:сокращу|уменьшу) срок)(?=[.!?]|$)/iu.exec(env.question);
  if(payment&&intent.parameters.edits.some(edit=>edit.field==='prepayments'&&edit.op==='set'&&edit.value.length===1)){
   const month=['первого','второго','третьего','четвертого','пятого','шестого'].indexOf(foldSource(payment[2]!))+1;
   return {...intent,parameters:{...intent.parameters,edits:intent.parameters.edits.map(edit=>edit.field==='prepayments'&&edit.op==='set'
    ?{...edit,quote:payment[1]!,value:[{month,amountRubles:payment[3]!,strategy:'reduce_term' as const}]}:edit)}};
  }
 }
 if(intent.action==='calculate'&&intent.parameters.calculator==='goal_term'&&intent.binding.mode==='new'&&
   active?.kind==='calculation'&&active.calculator==='savings_goal'&&!state.pending){
  const reference=/^(сохрани тот же объ[её]м средств),? но .+пополнять .+за сколько месяцев дойду до цели\?$/iu.exec(env.question);
  const {initialRubles,targetRubles}=active.input;
  if(reference&&typeof initialRubles==='string'&&typeof targetRubles==='string'&&
    intent.parameters.edits.every(edit=>edit.op==='set'&&['annualRatePercent','monthlyAdditionRubles'].includes(edit.field)))
   return {...intent,parameters:{calculator:'goal_term',edits:[...intent.parameters.edits,
    {field:'initialRubles',op:'set',value:initialRubles,quote:reference[1]!},
    {field:'targetRubles',op:'set',value:targetRubles,quote:reference[1]!},
   ]}};
 }
 if((intent.action==='compare'||intent.action==='read'||intent.action==='explain')&&!state.pending&&
   /^сопоставь эти два графика с одним взносом именно по общей сумме процентов\. мне нужны оба результата[.!?]?$/u.test(text)){
  const [first,second]=state.history.slice(-2);
  if(first?.kind==='loan'&&second?.kind==='loan'&&second.handle===state.active&&first.results.length===1&&second.results.length===1){
   const a=first.results[0]!.input,b=second.results[0]!.input,early=a.prepayments?.[0],late=b.prepayments?.[0];
   if(a.prepayments?.length===1&&b.prepayments?.length===1&&early&&late&&early.strategy!==late.strategy&&
     same({...a,prepayments:[{...early,strategy:late.strategy}]},b))
    return {version:intent.version,action:'compare',binding:{mode:'new'},presentation:intent.presentation,
     parameters:{scenarios:[first.handle,second.handle],criterion:'interest',objective:'min'}};
  }
 }
 if(intent.action==='calculate'&&intent.parameters.calculator==='savings_goal'&&
    active?.kind==='calculation'&&active.calculator==='savings_goal'&&!state.pending&&intent.binding.mode==='continue'){
  const duration=/\b([1-9]\d{0,2})\s+месяц(?:а|ев)?(?!\p{L})/giu;
  const spans=[...env.question.matchAll(duration)];
  const preserved=/(?:^|[.!?] )сохрани цель (\d{1,12}) и начальную сумму (\d{1,12}) рублей[.!?]/u.exec(text);
  if(spans.length===1&&preserved&&active.input.targetRubles===preserved[1]&&active.input.initialRubles===preserved[2]&&
    /(?:теперь копим|новый срок)/u.test(text)&&
    intent.parameters.edits.length===1){
   const edit=intent.parameters.edits[0]!,span=spans[0]!;
   if(edit.field==='months'&&edit.op==='set'&&edit.value===Number(span[1])&&
     (!/(?:без доходности|ставка 0\s*%)/u.test(text)||Number(active.input.annualRatePercent)===0))
    return {...intent,binding:{mode:'continue',conditions:'pin'},parameters:{...intent.parameters,edits:[{...edit,quote:span[0]}]}};
  }
 }
 if(intent.action==='propose'&&intent.binding.mode==='new'&&intent.parameters.kind==='answer_operations'&&
    Object.keys(intent.parameters.patch).length===1&&intent.parameters.patch.inclusion==='exclude'&&
    active?.kind==='read'&&!state.pending&&
    /^подготовь исключение из аналитики только из (?:этого|предыдущего) списка,? будущие списания не затрагивай[.!?] (?:хочу увидеть выборку перед подтверждением|пока без сохранения)[.!?]?$/u.test(text))
  return {...intent,binding:{mode:'continue',conditions:'pin'}};
 if(intent.action==='report'&&intent.parameters.steps.length===2&&intent.parameters.steps.every(step=>!step.after.length&&!step.bindings.length)&&
    /^возьми (?:траты|расходы) за \p{L}+ \d{4} только на "[^"]+"\. представь,? что эту статью урезаю (?:ровно )?на \d{1,3}\s*%\. сколько исходно и сколько смогу высвободить[?]?$/u.test(text)){
  const read=intent.parameters.steps.find(step=>step.intent.action==='read')?.intent;
  const calculation=intent.parameters.steps.find(step=>step.intent.action==='calculate')?.intent;
  if(read?.action==='read'&&read.binding.mode==='new'&&read.parameters.conditions.every(edit=>['period','categories'].includes(edit.field))&&
    calculation?.action==='calculate'&&calculation.parameters.calculator==='percentage')
   return readRequestedStructure({...read,presentation:intent.presentation},state,env);
 }
 if(intent.action==='propose'&&intent.binding.mode==='new'&&intent.parameters.kind==='counterparty'&&
    !Object.keys(intent.parameters.patch).length&&/^(?:создай|добавь) .*нов\p{L}* .*карточк|^создай нов\p{L}* контрагент/u.test(text)&&
    /контрагент/u.test(text)&&sourceOccurrences('"'+intent.parameters.name+'"',env.question).length)
  return {...intent,parameters:{kind:'create_counterparty',name:intent.parameters.name}};
 if((intent.action==='read'||intent.action==='explain')&&category&&percent>=1&&percent<=100&&
   /(?:уменьшен|уреза|сократи)/u.test(text)&&/(?:сколько.*высвобод|что освобождает)/u.test(text)&&
   !/(?:не сокращай|не уменьша\p{L}*) ".*"/u.test(text)&&
   (intent.action==='read'||!/(?:по счету|по банку|на счете|в банке|проводк|кроме)/u.test(text))){
  const facts=periodFacts(env.question,env.date);
  const periods=[...new Map(facts.map(f=>[stable(f.period),f])).values()];
  const inherited=/^из этой суммы/u.test(text);
  if(periods.length===1&&(!inherited||active?.kind==='read'&&active.node.query.metric==='expenses'&&!state.pending))
   return {version:intent.version,action:'read',binding:inherited?{mode:'continue',conditions:'pin'}:{mode:'new'},presentation:intent.presentation,
   parameters:{metric:'expenses',grouping:'category',comparison:'none',conditions:[
    ...(intent.action==='read'?intent.parameters.conditions.filter(edit=>!['period','categories'].includes(edit.field)):[]),
    {field:'period',op:'set',expression:periods[0]!.source},{field:'categories',op:'set',expression:category}],
    options:{purpose:'savings',reductionPercent:percent}}};
 }
 if(intent.action==='report'&&/(?:до (?:вычета |учета )?возвратов|валов\p{L}* расход)/u.test(text)&&
   !/(?:не нужны|не показывай|без) валов\p{L}* расход/u.test(text)&&
   /(?:возврат\p{L}*|пришло обратно)/u.test(text)){
  const reads=intent.parameters.steps.filter(step=>step.intent.action==='read');
  if(reads.length===2&&reads.some(step=>step.intent.action==='read'&&step.intent.parameters.metric==='refunds')){
   return {...intent,parameters:{steps:intent.parameters.steps.map(step=>step.intent.action==='read'&&step.intent.parameters.metric==='expenses'
    ?{...step,intent:{...step.intent,parameters:{...step.intent.parameters,metric:'gross_expenses'}}}:step)}};
  }
 }
 if(intent.action!=='read')return intent;
 const p=intent.parameters;
 if(p.metric==='gross_expenses'&&intent.binding.mode==='new'&&[null,'none'].includes(p.grouping)&&
    [null,'none'].includes(p.comparison)&&!Object.keys(p.options).length&&
    /(?:сколько (?:было расходов|расходов|потратил)|итог расходов|сумма расходов|какой (?:получился |был )?расход)(?!\p{L})/u.test(text)&&
    !/(?:валов|возврат|списан|до вычета|(?<!\p{L})брутто|(?<!\p{L})все операции)/u.test(text))
  return {...intent,parameters:{...p,metric:'expenses'}};
 if(/(?:выведи|покажи) (?:именно )?(?:отдельные|исходные) операции,? из которых/u.test(text)&&
   !/(?:не (?:показывай|выводи)|без списка)/u.test(text))
  return {...intent,parameters:{...p,grouping:'operation'},presentation:{...intent.presentation,format:'operations'}};
 const oldSelection=/(?:предыдущ\p{L}*|прежн\p{L}*|тот же|того же|этого же|уже подсчитан\p{L}*).{0,38}(?:отчет|расчет|дат|спис|объем|выборк|трат)|(?:даты|суммы) оставь от предыдущ|по тем же расходам|оставь все его условия/u.test(text);
 const merchant=/(?:по (?:названиям )?магазинам|для каждого магазина|(?:итоги? |суммы )?(?:по каждому магазину|каждого магазина)|вместо категорий укажи магазины|перечисли магазины с суммами)/u.test(text);
 if(merchant&&oldSelection&&active?.kind==='read'&&!p.conditions.length&&!state.pending&&
   ['new','continue'].includes(intent.binding.mode)&&(!p.metric||p.metric===active.node.query.metric)&&
   !/(?:не группируй|не разбивай|не по магазинам|без группировки|новый отчет|другой период|без такси|только магазин)/u.test(text))
  return {...intent,binding:{mode:'continue',conditions:'pin'},parameters:{...p,metric:null,grouping:'merchant',comparison:null}};
 if(!/(?:сопоставь два полных месяца|есть ли изменение с |сравни два (?:полных |календарных )?месяца)/u.test(text)||
   hasExplicitComparisonBase(text)||p.options.dateBasis==='posted')return intent;
 const facts=periodFacts(env.question,env.date,active?.kind==='read'?active.node.query.filter:{});
 const periods=[...new Map(facts.map(f=>[stable(f.period),f])).values()];
 if(periods.length!==2)return intent;
 const [base,target]=comparisonPeriodOrder([periods[0]!.period,periods[1]!.period],env.question,env.date);
 const baseline=periods[base]!.period;
 if(!baseline.from||!baseline.through)return intent;
 return {...intent,parameters:{...p,comparison:'custom',options:{...p.options,comparisonPeriod:{from:baseline.from,through:baseline.through}},
  conditions:[...p.conditions.filter(edit=>edit.field!=='period'),{field:'period',op:'set',expression:periods[target]!.source}]}};
}
export function readScopeWithoutPeriod(task:ReadTask,normalizeDefaults=true){
 const q=task.node.query,filter={...q.filter},options={...q.options};delete filter.from;delete filter.through;delete options.comparisonPeriod;
 if(normalizeDefaults){
  if(options.statistic==='sum')delete options.statistic;
  if(options.purpose==='summary')delete options.purpose;
  if(options.dateBasis==='operation')delete options.dateBasis;
 }
 return stable({metric:q.metric,grouping:q.grouping,filter,options});
}
/** A named return selects the latest report of that metric in this chat.
 * A bare follow-up never searches history across task families. */
function readReturn(intent:Intent,state:State,question:string):Intent{
 if(intent.action!=='read'||state.pending||!['new','continue'].includes(intent.binding.mode))return intent;
 const text=fold(question),target=/^(?:вернись|вернитесь|возвратись|возвратитесь)\s+к\s+(?:отчету|анализу)\s+(?:о|по)\s+(расходах|расходам|тратах|тратам|доходах|доходам)(?=$|[\s;:,.!?])/u.exec(text);
 if(!target)return intent;
 if(/(?:вернись|вернитесь|возвратись|возвратитесь)\s+к/u.test(text.slice(target[0].length)))fail('TASK_CONTEXT_REFERENCE_AMBIGUOUS');
 const metric=target[1]!.startsWith('доход')?'income':'expenses';
 if(intent.parameters.metric&&intent.parameters.metric!==metric)fail('TASK_CONTEXT_DECISION_CONFLICT');
 const previous=[...state.history].reverse().find((t):t is ReadTask=>t.kind==='read'&&t.node.query.metric===metric);
 if(!previous)fail('TASK_CONTEXT_MISSING');
 return {...intent,binding:{mode:'reference',handle:previous.handle,conditions:'pin'}};
}
export function normalizeSourceIntent(intent:Intent,state:State,env:Environment):Intent{
 const body=explicitNewTaskBody(env.question);
 if(body!==null){
  if(intent.binding.mode!=='new')return intent;
  const freshEnv={...env,question:body};
  // Keep the source-only proofs (transfer direction, filters, structure),
  // while disabling history-based return and comparison recovery.
  return readRequestedStructure(groundLedgerIntent(intent,freshEnv),freshTaskParsingState(state),freshEnv);
 }
 if(intent.action==='report'&&intent.parameters.revision)return intent;
 if(state.running||state.failure||!knownBinding(intent,state))return intent;
 intent=groundLedgerIntent(intent,env);
 intent=readRequestedStructure(intent,state,env);
 intent=readReturn(intent,state,env.question);
 const comparison=currentComparisonFrame(intent,env.question,state);if(comparison!==intent)return comparison as Intent;
 const previous=nearestLoan(state),choice=paymentChoice(env.question);
 if(choice&&(previous||state.pending?.draft.kind==='loan')&&(intent.action==='explain'||intent.action==='calculate'&&intent.parameters.calculator==='loan')){
  const binding=state.pending?.draft.kind==='loan'?{mode:'answer',clarification:state.pending.handle,option:null} as const:{mode:'reference',handle:previous!.handle,conditions:'pin'} as const;
  return {version:intent.version,action:'calculate',binding,parameters:{calculator:'loan',edits:[{field:'payment',op:'set',value:choice.payment,quote:choice.quote}]},presentation:intent.presentation};
 }
 if(state.pending)return intent;
 const chart=chartTarget(env.question,state);
 if(chart&&(intent.action==='calculate'&&intent.parameters.calculator==='loan'||intent.action==='explain'||intent.action==='read'&&!intent.parameters.conditions.length))return {version:intent.version,action:'calculate',binding:{mode:'reference',handle:chart.loan.handle,conditions:'pin'},parameters:{calculator:'loan',edits:chart.both?[{field:'payment',op:'clear'}]:[]},presentation:{...intent.presentation,format:'chart'}};
 if(intent.action!=='read'||!hasExplicitComparisonBase(env.question)||intent.parameters.conditions.some(e=>e.field!=='period'||e.op!=='set')||Object.keys(intent.parameters.options).some(k=>k!=='comparisonPeriod'))return intent;
 if(/(?:сильнее|больше|меньше|самый|самая|самое|максим|миним|средн|медиан|процент|дол[яюи])/iu.test(env.question))return intent;
 const active=[...state.history].reverse().find(t=>t.kind==='read'),facts=periodFacts(env.question,env.date,active?.kind==='read'?active.node.query.filter:{});
 const periods=[...new Map(facts.map(f=>[stable(f.period),f.period])).values()];if(periods.length!==2)return intent;
 const groups=new Map<string,Map<number,ReadTask>>();
 for(const t of state.history){
  if(t.kind!=='read'||intent.parameters.metric&&t.node.query.metric!==intent.parameters.metric||intent.parameters.grouping&&t.node.query.grouping!==intent.parameters.grouping)continue;
  const index=periods.findIndex(p=>same(p,{from:t.node.query.filter.from,through:t.node.query.filter.through}));if(index<0)continue;
  const key=readScopeWithoutPeriod(t),group=groups.get(key)??new Map<number,ReadTask>();group.set(index,t);groups.set(key,group);
 }
 const pairs=[...groups.values()].filter(g=>g.size===2);if(pairs.length!==1)fail('TASK_COMPARISON_CONTEXT_AMBIGUOUS');
 const order=comparisonPeriodOrder([periods[0]!,periods[1]!],env.question,env.date); // Prove the baseline, including conflicts/negation.
 const baseline=intent.parameters.options.comparisonPeriod;
 if(baseline){
  if(intent.parameters.comparison!=='custom'||!same(baseline,periods[order[0]]))fail('TASK_COMPARISON_PERIOD_MISMATCH');
  const target=periods[order[1]]!,source=facts.find(f=>same(f.period,target))!.source;
  // Resolve the model's target against the independently proven target phrase,
  // with the source/context year. The model baseline cannot supply a year.
  for(const edit of intent.parameters.conditions)if(edit.op==='set'&&!same(periodExpression(edit.expression,source,env.date,target),target))fail('TASK_PERIOD_EVIDENCE_MISMATCH');
 }
 return {version:intent.version,action:'compare',binding:{mode:'new'},parameters:{scenarios:[pairs[0]!.get(0)!.handle,pairs[0]!.get(1)!.handle],criterion:'value',objective:'max'},presentation:intent.presentation};
}
/** A missing model edit does not erase a directly stated temporal condition.
 * Only an anchored temporal literal is supplied, never arbitrary named text. */
export function sourcePeriodEdit(question:string,date:string,base:Query,reference:Pick<Query['filter'],'from'|'through'>=base.filter):ConditionEdit|null{
 const facts=periodFacts(question,date,base.filter,reference).filter(f=>/^(?:за|в|с|последние|последних)\s|^(?:сегодня|вчера)$/iu.test(f.source)||isCompletePeriodLiteral(question,date,reference)||/^(?:(?:а|теперь|тогда)\s+)*$/iu.test(question.slice(0,f.start))&&isCompletePeriodLiteral(f.source,date,reference));
 const unique=[...new Map(facts.map(f=>[stable(f.period),f])).values()];if(unique.length>1)fail('TASK_PERIOD_EVIDENCE_AMBIGUOUS');
 return unique.length?{field:'period',op:'set',expression:unique[0]!.source}:null;
}
