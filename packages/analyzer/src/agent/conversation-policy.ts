import {foldSource} from '../next/source-literals.ts';
/** Hints are not permissions. Treat the owner's explicit privacy/reset as a
 * veto BEFORE preparing SQL, offering scopes, or reading prior material. */
export function conversationPolicy(question:string){
 const s=foldSource(question);
 const reset=/(?:^|[.!?;]\s*)(?:(?:а )?теперь )?(?:нов(?:ый|ая|ое) (?:вопрос|запрос|тема|задача)|другая (?:тема|задача)|отмена|забудь|начнем (?:сначала|заново))(?=$|[\s:,.!?;])/u.test(s);
 const privateN='(?:истори|операци|выписк|запис|личн[а-я]* данн|мо[а-я]* данн|финансов[а-я]* данн|данн[а-я]* (?:сч[её]т|профил|аккаунт))';
 const negative='(?:не (?:надо |нужно |следует |хочу |нужн[а-я]* )?(?:использ|чита|бери|брать|запраш|смотр|учитыва|брат|открыва|обраща|трога|анализир|подтяг|заглядыва)|без (?:обращения|доступа|использования|учета))';
 const declineReadMode=/(?:^|[\s.!?;:,])(?:\/без-операций|без (?:нового |повторного )?(?:чтения|загрузки|запроса|просмотра) (?:моих |новых |банковских )?(?:операци|выпис|запис)|(?:do not|don't|without) (?:read(?:ing)?|access(?:ing)?|open(?:ing)?) (?:my |the )?(?:ledger|transactions|bank statements))/iu.test(s);
 const deny=declineReadMode||/(?:выписк[а-я]*|операци[а-я]*|запис[а-я]*)\s+(?:(?:заново|повторно|снова)\s+)?не (?:открывай|читай|запрашивай|смотри)/u.test(s)||/(?:^|[.!?;:,]\s*)без новых (?:личных )?чтений(?:[.!?;:,]|$)/u.test(s)||new RegExp(negative+'[^.!?;]{0,44}'+privateN+'|'+privateN+'[^.!?;]{0,44}'+negative+'|без (?:(?:мо[а-я]*|наших|личных) )?'+privateN,'u').test(s);
 const onlyObligations=/(?:^|[.!?;:]\s*)(?:учитывай|учти|проверь|возьми|используй)(?:те)? только (?:(?:известные|записанные|сохраненные) )?обязательства(?=$|[.!?,;:]| и не меняй)/u.test(s);
 // A refusal is a unilateral veto, never a positive ledger grant. A request
 // limited explicitly to no NEW lookup can still cite a result shown in this chat.
 const broad=/(?:не (?:используй|использовать|учитывай)|без использования|забудь|игнорируй|не бери)[^.!?;]{0,35}(?:мои|моих|личн|прошл|истори|выписк|операци|данн)|без (?:моих |личных )?(?:финансовых |личных )?данных/iu.test(s);
 // Repetition qualifies the rejected READ, not the previously published answer.
 // Match within a single clause, independent of whether the adverb precedes
 // its object. A separate broad "do not use my data" veto still wins below.
 const declinedRepeat=s.split(/[.!?;:]/u).some(part=>/(?:^|\s)(?:заново|повторно|снова)(?:\s|$)/u.test(part)&&new RegExp(privateN,'u').test(part)&&/не (?:открывай|читай|запрашивай|смотри)(?:те)?(?:\s|$)/u.test(part));
 const oldShown=declinedRepeat||/(?:уже (?:показан|опубликован|увиден)|из (?:прошлого|предыдущего|твоего) ответ|ранее показан|не (?:читай|открывай|запрашивай)[^.!?;]{0,26}(?:заново|снова|повторно)|без (?:нового|повторного|новых) (?:чтен|обращен|запрос|чтений))/iu.test(s);
 const hidePublished=broad||deny&&!oldShown&&!declineReadMode;
 const hideUserWords=broad&&/(?:личн[а-я]*|финансов[а-я]*|мо[а-я]*) (?:финансов[а-я]* |личн[а-я]* )?данн|мо[яиюе] информаци/u.test(s);
 const turnOnly=deny&&!broad&&!/(?:\/без-операций|(?:больше|никогда|вообще|впредь|всегда|запрещаю|до (?:моего|отдельного)|во всем чате|в этом чате))/u.test(s);
 const forget=reset&&/(?:^|[.!?;]\s*)(?:(?:а )?теперь )?(?:забудь|начнем (?:сначала|заново))(?=$|[\s:,.!?;])/u.test(s);
 return {reset,forget,deny:deny||broad,turnOnly,hidePublished,hideUserWords,onlyObligations};
}
// A previous veto is not lifted by an incidental mention of finances.
const affirmativeRead='(?:проверь|посмотри|прочитай|используй|разрешаю (?:использовать|читать))';
/** Affirmative action in an independently bounded user clause. This signal
 * alone NEVER grants access: the normal scope, veto and account gates still apply. */
// For a new minimal aggregate whose accompanying question is conceptual,
// require a closed source declaration and aggregate-only request vocabulary.
// This is a conservative authority proof, not a classifier of the whole task.
const aggregateWords=/^(?:по|моим|мои|моей|из|за|в|и|а|какой|каким|какие|сколько|был|была|были|самый|самым|наиболее|после|до|зафиксирован\p{L}*|зарегистрирован\p{L}*|учтен\p{L}*|моих|операци\p{L}*|запис\p{L}*|выписк\p{L}*|проверь\p{L}*|посмотр\p{L}*|прочитай\p{L}*|используй\p{L}*|посчитай\p{L}*|рассчитай\p{L}*|вычисли\p{L}*|сравни\p{L}*|покажи\p{L}*|средн\p{L}*|наименьш\p{L}*|миним\p{L}*|слаб\p{L}*|остат\p{L}*|остава\p{L}*|поток\p{L}*|месяц\p{L}*|доход\p{L}*|расход\p{L}*|отток\p{L}*|поступлен\p{L}*|трат\p{L}*)$/u;
export function asksOwnedRead(clause:string,periodSource:string){
 const s=foldSource(clause);if(!periodSource||!clause.includes(periodSource)||conversationPolicy(clause).deny)return false;
 const rest=foldSource(clause.replace(periodSource,' ')).replace(/[.!?]$/u,'');
 if(!/^[\p{L}\s,]+$/u.test(rest)||!rest.split(/[\s,]+/u).filter(Boolean).every(w=>aggregateWords.test(w)))return false;
 const explicit=new RegExp('(?:^|[^а-я])'+affirmativeRead+'(?:те)?(?=$|[^а-я])','u').test(s);
 return (explicit||/(?:^|[^а-я])(?:посчитай|рассчитай|вычисли|сравни|покажи)(?:те)?(?=$|[^а-я])/u.test(s))&&/(?:^|[^а-я])(?:по моим (?:операциям|записям|выпискам)|мои (?:операции|записи|доходы|расходы))(?=$|[^а-я])/u.test(s);
}
export function privateReadVeto(question:string,previous?:{privateReadsDeclined?:boolean}){
 const p=conversationPolicy(question);if(p.deny)return true;if(!previous?.privateReadsDeclined)return false;
 const explicit=/(?:проверь|посмотри|прочитай|используй|разрешаю (?:использовать|читать)) (?:снова |теперь )?(?:мои |мою |моих |моей |наши |нашу )?(?:операции|выписку|историю операций|записи)(?=$|[\s.,?!;])/u.test(foldSource(question));
 return !explicit;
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
