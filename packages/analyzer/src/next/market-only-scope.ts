import {namedOfferBanks} from '../bank-offer-directory.ts';
import {bankOfferQuestion,asksForSourceDate,marketReferenceQuestion} from './local-source.ts';
import {publicBankScenarioSignal} from './public-bank-scenario.ts';
import {foldSource} from './source-literals.ts';
import type {Intent,SimpleIntent} from './intent.ts';
import type {State} from './tasks.ts';

export const bankLookupOutOfScopeCode='TASK_BANK_PRODUCT_LOOKUP_OUT_OF_SCOPE';
export const bankLookupOutOfScopeText='Я не подбираю банки и не ищу их актуальные предложения. Для расчёта пришлите условия выбранных вами вариантов: сумму, срок, годовую ставку, комиссии и особенности начисления или погашения. Если точная ставка пока неизвестна, можно использовать официальный рыночный ориентир или условия государственной программы.';

export function bankLookupIntent(intent:Intent):boolean{
 const bank=(step:SimpleIntent)=>step.action==='source'&&(step.parameters.kind==='bank_offers'||step.parameters.kind==='bank_offer_scenario');
 return intent.action==='report'?intent.parameters.steps.some(step=>bank(step.intent)):bank(intent);
}

/** Only explicit product search; account filters, educational questions,
 * and calculations from terms supplied by the user remain valid. */
export function bankProductLookupQuestion(question:string,state?:Pick<State,'lastSource'>):boolean{
 const q=foldSource(question).trim().replace(/[.!?…]+$/u,'');
 if(state?.lastSource?.request.kind==='bank_offers'&&asksForSourceDate(question))return true;
 if(!/вклад|депозит|накопительн\p{L}* счет|кредит|ипотек|рефинансир/u.test(q))return false;
 if(/^(?:(?:покажи|найди|сравни|какие) )?(?:банки|предложения банков|ставки банков) по (?:военной ипотеке|семейной военной ипотеке|военной семейной ипотеке)$/u.test(q))return true;
 if(marketReferenceQuestion(question))return false;
 const explicitRate=/\d+(?:[.,]\d+)?\s*(?:%|процент\p{L}*)/u.test(q);
 if(publicBankScenarioSignal(question)&&!explicitRate)return true;
 if(bankOfferQuestion(question))return !explicitRate;
 const named=namedOfferBanks(q).length>0;
 if(/^(?:в каком(?: из)?|каком из|какой|какие|какого)(?=\s|$)/u.test(q)&&/банк/u.test(q)&&/выгод|лучше|дешев|ставк|откры|взять|оформ|предлага/u.test(q))return !explicitRate;
 if(/^где (?:сейчас )?(?:выгоднее|лучше|дешевле)/u.test(q))return !explicitRate;
 if(!explicitRate&&/^(?:найди|подбери|покажи|сравни|проверь|посмотри|выбери|посоветуй|порекомендуй)\p{L}*\s/u.test(q)&&/предложени|тариф|ставк|лучши|выгодн/u.test(q)&&(named||/банк/u.test(q)))return true;
 if(!explicitRate&&named&&/^(?:какая|какие|сколько)(?=\s|$)/u.test(q)&&/ставк|процент|услови/u.test(q))return true;
 return false;
}
