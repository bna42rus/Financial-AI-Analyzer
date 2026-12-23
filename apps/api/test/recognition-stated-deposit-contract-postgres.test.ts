import assert from 'node:assert/strict';
import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {monthlyContract,dailyContract} from './recognition-stated-deposit-contract-examples.ts';

const reprice=(s:string)=>s.replace('без пересчета','пересчет ставки')+'; ставка пересчета: 0% годовых; капитализация при досрочном пересчете: без капитализации';
function facts(values:Record<string,string>){return (b:Record<string,unknown>)=>{const a=b.answer as {text:string;calculation:{metrics:{metricId:string;value:string}[]}};
 const m=new Map(a.calculation.metrics.map(x=>[x.metricId,x.value]));for(const [k,v] of Object.entries(values))assert.equal(m.get(k),v,k);
 assert.match(a.text,/не банковский расчёт/u);
};}
// Regular simple monthly interest: 12000×1% + 13000×2% = 380. Total
// received differs from cash at close by the separately received 50 rubles.
registerStockFinancialScenarios('monthly contract accrual, payout already received and close repricing remain separate',[
 [monthlyContract,'deposit_contract_monthly','ending','1330000',facts({normal_interest:'38000',interest:'38000',previous_interest:'5000',total_received:'1335000'})],
 [reprice(monthlyContract),'deposit_contract_monthly','ending','1292000',facts({interest:'0',interest_reduction:'38000'})],
 [monthlyContract.replace('месяц 1 → 1000 рублей','нет').replace('50 рублей','0 рублей'),'deposit_contract_monthly','contributed','1200000'],
],[
 monthlyContract.replace('12% годовых','12%'),monthlyContract.replace('24% годовых','24% в месяц'),
 monthlyContract.replace('месяц 2 →','месяц 1 →'),monthlyContract.replace('месяц 1 → 12% годовых | ',''),
 monthlyContract.replace('2 месяца; капитализация','3 месяца; капитализация'),monthlyContract.replace('50 рублей','1000 рублей'),
 monthlyContract.replace('; график пополнений: месяц 1 → 1000 рублей',''),monthlyContract+'; ставка пересчета: 2% годовых',
 monthlyContract.replace('без пересчета','пересчет ставки'),monthlyContract+'; сверь с тарифом реального банка',
],39765);
// ACT/365 fixed: 36500 × .10/365 = 10.00 on January 1; balance before
// accrual on January 2 is 39785, so 39785 × .20/365 = 21.80.
registerStockFinancialScenarios('daily contract requires dated movements, day basis, cutoff and credit rounding',[
 [dailyContract,'deposit_contract_daily','ending','3981680',facts({days:'2',interest:'3180',withdrawn:'36500',total_received:'4018180'})],
 [reprice(dailyContract),'deposit_contract_daily','ending','3978500',facts({interest:'0',interest_reduction:'3180'})],
 [dailyContract.replace('2025-01-02 → 3650 рублей','нет').replace('2025-01-02 → 365 рублей','нет'),'deposit_contract_daily','interest','3000'],
],[
 dailyContract.replace('2025-01-02 → 365 рублей','2025-02-29 → 365 рублей'),dailyContract.replace('дата закрытия: 2025-01-03','дата закрытия: 2025-01-01'),
 dailyContract.replace('2025-01-02 → 20% годовых','2025-01-01 → 20% годовых'),dailyContract.replace('20% годовых','20%'),
 dailyContract.replace('база начисления процентов: акт 365; ',''),dailyContract.replace('движения перед начислением со дня открытия до дня закрытия не включительно; ',''),
 dailyContract.replace('график снятий: 2025-01-02 → 365 рублей; ',''),dailyContract.replace('365 рублей; условия','100000 рублей; условия'),
 dailyContract.replace('2025-01-02 → 3650 рублей','месяц 1 → 3650 рублей'),dailyContract+'; возьми будущую ставку из интернета',
],39765);
