import type { BasicCalculatorResult } from './calculators.ts';
import type { ScenarioResult } from './scenario-calculators.ts';

// A wire-compatible text summary. Importing these helpers in the web view
// must not load a financial kernel or execute a calculation again.
export function nativeRublesText(s:string){const n=BigInt(s),a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,' ')+','+(a%100n).toString().padStart(2,'0')+' ₽';}
export function nativeScenarioMetricsText(r:Pick<ScenarioResult,'title'|'metrics'>){
 return r.title+': '+r.metrics.map(m=>m.label+' — '+(m.unit==='money'?nativeRublesText(m.value):m.unit==='percent'?((BigInt(m.value)<0n?'-':'')+(BigInt(m.value)<0n?-BigInt(m.value):BigInt(m.value))/100n+'.'+((BigInt(m.value)<0n?-BigInt(m.value):BigInt(m.value))%100n).toString().padStart(2,'0')+'%'):m.value)).join('; ')+'.';
}
export function nativeLoanText(r:Extract<BasicCalculatorResult,{kind:'loan'}>){
 return `Расчётная модель кредита: первый платёж ${nativeRublesText(r.regularPaymentMinor)}, срок ${r.months} мес., проценты ${nativeRublesText(r.interestMinor)}, всего ${nativeRublesText(r.totalPaidMinor)}. `+(r.input.prepayments?.length?`Экономия процентов по сравнению с тем же кредитом без досрочного погашения: ${nativeRublesText(r.interestSavedMinor)}. `:'')+'Это не официальный график банка.';
}
