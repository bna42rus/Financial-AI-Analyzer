import {isExactPeriodLiteral,historicalReadPeriodExpression as periodExpression} from './period.ts';
import type {OperationsFilter} from '../../../finance-core/src/operations.ts';
import type {GlobalSnapshot} from '../task-context.ts';
import {foldSource} from './source-literals.ts';
import {literalReadFilter} from './read-filters.ts';

export type PurchasePeriod={from:string;through:string};
/** One registry for period arity, dispatch and provider guidance.
 * Object insertion order preserves the existing model contract. */
export const ledgerCapabilities={
 above_median:{family:'purchase',arity:'single',guide:"покупки строго дороже медианного чека"},
 without_top_three:{family:'purchase',arity:'single',guide:"чистые расходы без трёх крупнейших покупок и связанных возвратов"},
 frequency_change:{family:'purchase',arity:'pair',guide:"изменение валовой суммы покупок за счёт частоты и среднего чека"},
 merchant_increase:{family:'purchase',arity:'pair',guide:"рост чистых расходов по магазинам при снижении числа покупок"},
 income_stability:{family:'extended',arity:'single',guide:"статистика фактически сохранённых доходов по полным календарным месяцам"},
 native_currency:{family:'extended',arity:'single',guide:"покупки по исходной валюте и учтённым рублям (не текущий курс)"},
 refund_remaining:{family:'extended',arity:'single',guide:"частично возвращённые покупки с подтверждёнными связями, без обещания возврата"},
 split_parts:{family:'extended',arity:'single',guide:"выбранные части смешанных покупок, обязательно буквальное условие категории"},
 statement_gaps:{family:'extended',arity:'single',guide:"проверка заявленных периодов выписок по счетам"},
 expense_period_change:{family:'extended',arity:'pair',guide:"сопоставление двух явно указанных непересекающихся периодов до и после события. Для события без даты и границ запроси уточнение, не выдумывай их"},
 quarter_coverage:{family:'advanced',arity:'single',guide:"квартальные суммы и сверка покрытия, не считать неизвестные кварталы нулевыми"},
 income_floor:{family:'advanced',arity:'single',guide:"минимум дохода только из сверенных полных месяцев, потолок всех расходов, не свободный бюджет"},
 irregular_budget:{family:'advanced',arity:'single',guide:"условный бюджет при нестабильных доходах: диапазон, медиана и консервативная база наблюдений, обязательства и резерв отдельно"},
 category_budget_history:{family:'advanced',arity:'single',guide:"месячный лимит по одной явно выбранной категории: история полных месяцев, медиана и максимум, без создания бюджета"},
 abnormal_categories:{family:'advanced',arity:'single',guide:"сравнение с медианой трёх предшествующих календарных месяцев или одинаковых отрезков при неполном месяце, фиксированный порог строго больше 50%, иной заданный порог требует уточнения"},
 recurring_partition:{family:'advanced',arity:'single',guide:"наблюдаемая регулярность, однократные наблюдения и неопределённые, не утверждать факт договора"},
 loan_modes:{family:'advanced',arity:'single',guide:"изолированное сравнение cashflow и economic по тем же кредитным платежам, все overrides гипотетически заменяются, ручные назначения сохраняются"},
 review_summary:{family:'review',arity:'single',guide:"очередь проверки с уникальными операциями и суммами выбранных частей"},
 result_reliability:{family:'review',arity:'single',guide:"назначенные и неопределённые суммы отдельно, покрытие выписок"},
 duplicate_review:{family:'review',arity:'single',guide:"сохранённые признаки возможного дубля, без удаления"},
 transfer_meaning:{family:'review',arity:'single',guide:"смысл переводов по учтённым частям: подтверждённые свои связи, сохранённые роли, неопределённые остатки; не угадывать личную цель"},
 category_audit:{family:'review',arity:'single',guide:"сохранённые конфликты и кандидаты на проверку категорий, без переопределения ручных назначений"},
 recurring_increases:{family:'recurring',arity:'single',guide:"рост наблюдаемого регулярного платежа"},
 recurring_close_debits:{family:'recurring',arity:'single',guide:"близкие одинаковые суммы одного потока, не доказательство дубля"},
 subscription_check:{family:'recurring',arity:'single',guide:"расходы по категориям подписок, не подтверждение действующего договора"},
 recurring_next:{family:'recurring',arity:'single',guide:"условная следующая дата только при устойчивом ритме без просрочки"},
 utility_subscription_split:{family:'recurring',arity:'single',guide:"отдельные чистые расходы на коммунальные услуги, подписки, прочее и неразмеченное"},
} as const;
export type LedgerMode=keyof typeof ledgerCapabilities;
export type LedgerFamily=typeof ledgerCapabilities[LedgerMode]['family'];
type ModesWith<K extends 'family'|'arity',V extends string>={[M in LedgerMode]:typeof ledgerCapabilities[M][K] extends V?M:never}[LedgerMode];
export type LedgerFamilyMode<F extends LedgerFamily>=ModesWith<'family',F>;
export type SingleLedgerMode=ModesWith<'arity','single'>;
export type PairLedgerMode=ModesWith<'arity','pair'>;
const ledgerModes=Object.keys(ledgerCapabilities) as LedgerMode[];
export const singleLedgerModes=ledgerModes.filter((m):m is SingleLedgerMode=>ledgerCapabilities[m].arity==='single');
export const pairLedgerModes=ledgerModes.filter((m):m is PairLedgerMode=>ledgerCapabilities[m].arity==='pair');
export function ledgerModeInFamily<F extends LedgerFamily>(mode:string,family:F):mode is LedgerFamilyMode<F>{
 return Object.hasOwn(ledgerCapabilities,mode)&&ledgerCapabilities[mode as LedgerMode].family===family;
}
export function ledgerModesInFamily<F extends LedgerFamily>(family:F):LedgerFamilyMode<F>[]{
 return ledgerModes.filter((m):m is LedgerFamilyMode<F>=>ledgerModeInFamily(m,family));
}
export const ledgerAnalysisGuide=ledgerModes.map((mode,i)=>(i===0?'':mode==='quarter_coverage'?'. ':'; ')+mode+' — '+ledgerCapabilities[mode].guide).join('');
export const merchantRankingLimit=20;
type MerchantDisplay={top?:number;explain?:true};
type CoveredComparison='totals'|'weekdays'|'limits';
export type PurchaseAnalyticsRequest=
 |{kind:'purchase_analysis';analysis:SingleLedgerMode;period:PurchasePeriod;comparison?:PurchasePeriod}
 |{kind:'purchase_analysis';analysis:PairLedgerMode;before:PurchasePeriod;after:PurchasePeriod;eventDate?:string;merchantDisplay?:MerchantDisplay;coveredComparison?:CoveredComparison};
export function ledgerPairMode(mode:string):mode is PairLedgerMode{return (pairLedgerModes as readonly string[]).includes(mode);}
/** Defensive dispatch boundary: invalid discriminants or period shapes cannot fall into a different calculation. */
export function ledgerRequestSupported(request:PurchaseAnalyticsRequest):boolean{
 if(!Object.hasOwn(ledgerCapabilities,request.analysis))return false;
 if('coveredComparison'in request&&request.coveredComparison!==undefined&&
  (request.analysis!=='expense_period_change'||!['totals','weekdays','limits'].includes(request.coveredComparison)||request.eventDate!==undefined))return false;
 if('merchantDisplay'in request&&request.merchantDisplay){
  const {top,explain}=request.merchantDisplay;
  if(request.analysis!=='merchant_increase'||top!==undefined&&(!Number.isInteger(top)||top<1||top>merchantRankingLimit)||explain!==undefined&&explain!==true)return false;
 }
 return ledgerPairMode(request.analysis)?'before'in request&&'after'in request&&!('period'in request)&&request.before.through<request.after.from:'period'in request&&!('before'in request)&&!('after'in request);
}

/** Whole-question local grammar. Neither an unqualified "ordinary check"
 * nor arbitrary additional clauses get silently translated to this route. */
export function purchaseAnalyticsRequest(question:string,date:string):PurchaseAnalyticsRequest|null{
 const text=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const median=/^(?:какие покупки (?:дороже|выше) медианного чека|покажи покупки (?:дороже|выше) медианной суммы покупки|найди покупки строго дороже медианного чека|покажи покупки дороже медианы покупок) ((?:за|с|в) .+)$/iu.exec(text);
 const top=/^(?:сколько (?:я )?потратил(?:[а])? бы без трех крупнейших покупок|сколько потратил бы без трёх крупнейших покупок|посчитай расходы без трех самых дорогих покупок|посчитай расходы без трёх самых дорогих покупок|покажи чистые расходы без трех крупнейших покупок|покажи чистые расходы без трёх крупнейших покупок|исключи из расчета три крупнейшие покупки|исключи из расчёта три крупнейшие покупки) ((?:за|с|в) .+)$/iu.exec(text);
 const frequency=/^(?:расходы на покупки выросли из-за частоты или среднего чека|сравни влияние количества покупок и среднего чека на расходы|разложи изменение расходов на покупки на частоту и средний чек|почему изменилась сумма покупок: частота или средний чек)[:?]? ((?:за|с|в) .+?) и ((?:за|с|в) .+)$/iu.exec(text);
 const merchant=/^(?:в каких магазинах траты выросли, а покупок стало меньше|какие магазины: расходы выросли, число покупок снизилось|найди магазины с ростом чистых расходов и снижением количества покупок|где покупаю реже, но трачу больше)[:?]? ((?:за|с|в) .+?) и ((?:за|с|в) .+)$/iu.exec(text);
 const period=(quote:string):PurchasePeriod|null=>{
  if(!isExactPeriodLiteral(quote,date))return null;
  try{const p=periodExpression(quote,quote,date);return p.from&&p.through?{from:p.from,through:p.through}:null;}catch{return null;}
 };
 if(median||top){const p=period((median??top)![1]!);return p?{kind:'purchase_analysis',analysis:median?'above_median':'without_top_three',period:p}:null;}
 const single:readonly [SingleLedgerMode,RegExp][]=[
  ['recurring_increases',/^(?:какие регулярные платежи подорожали|покажи рост регулярных списаний|где выросла сумма повторяющихся платежей|были ли увеличения регулярных платежей) ((?:за|с|в) .+)$/iu],
  ['recurring_close_debits',/^(?:найди похожие повторные списания|покажи близкие одинаковые списания|какие повторные платежи прошли почти одновременно|были ли близкие одинаковые платежи) ((?:за|с|в) .+)$/iu],
  ['subscription_check',/^(?:какие подписки проверить|покажи кандидатов на проверку подписок|какие расходы отмечены как подписки|есть ли подписки для проверки) ((?:за|с|в) .+)$/iu],
  ['recurring_next',/^(?:когда следующий возможный регулярный платеж|когда следующий возможный регулярный платёж|покажи предполагаемые следующие даты регулярных платежей|спрогнозируй следующие даты повторных платежей|есть ли ожидаемые даты повторных списаний) ((?:за|с|в) .+)$/iu],
  ['utility_subscription_split',/^(?:раздели коммунальные платежи и подписки|сколько ушло на коммуналку и подписки отдельно|покажи отдельно коммунальные расходы подписки и прочее|сопоставь коммунальные расходы и подписки) ((?:за|с|в) .+)$/iu],
  ['review_summary',/^(?:какие суммы требуют моего решения|какие операции требуют моего решения|сколько денег в операциях на проверку|покажи операции с причинами проверки и суммами|что еще надо разобрать и на какую сумму|что ещё надо разобрать и на какую сумму|покажи очередь проверки без двойного подсчета|покажи очередь проверки без двойного подсчёта|сколько операций осталось на проверку|покажи суммы по причинам проверки) ((?:за|с|в) .+)$/iu],
  ['result_reliability',/^(?:могу ли я доверять итогу, если часть операций еще не разобрана|могу ли я доверять итогу, если часть операций ещё не разобрана|насколько достоверен итог расходов и доходов|проверь надежность финансового итога|проверь надёжность финансового итога|покажи учтенные и неопределенные суммы отдельно|покажи учтённые и неопределённые суммы отдельно|можно ли считать отчет полным|можно ли считать отчёт полным) ((?:за|с|в) .+)$/iu],
  ['transfer_meaning',/^(?:сам определи финансовый смысл переводов|определи финансовый смысл (?:моих )?переводов|разбери,? что означают мои переводы|покажи смысл переводов|разбери смысл входящих и исходящих переводов|проверь финансовые роли переводов|что известно о смысле переводов) ((?:за|с|в) .+)$/iu],
  ['category_audit',/^(?:проверь,? нет ли странных назначений категорий|проверь,? где категории выглядят странно|проверь назначения категорий|покажи конфликты и кандидатов на проверку категорий|найди сомнительные назначения категорий|проверь качество назначений категорий) ((?:за|с|в) .+)$/iu],
  ['duplicate_review',/^(?:почему есть похожие операции|покажи возможные дубли и причины проверки|найди операции с признаком возможного дубля|есть ли возможные дубли|почему здесь две похожие операции) ((?:за|с|в) .+)$/iu],
  ['quarter_coverage',/^(?:покажи расходы по кварталам с покрытием выписками|покажи расходы по кварталам с учетом полноты данных|покажи расходы по кварталам с учётом полноты данных|разбей расходы по кварталам и укажи пробелы|сравни квартальные расходы с проверкой покрытия) ((?:за|с|в) .+)$/iu],
  ['income_floor',/^(?:на какой минимальный подтвержденный доход ориентировать бюджет|на какой минимальный подтверждённый доход ориентировать бюджет|покажи минимум дохода по сверенным месяцам|рассчитай консервативную базу бюджета по полным выпискам|какой минимальный доход подтвержден полными выписками) ((?:за|с|в) .+)$/iu],
  ['abnormal_categories',/^(?:какие категории необычно подорожали|найди необычный рост расходов по категориям|какие категории превысили медиану предыдущих трех месяцев больше чем на 50%|какие категории превысили медиану предыдущих трёх месяцев больше чем на 50%|сравни категории с медианой предыдущих трех месяцев, порог 50%|сравни категории с медианой предыдущих трёх месяцев, порог 50%) ((?:за|с|в) .+)$/iu],
  ['recurring_partition',/^(?:раздели расходы на регулярные и разовые, отдельно покажи неопределенные|раздели расходы на регулярные и разовые, отдельно покажи неопределённые|раздели расходы на регулярные, разовые и неопределенные|раздели расходы на регулярные, разовые и неопределённые|покажи повторяющиеся, однократные и неопределенные расходы|покажи повторяющиеся, однократные и неопределённые расходы|сгруппируй расходы по наблюдаемой регулярности) ((?:за|с|в) .+)$/iu],
  ['loan_modes',/^(?:покажи разные результаты в двух режимах учета кредита|покажи разные результаты в двух режимах учёта кредита|сравни расходы по кредиту при двух режимах учета|сравни расходы по кредиту при двух режимах учёта|сравни денежный и экономический режимы учета кредита|сравни денежный и экономический режимы учёта кредита|сравни кредитные платежи в кассовом и экономическом режимах) ((?:за|с|в) .+)$/iu],
  ['income_stability',/^(?:насколько стабилен мой доход по месяцам|оцени стабильность доходов по месяцам|покажи помесячную статистику доходов|сравни стабильность моих ежемесячных доходов) ((?:за|с|в) .+)$/iu],
  ['native_currency',/^(?:раздели (?:мои )?покупки по валютам и покажи рублевый эквивалент|раздели (?:мои )?покупки на валюты и покажи рублёвый эквивалент|покажи покупки по исходным валютам и суммам в рублях|сгруппируй покупки по валюте операции и сумме в рублях|покажи исходную валюту покупок и списания в рублях) ((?:за|с|в) .+)$/iu],
  ['refund_remaining',/^(?:по каким покупкам возврат еще не покрывает всю сумму|по каким покупкам возврат ещё не покрывает всю сумму|покажи покупки с частичным подтвержденным возвратом|найди покупки с частичным подтверждённым возвратом|покажи неполные возвраты по покупкам|по каким покупкам подтвержден только частичный возврат) ((?:за|с|в) .+)$/iu],
  ['statement_gaps',/^(?:посмотри каких выписок не хватает|посмотри, каких выписок не хватает|проверь полноту выписок|покажи непроверенные интервалы выписок|покажи покрытие выписками по счетам|есть ли дни или счета, по которым могла отсутствовать выписка|покажи возможные пробелы в выписках|проверь, где полнота выписок не подтверждена|найди непроверенные дни по счетам) ((?:за|с|в) .+)$/iu],
 ];
 for(const [analysis,pattern] of single){const m=pattern.exec(text);if(m){const p=period(m[1]!);return p?{kind:'purchase_analysis',analysis,period:p}:null;}}
 const expensePair=/^(?:сравни расходы до и после события|сопоставь траты до и после события|сравни чистые расходы до и после смены работы) ((?:за|с|в) .+?) и ((?:за|с|в) .+)$/iu.exec(text);
 if(expensePair){const a=period(expensePair[1]!),b=period(expensePair[2]!);if(!a||!b)return null;const [before,after]=a.from<b.from?[a,b]:[b,a];return before.through<after.from?{kind:'purchase_analysis',analysis:'expense_period_change',before,after}:null;}
 const pair=frequency??merchant;
 if(!pair)return null;
 const a=period(pair[1]!),b=period(pair[2]!);
 if(!a||!b)return null;
 // Only disjoint, chronological comparison periods. Overlap changes the
 // meaning of the causal decomposition and must not be hidden.
 const [before,after]=a.from<b.from?[a,b]:[b,a];
 if(before.through>=after.from)return null;
 return {kind:'purchase_analysis',analysis:frequency?'frequency_change':'merchant_increase',before,after};
}


export const purchaseModes=[...singleLedgerModes,...pairLedgerModes] as const;
export type PurchaseMode=typeof purchaseModes[number];
export const purchaseFilterFields=['categories','accounts','bank','merchant','amount'] as const;
export type PurchaseScopeEdit={field:typeof purchaseFilterFields[number];op:'set'|'clear';quote:string};
export type PurchaseSubject={kind:'purchase_analysis';mode:'new'|'continue';analysis:PurchaseMode|null;periods:string[];target:'auto'|'before'|'after'|'compare';conditions:PurchaseScopeEdit[];merchantDisplayEdit?:{top:number|null}|{explain:true};coveredComparison?:CoveredComparison};
export type PurchaseContext={version:1;generation:string;accessRevision:string;request:PurchaseAnalyticsRequest;filter:OperationsFilter;global:GlobalSnapshot;fixedOperationIds:string[]|null};
export type PurchaseExecution=PurchaseAnalyticsRequest&{scopeFilter:OperationsFilter};
const en=(values:readonly string[])=>({type:'string',enum:values});
const quote={type:'string',minLength:1,maxLength:400};
export const purchaseSubjectSchema={type:'object',additionalProperties:false,required:['kind','mode','analysis','periods','target','conditions'],properties:{
 kind:en(['purchase_analysis']),mode:en(['new','continue']),analysis:{anyOf:[en(purchaseModes),{type:'null'}]},
 periods:{type:'array',maxItems:2,items:quote},target:en(['auto','before','after','compare']),
 conditions:{type:'array',maxItems:5,items:{type:'object',additionalProperties:false,required:['field','op','quote'],properties:{field:en(purchaseFilterFields),op:en(['set','clear']),quote}}}
}};
export function purchaseContextProjection(context:PurchaseContext){
 const {request,filter}=context;
 return {analysis:request.analysis,periods:'period'in request?[request.period,...(request.comparison?[request.comparison]:[])]:[request.before,request.after],
  scopeFields:purchaseFilterFields.filter(f=>f==='categories'?!!(filter.categoryIds||filter.subcategoryIds||filter.excludedCategoryIds):f==='accounts'?!!filter.accountIds:f==='bank'?!!(filter.bankId||filter.excludedBank):f==='merchant'?!!filter.merchant:filter.amountFrom!==undefined||filter.amountThrough!==undefined),
  fixedSelection:context.fixedOperationIds!==null};
}
/** The mixed-purchase request carries actual category evidence. Reuse the
 * same category resolution and UI merge as every analytics continuation. */
export function localSplitPurchaseSubject(question:string,date:string):PurchaseSubject|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const match=/^(?:покажи отдельно части смешанных покупок,? которые относятся к|покажи только части смешанных покупок по категории|выдели из смешанных покупок части категории|покажи вклад частей смешанных покупок в категорию) ("[^"]{1,160}"|[\p{L} -]{1,160}?) ((?:за|с|в) .+)$/u.exec(q);
 if(!match||!isExactPeriodLiteral(match[2]!,date))return null;
 return {kind:'purchase_analysis',mode:'new',analysis:'split_parts',periods:[match[2]!],target:'auto',conditions:[{field:'categories',op:'set',quote:match[1]!}]};
}
/** These requests delegate the historical window explicitly when no period
 * is named. The compiler resolves a pinned UI window or the last three
 * completed months; model output cannot silently manufacture a date. */
export function localScopedHistorySubject(question:string,date:string):PurchaseSubject|null{
 const q=foldSource(question).trim().replace(/[.!?]+$/u,'');
 const income=/^(?:как составить бюджет при нерегулярном доходе|как планировать бюджет,? когда зарплата каждый месяц разная|рассчитай бюджет при переменном доходе по истории|покажи варианты бюджета при нестабильных доходах)(?: ((?:за|с|в) .+))?$/u.exec(q);
 if(income){
  const period=income[1];if(period&&!isExactPeriodLiteral(period,date))return null;
  return {kind:'purchase_analysis',mode:'new',analysis:'irregular_budget',periods:period?[period]:[],target:'auto',conditions:[]};
 }
 const category=/^(?:какой (?:месячный )?(?:бюджет|лимит) (?:на |по )?|(?:рассчитай|предложи) (?:месячный )?(?:бюджет|лимит) (?:на |по ))(?:категори(?:ю|и) )?("[^"]{1,160}"|[\p{L}\p{N} -]{1,160}?) (?:мне подойдет по моей истории|поставить,? если смотреть мою историю|по (?:моей )?истории)(?: ((?:за|с|в) .+))?$/u.exec(q);
 if(!category)return null;
 const period=category[2];if(period&&!isExactPeriodLiteral(period,date))return null;
 return {kind:'purchase_analysis',mode:'new',analysis:'category_budget_history',periods:period?[period]:[],target:'auto',conditions:[{field:'categories',op:'set',quote:category[1]!}]};
}
export function delegatedHistoryPeriod(date:string,filter:Pick<OperationsFilter,'from'|'through'>):PurchasePeriod|null{
 if(filter.from||filter.through)return filter.from&&filter.through?{from:filter.from,through:filter.through}:null;
 const end=new Date(date.slice(0,7)+'-01T00:00:00Z'),start=new Date(end);
 start.setUTCMonth(start.getUTCMonth()-3);end.setUTCDate(0);
 return {from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
}
export function purchaseModelSignal(question:string){
 const q=foldSource(question);
 return /бюджет.{0,50}(?:нерегулярн|нестабильн|переменн).{0,15}доход|(?:лимит|бюджет).{0,60}(?:по (?:моей )?истории|смотреть мою историю)|(?:смысл|финансов.{0,15}рол).{0,30}перевод|перевод.{0,30}(?:смысл|финансов.{0,15}рол)|(?:странн|сомнительн|конфликт|качеств).{0,30}(?:назначен.{0,10})?категор|категор.{0,30}(?:странн|сомнительн|конфликт)|медиан.{0,30}(?:чек|покуп)|покуп.{0,30}медиан|(?:тр[её]х|три|3).{0,30}(?:крупн|дорог).{0,25}покуп|частот.{0,40}средн.{0,15}чек|(?:реже|меньше покупок).{0,40}(?:больше|вырос)|(?:вырос|больше).{0,40}(?:реже|меньше покупок)|стабил.{0,25}доход|доход.{0,30}стабил|помесячн.{0,20}статистик.{0,20}доход|(?:покуп|исходн).{0,45}валют|валют.{0,30}(?:покуп|рубл)|непол.{0,15}возврат|возврат.{0,25}не покрыва|частич.{0,25}возврат|покрыти.{0,20}выпис|(?:полнот|интервал|не хватает).{0,25}выпис|выпис.{0,20}(?:не хватает|покрыти)|части смешан.{0,20}покуп|расход.{0,30}до и после|квартал.{0,40}(?:покрыти|пробел|полнот)|(?:минимальн|минимум).{0,30}(?:подтвержден|доход).{0,40}(?:бюджет|выписк|месяц)|регулярн.{0,35}разов|(?:однократн|разов).{0,30}неопредел|необычн.{0,30}(?:рост|подорож)|(?:два|двух).{0,20}режим.{0,30}кредит|кассов.{0,25}экономическ.{0,30}режим|операци.{0,30}(?:требу.{0,15}решен|на проверку|с причин.{0,10}провер)|сумм.{0,35}причин.{0,10}провер|очеред.{0,20}провер|(?:достоверн|надежн).{0,30}итог|итог.{0,35}не разобран|возможн.{0,15}дубл|похож.{0,15}операци|регулярн.{0,30}(?:подорож|списан|платеж)|(?:подорож|рост|следующ).{0,30}регулярн|близк.{0,30}списан|повторн.{0,30}списан|подписк.{0,30}провер|коммунальн.{0,40}подписк|коммуналк.{0,40}подписк/u.test(q);
}
/** Only complete local edits. Unknown or compound edits go through the
 * reviewed semantic contract. No per-financial-function filter parser. */
export function localPurchaseContinuation(question:string,context:PurchaseContext,date:string):PurchaseSubject|null{
 const text=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const q=foldSource(text).replace(/^(?:(?:а|и|теперь|тогда)[:,]?\s+)+/u,'').replace(/^то же самое,?\s*(?:но )?/u,'');
 const base:PurchaseSubject={kind:'purchase_analysis',mode:'continue',analysis:null,periods:[],target:'auto',conditions:[]};
 const align=/^(?:сравни|сопоставь) (?:только )?(?:одинаковые доступные даты|по сверенным датам|по сопоставимым подтвержденным датам):? (.+?) и (.+)$/u.exec(q);
 if(align&&[align[1]!,align[2]!].every(s=>isExactPeriodLiteral(s,date)))return {...base,analysis:'expense_period_change',periods:[align[1]!,align[2]!],target:'compare',coveredComparison:'totals'};
 if(context.request.analysis==='expense_period_change'&&'before'in context.request&&context.request.coveredComparison){
  if(/^(?:разбей|покажи) (?:отдельно )?(?:на |по )?будни и выходные(?: в среднем за день)?$/u.test(q))return {...base,coveredComparison:'weekdays'};
  if(/^(?:что нельзя заключить|какие ограничения (?:у|есть у) (?:этого )?сравнения|объясни границы сравнения)$/u.test(q))return {...base,coveredComparison:'limits'};
 }
 // A list of independently recognized edits is atomic. Do not ignore a
 // clause or accept two conflicting changes of the same condition group.
 const clauses=q.split(/;\s*|,\s+|\s+и\s+(?=только |по категории |по счету |без ограничения |исключи )/u);
 if(clauses.length>1&&clauses.length<=6&&clauses.every(Boolean)){
  const plans=clauses.map(clause=>localPurchaseContinuation(clause,context,date));
  if(plans.every(Boolean)){
   const edits=plans.flatMap(plan=>plan!.conditions),dates=plans.filter(plan=>plan!.periods.length),modes=plans.filter(plan=>plan!.analysis!==null),displays=plans.flatMap(plan=>plan!.merchantDisplayEdit?[plan!.merchantDisplayEdit]:[]),coverage=plans.filter(plan=>plan!.coveredComparison);
   if(edits.length<=5&&new Set(edits.map(e=>e.field)).size===edits.length&&dates.length<=1&&modes.length<=1&&displays.length<=1&&coverage.length<=1)return {...base,analysis:modes[0]?.analysis??null,periods:dates[0]?.periods??[],target:dates[0]?.target??'auto',conditions:edits,...(displays[0]?{merchantDisplayEdit:displays[0]}:{}),...(coverage[0]?{coveredComparison:coverage[0].coveredComparison}:{})};
   return null;
  }
 }
 const reference='period'in context.request?context.request.period:context.request.after;
 const isPeriod=(s:string)=>isExactPeriodLiteral(s,date,reference);
 if(context.request.analysis==='merchant_increase'){
  const top=/^(?:оставь|покажи) (?:только )?(?:топ[- ]?)?(\d{1,2}|три)(?: (?:магазинов|магазина|из них))? (?:с самым большим ростом расходов|по росту расходов)$/u.exec(q);
  if(top){const count=top[1]==='три'?3:Number(top[1]);return count>=1&&count<=merchantRankingLimit?{...base,merchantDisplayEdit:{top:count}}:null;}
  if(/^(?:покажи все (?:подходящие )?магазины(?: снова)?|сними ограничение (?:на число|по числу) магазинов)$/u.test(q))return {...base,merchantDisplayEdit:{top:null}};
  if(/^(?:объясни[, ]+что изменилось[: ]+число покупок или средний чек|разложи рост расходов на число покупок и средний чек)$/u.test(q))return {...base,merchantDisplayEdit:{explain:true}};
 }
 if(/^(?:повтори(?: расчет)?|пересчитай(?: заново)?|обнови (?:расчет|результат)|те же условия|то же самое)$/u.test(q))return base;
 const pair=/^(?:сравни|сопоставь) (.+?) и (.+)$/u.exec(q);
 if(pair&&isPeriod(pair[1]!)&&isPeriod(pair[2]!))return {...base,periods:[pair[1]!,pair[2]!],target:'compare'};
 const comparison=/^(?:сравни|сопоставь)(?: (?:это|результат|полученный результат))? с (.+)$/u.exec(q);
 if(comparison&&isPeriod(comparison[1]!))return {...base,periods:[comparison[1]!],target:'compare'};
 const side=/^(?:замени|измени|возьми) (базовый|первый|второй|целевой) период(?: на)? (.+)$/u.exec(q);
 if(side&&isPeriod(side[2]!))return {...base,periods:[side[2]!],target:/^(?:базовый|первый)$/.test(side[1]!)?'before':'after'};
 if(/^(?:за |в |с |сегодня$|вчера$|позавчера$|последние )/u.test(q)&&isPeriod(q))return {...base,periods:[q]};
 if(/^(?:почему (?:так )?(?:сильно )?(?:выросли|изменились) расходы|из-за чего (?:выросли|изменились) расходы)$/u.test(q)&&(!('period'in context.request)||context.request.comparison))
  return {...base,analysis:'frequency_change'};
 if(/^(?:без (?:трех|3) (?:крупнейших|самых дорогих) покупок|исключи из расчета (?:три|3) (?:крупнейшие|самые дорогие) покупки)$/u.test(q))return {...base,analysis:'without_top_three'};
 const clear=[['categories',/^(?:по всем категориям|без ограничения по категориям|сними фильтр по категориям)$/u],['accounts',/^(?:по всем счетам|без ограничения по счетам)$/u],['bank',/^(?:по всем банкам|без ограничения по банку)$/u],['merchant',/^(?:по всем магазинам|без ограничения по магазину)$/u],['amount',/^(?:без порога по сумме|сними порог по сумме)$/u]] as const;
 for(const [field,re] of clear)if(re.test(q))return {...base,conditions:[{field,op:'clear',quote:q}]};
 const account=/^(?:только )?по счету ("[^"]{1,160}")$/u.exec(q);
 if(account)return {...base,conditions:[{field:'accounts',op:'set',quote:account[1]!}]};
 const merchant=/^(?:только )?(?:в магазине|по магазину) ("[^"]{1,160}")$/u.exec(q);
 if(merchant)return {...base,conditions:[{field:'merchant',op:'set',quote:merchant[1]!}]};
 const bank=/^(?:только )?по ([\p{L} -]{1,60})$/u.exec(q);
 if(bank&&literalReadFilter('bank',bank[1]!))return {...base,conditions:[{field:'bank',op:'set',quote:bank[1]!}]};
 const amount=/^(?:только (?:покупки )?)?((?:(?:строго )?(?:дороже|больше|дешевле|меньше)|не менее|не более|от|до) [\d \u00a0\u202f]+(?:[.,]\d{1,2})? ?(?:рублей|рубля|рубль|₽))$/u.exec(q);
 if(amount)return {...base,conditions:[{field:'amount',op:'set',quote:amount[1]!}]};
 const category=/^(?:только (?:по (?:категории )?|в категории |категория )?|по категории |в категории |возьми категорию )("[^"]{1,160}"|[\p{L}\p{N} -]{1,160})$/u.exec(q);
 if(category)return {...base,conditions:[{field:'categories',op:'set',quote:category[1]!}]};
 const exclude=/^(?:исключи|без|кроме) (?:категорию )?("[^"]{1,160}"|[\p{L}\p{N} -]{1,160})$/u.exec(q);
 if(exclude)return {...base,conditions:[{field:'categories',op:'set',quote:q}]};
 return null;
}
export function purchaseClearEvidence(edit:PurchaseScopeEdit){
 const q=foldSource(edit.quote);
 const patterns:Record<PurchaseScopeEdit['field'],RegExp>={categories:/^(?:по всем категориям|без ограничения по категориям|сними фильтр по категориям)$/u,accounts:/^(?:по всем счетам|без ограничения по счетам)$/u,bank:/^(?:по всем банкам|без ограничения по банку)$/u,merchant:/^(?:по всем магазинам|без ограничения по магазину)$/u,amount:/^(?:без порога по сумме|сними порог по сумме)$/u};
 return patterns[edit.field].test(q);
}
