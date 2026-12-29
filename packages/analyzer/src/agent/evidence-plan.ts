import {foldSource} from '../next/source-literals.ts';
import {methodQuestion} from './step-menu.ts';
/** A least-data plan: select a family of aggregates, NOT rows or a customer's
 * identifiers. Applicability and authority are independent (the backend
 * still owns filters, eligible handles, revisions and data access). */
export function evidencePlan(question:string,previous?:string|null){
 const s=foldSource(question),parent=foldSource(previous??''),both=s+' '+parent;
 const unavailable=/(?:без|нет|никаких|не (?:бери|используй|читай|смотри)) (?:моих |мою |личн[а-я]* )?(?:выпис|истори|операци)|(?:выписок|операций|данных) (?:пока )?нет/u.test(s);
 const history=/(?:мо[еия][мйх]?|по|учитыва[а-я]*|наблюда[а-я]*|доступн[а-я]*|сохраненн[а-я]*) (?:по )?(?:истори|операци|выписк|запис)|(?:бери|учти|используй|посмотри|проверь|глянь)[^.!?]{0,40}(?:выплат|истори|операци|трат|обязательств)|(?:известн[а-я]*|учтенн[а-я]*) обязательств/u.test(s);
 const expenses=/(?:расход|трат|покупк|категори|сколько ушло|на что .{0,26}(?:уход|ушл)|куда .{0,26}(?:уход|ушл))/u.test(s);
 const period=/(?:за|в|по итогам) (?:прошл|последн|эт(?:от|у|ом)|январ|феврал|март|апрел|ма[йея]|июн|июл|август|сентябр|октябр|ноябр|декабр)/u.test(s);
 const debt=/кредит|долг|погашен/u.test(s)&&/выплат|платеж|погашен/u.test(s)&&/процент|комисси|основн|тел[ао]/u.test(s);
 const reserve=/резерв|запас|подушк/u.test(s)&&/доход|расход|отток|обязательств|платеж/u.test(s);
 const household=/истори|регулярн[а-я]* категори|средне.{0,8}(?:доход|расход)/u.test(s)&&/откладыва|пополн|сберега|накоп|доход|отток/u.test(s);
 const obligations=/известн[а-я]* обязательств|записанн[а-я]* платеж|действующ[а-я]* обязательств/u.test(s);
 const personal=history||period&&expenses||/мо[ияе][хйм]? (?:расход|трат|платеж|кредит|бюджет)/u.test(s)||debt&&/посмотр|покаж|разбери/u.test(s)||reserve&&/направить|по мо|всю разниц/u.test(s)||/хочу (?:сократ|уменьш)/u.test(s)&&expenses;
 const generic=methodQuestion(s)&&!history&&!personal||/^(?:в теории|в общем случае|объясни термин)/u.test(s);
 return {unavailable,generic,personal:!unavailable&&!generic&&personal,history,debt,reserve,household,obligations,expenses,period,
  compareCoverage:household&&/год|двенадцать|12 месяц/u.test(s)&&/три|трех|3 месяц/u.test(s),
  percentChange:/(?:сокра|уменьш|сниз|эконом)/u.test(s)&&/процент|%/u.test(s),
  incomeStress:reserve&&/упа|сни[зж]|просад|потер/u.test(s),goal:/(?:накоп|собрать|цель|взнос)/u.test(both)};
}
