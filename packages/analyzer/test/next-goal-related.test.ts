import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeGoal} from '../src/next/goal-context.ts';
import {relatedRequest,updateRelated,relatedPlan,relatedText,rememberRelated} from '../src/next/goal-related.ts';
import {calculateFinancial,calculateRelatedFinancial,parseCalculatorInput} from '../src/calculators.ts';
const draft=()=>mergeGoal({purpose:null,edits:[]},'Хочу купить квартиру, нужно накопить на первоначальный взнос 3,5 млн, зарплата 200к, накоплено 50000 рублей, на жизнь 100000 рублей, цена квартиры 10 млн, сколько откладывать?');
test('related savings alternatives have the same capital contribution and horizon, without overwriting the original rate',()=>{
 const d=draft(),before=structuredClone(d.values);
 updateRelated('Сравни способы накопления',d,'savings');
 assert.ok('missing' in relatedPlan(d));updateRelated('Ставка вклада 10%',d,'savings');
 const p=relatedPlan(d);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 assert.equal(p.inputs.length,3);const results=p.inputs.map(calculateFinancial);
 const [a,b,c]=results;if(a?.kind!=='deposit'||b?.kind!=='deposit'||c?.kind!=='deposit')assert.fail('deposit');
 assert.equal(a.contributedMinor,'355000000');assert.equal(a.contributedMinor,b.contributedMinor);assert.equal(b.contributedMinor,c.contributedMinor);assert.ok(BigInt(c.endingMinor)>BigInt(b.endingMinor));
 assert.match(relatedText({kind:'savings',draft:d},results),/31-м месяце/);
 assert.deepEqual(d.values,before);
 assert.equal(relatedRequest('Ставка ипотеки 10%',d),null);
 assert.equal(relatedRequest('Ставка вклада 10% и удали операции',d),null);
});
test('future mortgage uses explicitly grounded down payment, not accumulated capital, and preserves saving conditions',()=>{
 const d=draft(),before=structuredClone(d.values);
 updateRelated('Рассчитай ипотеку',d,'mortgage');
 const missing=relatedPlan(d);assert.ok('missing' in missing);
 updateRelated('Ставка ипотеки 10%, срок ипотеки 20 лет',d,'mortgage');
 const p=relatedPlan(d);if(!('kind' in p)||p.kind!=='loan')assert.fail('loan');
 assert.equal(p.input.principalRubles,'6500000.00');assert.equal(p.inputs[0]!.months,240);
 const results=p.inputs.map(calculateFinancial);assert.match(relatedText({kind:'mortgage',draft:d},results),/будущий/);
 updateRelated('Расходы на содержание жилья 10000 рублей в месяц',d,'mortgage');assert.equal(d.related?.housingCostsRubles,'10000');
 assert.deepEqual(d.values,before);updateRelated('Вернись к накоплениям',d,'cancel');assert.equal(d.related,undefined);
 const other=mergeGoal({purpose:null,edits:[]},'Хочу накопить 3500000 рублей, зарплата 200к, цена квартиры 10 млн');
 updateRelated('Рассчитай ипотеку',other,'mortgage');assert.equal(other.related?.downPaymentRubles,undefined);
});

test('completed scenario conditions survive switching tools and zero-capital savings do not earn first-month interest',()=>{
 const d=draft();
 updateRelated('Рассчитай ипотеку',d,'mortgage');
 updateRelated('Ставка ипотеки 10%, срок ипотеки 20 лет',d,'mortgage');
 updateRelated('Расходы на содержание жилья 10000 рублей в месяц',d,'mortgage');
 assert.ok('kind' in relatedPlan(d));rememberRelated(d);
 updateRelated('Вернись к накоплениям',d,'cancel');
 updateRelated('Рассчитай ипотеку',d,'mortgage');
 assert.equal(d.related?.housingCostsRubles,'10000');
 assert.equal(d.related?.months,240);
 assert.equal(relatedRequest('Что выгоднее?',d),'mortgage');
 const z=draft();z.values.initialRubles='0';
 updateRelated('Сравни способы накопления',z,'savings');updateRelated('Ставка вклада 10%',z,'savings');
 const p=relatedPlan(z);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const results=p.inputs.map(calculateFinancial);
 const [base]=results;if(base?.kind!=='deposit')assert.fail('deposit');
 assert.equal(base.contributedMinor,'350000000');assert.equal(base.input.months,34);
 assert.match(relatedText({kind:'savings',draft:z},results),/без начисления процентов за этот месяц/);
 rememberRelated(z);z.values.monthlyLivingRubles='50000';
 const changed=relatedPlan(z);if(!('kind' in changed)||changed.kind!=='calculation_comparison')assert.fail('comparison');
 assert.equal(z.related?.months,24);
});

test('rate sensitivity and terminal investment shocks reuse the existing calculators and preserve the base goal',()=>{
 const d=draft(),before=structuredClone(d.values);
 updateRelated('Сравни ставки вклада',d,'rate_stress');
 assert.ok('missing' in relatedPlan(d));
 updateRelated('Ставка вклада 10%, альтернативная ставка 5%',d,'rate_stress');
 let p=relatedPlan(d);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const rates=p.inputs.map(calculateFinancial);
 const [base,high,low]=rates;if(base?.kind!=='deposit'||high?.kind!=='deposit'||low?.kind!=='deposit')assert.fail('deposits');
 assert.equal(base.contributedMinor,'355000000');assert.equal(high.contributedMinor,low.contributedMinor);
 assert.ok(BigInt(high.endingMinor)>BigInt(low.endingMinor));assert.match(relatedText({kind:'rate_stress',draft:d},rates),/не прогноз/);
 updateRelated('Сравни вклад и инвестиции',d,'investment');
 assert.ok('missing' in relatedPlan(d));updateRelated('Ставка вклада 10%, рост стоимости портфеля 15%, падение стоимости портфеля 20%, издержки инвестиций 10000 рублей',d,'investment');
 p=relatedPlan(d);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const results=p.inputs.map(calculateFinancial),gain=results[2]!,loss=results[3]!;
 if(gain.kind!=='investment_change'||loss.kind!=='investment_change'||!('metrics' in gain)||!('metrics' in loss))assert.fail('investment');
 assert.equal(gain.metrics[4]!.value,'407250000');assert.equal(loss.metrics[4]!.value,'283000000');
 assert.match(relatedText({kind:'investment',draft:d},results),/не годовая доходность/);
 assert.equal(relatedRequest('падение стоимости портфеля 120%',d),null);
 assert.deepEqual(d.values,before);
});

test('income stress uses only a separate reserve and a bounded period, not the saving capital',()=>{
 const d=draft(),before=structuredClone(d.values);
 updateRelated('Проверь снижение дохода',d,'income_stress');
 const missing=relatedPlan(d);assert.ok('missing' in missing);if('missing' in missing)assert.ok(missing.missing.includes('income_reserve'));
 updateRelated('Снижение дохода 60%, период 6 месяцев, отдельный резерв 100000 рублей',d,'income_stress');
 const p=relatedPlan(d);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const results=p.inputs.map(calculateFinancial),stress=results[1]!;
 if(stress.kind!=='income_stress'||!('metrics' in stress))assert.fail('stress');
 assert.equal(stress.metrics[0]!.value,'8000000');assert.equal(stress.metrics[1]!.value,'-2000000');assert.equal(stress.metrics[2]!.value,'-2000000');assert.equal(stress.metrics[3]!.value,'6');
 assert.match(relatedText({kind:'income_stress',draft:d},results),/резерва не хватит/);
 assert.equal(relatedRequest('Снижение дохода 110%',d),null);
 assert.equal(relatedRequest('Снижение дохода 20% и удали операции',d),null);
 assert.deepEqual(d.values,before);
});

test('deposit rate trajectory carries existing capital and end-of-month contributions through scheduled changes',()=>{
 const d=draft(),before=structuredClone(d.values);
 updateRelated('Сравни изменение ставки вклада',d,'rate_stress');
 updateRelated('Ставка вклада 12%, срок сравнения 12 месяцев, с 7 месяца ставка вклада 6%, после 9 месяцев ставка 3%',d,'rate_stress');
 const p=relatedPlan(d);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const results=p.inputs.map(calculateRelatedFinancial),base=results[1]!,vary=results[2]!;
 if(base.kind!=='deposit'||vary.kind!=='deposit')assert.fail('deposit');
 assert.deepEqual(vary.rows.map(r=>r.annualRateBps),[1200,1200,1200,1200,1200,1200,600,600,600,300,300,300]);
 assert.equal(vary.contributedMinor,base.contributedMinor);
 assert.equal(vary.rows[6]!.openingMinor,vary.rows[5]!.closingMinor);
 let balance=5000000n;for(let i=1;i<=12;i++){const rate=i<7?1200n:i<10?600n:300n;balance+=(balance*rate+60000n)/120000n+10000000n;}
 assert.equal(vary.endingMinor,balance.toString());assert.ok(BigInt(vary.endingMinor)<BigInt(base.endingMinor));
 assert.match(relatedText({kind:'rate_stress',draft:d},results),/с 7-го месяца 6%/);assert.deepEqual(d.values,before);
 assert.throws(()=>parseCalculatorInput(vary.input),/CALCULATOR_INPUT_INVALID/);
 assert.equal(relatedRequest('с 7 месяца 5%; с 7 месяца 6%',d),null);
 assert.equal(relatedRequest('с 1 месяца 5%',d),null);
 assert.equal(relatedRequest('с 7 месяца 5% и удали операции',d),null);
 updateRelated('с 7 месяца 5%',d,'rate_stress');assert.deepEqual(d.related!.depositRateChanges,[{month:7,annualRatePercent:'5'},{month:10,annualRatePercent:'3'}]);
 updateRelated('срок сравнения 8 месяцев',d,'rate_stress');assert.ok('missing' in relatedPlan(d));
 updateRelated('альтернативная ставка 4%',d,'rate_stress');assert.equal(d.related!.depositRateChanges,undefined);assert.ok('kind' in relatedPlan(d));
});
test('zero opening capital shifts deposit events by one but not the goal horizon',()=>{
 const d=draft();d.values.initialRubles='0';
 updateRelated('Сравни ставки вклада',d,'rate_stress');
 updateRelated('Ставка вклада 12%, срок сравнения 4 месяца, с 2 месяца 6%, с 4 месяца 3%',d,'rate_stress');
 const p=relatedPlan(d);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const r=calculateRelatedFinancial(p.inputs[2]!);if(r.kind!=='deposit')assert.fail('deposit');
 assert.equal(r.input.annualRatePercent,'6');assert.equal(r.input.months,3);
 assert.deepEqual(r.rows.map(x=>x.annualRateBps),[600,600,300]);assert.equal(r.contributedMinor,'40000000');
});

test('annual portfolio comparison compounds actual invested capital and deducts recurring and exit fees separately',()=>{
 const d=draft(),before=structuredClone(d.values);
 updateRelated('Сравни вклад и инвестиции',d,'investment');
 updateRelated('Ставка вклада 10%, срок сравнения 12 месяцев, оптимистичная годовая доходность портфеля 12%, негативная годовая доходность портфеля -12%, годовая комиссия за управление 1,2%, комиссия при выходе 1000 рублей',d,'investment');
 const p=relatedPlan(d);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const results=p.inputs.map(calculateRelatedFinancial),positive=results[2]!,negative=results[3]!;
 if(positive.kind!=='investment_change'||negative.kind!=='investment_change'||!('metrics' in positive)||!('metrics' in negative))assert.fail('portfolio');
 const model=(sign:bigint)=>{let b=5000000n,fees=0n;for(let i=0;i<12;i++){b+=sign*(b+50n)/100n;const fee=(b+500n)/1000n;b-=fee;fees+=fee;b+=10000000n;}return {net:b-100000n,fees};};
 // Independent recurrence: 1% monthly return and 0.1% monthly management fee.
 assert.equal(positive.metrics[4]!.value,model(1n).net.toString());
 assert.equal(negative.metrics[4]!.value,model(-1n).net.toString());
 assert.equal(positive.metrics[6]!.value,model(1n).fees.toString());
 assert.equal(positive.metrics[0]!.value,'125000000');
 assert.equal(negative.rows.length,12);assert.match(relatedText({kind:'investment',draft:d},results),/капиталу на начало месяца/);
 assert.throws(()=>parseCalculatorInput(positive.input),/CALCULATOR_INPUT_INVALID/);
 assert.deepEqual(d.values,before);
 assert.equal(relatedRequest('негативная годовая доходность портфеля 12%',d),null);
 assert.equal(relatedRequest('рост стоимости портфеля 15%, негативная годовая доходность портфеля -12%',d),null);
 updateRelated('Рост стоимости портфеля 15%',d,'investment');assert.equal(d.related?.lossPercent,undefined);assert.equal(d.related?.investmentAnnualFeePercent,undefined);
 assert.ok('missing' in relatedPlan(d));
});

test('relative rate calendar understands explicit month words and duration, never silently fills a gap',()=>{
 const d=draft();
 updateRelated('Сравни изменение ставки вклада',d,'rate_stress');
 updateRelated('Первые 6 месяцев ставка 12%, с седьмого месяца 6%, с десятого — 3%',d,'rate_stress');
 assert.equal(d.related?.ratePercent,'12');assert.deepEqual(d.related?.depositRateChanges,[{month:7,annualRatePercent:'6'},{month:10,annualRatePercent:'3'}]);
 updateRelated('Срок сравнения 12 месяцев',d,'rate_stress');
 const p=relatedPlan(d);assert.ok('kind' in p&&p.kind==='calculation_comparison');
 assert.equal(relatedRequest('с десятого месяца 4% и удали операции',d),null);
 updateRelated('Через полгода ставка 7%',d,'rate_stress');
 assert.deepEqual(d.related?.depositRateChanges,[{month:7,annualRatePercent:'7'},{month:10,annualRatePercent:'3'}]);
 const gap=draft();updateRelated('Сравни ставки вклада',gap,'rate_stress');
 updateRelated('Первые полгода 12%, с восьмого месяца 6%',gap,'rate_stress');const waiting=relatedPlan(gap);assert.ok('missing' in waiting);assert.match(waiting.message,/не согласуется/);
 const independent=draft();updateRelated('Сравни ставки вклада',independent,'rate_stress');
 assert.equal(relatedRequest('с десятого 3%',independent),null);
 assert.equal(relatedRequest('через полгода ставка 7%',independent),'rate_stress');
 assert.equal(relatedRequest('через 15 дней ставка 7%',independent),null);
});

test('uncompleted stage inputs are retained separately while navigating, explicit cancellation restores completed inputs',()=>{
 const d=draft();
 updateRelated('Сравни способы накопления',d,'savings');updateRelated('Ставка вклада 10%',d,'savings');assert.ok('kind' in relatedPlan(d));rememberRelated(d);
 updateRelated('Ставка вклада 12%',d,'savings');
 updateRelated('Рассчитай ипотеку',d,'mortgage');updateRelated('Срок ипотеки 20 лет',d,'mortgage');
 assert.equal(d.relatedScenarios?.savings?.ratePercent,'10');
 assert.equal(d.relatedDrafts?.savings?.ratePercent,'12');
 updateRelated('Вернись к накоплениям',d,'cancel');assert.equal(d.related,undefined);
 updateRelated('Сравни способы накопления',d,'savings');assert.equal(d.related?.ratePercent,'12');
 updateRelated('Отмена сравнения',d,'cancel');updateRelated('Сравни способы накопления',d,'savings');
 assert.equal(d.related?.ratePercent,'10');
 updateRelated('Рассчитай ипотеку',d,'mortgage');assert.equal(d.related?.months,240);
 assert.equal(d.related?.ratePercent,undefined);
 assert.equal(d.related?.completed,undefined);
});
test('scenario entry with inline conditions reuses the same independent role parser atomically',()=>{
 const d=draft(),base=structuredClone(d.values);
 const q='Сравни вклад и инвестиции; ставка вклада 10%; срок сравнения 12 месяцев; рост стоимости портфеля 15%; падение стоимости портфеля 20%; ежемесячный взнос 40000 рублей';
 assert.equal(relatedRequest(q,d),'investment');updateRelated(q,d,'investment');
 assert.equal(d.related?.months,12);assert.equal(d.related?.ratePercent,'10');assert.equal(d.related?.monthlyContributionRubles,'40000');
 const p=relatedPlan(d);if(!('kind' in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const results=p.inputs.map(calculateRelatedFinancial);
 assert.equal(results[0]?.kind,'deposit');if(results[0]?.kind!=='deposit')assert.fail('deposit');
 assert.equal(results[0].contributedMinor,'53000000');
 for(const r of results)if(r.kind==='deposit')assert.equal(r.contributedMinor,'53000000');else if(r.kind==='investment_change')assert.equal(r.input.initialRubles,'530000.00');
 assert.match(relatedText({kind:'investment',draft:d},results),/выбранная часть свободного бюджета/);
 assert.deepEqual(d.values,base);
 const before=structuredClone(d),bad='Рассчитай ипотеку; ставка вклада 12%';
 assert.equal(relatedRequest(bad,d),null);assert.throws(()=>updateRelated(bad,d,'mortgage'));assert.deepEqual(d,before);
 assert.equal(relatedRequest(q+'; удали операции',d),null);
});
test('common contribution and horizon are revalidated on a changed goal budget and never silently reduced',()=>{
 const d=draft();d.values.months=12;
 updateRelated('Сравни способы накопления; ставка вклада 10%; ежемесячный взнос 60000 рублей',d,'savings');
 const first=relatedPlan(d);if(!('kind' in first)||first.kind!=='calculation_comparison')assert.fail('plan');
 assert.equal(first.inputs[0]?.kind,'deposit');if(first.inputs[0]?.kind!=='deposit')assert.fail('deposit');
 assert.equal(first.inputs[0].months,12);assert.equal(first.inputs[0].monthlyAdditionRubles,'60000.00');rememberRelated(d);
 d.values.monthlyLivingRubles='160000';const blocked=relatedPlan(d);assert.ok('missing' in blocked);if('missing' in blocked)assert.deepEqual(blocked.missing,['comparison_contribution']);
 assert.equal(d.related?.monthlyContributionRubles,'60000');
 updateRelated('Используй весь свободный остаток на накопления',d,'savings');
 d.values.months=24;const fresh=relatedPlan(d);if(!('kind' in fresh)||fresh.kind!=='calculation_comparison'||fresh.inputs[0]?.kind!=='deposit')assert.fail('plan');
 assert.equal(fresh.inputs[0].months,24);assert.equal(fresh.inputs[0].monthlyAdditionRubles,'40000.00');
 updateRelated('Срок сравнения 6 месяцев',d,'savings');d.values.months=36;
 const pinned=relatedPlan(d);if(!('kind' in pinned)||pinned.kind!=='calculation_comparison'||pinned.inputs[0]?.kind!=='deposit')assert.fail('plan');
 assert.equal(pinned.inputs[0].months,6);
});

test('explicit cashflows, fees, tax and inflation share identical contributions and month timing',()=>{
 const d=draft(),base=structuredClone(d.values);
 const q='Сравни вклад и инвестиции; ставка вклада 12%; срок сравнения 2 месяца; оптимистичная годовая доходность портфеля 0%; негативная годовая доходность портфеля 0%';
 updateRelated(q,d,'investment');
 updateRelated('ежемесячный взнос 10000 рублей; годовая инфляция 12%; налог на положительный результат вклада 10%; налог на положительный результат портфеля 10%; комиссия вклада 100 рублей; комиссия при выходе 100 рублей',d,'investment');
 updateRelated('купон в 1 месяце 1000 рублей; купон в 2 месяце 2000 рублей; изменение цены в 2 месяце -10%',d,'investment');
 let p=relatedPlan(d);assert.ok('missing'in p);if('missing'in p)assert.deepEqual(p.missing,['investment_return_basis']);
 updateRelated('Годовая доходность портфеля без купонов',d,'investment');
 p=relatedPlan(d);assert.ok('missing'in p);if('missing'in p)assert.deepEqual(p.missing,['investment_coupon_treatment']);
 updateRelated('Купоны выплачиваются отдельно',d,'investment');
 p=relatedPlan(d);if(!('kind'in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const results=p.inputs.map(calculateRelatedFinancial);
 assert.equal(results.length,4);
 for(const r of results){if(r.kind!=='investment_change'||!('metrics'in r))assert.fail('scenario');assert.equal(r.metrics[0]!.value,'7000000');assert.equal(r.rows.length,2);}
 const [cash,dep,port]=results;
 if(!cash||!dep||!port||!('metrics'in cash)||!('metrics'in dep)||!('metrics'in port))assert.fail('metrics');
 // Cash: 50000 + 10000 + 10000. Deposit: interest 500 + 605,
 // fee 100, tax 100.50 on the positive net result of 1005.
 assert.equal(cash.metrics[4]!.value,'7000000');
 assert.equal(dep.metrics[12]!.value,'10050');assert.equal(dep.metrics[4]!.value,'7090450');
 // Portfolio: first coupon stays outside, 60000 * 0.9 + second
 // contribution 10000 + coupons 3000 - fee 100 = 66900; no tax.
 assert.equal(port.metrics[4]!.value,'6690000');assert.equal(port.metrics[9]!.value,'300000');assert.equal(port.metrics[10]!.value,'300000');assert.equal(port.metrics[12]!.value,'0');
 assert.equal(cash.metrics[13]!.value,'6862072');
 assert.equal(cash.metrics[14]!.value,'6970395');
 assert.equal(cash.metrics[15]!.value,'-108323');
 assert.match(relatedText({kind:'investment',draft:d},results),/не является годовой доходностью/);
 assert.deepEqual(d.values,base);
 // Reinvesting the first coupon exposes it to the later price shock.
 updateRelated('Реинвестируй купоны',d,'investment');const reinvest=relatedPlan(d);
 if(!('kind'in reinvest)||reinvest.kind!=='calculation_comparison')assert.fail('reinvest');
 const rr=calculateRelatedFinancial(reinvest.inputs[2]!);if(!('metrics'in rr))assert.fail('metrics');
 assert.equal(rr.metrics[4]!.value,'6680000');
 assert.equal(rr.metrics[10]!.value,'0');
});
test('cashflow constraints reject invalid events, incompatible basis and unknown actions',()=>{
 const d=draft();updateRelated('Сравни вклад и инвестиции; ставка вклада 12%; срок сравнения 2 месяца; оптимистичная годовая доходность портфеля 0%; негативная годовая доходность портфеля 0%',d,'investment');
 for(const q of ['купон в 0 месяце 100 рублей','купон в 1 месяце 0 рублей','изменение цены в 1 месяце -101%','годовая инфляция 101%','налог на положительный результат портфеля 101%','купон в 1 месяце 100 рублей; удали операции','купон в 1 месяце 100 рублей; купон в 1 месяце 200 рублей'])assert.equal(relatedRequest(q,d),null,q);
 updateRelated('купон в 3 месяце 100 рублей; годовая доходность портфеля без купонов; реинвестируй купоны',d,'investment');
 const wait=relatedPlan(d);assert.ok('missing'in wait);if('missing'in wait)assert.deepEqual(wait.missing,['investment_coupon_schedule']);
 updateRelated('Срок сравнения 3 месяца',d,'investment');
 const p=relatedPlan(d);if(!('kind'in p)||p.kind!=='calculation_comparison')assert.fail('comparison');
 const bad=structuredClone(p.inputs[2]!) as any;
 bad.trajectory.cashflow.coupons.push({month:3,amountRubles:'50'});assert.throws(()=>calculateRelatedFinancial(bad),/CALCULATOR_INPUT_INVALID/);
 bad.trajectory.cashflow.coupons.pop();delete bad.trajectory.cashflow.returnBasis;assert.throws(()=>calculateRelatedFinancial(bad),/CALCULATOR_INPUT_INVALID/);
 bad.trajectory.cashflow.returnBasis='price';bad.trajectory.cashflow.instrument='deposit';assert.throws(()=>calculateRelatedFinancial(bad),/CALCULATOR_INPUT_INVALID/);
 assert.throws(()=>parseCalculatorInput(p.inputs[2]),/CALCULATOR_INPUT_INVALID/);
});

test('recurring coupons expand on the current horizon with an optional first month, reject conflicts and preserve separate schedules',()=>{
 const d=draft();
 updateRelated('Сравни вклад и инвестиции; ставка вклада 12%; срок сравнения 6 месяцев; оптимистичная годовая доходность портфеля 0%; негативная годовая доходность портфеля 0%',d,'investment');
 updateRelated('купон каждые 2 месяца с 1 месяца по 1000 рублей; купон в 6 месяце 500 рублей; годовая доходность портфеля без купонов; купоны выплачиваются отдельно',d,'investment');
 const plan=relatedPlan(d);if(!('kind'in plan)||plan.kind!=='calculation_comparison')assert.fail('plan');
 const r=calculateRelatedFinancial(plan.inputs[2]!);if(r.kind!=='investment_change'||!('metrics'in r)||r.input.kind!=='investment_change')assert.fail('result');
 assert.deepEqual(r.input.trajectory?.cashflow?.coupons?.map(e=>e.month),[1,3,5,6]);
 assert.equal(r.metrics[9]!.value,'350000');
 updateRelated('Срок сравнения 8 месяцев',d,'investment');
 const expanded=relatedPlan(d);if(!('kind'in expanded)||expanded.kind!=='calculation_comparison')assert.fail('expanded');
 const more=calculateRelatedFinancial(expanded.inputs[2]!);if(more.kind!=='investment_change'||!('metrics'in more))assert.fail('result');
 assert.equal(more.metrics[9]!.value,'450000');
 updateRelated('Купон в 7 месяце 300 рублей',d,'investment');
 const overlap=relatedPlan(d);assert.ok('missing'in overlap);if('missing'in overlap)assert.deepEqual(overlap.missing,['investment_coupon_schedule']);
 for(const q of ['купон каждые 0 месяцев по 100 рублей','купон каждые 3 месяца по 0 рублей','без купонов; купон в 1 месяце 100 рублей','без изменений цены по месяцам; изменение цены в 1 месяце -10%'])assert.equal(relatedRequest(q,d),null,q);
 updateRelated('Без периодических купонов',d,'investment');
 const fixed=relatedPlan(d);if(!('kind'in fixed)||fixed.kind!=='calculation_comparison')assert.fail('fixed');
 const reduced=calculateRelatedFinancial(fixed.inputs[2]!);if(!('metrics'in reduced))assert.fail('metrics');assert.equal(reduced.metrics[9]!.value,'80000');
});
