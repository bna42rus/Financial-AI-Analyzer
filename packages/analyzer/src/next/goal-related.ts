/** Related scenario requests are bounded, read-free and independently
 * grounded in the saved objective. No current market rates are inferred. */
import {calculateFinancial,calculatorRublesMinor,parseCalculatorInput} from '../calculators.ts';
import type {LoanInput,CalculatorResult} from '../calculators.ts';
import type {GeneralCalculatorInput} from './calculation.ts';
import {disposableIncome} from './goal-context.ts';
import type {GoalDraft} from './goal-context.ts';
import {foldSource} from './source-literals.ts';
import {scalarValue} from './clarification-scalars.ts';
export type RelatedKind='savings'|'mortgage';
export type RelatedStage={kind:RelatedKind;ratePercent?:string;months?:number;downPaymentRubles?:string;housingCostsRubles?:string;derivedMonths?:true;downPaymentFromGoal?:true;completed?:true};
export type GoalRelated={kind:RelatedKind;draft:GoalDraft};
type Plan={missing:string[];message:string}|{kind:'calculation_comparison';inputs:GeneralCalculatorInput[];scenarios:string[]}|{kind:'loan';inputs:LoanInput[];input:Omit<LoanInput,'kind'|'payment'>};
const m=(s:string)=>BigInt(calculatorRublesMinor(s));
const rub=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
const fmt=(n:bigint)=>{const a=n<0n?-n:n;return (n<0n?'−':'')+(a/100n).toLocaleString('ru-RU')+(a%100n?','+(a%100n).toString().padStart(2,'0'):'')+' ₽';};
const saveRequest=/^(?:(?:а )?теперь )?(?:сравни|сравните|покажи|покажите) (?:способы накопления|варианты накопления|вклад с обычным накоплением|накопления и вклад|вклад с капитализацией и без нее|вклады с капитализацией и без нее)$/u;
const mortgageRequest=/^(?:(?:а )?теперь )?(?:рассчитай|рассчитайте|посчитай|посчитайте|покажи|покажите) (?:ипотеку|будущую ипотеку|платеж по ипотеке|бюджет после ипотеки|бюджет после покупки|бюджет при ипотеке|сколько можно откладывать при ипотеке)$/u;
const compareFollowup=/^(?:что выгоднее|какой вариант выгоднее|какой вариант дешевле|сравни еще раз)$/u;
const cancel=/^(?:вернись к накоплениям|продолжим накопление|отмена сравнения|пока не считай ипотеку|отмени ипотечный сценарий)$/u;
function source(question:string){return foldSource(question).replace(/[.!?]+$/u,'').trim();}
export function relatedRequest(question:string,draft:GoalDraft):RelatedKind|'cancel'|null{
 const q=source(question);
 if(cancel.test(q)&&draft.related)return 'cancel';
 if(saveRequest.test(q))return 'savings';
 if(mortgageRequest.test(q))return 'mortgage';
 if(!draft.related)return null;
 if(draft.related.completed&&compareFollowup.test(q))return draft.related.kind;
 return relatedEdits(q,draft.related)?draft.related.kind:null;
}
function relatedEdits(q:string,stage:RelatedStage):Partial<RelatedStage>|null{
 const clauses=q.split(/\s*(?:;|,\s+)\s*/u),edits:Partial<RelatedStage>={};
 if(clauses.length>4)return null;
 for(const clause of clauses){
  const rate=/^(?:(?:условная )?(?:годовая ставка|ставка|доходность)(?: (?:ипотеки|вклада|накоплений|по ипотеке|по вкладу))?\s*[:=]?\s*)?(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(clause);
  if(rate){
   if(stage.kind==='mortgage'&&/вклад|накоплен/u.test(clause)||stage.kind==='savings'&&/ипотек/u.test(clause)||edits.ratePercent!==undefined)return null;
   // Bare percent only when the rate is the outstanding role.
   if(clause===rate[1]&&stage.ratePercent!==undefined)return null;
   const val=scalarValue('annualRatePercent',rate[1]!,true);if(typeof val!=='string')return null;edits.ratePercent=val;continue;
  }
  const term=/^(?:(?:срок(?: (?:ипотеки|накопления|накоплений|сравнения))?|горизонт сравнения)\s*[:=]?\s*(?:на )?)?(\d{1,3}\s*(?:лет|год(?:а)?|месяц(?:а|ев)?|мес\.?))$/u.exec(clause);
  if(term){
   if(stage.kind==='mortgage'&&/накоплен|сравнен/u.test(clause)||stage.kind==='savings'&&/ипотек/u.test(clause)||edits.months!==undefined||clause===term[1]&&stage.months!==undefined)return null;
   const val=scalarValue('months',term[1]!,true);if(typeof val!=='number')return null;edits.months=val;continue;
  }
  if(stage.kind==='mortgage'){
   const down=/^(?:первоначальный взнос|взнос по ипотеке)\s*[:=]?\s*(.+)$/u.exec(clause);
   const costs=/^(?:дополнительные расходы на жилье|расходы на содержание жилья|страховка и содержание)\s*[:=]?\s*(.+?)(?: в месяц)?$/u.exec(clause);
   const match=down??costs;
   if(match){
    const field=down?'downPaymentRubles':'housingCostsRubles';
    if(edits[field]!==undefined)return null;
    const value=scalarValue('principalRubles',match[1]!,true);if(typeof value!=='string')return null;edits[field]=value;continue;
   }
  }
  return null;
 }
 return Object.keys(edits).length?edits:null;
}
export function updateRelated(question:string,draft:GoalDraft,kind:RelatedKind|'cancel'){
 if(kind==='cancel'){delete draft.related;return;}
 const q=source(question);
 if(saveRequest.test(q)||mortgageRequest.test(q)||compareFollowup.test(q)&&draft.related?.completed){
  if(draft.related?.kind===kind)return;
  const saved=draft.relatedScenarios?.[kind];
  if(saved){draft.related=structuredClone(saved);return;}
  if(kind==='savings'){
   draft.related={kind,ratePercent:draft.values.annualRatePercent,months:draft.values.months};
  }else{
   // A goal amount is a down payment only if its source explicitly says so.
   const quote=draft.evidence.targetRubles??'';
   const down=/(?<!\p{L})первоначальный взнос(?!\p{L})/u.test(foldSource(quote))?draft.values.targetRubles:undefined;
   draft.related={kind,ratePercent:draft.mortgageTerms?.annualRatePercent,months:draft.mortgageTerms?.months,downPaymentRubles:down,...(down!==undefined?{downPaymentFromGoal:true as const}:{})};
  }
  return;
 }
 if(draft.related?.kind!==kind)throw new TypeError('TASK_GOAL_RELATED_REQUIRED');
 const edits=relatedEdits(q,draft.related);
 if(!edits)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
 Object.assign(draft.related,edits);
 delete draft.related.completed;
 if(edits.months!==undefined)delete draft.related.derivedMonths;
 if(edits.downPaymentRubles!==undefined)delete draft.related.downPaymentFromGoal;
}
export function relatedPlan(draft:GoalDraft):Plan{
 const v=draft.values,s=draft.related!;
 const wait=(missing:string[],message:string):Plan=>({missing,message:message+' Исходные условия накопления сохранены. Для возврата напишите «вернись к накоплениям».'});
 if(draft.ambiguousTerms)return wait(['goal_terms_role'],'Сначала уточните ранее введённые неоднозначные условия.');
 if(s.kind==='savings'){
  const income=disposableIncome(draft),missing:string[]=[];
  if(v.targetRubles===undefined)missing.push('targetRubles');
  if(v.initialRubles===undefined)missing.push('initialRubles');
  if(income===undefined||v.incomeBasis==='gross'&&!draft.netIncome)missing.push('goal_net_income');
  if(v.monthlyLivingRubles===undefined)missing.push('monthlyLivingRubles');
  if(s.ratePercent===undefined)missing.push('comparison_rate');
  if(missing.length)return wait(missing,'Для сравнения накоплений нужны: '+missing.map(f=>({targetRubles:'сумма цели',initialRubles:'уже накопленная сумма',goal_net_income:'доход на руки',monthlyLivingRubles:'бюджет на жизнь и обязательства',comparison_rate:'условная годовая ставка вклада (например, «ставка вклада 10%»)'})[f]??f).join(', ')+'. Текущие банковские ставки пока не получаю автоматически.');
  const available=m(income!)-m(v.monthlyLivingRubles!);
  if(available<=0n)return wait(['goal_budget_choice'],'Свободных денег для регулярного пополнения нет. Сначала нужно изменить условия бюджета.');
  if(m(v.initialRubles!)>=m(v.targetRubles!))return wait(['goal_target_choice'],'По указанным условиям целевая сумма уже накоплена; для нового сравнения уточните цель.');
  let horizon=s.derivedMonths?undefined:s.months;
  if(horizon===undefined){
   try{
    const result=calculateFinancial({kind:'goal_term',targetRubles:v.targetRubles!,initialRubles:v.initialRubles!,annualRatePercent:'0',monthlyAdditionRubles:rub(available)});
    if('metrics' in result){horizon=Number(result.metrics[2]!.value);s.derivedMonths=true;}
   }catch{/* ask rather than invent horizon */}
  }
  if(!horizon)return wait(['comparison_months'],'Без процентов цель не достигается в пределах 600 месяцев. Укажите горизонт сравнения, например «срок сравнения 60 месяцев».');
  const inputs:GeneralCalculatorInput[]=[],scenarios:string[]=[];
  const initial=m(v.initialRubles!);
  if(initial===0n){
   // The existing deposit calculator requires positive opening principal.
   // First end-of-month contribution starts the deposit; do not invent
   // interest on an empty first month. A one-month horizon has no yield.
   if(horizon===1)return wait(['comparison_months'],'При нулевом начальном капитале за один месяц в этой модели проценты ещё не начисляются. Укажите более длинный горизонт сравнения.');
  }
  const base={kind:'deposit' as const,principalRubles:initial===0n?rub(available):v.initialRubles!,months:initial===0n?horizon-1:horizon,monthlyAdditionRubles:rub(available)};
  for(const [label,rate,cap] of [['Без процентов','0',false],['Вклад без капитализации',s.ratePercent!,false],['Вклад с капитализацией',s.ratePercent!,true]] as const){
   const input={...base,annualRatePercent:rate,capitalization:cap};parseCalculatorInput(input);inputs.push(input);scenarios.push(label);
  }
  // Record actual common horizon separately from the bank placement duration.
  s.months=horizon;
  return {kind:'calculation_comparison',inputs,scenarios};
 }
 if(s.downPaymentFromGoal)s.downPaymentRubles=/(?<!\p{L})первоначальный взнос(?!\p{L})/u.test(foldSource(draft.evidence.targetRubles??''))?v.targetRubles:undefined;
 const missing:string[]=[];
 if(v.priceRubles===undefined)missing.push('priceRubles');
 if(s.downPaymentRubles===undefined)missing.push('mortgage_down_payment');
 if(s.ratePercent===undefined)missing.push('mortgage_rate');
 if(s.months===undefined)missing.push('mortgage_months');
 if(missing.length)return wait(missing,'Для условного расчёта ипотеки уточните: '+missing.map(f=>({priceRubles:'цена покупки',mortgage_down_payment:'первоначальный взнос',mortgage_rate:'номинальная ставка ипотеки',mortgage_months:'срок ипотеки'})[f]??f).join(', ')+'.');
 const principal=m(v.priceRubles!)-m(s.downPaymentRubles!);
 if(principal<=0n)return wait(['mortgage_down_payment'],'Первоначальный взнос должен быть меньше цены покупки для расчёта кредита. Проверьте сумму.');
 const input={principalRubles:rub(principal),annualRatePercent:s.ratePercent!,months:s.months!};
 const inputs=(['annuity','differentiated'] as const).map(payment=>({kind:'loan' as const,...input,payment,prepayments:[],rateChanges:[]}));
 for(const i of inputs)parseCalculatorInput(i);
 return {kind:'loan',input,inputs};
}
/** Keep only completed scenario inputs; drafts may be cancelled without adopting them. */
export function rememberRelated(draft:GoalDraft){
 if(!draft.related)return;
 draft.related.completed=true;
 draft.relatedScenarios={...draft.relatedScenarios,[draft.related.kind]:structuredClone(draft.related)};
}
export function relatedText(related:GoalRelated,results:CalculatorResult[]){
 const d=related.draft,s=d.related!,v=d.values;
 if(related.kind==='savings'){
  const target=m(v.targetRubles!),offset=m(v.initialRubles!)===0n?1:0;
  const ending=results.map(r=>r.kind==='deposit'?BigInt(r.endingMinor):0n);
  const best=ending.reduce((a,b)=>a>b?a:b,0n);
  const names=['Без процентов','Вклад без капитализации','Вклад с капитализацией'];
  const winners=ending.flatMap((n,i)=>n===best?[names[i]!]:[]);
  const lines=results.map((r,i)=>{
   if(r.kind!=='deposit')throw new TypeError('TASK_RESULT_KIND_MISMATCH');
   let interest=0n,first:number|null=null;
   for(const row of r.rows){
    interest+=BigInt(row.interestMinor);
    const total=BigInt(row.closingMinor)+(r.input.capitalization?0n:interest);
    if(first===null&&total>=target)first=row.month+offset;
   }
   if(offset&&BigInt(r.input.principalRubles?calculatorRublesMinor(r.input.principalRubles):'0')>=target)first=1;
   return ['Без процентов','Вклад без капитализации','Вклад с капитализацией'][i]+': собственные средства '+fmt(BigInt(r.contributedMinor))+', проценты '+fmt(BigInt(r.interestMinor))+', итог '+fmt(BigInt(r.endingMinor))+(first===null?', цель не достигнута за этот период':', цель достигнута на '+first+'-м месяце')+'.';
  });
  return 'Сравнение способов накопления на одинаковом горизонте '+s.months+' мес. и с одинаковым ежемесячным взносом. '+(!d.netIncome&&v.incomeBasis!=='net'?'Предполагается, что указанный доход — на руки. ':'')+(offset?'При нулевом капитале первое пополнение в конце первого месяца становится начальной суммой размещения, без начисления процентов за этот месяц. ':'')+'\n\n'+lines.join('\n\n')+'\n\n'+(winners.length===3?'По итоговой сумме сценарии равны.':'Наибольший итог по заданным условиям: '+winners.join(', ')+'.')+' Это сравнение суммы, а не оценка пригодности банковского продукта.\n\nСтавка '+s.ratePercent+'% — условный сценарий, не актуальное банковское предложение. Без капитализации выплаченные проценты сохраняются отдельно и учитываются в общем итоге; предполагаются пополнение и неизменная ставка, без налогов и комиссий. Реальная доступность денег зависит от условий снятия и срока договора. Накопительный счёт обычно гибче по доступу к деньгам, но ставка может измениться. Облигации и фонды денежного рынка несут риск потерь и не гарантируют доходность. При необходимости можно сравнить их по заданным условиям. Исходная цель и бюджет не изменены.'+(v.priceRubles!==undefined?' Следующий шаг — «рассчитай ипотеку».':'');
 }
 const income=disposableIncome(d),living=v.monthlyLivingRubles;
 const known=income!==undefined&&living!==undefined&&(v.incomeBasis!=='gross'||!!d.netIncome);
 const housing=s.housingCostsRubles===undefined?0n:m(s.housingCostsRubles);
 const loanResults=results.filter((r):r is Extract<CalculatorResult,{kind:'loan'}>=>r.kind==='loan');
 const first=loanResults.find(r=>r.input.payment==='annuity'),second=loanResults.find(r=>r.input.payment==='differentiated');
 const difference=first&&second?BigInt(first.totalPaidMinor)-BigInt(second.totalPaidMinor):null;
 const conclusion=difference===null?'':difference===0n?'Общая сумма выплат одинакова.':'По общей сумме выплат '+(difference>0n?'дифференцированный':'аннуитетный')+' график дешевле на '+fmt(difference>0n?difference:-difference)+'. При выборе нужно учитывать максимальный платёж и остаток бюджета.';
 const lines=results.map(r=>{
  if(r.kind!=='loan')throw new TypeError('TASK_RESULT_KIND_MISMATCH');
  const first=BigInt(r.rows[0]!.paymentMinor),peak=r.rows.reduce((a,b)=>a>BigInt(b.paymentMinor)?a:BigInt(b.paymentMinor),0n);
  const remaining=known?m(income!)-m(living!)-housing-peak:null;
  return (r.input.payment==='annuity'?'Аннуитетный':'Дифференцированный')+' график: первый платёж '+fmt(first)+', максимальный '+fmt(peak)+', проценты '+fmt(BigInt(r.interestMinor))+', всего выплат '+fmt(BigInt(r.totalPaidMinor))+
   (remaining===null?'. Для оценки бюджета нужны чистый доход и расходы на жизнь.':'. '+(remaining>=0n?'После максимального платежа и заданных расходов остаётся до '+fmt(remaining)+' в месяц на резерв и дальнейшие накопления.':'Дефицит при максимальном платеже — '+fmt(-remaining)+' в месяц.') );
 });
 return 'Условный расчёт будущей ипотеки: цена '+fmt(m(v.priceRubles!))+', первоначальный взнос '+fmt(m(s.downPaymentRubles!))+', кредит '+fmt(m(v.priceRubles!)-m(s.downPaymentRubles!))+', '+s.ratePercent+'% годовых на '+s.months+' мес. Взнос рассматривается как будущий, не как уже имеющийся капитал. '+(!d.netIncome&&v.incomeBasis!=='net'?'Если указанный доход — на руки. ':'')+'\n\n'+lines.join('\n\n')+'\n\n'+conclusion+'\n\n'+(s.housingCostsRubles===undefined?'Расходы на содержание жилья и страховку не указаны: остаток предварительный и не учитывает их.':'Дополнительные ежемесячные расходы на жильё учтены в размере '+fmt(housing)+'.')+' Если часть прежнего бюджета (например, аренда) после покупки исчезнет, её нужно отдельно скорректировать. Не учтены разовые расходы сделки и другие неизвестные условия; это не одобрение и не официальная ПСК. Можно уточнить будущие расходы или вернуться к плану накоплений.';
}
