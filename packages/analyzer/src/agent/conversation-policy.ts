import {foldSource} from '../next/source-literals.ts';
/** Hints are not permissions. Treat the owner's explicit privacy/reset as a
 * veto BEFORE preparing SQL, offering scopes, or reading prior material. */
export function conversationPolicy(question:string){
 const s=foldSource(question);
 const reset=/(?:^|[.!?;]\s*)(?:(?:а )?теперь )?(?:нов(?:ый|ая|ое) (?:вопрос|запрос|тема|задача)|другая (?:тема|задача)|отмена|забудь|начнем (?:сначала|заново))(?=$|[\s:,.!?;])/u.test(s);
 const privateN='(?:истори|операци|выписк|запис|личн[а-я]* данн|мо[а-я]* данн|финансов[а-я]* данн|данн[а-я]* (?:сч[её]т|профил|аккаунт))';
 const negative='(?:не (?:надо |нужно |следует |хочу |нужн[а-я]* )?(?:использ|чита|бери|брать|запраш|смотр|учитыва|брат|открыва|обраща|трога|анализир|подтяг|заглядыва)|без (?:обращения|доступа|использования|учета))';
 const deny=/(?:^|[.!?;:,]\s*)без новых (?:личных )?чтений(?:[.!?;:,]|$)/u.test(s)||new RegExp(negative+'[^.!?;]{0,44}'+privateN+'|'+privateN+'[^.!?;]{0,44}'+negative+'|без (?:(?:мо[а-я]*|наших|личных) )?'+privateN,'u').test(s);
 const onlyObligations=/(?:^|[.!?;:]\s*)(?:учитывай|учти|проверь|возьми|используй)(?:те)? только (?:(?:известные|записанные|сохраненные) )?обязательства(?=$|[.!?,;:]| и не меняй)/u.test(s);
 return {reset,deny,onlyObligations};
}
// Never send a previous answer, ledger values, query handles, URLs or IDs as
// an unbound topic. This is a bounded excerpt of a USER message, not a basis
// for a figure. Redact quantities, including inflected/spelled numerals.
export function topicExcerpt(question:string,maxLength=480){
 return question.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|[\p{L}\p{N}_.-]*\p{N}[\p{L}\p{N}_.-]*/gu,'…')
 .replace(/(?<!\p{L})(?:нол[ьяюем]*|нул[ьюяеем]*|од(?:ин|на|но|ного|ной|ну|ним)|дв(?:а|е|ух|умя)|тр(?:и|ех|ёх|емя)|четыр[а-яё]*|пят[а-яё]*|шест[а-яё]*|семь(?:ю)?|семи(?:десят[а-яё]*)?|восем[а-яё]*|девят[а-яё]*|десят[а-яё]*|[а-яё]+(?:надцат|дцат|десят|сот)[а-яё]*|сто|двести|триста|полтор[аы]|тысяч[а-яё]*|миллион[а-яё]*|миллиард[а-яё]*|млн|млрд)(?!\p{L})/giu,'…')
 .replace(/[\x00-\x1f\x7f]+/g,' ').replace(/(?:…\s*){2,}/gu,'… ').trim().slice(0,Math.max(1,Math.min(2000,maxLength)));
}
export type TopicCandidate={kind:'previous_user_topic_not_bound';question:string;lastQuestion?:string};
/** A grammatical owner anchor is NOT a classifier for goals or budgets. It
 * only prevents a model-created "me" from opening the narrow opt-in read on
 * someone else's example. The model decides whether a comparison needs it. */
export function planningAnchor(q:string){
 const s=foldSource(q);
 return /(?:^|[^а-я])(?:я|мы|мне|нам|у меня|у нас|мо[йяюеи](?:х|м|ми|й)?|наш[аиу]?)(?![а-я])/u.test(s)||
 /(?:^|[^а-я])(?:[а-я]{2,}(?:аю|яю|ую|ею|лю|аюсь|яем|аем)|[а-я]{2,}имся)(?![а-я])/u.test(s);
}
export function wholePlanCandidate(q:string){
 const s=foldSource(q);
 // A voluntary three-completed-months comparison cannot answer an explicit
 // slice, aggregate on behalf of someone else, or a request for a position.
 return planningAnchor(q)&&!/(?:в общем|в теории|в качестве примера|чуж[ои]|(?:для|у) (?:друга|подруги|брата|сестры|коллеги)|баланс|на счет[аеух]|по (?:его|ее)|по банк|по (?:банковск[а-я]* )?карт|только (?:за|по|категори)|кроме|исключ|не (?:учит|трог|бери)|по (?:магазин|поставщик)|за (?:день|месяц|год|квартал)|с начала|сегодня|вчера|недел|январ|феврал|март|апрел|июн|июл|август|сентябр|октябр|ноябр|декабр|категори|операци|транзакц|по перевод|дороже|дешевле|свыше|ниже порога|[«»"])/u.test(s);
}
