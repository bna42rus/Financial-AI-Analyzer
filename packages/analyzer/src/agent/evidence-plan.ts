import {conversationPolicy} from './conversation-policy.ts';
import {foldSource} from '../next/source-literals.ts';
import {methodQuestion} from './step-menu.ts';
/** A least-data plan: select a family of aggregates, NOT rows or a customer's
 * identifiers. Applicability and authority are independent (the backend
 * still owns filters, eligible handles, revisions and data access). */
export function evidencePlan(question:string,previous?:string|null){
 const s=foldSource(question),parent=foldSource(previous??''),both=s+' '+parent;
 const refusePersonal=conversationPolicy(question).deny||/не (?:используй|читай|бери|запрашивай|смотри)(?:те)? (?:мо[июе]|моих|мои|наши|наших|личн[а-я]*) (?:данн|информаци)/u.test(s);
 const unavailable=refusePersonal||/(?:без|нет|никаких|не (?:бери|используй|читай|смотри)) (?:(?:мо[июе]|моих|моей|мои|наши|наших|нашу|личн[а-я]*) )?(?:выпис|истори|операци|данн|запис)|(?:выписок|операций|данных) (?:пока )?нет/u.test(s);
 const history=/(?:мо[еия][мйх]?|по|учитыва[а-я]*|наблюда[а-я]*|доступн[а-я]*|сохраненн[а-я]*) (?:по )?(?:истори|операци|выписк|запис)|(?:бери|учти|используй|посмотри|проверь|глянь)[^.!?]{0,40}(?:выплат|истори|операци|трат|обязательств)|(?:известн[а-я]*|учтенн[а-я]*) обязательств/u.test(s);
 const expenses=/(?:расход|трат|покупк|категори|сколько ушло|на что .{0,26}(?:уход|ушл)|куда .{0,26}(?:уход|ушл))/u.test(s);
 const period=/(?:за|в|по итогам) (?:прошл|последн|эт(?:от|у|ом)|январ|феврал|март|апрел|ма[йея]|июн|июл|август|сентябр|октябр|ноябр|декабр)/u.test(s);
 const debt=/кредит|долг|погашен/u.test(s)&&/выплат|платеж|погашен/u.test(s)&&/процент|комисси|основн|тел[ао]/u.test(s);
 const reserve=/резерв|запас|подушк/u.test(s)&&/доход|расход|отток|обязательств|платеж/u.test(s);
 const household=/истори|регулярн[а-я]* категори|средне.{0,8}(?:доход|расход)/u.test(s)&&/откладыва|пополн|сберега|накоп|доход|отток/u.test(s);
 const obligations=/известн[а-я]* обязательств|записанн[а-я]* платеж|действующ[а-я]* обязательств/u.test(s);
 // Observed commitments may contribute to a capacity question. The figure
 // is historical, not the current debt balance or a guaranteed monthly bill.
 const ownLiability=/(?:плачу|платим|выплачиваю|выплачиваем|погашаю|погашаем|обслуживаю|обслуживаем|у (?:меня|нас) есть)[^.!?]{0,35}(?:кредит|ипотек|долг)/u.test(s)&&!/(?:не|не будем) (?:плачу|платим|выплачива|погаша|обслужива)|(?:если бы|предположим|допустим|гипотетич)/u.test(s);
 const capacity=ownLiability&&/(?:посил|безопасн|нагрузк|мог[уи]|можем|хват|потян|запас|рассчитать|платеж)/u.test(s);
 const personalGoal=/(?:хочу|хотим|планирую|планируем|мой|моя|наш|наша|у нас|в нашем|для меня|для нашей семьи)/u.test(s)&&/финанс|доход|расход|бюджет|долг|платеж|сбережени|обязательств|резерв|накоплен/u.test(s);
 const positionCheck=/(?:баланс|остаток|остатки|деньги на счет)/u.test(s)&&/(?:точно|извест|подтвержд|достовер|можно (?:ли )?(?:определить|считать)|показывает ли)/u.test(s)&&!/(?:посчита|рассчита|вычисли|покажи (?:сумм|операции)|сколько именно|сравни|(?:и|затем) (?:посчитай|предложи|покажи|посмотри|найди))/u.test(s);
 const personal=capacity||history||period&&expenses||/мо[ияе][хйм]? (?:расход|трат|платеж|кредит|бюджет)/u.test(s)||debt&&/посмотр|покаж|разбери/u.test(s)||reserve&&/направить|по мо|всю разниц/u.test(s)||/хочу (?:сократ|уменьш)/u.test(s)&&expenses;
 const generic=methodQuestion(s)&&!history&&!personal||/^(?:в теории|в общем случае|объясни термин)/u.test(s);
 return {unavailable,refusePersonal,generic,personal:!unavailable&&!generic&&personal,history,debt,reserve,household,obligations:obligations||capacity,expenses,period,capacity,positionCheck,personalGoal,
  compareCoverage:household&&/год|двенадцать|12 месяц/u.test(s)&&/три|трех|3 месяц/u.test(s),
  percentChange:/(?:сокра|уменьш|сниз|эконом)/u.test(s)&&/процент|%/u.test(s),
  incomeStress:reserve&&/упа|сни[зж]|просад|потер/u.test(s),goal:/(?:накоп|собрать|цель|взнос)/u.test(both)};
}
