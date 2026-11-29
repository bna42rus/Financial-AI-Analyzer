import {createHash} from 'node:crypto';
import {pilotAttemptId} from './analyzer-next-connected-pilot.ts';
import type {runConnectedTurn} from './analyzer-next-connected-pilot.ts';
import type {CalculatorExample} from '../../../packages/analyzer/test/fixtures/next-calculators.ts';

type Case=Parameters<typeof runConnectedTurn>[0];
const deposit={kind:'deposit',principalRubles:'12000',annualRatePercent:'12',months:2,monthlyAdditionRubles:'1000',capitalization:false} as const;
const savings={kind:'savings_goal',targetRubles:'15000',initialRubles:'3000',annualRatePercent:'0',months:6} as const;
function calculation(id:string,chain:string,question:string,input:CalculatorExample['input'],numbers:CalculatorExample['numbers'],requiresModel:boolean):Case{
 return {id,chain,question,requiresModel,example:{id,question,input,numbers}};
}

export const savingsPilotVersion='analyzer-next-savings/1';
export const savingsPilotCases:readonly Case[]=[
 calculation('deposit-start','deposit','Вклад 12000 рублей под 12% годовых на 2 месяца без капитализации и пополнением 1000 рублей в конце каждого месяца.',
  deposit,{contributedMinor:'1400000',interestMinor:'25000',endingMinor:'1425000'},false),
 calculation('deposit-keep-terms','deposit','Оставь тот же вклад. Пусть в конце каждого месяца проценты прибавляются к остатку и в следующем месяце тоже приносят проценты.',
  {...deposit,capitalization:true},{contributedMinor:'1400000',interestMinor:'25120',endingMinor:'1425120'},false),
 {id:'deposit-compare-saved',chain:'deposit',question:'Возьми оба только что рассчитанных варианта вклада. Где начислится больше процентов за весь срок и на сколько?',requiresModel:true,
  comparison:{valuesMinor:['25000','25120'],deltasFromFirstMinor:['0','120'],winnerIndexes:[1]}},
 {id:'deposit-ask-capitalization',chain:'clarification',question:'Вклад 5000 рублей под 12% годовых на 2 месяца и пополнением 200 рублей в конце каждого месяца.',missing:['capitalization'],requiresModel:false},
 calculation('deposit-answer-capitalization','clarification','Без капитализации.',
  {kind:'deposit',principalRubles:'5000',annualRatePercent:'12',months:2,monthlyAdditionRubles:'200',capitalization:false},
  {contributedMinor:'540000',interestMinor:'10200',endingMinor:'550200'},false),
 calculation('savings-start','goal','Накопить к сроку: цель 15000 рублей; начальная сумма 3000 рублей; ставка 0% годовых; срок 6 месяцев.',
  savings,{'metrics.1.value':'200000','metrics.3.value':'1500000'},false),
 calculation('savings-keep-goal','goal','Цель и стартовые накопления те же. Сколько теперь откладывать в конце каждого месяца, чтобы уложиться в четыре месяца? Ставку оставь как была.',
  {...savings,months:4},{'metrics.1.value':'300000','metrics.3.value':'1500000'},true),
];
// Route changed, but the original seven questions, data and outcomes still
// identify the same paid run. Keep the v1 signature to reuse its receipts.
const originalCases=savingsPilotCases.map(c=>c.id==='deposit-keep-terms'?{...c,requiresModel:true}:c);
export const savingsPilotSignature=createHash('sha256').update(JSON.stringify({version:savingsPilotVersion,cases:originalCases})).digest('hex');

export function savingsPilotPlan(ids:readonly string[],resume:boolean,replayOnly:boolean){
 const plan=savingsPilotCases.map((scenario,index)=>{
  const requestId=scenario.id==='deposit-keep-terms'?pilotAttemptId(ids[index]!,'cashneuro-savings-local-capitalization/1'):ids[index]!;
  const canDispatch=!replayOnly&&scenario.requiresModel&&(!resume||scenario.id==='deposit-compare-saved');
  return {scenario,index,requestId,dispatch:canDispatch?'allow' as const:'replay_only' as const};
 });
 // The comparison has no descendants. Confirm both reconstructed chains
 // before spending on the only turn missed by the original run.
 return resume?[...plan.filter(entry=>entry.dispatch==='replay_only'),...plan.filter(entry=>entry.dispatch==='allow')]:plan;
}
