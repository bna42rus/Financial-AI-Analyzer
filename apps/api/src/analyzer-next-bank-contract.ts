import {bankOfferIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {bankOfferQuestion} from '../../../packages/analyzer/src/next/local-source.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
/** No untrusted URL or user finance data in a source request. Use the same
 * role resolver as the deterministic route. */
export function bankOfferContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(!bankOfferQuestion(input.question))return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.[0]?.properties?.intent;
 if(!financial?.anyOf)return call;
 financial.anyOf.push(structuredClone(bankOfferIntentSchema));
 return {...call,schema,prompt:call.prompt+'\nbank_offers: source/new, product=deposit/cash_credit/secondary_mortgage, banks=sber/vtb/domrf, только явно названные банки или оговоренная выборка всех трёх при общем запросе. Не добавляй URL, сумму, личные данные и не угадывай индивидуальные условия. Сервер подтвердит источник и отдельно обозначит недоступность.'};
}
