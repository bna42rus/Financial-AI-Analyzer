import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';

// Framing can be removed only when its whole sentence carries no task, data
// or presentation requirement. Preserve the actionable text and its quotes.
const leadBeforeColon=/^(?:хочу (?:узнать|посчитать|проверить)|помоги(?:те)? (?:узнать|посчитать|проверить))$/u;
const leadSentence=/^(?:(?:пожалуйста,? )?(?:разбери(?:те)?|реши(?:те)?) (?:эту )?задачу(?: со всеми (?:ее )?условиями)?|помоги(?:те)? (?:с расчетом|решить задачу)|нужна помощь с расчетом)(?:,? пожалуйста)?$/u;
const resultQuestion=/^(?:сколько получится(?: в итоге)?|каков (?:итог|результат)|какая сумма получится(?: в итоге| в конце)?|что получится в итоге)$/u;

export function actionableClause(raw:string):string{
 let clause=raw.trim();
 const colon=clause.indexOf(':');
 if(colon>=0&&leadBeforeColon.test(foldSource(clause.slice(0,colon))))clause=clause.slice(colon+1).trim();
 const first=/^(.+?)[.!?]\s+/u.exec(clause);
 if(first&&leadSentence.test(foldSource(first[1]!)))clause=clause.slice(first[0].length);
 const last=/[.!?]\s+([^.!?]+)[.!?]*$/u.exec(clause);
 if(last&&resultQuestion.test(foldSource(last[1]!)))clause=clause.slice(0,last.index).trimEnd();
 return clause;
}

// Recognize parameter-only sentences for routing. The proof parser still
// requires its own grammar and never derives evidence from rewritten text.
const calculationCondition=/^(?:(?:исходная сумма|сумма|ставка|ставка годовых|срок|период|ежемесячный взнос|пополнение)\s*[:—-]?\s*\d+(?:[.,]\d+)?(?:[ \d]*(?:%|₽|руб\p{L}*|месяц\p{L}*|год\p{L}*|лет))?(?: годовых)?|капитализация (?:ежемесячная|есть|отсутствует)|без (?:ежемесячных )?пополнений|пополнений нет)$/u;

export function calculationScope(text:string):boolean{
 const [head,...rest]=text.replace(/[.!?]+$/u,'').split(/[.!?;]\s+/u);
 return !!head&&/^(?:(?:посчитай|рассчитай|пересчитай) )?(?:вклад|депозит|кредит|ипотека|заем|займ)(?=$|[^\p{L}])/u.test(head)&&
  rest.length>0&&rest.every(clause=>calculationCondition.test(clause));
}

export function hasAdditionalAction(text:string):boolean{
 return /(?:[,.:!?;]\s*|\s(?:и|а|плюс|потом)\s+)(?:пожалуйста,?\s+)?(?:объясн|поясн|расскаж|покаж|вывед|постро|найд|пересчита|посчита|рассчита|сравн|сопостав|провер|укаж|назов|разбер|привед|предлож|подбер|добав|убер|отмет)\p{L}*(?!\p{L})|\sс (?:объяснением|пояснением)[\s,.!?]|\s(?:и|а|плюс)\s+(?:хочу (?:узнать|понять|увидеть)|мне (?:нужно|важно) (?:понять|увидеть)|почему|как это работает)(?=$|[\s,.!?])/u.test(text+' ');
}
