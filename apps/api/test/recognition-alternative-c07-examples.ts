import {netDeposit,earlyDeposit,prepayDeposit,bondDeposit,savingsRateChange} from './recognition-deposit-alternative-examples.ts';
/** Independent native expected metrics already pinned by stock financial tests. */
export const alternativeExamples=[
 ['deposit_net',netDeposit,'net_result','1750'],
 ['deposit_early_close',earlyDeposit,'ending','121150'],
 ['deposit_or_prepay',prepayDeposit,'change','-300'],
 ['deposit_bond',bondDeposit,'label:Разница в пользу облигаций','2900'],
 ['savings_rate_change',savingsRateChange,'interest','20000'],
] as const;

// Pinned local callback frames; no inference or calculation in transport.
export const alternativeReplies={
 "deposit_net": {
  "action": "compute",
  "subject": "deposit",
  "operation": "deposit_projection",
  "parameters": {
   "deposit.principal": "100000",
   "deposit.annualRate": "12",
   "deposit.months": "2",
   "deposit.capitalization": false,
   "deposit.monthlyAddition": "10000",
   "deposit.fees": "215",
   "deposit.tax": "135"
  }
 },
 "deposit_early_close": {
  "action": "compute",
  "subject": "deposit",
  "operation": "deposit_projection",
  "parameters": {
   "deposit.principal": "120000",
   "deposit.annualRate": "24",
   "deposit.months": "4",
   "deposit.capitalization": true,
   "deposit.elapsedMonths": "1",
   "deposit.closeRate": "12",
   "deposit.closeCapitalization": false,
   "deposit.fees": "50"
  }
 },
 "deposit_or_prepay": {
  "action": "compute",
  "subject": "deposit",
  "operation": "deposit_or_prepay",
  "parameters": {
   "loan.remainingBalance": "120000",
   "loan.annualRate": "0",
   "loan.months": "3",
   "scenario.cash": "30000",
   "scenario.depositRate": "12",
   "deposit.capitalization": false,
   "deposit.fees": "100",
   "deposit.tax": "200"
  }
 },
 "deposit_bond": {
  "action": "compute",
  "subject": "deposit",
  "operation": "deposit_bond",
  "parameters": {
   "investment.initial": "120000",
   "scenario.months": "2",
   "scenario.depositPayout": "122000",
   "scenario.depositCosts": "200",
   "scenario.bondPayout": "125000",
   "scenario.bondCosts": "300"
  }
 },
 "savings_rate_change": {
  "action": "compute",
  "subject": "savings_account",
  "operation": "savings_rate_change",
  "parameters": {
   "savings_account.principal": "3650000",
   "savings_account.rateBeforeChange": "10",
   "savings_account.rateAfterChange": "20",
   "scenario.daysBefore": "10",
   "scenario.daysAfter": "5",
   "scenario.yearDays": "365"
  }
 }
} as const;
