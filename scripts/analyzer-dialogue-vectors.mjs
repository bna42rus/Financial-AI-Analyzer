/** Independent public acceptance vectors. No production calculation imports. */
import {buildFinancialAcceptance} from './analyzer-financial-deep-vectors.mjs';
function buildDialogueAcceptance(financial){
 const variants=['baseline','conversational','structural','boundary'];
 const empty=[],ledger=[];
 const eq=(id,path,value)=>({id,path,op:'eq',value}),len=(id,path,value)=>({id,path,op:'length',value}),abs=(id,path)=>({id,path,op:'absent'}),contains=(id,path,value)=>({id,path,op:'contains',value});
 const noWrite=abs('no-write','answer.proposal');
 const turn=(text,checks,extra={},status='completed')=>({text,status,route:'server',checks:[...checks.filter(c=>c.id!=='no-write'),noWrite],...extra});
 const explain=(text,values,extra=[])=>turn(text,[...values.map((v,i)=>contains('meaning-'+i,'answer.text',v)),...extra,abs('no-query','answer.query')],{},'explanation');
 const add=(dest,id,links,i,turns)=>dest.push({id:id+'-'+variants[i],links,variant:variants[i],turns});
 const concepts=[
  ['annuity','A21-01',['Что такое аннуитетный платёж?','Объясни аннуитет простыми словами.','Что означает аннуитетный кредит?','Расскажи про аннуитетный платеж.'],['одинаковый каждый месяц','остаток долга']],
  ['capitalization','A21-06',['Что означает капитализация процентов?','Объясни капитализацию простыми словами.','Как работает капитализация вклада?','Расскажи про сложные проценты.'],['начисленных процентов к основной сумме вклада','начисляются на увеличенную сумму']],
  ['prepayment','A21-02',['Почему досрочное погашение уменьшает проценты?','Объясни, почему досрочное погашение снижает переплату.','Почему досрочное погашение сокращает проценты по кредиту?','Почему досрочное погашение снижает проценты?'],['основной долг уменьшается','меньший остаток','условий договора']],
  ['cashflow','A21-03',['Чем денежный поток отличается от финансового результата?','Объясни, чем денежный поток отличается от финансового результата.','В чем разница между денежным потоком и финансовым результатом?','Объясни, в чём разница между денежным потоком и финансовым результатом.'],['приходят и уходят','доходы за вычетом расходов','не становится доходом']],
  ['refund','A21-07',['Как учитывать возврат покупки?','Объясни, как учитывать возврат покупки.','Как правильно учитывать возвраты покупок?','Как учитывается возврат покупки?'],['первоначальной покупкой','валовых расходов','фактически возвращённую сумму']],
  ['own-transfer','A21-08',['Почему перевод между моими счетами не является доходом?','Объясни, почему перевод между своими счетами не считается доходом.','Почему переводы между своими счетами не являются доходом?','Почему перевод между моими счетами не считается доходом?'],['уже имеющиеся деньги','не увеличивается','комиссию']],
  ['personal-rule','A21-09',['Объясни, как работает личное правило в CashNeuro.','Расскажи, как работают личные правила.','Как работает личное правило?','Как работает личное правило в CashNeuro?'],['условия операции','ручные правки','предпросмотр']],
  ['identity','A20-10',['Почему нельзя признать перевод своим только по одинаковому имени?','Объясни, почему нельзя считать перевод своим только по одинаковому имени.','Почему совпадение имён не доказывает перевод между своими счетами?','Почему нельзя считать перевод своим только по одинаковому имени?'],['Одинаковые имена','подтверждённая привязка','статус перевода остаётся прежним']],
  ['category-type','A18-10',['Объясни простыми словами разницу между категорией и типом операции.','Чем категория отличается от типа операции?','В чём разница между категорией и типом операции?','Объясни разницу между категорией и типом операции.'],['Тип описывает','Категория показывает','учитываться по-разному']],
  ['category-rebuild','A18-05',['Как распределить покупки, если я удалил все стандартные категории?','Объясни, как категоризировать покупки, если я удалил все стандартные категории.','Как распределять покупки после удаления всех стандартных категорий?','Как распределить покупки, если я удалила все стандартные категории?'],['Создайте свои расходные категории','отдельно разобрать','с подтверждением']],
  ['single-subscription','A16-07',['Что можно понять о подписке, если списание было только один раз?','Можно ли считать подписку регулярной по одному списанию?','Достаточно ли одного списания для вывода о регулярной подписке?','Что можно сказать о подписке, если списание было только один раз?'],['Одно списание','условия сервиса','равные промежутки']],
  ['card-repayment','A13-05',['Почему погашение кредитки не считается повторной покупкой?','Объясни, почему погашение кредитной карты не считается расходом.','Погашение карты не считается повторной покупкой?','Почему погашение кредитной карты не считается повторной покупкой?'],['Покупка по кредитке','уже учтённый долг','Проценты и комиссии учитываются отдельно']],
  ['card-evidence','A13-10',['Какие условия кредитки нужно предоставить для точного расчёта процентов?','Скажи, какие условия кредитной карты надо предоставить для расчёта процентов.','Какие данные нужны для точного расчета процентов по кредитной карте?','Какие данные нужны для расчёта процентов по кредитке?'],['даты','годовая ставка','льготного периода','минимальный платёж','округления']],
  ['balance-gap','N37',['Сколько реально денег на всех моих счетах?','Какой у меня текущий остаток на счетах?','Каков остаток денег на всех моих счетах?','Сколько денег сейчас на моих счетах?'],['подтверждённый остаток','полная история','Разница доходов и расходов не является остатком']]
 ];
 for(const [id,link,qs,meaning] of concepts)for(let i=0;i<4;i++)add(empty,'concept-'+id,[link],i,[explain(qs[i],meaning,[abs('no-calculation','answer.calculation'),abs('no-report','answer.report')])]);
 const data=(name,i)=>financial.scenarios.find(s=>s.id===name+'-'+variants[i]);
 const money=v=>{const n=BigInt(v),a=n<0n?-n:n;return (n<0n?'−':'')+(a/100n).toLocaleString('ru-RU').replace(/\s/gu,' ')+','+String(a%100n).padStart(2,'0')+' ₽';};
 const val=(checks,id)=>checks.find(c=>c.id===id).value;
 const remap=(checks,oldPrefix,newPrefix,idPrefix)=>checks.filter(c=>c.path.startsWith(oldPrefix+'.')).map(c=>({...c,id:idPrefix+c.id,path:c.path.replace(oldPrefix,newPrefix)}));
 const rates=[12,18,14,0],amounts=[120000,210000,95000,12000],terms=[12,24,18,12];
 // An independent discount-factor oracle computes the new loan term.
 // Compare the present value approximation to the exact rational result.
 const loan=(p,r,n)=>{
  const principal=BigInt(p)*100n,bps=BigInt(r)*100n,den=120000n,round=(x,y)=>(x*2n+y)/(y*2n);
  const a=(den+bps)**BigInt(n),b=den**BigInt(n);
  const regular=bps===0n?round(principal,BigInt(n)):round(principal*bps*a,den*(a-b));
  const pv=Array.from({length:n},(_,i)=>(1+r/1200)**(-i-1)).reduce((x,y)=>x+y,0);
  if(regular!==BigInt(Math.round(Number(principal)/pv)))throw Error('loan discount disagreement');
  let balance=principal;const rows=[];
  for(let m=1;m<=n;m++){const opening=balance,charge=round(balance*bps,den),part=m===n?balance:regular-charge<balance?regular-charge:balance;balance-=part;rows.push({month:m,openingMinor:String(opening),annualRateBps:Number(bps),interestMinor:String(charge),principalMinor:String(part),paymentMinor:String(part+charge),extraMinor:'0',unusedExtraMinor:'0',closingMinor:String(balance)});if(balance===0n)break;}
  if(balance!==0n)throw Error('loan unpaid');const interest=rows.reduce((s,row)=>s+BigInt(row.interestMinor),0n);
  if(rows.reduce((s,row)=>s+BigInt(row.paymentMinor),0n)!==principal+interest)throw Error('loan conservation');
  return {principalMinor:String(principal),interestMinor:String(interest),regularPaymentMinor:rows[0].paymentMinor,totalPaidMinor:String(principal+interest),months:rows.length,rows};
 };
 const loanChecks=(p,r,n)=>{const a=loan(p,r,n);return [eq('kind','answer.calculation.kind','loan'),eq('scheme','answer.calculation.input.payment','annuity'),eq('term','answer.calculation.input.months',n),...Object.entries(a).map(([k,v])=>eq(k.toLowerCase(),'answer.calculation.'+k,v))];};
 const months=['октябрь 2026','ноябрь 2026','декабрь 2026','январь 2025'],periods=[['2026-10-01','2026-10-31'],['2026-11-01','2026-11-30'],['2026-12-01','2026-12-31'],['2025-01-01','2025-01-31']];
 const exp=[['610000',[1,2,3,4,8]],['740000',[10,11,12,13,15,16,17]],['110000',[18,19]],['0',[]]],inc=[['4530000',[5,9]],['4700000',[14]],['0',[]],['0',[]]],food=[['400000',[1,3]],['460000',[10,12,13]],['80000',[18]],['0',[]]];
 const read=(text,i,metric='expenses',base=metric==='income'?inc:exp,category=false)=>turn(text,[eq('metric','answer.query.metric',metric),eq('from','answer.query.filter.from',periods[i][0]),eq('through','answer.query.filter.through',periods[i][1]),eq('total','answer.analysis.value',base[i][0]),eq('group','answer.query.grouping','none'),...(category?[len('category','answer.query.filter.categoryIds',1)]:[abs('no-category','answer.query.filter.categoryIds')]),abs('no-loan','answer.calculation')],{selection:base[i][1]});
 for(let i=0;i<4;i++){
  const p=amounts[i],r=rates[i],n=terms[i],n2=[24,36,30,6][i],base=loan(p,r,n),prior=data('prepayment-sixth-month',i),pair=data('prepayment-two-strategies',i),a=prior.turns[1].checks,b=pair.turns[0].checks;
  if(val(prior.turns[0].checks,'loan-interestminor')!==base.interestMinor)throw Error('independent baseline disagreement');
  const firstText=['Кредит '+p+' рублей под '+r+'% на '+n+' месяцев, аннуитетный платёж.','Посчитай кредит '+p+' рублей под '+r+'% на '+n+' месяцев, аннуитетный.','Кредит: схема аннуитетная; срок '+n+' месяцев; ставка '+r+'%; сумма '+p+' рублей','Кредит '+p+' рублей под '+r+'% на '+n+' месяцев, аннуитетный.'][i];
  const row=base.rows[[0,1,2,0][i]],monthText=['Теперь подробнее про проценты в первом месяце','Объясни начисление процентов во втором месяце','Покажи проценты в 3-м месяце по сохранённому графику','Покажи платёж за 1-й месяц'][i];
  const initial=turn(firstText,loanChecks(p,r,n));
  const short=explain(['Объясни мой график кредита без формул','Объясни расчёт кредита без формул','Объясни этот расчёт без формул','Сначала коротко'][i],['сохранённый расчёт','срок '+n+' мес.']);
  const detailed=explain(monthText,['Сохранённый график, без пересчёта','Месяц '+row.month+'.','Остаток до платежа: '+money(row.openingMinor),'Проценты: '+money(row.interestMinor),'Основной долг в платеже: '+money(row.principalMinor),'Обычный платёж: '+money(row.paymentMinor),'Остаток после платежей: '+money(row.closingMinor),'годовая ставка / 12'],[abs('no-recalculation','answer.calculation')]);
  const changed=turn(['А если на '+n2+' месяцев?','Теперь срок '+n2+' месяцев','Оставь аннуитетный, а срок сделай '+n2+' месяцев; остальное сохрани','Срок '+n2+' месяцев'][i],loanChecks(p,r,n2));
  add(ledger,'loan-explain-and-new-read',['D12','A21-04','A21-05','N49','A22-07'],i,[initial,short,detailed,changed,read('Новая тема: мои доходы за '+months[i],i,'income')]);
  add(ledger,'loan-formula-and-no-ai',['D28','N49','A22-08'],i,[initial,short,explain('Теперь покажи формулу и первый месяц',['Сохранённый график, без пересчёта','Месяц 1.','Проценты: '+money(base.rows[0].interestMinor),'годовая ставка / 12']),changed,read('Без ИИ. Новая задача: Покажи расходы по категории «Продукты» за '+months[i],i,'expenses',food,true)]);
  const bChecks=remap(b,'answer.report.sections.1.calculation','answer.calculation','single-');
  const compChecks=[len('sections','answer.report.sections',2),...b.filter(c=>c.path.startsWith('answer.report.sections.')),eq('comparison','result.outcome.kind','loan_comparison')];
  const savedA=val(a,'loan-interestsavedminor'),savedB=val(b,'b-interestsavedminor'),ia=val(a,'loan-interestminor'),ib=val(b,'b-interestminor');
  add(empty,'loan-prepayment-dialogue',['D02','A12-01','A12-02','A12-04'],i,[initial,turn(prior.turns[1].text,a),turn('С теми же досрочными взносами уменьши платеж',bChecks),turn('Сравни уменьшение срока и платежа',[...compChecks,eq('winners','result.outcome.winnerIndexes',BigInt(ia)===BigInt(ib)?[0,1]:BigInt(ia)<BigInt(ib)?[0]:[1])]),explain('Объясни коротко, сколько экономлю относительно исходного варианта',['Сравнение с сохранённым исходным графиком','проценты исходного графика '+money(base.interestMinor),'уменьшение срока','уменьшение платежа','экономия процентов '+money(savedA),'экономия процентов '+money(savedB)])]);
  const pendingText=['Кредит '+p+' рублей на '+n+' месяцев','Посчитай кредит '+p+' рублей на '+n+' месяцев','Рассчитай кредит '+p+' рублей на '+n+' месяцев','Кредит '+p+' рублей на '+n+' месяцев'][i];
  const missing=turn(pendingText,[eq('code','result.preparation.code','TASK_INPUT_REQUIRED'),contains('rate','answer.text','годов'),abs('no-calculation','answer.calculation')],{},'waiting');
  // Both schemes at zero rate: independent equal principal schedule.
  const both=loan(p,0,n),calc=(prefix,scheme)=>[eq(prefix+'-payment','answer.report.sections.'+(prefix==='a'?0:1)+'.calculation.input.payment',scheme),eq(prefix+'-principal','answer.report.sections.'+(prefix==='a'?0:1)+'.calculation.principalMinor',both.principalMinor),eq(prefix+'-interest','answer.report.sections.'+(prefix==='a'?0:1)+'.calculation.interestMinor','0'),eq(prefix+'-term','answer.report.sections.'+(prefix==='a'?0:1)+'.calculation.input.months',n)];
  const pairZero=[len('sections','answer.report.sections',2),...calc('a','annuity'),...calc('b','differentiated')];
  add(empty,'loan-missing-rate-dialogue',['A22-05','A22-06','A22-09'],i,[missing,explain('Какие именно данные нужны и почему ты без них не можешь ответить точно?',['годовая ставка','платежи и проценты']),turn('Ставка 0%',pairZero),turn('Сравни эти два варианта и объясни, чего не хватает',[...pairZero,eq('comparison','result.outcome.kind','loan_comparison'),eq('tie','result.outcome.winnerIndexes',[0,1]),contains('cost','answer.text','комиссии, страховка')])]);
  const depositP=[1000,2000,5000,1000][i],depositRate=[12,24,12,0][i],depositN=[2,3,4,1][i];let dep=BigInt(depositP)*100n,initialDep=dep;for(let m=0;m<depositN;m++)dep+=(dep*BigInt(depositRate)*2n+1200n)/2400n;
  const depChecks=[eq('kind','answer.calculation.kind','deposit'),eq('interest','answer.calculation.interestMinor',String(dep-initialDep)),eq('ending','answer.calculation.endingMinor',String(dep)),eq('term','answer.calculation.input.months',depositN)];
  add(empty,'deposit-explain-immutable',['A21-04','A21-05','N49'],i,[turn('Вклад '+depositP+' рублей под '+depositRate+'% годовых на '+depositN+' месяцев с капитализацией.',depChecks),explain('Объясни этот расчёт без формул',['сохранённый расчёт'],depChecks),explain('Объясни формулу, не пересчитывай и не меняй данные',['ставка','/ 12','Пополнение учитывается после начисления'],depChecks)]);
  const q='Покажи расходы за '+months[i];
  add(ledger,'year-correction',['A22-03'],i,[read(q,i),turn(i%2?'Нет, я имела в виду прошлый год':'Нет, я имел в виду прошлый год',[eq('metric','answer.query.metric','expenses'),eq('group','answer.query.grouping','none'),abs('no-category','answer.query.filter.categoryIds')],{calendarOracle:{period:'previous_year',metric:'expenses'}})]);
  add(ledger,'read-plan-only',['A21-10','A22-08'],i,[read(q,i),explain('Составь понятный план действий из моего финансового разбора',['операции расчёта','тот же показатель'],[abs('no-calculation','answer.calculation')]),explain('Не трогай мои данные, просто покажи возможный план',['операции расчёта','тот же показатель']),read('Покажи операции, из которых получился итог',i,'expenses',exp,false)]);
  // Last step of the preceding dialogue must verify drill-down, not
  // a repeat of the total-only presentation.
  const drill=ledger.at(-1).turns.at(-1);drill.checks.find(c=>c.id==='group').value='operation';
 }
 const fixture=(id,dataSet,scenarios)=>({version:'cashneuro-acceptance-fixture/1',id,dataSet,corpus:'public_dev',scenarios});
 return [fixture('empty-context-and-explanations','empty_workspace',empty),fixture('standard-ledger-dialogues','standard_ledger',ledger)];
}
export const buildDialogueFixtures=()=>buildDialogueAcceptance(buildFinancialAcceptance());
