import {expect} from '@playwright/test';
import type {Locator} from '@playwright/test';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';

const moneyInDom=(v:string)=>{
 if(!/^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u.test(v))throw Error('UNEXPECTED_T8_MONEY');
 const signed=BigInt(v),n=signed<0n?-signed:signed,cent=n%100n;
 return (signed<0n?'−':'')+(n/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,' ')+(cent?','+cent.toString().padStart(2,'0'):'')+' ₽';
};
const moneySummary=(a:Locator)=>a.locator('[aria-label="Итоги расчёта кредита"]');
function metricPair(a:Locator,label:string){return a.locator(':scope > div').filter({has:a.page().locator('dt').getByText(label,{exact:true})});}
export const forbiddenActionNames=/Открыть в [Оо]перациях|Открыть исходную выборку|Исключить операции|Применить|Изменить|Сохранить на обзор|Предложение изменения|Проверить последствия/u;

export type NativeBrowserCalculation=CalculatorResult&{rows:readonly unknown[]};
export async function verifyNativeRendered(article:Locator,native:NativeBrowserCalculation,privatePlanDigest:string,project:string){
 const rowCount=native.rows.length;
await expect(article).toHaveCount(1);await expect(article).toBeVisible();
 expect((await article.textContent()??'').includes(privatePlanDigest)).toBe(false);
 await expect(article.getByRole('alert')).toHaveCount(0);
 const summary=article.locator('summary');await expect(summary).toHaveCount(1);await expect(summary).toBeVisible();
 if(native.kind==='cash_schedule'||native.kind==='savings_goal'||native.kind==='goal_term') {
  if(!('metrics'in native))throw Error('MISSING_NATIVE_SCENARIO_METRICS');
  const region=article.getByRole('region',{name:native.title,exact:true});await expect(region).toBeVisible();
  for(const metric of native.metrics){
   const row=metricPair(region.locator('dl').first(),metric.label);await expect(row).toHaveCount(1);
   await expect(row.locator('dd')).toHaveText(metric.unit==='money'?moneyInDom(metric.value):metric.value);
  }
  if(native.kind!=='cash_schedule'){
   await expect(article).not.toContainText('Цель —');await expect(article).not.toContainText('Итог накоплений —');
  }
  for(const assumption of native.assumptions)await expect(article.getByText(assumption,{exact:false})).toHaveCount(1);
 }else if(native.kind==='deposit'){
  await expect(article).toContainText('По введённым условиям');await expect(article).toContainText('без налогов и комиссий');
  const summaryText=article.locator('p').filter({hasText:'По введённым условиям'});await expect(summaryText).toHaveCount(1);
  for(const amount of [native.contributedMinor,native.interestMinor,native.endingMinor])
   await expect(summaryText).toContainText(moneyInDom(amount).replace(/(,\d{2})? ₽$/u,(_,cent)=>`${cent??',00'} ₽`));
 }else if(native.kind==='loan'){
  const totals=moneySummary(article);await expect(totals).toBeVisible();
  const values=[['Первый платёж',native.regularPaymentMinor],['Последний платёж',native.rows.at(-1)!.paymentMinor],
   ['Всего процентов',native.interestMinor],['Всего выплат',native.totalPaidMinor]] as const;
  for(const [label,amount]of values)await expect(metricPair(totals,label).locator('dd')).toHaveText(moneyInDom(amount));
  await expect(article).toContainText(native.input.payment==='annuity'?'Аннуитетный платёж':'Дифференцированный платёж');await expect(article).not.toContainText('первый платёж');
  await expect(article).toContainText('не официальный график банка');
 }else throw Error('UNSUPPORTED_NATIVE_T8_PROFILE');
 if(rowCount>=2){
  const chart=article.getByRole('img',{name:/Точные суммы по месяцам доступны в таблице/u});await expect(chart).toBeVisible();
  const first=native.rows[0]!,last=native.rows.at(-1)!;
  const value=(r:typeof first|typeof last)=>'paymentMinor'in r?(BigInt(r.paymentMinor)+BigInt(r.extraMinor)).toString():r.closingMinor;
  const clean=(s:string)=>s.replace(/\s/gu,' ');
  const label=clean((await chart.getAttribute('aria-label'))??'');
  expect(label).toContain(`${moneyInDom(value(first))} в первый месяц, ${moneyInDom(value(last))} в последний`);
 }else await expect(article.getByRole('img')).toHaveCount(0);
 if(project==='desktop'){await summary.focus();await expect(summary).toBeFocused();await summary.press('Enter');}
 else if(project==='mobile')await summary.tap();
 else await summary.click();
 const details=article.locator('details[open]');await expect(details).toHaveCount(1);
 if(native.kind==='loan'){
  await expect(details).toContainText('Сумма кредита: '+moneyInDom(native.principalMinor));
  await expect(details).toContainText('Исходная ставка: '+native.input.annualRatePercent+'%');
 }else if(native.kind==='deposit'){
  await expect(details).toContainText('Начальная сумма: '+native.input.principalRubles+' ₽');
  await expect(details).toContainText(native.input.capitalization?'С капитализацией':'Без капитализации');
 }else if(native.kind==='goal_term'||native.kind==='savings_goal'){
  if(native.input.kind!=='goal_term'&&native.input.kind!=='savings_goal')throw Error('MISMATCHED_NATIVE_GOAL_INPUT');
  const terms=details.locator('dl').first();
  await expect(metricPair(terms,'Начальный капитал, ₽').locator('dd')).toHaveText(native.input.initialRubles);
  await expect(metricPair(terms,'Годовая ставка, %').locator('dd')).toHaveText(native.input.annualRatePercent);
 }
 if(native.kind==='cash_schedule'){
  if(!('metrics'in native)||native.input.kind!=='cash_schedule'||!native.days?.length||rowCount||native.calendar)
   throw Error('MISMATCHED_NATIVE_CASH_SCHEDULE');
  await expect(metricPair(details.locator('dl').first(),'Остаток на начало плана, ₽').locator('dd')).toHaveText(native.input.initialRubles);
  const daily=article.getByRole('region',{name:'Движения по датам',exact:true});await expect(daily).toBeVisible();
  await expect(daily).toHaveAttribute('tabindex','0');
  await expect(article.getByRole('table')).toHaveCount(1);
  await expect(daily.getByRole('columnheader')).toHaveText(['Дата','Движение за день','Остаток на конец дня']);
  await expect(daily.getByRole('row')).toHaveCount(native.days.length+1);
  for(const [i,d]of native.days.entries())await expect(daily.getByRole('row').nth(i+1).getByRole('cell')).toHaveText(
   [d.date,moneyInDom(d.amountMinor),moneyInDom(d.closingMinor)]);
  await expect(article.getByRole('img')).toHaveCount(0);
  await expect(article.getByRole('button',{name:/Показать ещё/u})).toHaveCount(0);
 }else if(!rowCount){await expect(article.getByRole('table')).toHaveCount(0);}
 else {
  const name=native.kind==='loan'?'Расчётный график кредита':native.kind==='deposit'?'Расчётный график накоплений':'Расчётный график сценария';
  const schedule=article.getByRole('region',{name,exact:true});await expect(schedule).toBeVisible();
  await expect(schedule).toHaveAttribute('tabindex','0');
  await expect(schedule.getByRole('columnheader').first()).toHaveText('Месяц');
  const displayRow= (r:(typeof native.rows)[number])=>[
   String(r.month),...('paymentMinor'in r?[r.paymentMinor,r.principalMinor,r.interestMinor]:
     'additionMinor'in r?[r.openingMinor,r.interestMinor,r.additionMinor]:[r.amountMinor]).map(moneyInDom),moneyInDom(r.closingMinor),
  ];
  const more=article.getByRole('button',{name:/Показать ещё/u});
  if(rowCount>12){
   await expect(schedule.getByRole('row')).toHaveCount(13);
   for(let shown=12;shown<rowCount;shown+=24){
     await expect(more).toBeVisible();
     if(project==='mobile')await more.tap();else await more.click();
     await expect(schedule.getByRole('row')).toHaveCount(Math.min(shown+24,rowCount)+1);
   }
  }
  await expect(more).toHaveCount(0);await expect(schedule.getByRole('row')).toHaveCount(rowCount+1);
  for(const [i,r]of native.rows.entries())await expect(schedule.getByRole('row').nth(i+1).getByRole('cell')).toHaveText(displayRow(r));
 }
 await expect(article.getByRole('button',{name:forbiddenActionNames})).toHaveCount(0);
 await expect(article.getByRole('link')).toHaveCount(0);
}

