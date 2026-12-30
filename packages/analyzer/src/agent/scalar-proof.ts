import {foldSource} from '../next/source-literals.ts';
import {inputEvidence} from './input-evidence.ts';
/** A local scalar may close the turn only if deleting certified input
 * declarations leaves exactly one registered scalar question; no loose verb,
 * secondary request, unknown condition or fee/rate term can be discarded. */
const scalarRequests=[
 ['duration',/^(?:без процентов )?(?:(?:какой|каков) (?:базовый |расчетный )?срок|сколько (?:месяцев )?(?:копить|понадобится))(?: без процентов)?$/u],
 ['principal',/^(?:(?:какую сумму|какой размер) (?:кредита|займа) (?:взять|считать|использовать)|(?:назови(?:те)?|рассчитай(?:те)?|посчитай(?:те)?) (?:сумму|размер) (?:кредита|займа)) (?:до|без) комисси[йи]$/u],
] as const;
const neutral=/^(?:(?:если|я|а|и|сейчас|пока|у меня|в месяц|ежемесячно|примерно|около|на руки|получаю|трачу|зарабатываю|доход|зарплата|расходы|отложено|накоплено|взнос|цена|стоимость|квартира|покупки|дома|машины|первый|первоначальный|млн|миллион[а-я]*|тысяч[а-я]*|рубл[а-я]*|₽|[0-9]+)(?:\s+|$))+$/u;
export function scalarSource(q:string){
 const src=foldSource(q),evidence=inputEvidence(q);if(evidence.unknown.length)return;
 let rest=src;const spans=[...new Set(evidence.known.map(k=>foldSource(k.quote)))].sort((a,b)=>b.length-a.length);
 for(const span of spans){
  const words=span.replace(/[^\p{L}\p{N}₽]+/gu,' ').trim();
  if(words&&neutral.test(words))rest=rest.replace(span,' ');
 }
 rest=rest.replace(/[,!?.:;–—]+/gu,' ').replace(/\s+/gu,' ').trim().replace(/^(?:(?:я|а|и|если) )+/u,'').trim();
 return scalarRequests.find(([,r])=>r.test(rest))?.[0];
}

/** A percentage of an actually published category subtotal is a closed local
 * operation. No past amount from a hidden row and no new ledger read qualify. */
export function statedReduction(q:string){
 const src=foldSource(q),m=/^(?:если )?(?:сократить|уменьшить|снизить) (?:расходы (?:на|по категории) )?([а-яё -]{2,64}?) на (\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|процент(?:а|ов)?)(?:[, ]+(?:посчитай(?:те)?|покажи(?:те)?|назови(?:те)?) (?:именно )?(?:сумму )?(?:сокращени[ея]|экономи[юи])(?:,? а не все траты)?)?[?!. ]*$/u.exec(src);
 if(!m)return;return {category:m[1]!.trim(),percent:m[2]!.replace(',','.')};
}
