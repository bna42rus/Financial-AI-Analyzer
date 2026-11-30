/** Complete informational questions only. No private reads, numbers, actions or
 * broad substring shortcut for a financial request containing a help phrase. */
import {assistantCapabilityText} from '../assistant-feedback.ts';
import {localFinancialExplanation} from '../financial-explanations.ts';
import {resolveLexeme} from './lexicon.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {State} from './tasks.ts';

export function localResultExplanation(question:string,state:State):SimpleIntent|null{
 const q=question.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim().replace(/[?!.]+$/u,'');
 const active=state.history.find(task=>task.handle===state.active);
 if(!active||!['calculation','loan','read','read_report'].includes(active.kind))return null;
 const generic=/^(?:как (?:это )?рассчитано|почему получилась такая сумма|объясни этот расчет(?: без формул)?|покажи формулу и исходные данные|теперь покажи формулу и исходные данные)$/u.test(q);
 const loan=active.kind==='loan'&&/^(?:сколько (?:всего )?переплачу|(?:когда|за сколько месяцев) закрою кредит с таким планом)$/u.test(q);
 const card=active.kind==='calculation'&&active.calculator==='card_grace'&&/^(?:когда (?:заканчивается|закончится) (?:беспроцентный|льготный) период (?:по моим условиям|по этой выписке))$/u.test(q);
 if(!generic&&(!loan&&!card||state.pending||state.running||state.failure))return null;
 return {version:intentVersion,action:'explain',binding:{mode:'new'},parameters:{subject:{kind:'result',handle:active.handle}},
  presentation:{format:'auto',detail:q.includes('формулу')?'detailed':q.includes('без формул')?'short':'normal'}};
}

export const nextCapabilitiesText='Могу посчитать доходы и расходы по загруженным данным, изменить условия отчёта и сравнить периоды. Показываю варианты экономии, повторные платежи, остаток бюджетов и оценку риска превышения. Рассчитываю обычный кредит, досрочное погашение, вклад, финансовую подушку, накопления на цель, доступный платёж, срок погашения, рефинансирование, проценты и реальную доходность. Есть сценарии покупки, изменения стоимости вложений, налогов и страховки по вашим явно заданным правилам. Объясняю поддержанные финансовые понятия и выполненные расчёты. Например: «Расходы за октябрь 2025 по категориям» или «Вклад 100000 рублей под 12% на год с капитализацией». Если существенных условий не хватает, уточню их. Платежи и переводы денег не выполняю. Текущие ставки и тарифы без проверенного источника не называю; документы без загрузки не читаю. Могу подготовить изменения операций, категорий и правил. Изменения сохраняются после подтверждения.';
export function nextInformationText(question:string):string|null{
 const q=question.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim().replace(/[?!.]+$/u,'');
 if(/^что можно понять о подписке,? если списание было только один раз$/u.test(q))
  return 'Одно списание показывает получателя, дату и сумму. Для вывода о следующем платеже нужны условия сервиса или несколько однотипных списаний через равные промежутки.';
 if(/^(?:почему )?погашение (?:карты|кредитки|кредитной карты) не считается (?:повторной покупкой|расходом)$/u.test(q))
  return 'Покупка по кредитке обычно попадает в расходы в момент покупки. Погашение закрывает уже учтённый долг, поэтому повторно покупка в расходах не появляется. Проценты и комиссии учитываются отдельно. Если загружено только погашение, для полной картины нужна выписка по кредитке.';
 if(/^(?:какие условия кредитки нужно предоставить|какие данные нужны) для (?:точного )?расчета процентов(?: по кредитке)?$/u.test(q))
  return 'Нужны выписка с суммами, датами покупок и зачтённых платежей, годовая ставка по каждому виду операций, правила льготного периода, минимальный платёж, комиссии и банковский порядок начисления и округления. Снятие наличных и переводы могут иметь отдельные условия.';
 if(/^почему (?:мой )?расчет (?:кредита )?отличается от графика банка$/u.test(q))
  return 'Здесь проценты считаются на остаток долга по месячной ставке, платежи округляются до копейки. Банк может начислять проценты ежедневно, учитывать точные даты, переносы платежей, комиссии и страховку. Для сверки нужны банковский график и условия договора.';
 if(/\p{N}|[%₽]|https?:|[;:]|(?:^|\s)(?:затем|одновременно)(?:\s|$)/u.test(q))return null;
 if(/^(?:а )?(?:что (?:ты )?пока не умеешь|какие (?:функции |возможности )?(?:у тебя )?пока недоступны)$/u.test(q))return 'Сейчас из чата недоступны работа с финансовыми документами, банковские платежи и переводы. Для официальной ключевой ставки и курсов использую данные Банка России. Могу рассчитывать заданные финансовые сценарии и анализировать уже загруженные данные.';
 const help=resolveLexeme('action',q.replace(/^а /u,'').replace(/ в этом приложении$/u,''));
 if(help.status==='known'&&help.key==='capabilities')return nextCapabilitiesText;
 if(/^(?:а )?(?:ты )?умеешь (?:ли )?(?:ты )?(?:посчитать|рассчитать|считать) вклад с капитализацией$/u.test(q))return 'Да, могу рассчитать вклад с капитализацией по заданным условиям. Нужны начальная сумма, годовая ставка, срок и выбор капитализации; пополнения учитываются отдельно. Модель использует равные месяцы, начисление процентов до пополнения и округление до копейки.';
 // Reuse the existing bounded capability grammar, with the actual new-route
 // inventory instead of its legacy overview or change-capable fallback.
 const capability=assistantCapabilityText(question,false,false);
 if(capability&&!/(?:^|\s)и(?:\s|$)/u.test(q)){
  if(capability.startsWith('Могу посчитать доходы'))return nextCapabilitiesText;
  if(capability.startsWith('По этой формулировке'))return 'Не могу однозначно определить нужную функцию по этому вопросу. Опишите результат: я уточню, доступен ли он и какие условия нужны. '+nextCapabilitiesText;
  return capability;
 }
 return localFinancialExplanation(question,{turns:[]});
}
