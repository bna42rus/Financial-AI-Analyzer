import {bankOfferIntentSchema,publicBankScenarioIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {bankOfferQuestion} from '../../../packages/analyzer/src/next/local-source.ts';
import {publicBankScenarioSignal} from '../../../packages/analyzer/src/next/public-bank-scenario.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
/** No untrusted URL or user finance data in a source request. Use the same
 * role resolver as the deterministic route. */
export function bankOfferContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const listing=bankOfferQuestion(input.question),scenario=publicBankScenarioSignal(input.question);
 if(!listing&&!scenario)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 if(!financial?.anyOf)return call;
 financial.anyOf.push(structuredClone(scenario?publicBankScenarioIntentSchema:bankOfferIntentSchema));
 return {...call,schema,prompt:call.prompt+(scenario?
  '\nbank_offer_scenario: source/new для явно запрошенного расчёта по официальному тарифу определённого банка. Передай bank, product и точные amountQuote (с единицей суммы) и termQuote с единицей срока либо null для неизвестных. Для накопительного счёта не заменяй продукт вкладом: сервер проверит полный график ставки, метод остатка и явно заданные движения (или их отсутствие). amountQuote при движениях — именно начальная сумма. Для ипотеки сумма — именно сумма кредита, а не цена объекта. Для рефинансирования amountQuote — остаток старого долга, termQuote — новый срок; старые параметры сервер проверит по вопросу. Не выбирай ставку, URL, льготу, страховку или комиссию.':
  '\nbank_offers: source/new, product из схемы (вклады, кредиты, ипотека, накопительные счета, рефинансирование и льготные программы), выбери banks из перечисления схемы по явно названным банкам или по всему подключённому реестру при общем запросе. Не добавляй URL, сумму, личные данные и не угадывай индивидуальные условия. Сервер подтвердит источник и отдельно обозначит недоступность.')};
}
