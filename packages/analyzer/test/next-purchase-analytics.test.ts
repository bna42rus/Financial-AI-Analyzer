import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purchaseAnalyticsRequest,ledgerCapabilities,ledgerAnalysisGuide,ledgerModesInFamily,ledgerRequestSupported,singleLedgerModes,pairLedgerModes,purchaseModes,localScopedHistorySubject,delegatedHistoryPeriod} from '../src/next/purchase-analytics.ts';
const now='2026-12-09';
test('purchase analytics grammar resolves exact independent chronological periods',()=>{
 assert.deepEqual(purchaseAnalyticsRequest('Какие покупки дороже медианного чека за октябрь 2026?',now),{kind:'purchase_analysis',analysis:'above_median',period:{from:'2026-10-01',through:'2026-10-31'}});
 assert.deepEqual(purchaseAnalyticsRequest('Сравни влияние количества покупок и среднего чека на расходы за ноябрь 2026 и за октябрь 2026',now),{kind:'purchase_analysis',analysis:'frequency_change',before:{from:'2026-10-01',through:'2026-10-31'},after:{from:'2026-11-01',through:'2026-11-30'}});
 assert.equal(purchaseAnalyticsRequest('Посчитай расходы без трёх самых дорогих покупок с 1 октября по 30 ноября 2026',now)?.analysis,'without_top_three');
 for(const q of ['Какие покупки дороже обычного чека за октябрь 2026','Какие покупки дороже медианного чека за октябрь 2026 только в Сбере','Посчитай расходы без трёх самых дорогих покупок','Сравни влияние количества покупок и среднего чека на расходы за ноябрь 2026 и с 1 по 10 ноября 2026','Какие покупки дороже медианного чека за 31 февраля 2026'])
  assert.equal(purchaseAnalyticsRequest(q,now),null,q);
});

test('ledger registry covers each supported mode exactly once and preserves provider ordering',()=>{
 assert.equal(ledgerAnalysisGuide,"above_median — покупки строго дороже медианного чека; without_top_three — чистые расходы без трёх крупнейших покупок и связанных возвратов; frequency_change — изменение валовой суммы покупок за счёт частоты и среднего чека; merchant_increase — рост чистых расходов по магазинам при снижении числа покупок; income_stability — статистика фактически сохранённых доходов по полным календарным месяцам; native_currency — покупки по исходной валюте и учтённым рублям (не текущий курс); refund_remaining — частично возвращённые покупки с подтверждёнными связями, без обещания возврата; split_parts — выбранные части смешанных покупок, обязательно буквальное условие категории; statement_gaps — проверка заявленных периодов выписок по счетам; expense_period_change — сопоставление двух явно указанных непересекающихся периодов до и после события. Для события без даты и границ запроси уточнение, не выдумывай их. quarter_coverage — квартальные суммы и сверка покрытия, не считать неизвестные кварталы нулевыми; income_floor — минимум дохода только из сверенных полных месяцев, потолок всех расходов, не свободный бюджет; irregular_budget — условный бюджет при нестабильных доходах: диапазон, медиана и консервативная база наблюдений, обязательства и резерв отдельно; category_budget_history — месячный лимит по одной явно выбранной категории: история полных месяцев, медиана и максимум, без создания бюджета; abnormal_categories — сравнение с медианой трёх предшествующих календарных месяцев или одинаковых отрезков при неполном месяце, фиксированный порог строго больше 50%, иной заданный порог требует уточнения; recurring_partition — наблюдаемая регулярность, однократные наблюдения и неопределённые, не утверждать факт договора; loan_modes — изолированное сравнение cashflow и economic по тем же кредитным платежам, все overrides гипотетически заменяются, ручные назначения сохраняются; review_summary — очередь проверки с уникальными операциями и суммами выбранных частей; result_reliability — назначенные и неопределённые суммы отдельно, покрытие выписок; duplicate_review — сохранённые признаки возможного дубля, без удаления; transfer_meaning — смысл переводов по учтённым частям: подтверждённые свои связи, сохранённые роли, неопределённые остатки; не угадывать личную цель; category_audit — сохранённые конфликты и кандидаты на проверку категорий, без переопределения ручных назначений; recurring_increases — рост наблюдаемого регулярного платежа; recurring_close_debits — близкие одинаковые суммы одного потока, не доказательство дубля; subscription_check — расходы по категориям подписок, не подтверждение действующего договора; recurring_next — условная следующая дата только при устойчивом ритме без просрочки; utility_subscription_split — отдельные чистые расходы на коммунальные услуги, подписки, прочее и неразмеченное");
 assert.equal(new Set(purchaseModes).size,Object.keys(ledgerCapabilities).length);
 assert.equal(purchaseModes.length,27);
 assert.equal(singleLedgerModes.length,24);
 assert.equal(pairLedgerModes.length,3);
 const families=['purchase','extended','advanced','review','recurring'] as const;
 assert.deepEqual(families.flatMap(family=>ledgerModesInFamily(family)).sort(),[...purchaseModes].sort());
 const period={from:'2026-10-01',through:'2026-10-31'},after={from:'2026-11-01',through:'2026-11-30'};
 for(const analysis of singleLedgerModes)assert.equal(ledgerRequestSupported({kind:'purchase_analysis',analysis,period}),true);
 for(const analysis of pairLedgerModes){
  assert.equal(ledgerRequestSupported({kind:'purchase_analysis',analysis,before:period,after}),true);
  assert.equal(ledgerRequestSupported({kind:'purchase_analysis',analysis,before:period,after:period}),false);
 }
 assert.equal(ledgerRequestSupported({kind:'purchase_analysis',analysis:'__proto__',period} as never),false);
 assert.equal(ledgerRequestSupported({kind:'purchase_analysis',analysis:'frequency_change',period} as never),false);
 assert.equal(ledgerRequestSupported({kind:'purchase_analysis',analysis:'above_median',before:period,after} as never),false);
});

test('historical budget defaults preserve the UI window and do not invent a partial bound',()=>{
 assert.deepEqual(delegatedHistoryPeriod(now,{}),{from:'2026-09-01',through:'2026-11-30'});
 assert.deepEqual(delegatedHistoryPeriod('2026-01-15',{}),{from:'2025-10-01',through:'2025-12-31'});
 assert.deepEqual(delegatedHistoryPeriod(now,{from:'2026-10-01',through:'2026-10-31'}),{from:'2026-10-01',through:'2026-10-31'});
 assert.equal(delegatedHistoryPeriod(now,{from:'2026-10-01'}),null);
 assert.equal(localScopedHistorySubject('Какой бюджет на категорию «Продукты» мне подойдёт по моей истории',now)?.analysis,'category_budget_history');
 assert.equal(localScopedHistorySubject('Как составить бюджет при нерегулярном доходе',now)?.analysis,'irregular_budget');
 assert.equal(localScopedHistorySubject('Как составить бюджет при нерегулярном доходе за 31 февраля 2026',now),null);
 assert.equal(localScopedHistorySubject('Какой лимит продуктов поставить, если смотреть мою историю и удалить операции',now),null);
 assert.equal(purchaseAnalyticsRequest('Разбери смысл входящих и исходящих переводов за октябрь 2026',now)?.analysis,'transfer_meaning');
 assert.equal(purchaseAnalyticsRequest('Проверь, где категории выглядят странно за апрель 2026',now)?.analysis,'category_audit');
});
