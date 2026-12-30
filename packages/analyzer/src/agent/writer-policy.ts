// Pure model-facing policy. No I/O or identity. Numbers belong to data
// cards/calculator results; incidental list layout does not assert an amount.
import {parseMoneyLiteral} from '../money-literals.ts';
import {meaning,type AgentFact} from './facts.ts';
const fold=(s:string)=>s.toLocaleLowerCase('ru').replace(/ё/gu,'е').replace(/[\s\u2007\u202f]+/gu,' ').trim();
export function writerPolicy(facts:readonly AgentFact[]){
 const roleQuestion=(field:string,question:string,ref?:string)=>{
  if(field!=='amount_role'){
   if(!ref||!question||!question.endsWith('?'))return;
   const subject=facts.find(f=>f.ref===ref&&f.sourceKind==='user'&&['money','months','percent','days','count'].includes(f.unit)&&f.bindFields?.length);
   if(!subject)return;
   // The server (not a free-text placeholder) supplies the entire, labelled
   // user fact. A separate missing operand never re-labels this number.
   const attributed=subject.label+': '+subject.display+(subject.display.endsWith('.')?' ':'. ')+question;
   return attributed.length<=200?attributed:undefined;
  }
  const inputs=facts.filter(f=>f.sourceKind==='user'&&f.unit==='money'&&f.meaning==='input'&&f.bindFields?.length===0);
  if(inputs.length!==1)return;const f=inputs[0]!;
  if(ref){if(ref!==f.ref||question)return;}else{
   // Compatibility with a bare quote. Only one entire initial RUB literal
   // of the missing role. Never preserve or authorize any user/model prose
   // by matching numbers: the canonical question is rendered from f.
   const m=/^\s*([\d][\d \u00a0\u202f]*(?:[.,]\d{1,2})?\s*(?:₽|рубл(?:ей|я|ь)))\s+[^?]{1,160}\?\s*$/iu.exec(question);
   if(!m||/[\d%₽$€<>@{}]|https?:/iu.test(question.slice(m[0].indexOf(m[1]!)+m[1]!.length)))return;
   try{if(parseMoneyLiteral(m[1]!)!==f.value)return;}catch{return;}
  }
  return 'Сумма '+f.display+' уже накоплена или её ещё предстоит собрать?';
 };
 return {roleQuestion};
}
// A period's surplus supplies no current reserve position. Identify an
// affirmative/negative personal coverage claim or a false gap, not merely
// mention of the related subject. Numbers are validated separately.
export function incompatibleClaim(text:string,facts:AgentFact[],gap:'unknown'|'covered'|'short',stockConcept=false){
 const s=fold(text),ledger=facts.some(f=>f.sourceKind==='ledger'&&f.unit==='money');
 if(ledger&&/(?:мне не переданы операции|(?:загрузите|пришлите|подключите) (?:выписку|операции) (?:или|за)|(?:в этом запросе|по доступным данным) [^.!?]{0,40}(?:разбивки расходов|операций) [^.!?]{0,40}нет|не могу посмотреть траты|после этого можно будет разложить расходы)/u.test(s))return 'AGENT_LEDGER_ALREADY_READ';
 const hasTarget=facts.some(f=>meaning(f)==='reserve_target');
 if(hasTarget&&scenarioOverclaim(text))return 'AGENT_SCENARIO_NOT_NORM';
 if(assertedGuarantee(text))return 'AGENT_EXTERNAL_CLAIM_UNPROVEN';
 if(hasTarget&&gap==='unknown'&&/(?:резерв|запас|подушк)[^.!?\n]{0,40}(?:уже (?:накоплен|сформирован|покры|собран|достаточ)|(?:полностью |не )?(?:накоплен|сформирован|покрыт|собран)(?![а-я])|уже покрывает)|(?:у вас (?:уже )?(?:есть|накоплен)|вы уже (?:накопили|сформировали))[^.!?\n]{0,40}(?:резерв|запас|подушк)/u.test(s))return 'AGENT_RESERVE_POSITION_UNPROVEN';
 if(facts.some(f=>f.parts?.length)&&/(?:без|нет|отсутств|недостаточ|не хватает|не указан)[^.!?\n]{0,75}(?:разбивк|процент|комисси)|(?:процент|комисси|разбивк)[^.!?\n]{0,50}(?:неизвестн|нет данных|не указан)/u.test(s))return 'AGENT_PARTITION_ALREADY_KNOWN';
 // A difference of flows, however well grounded, is not a spendable position.
 if(gap==='unknown'&&facts.some(f=>meaning(f)==='flow')&&/(?:свободн\p{L}* (?:средств|денег)|деньги (?:уже )?доступны)[^.!?]{0,40}(?:у вас|в распоряжении|на счет)|(?:у вас (?:оста[её]тся|есть)|можно (?:сейчас |сразу )?(?:вложить|перевести))[^.!?]{0,75}(?:свободн\p{L}* (?:средств|денег)|остаток)/u.test(s))return 'AGENT_RESERVE_POSITION_UNPROVEN';
 if(facts.some(f=>f.parts?.length)&&/(?:бюджет|нагрузк|отток|бремен)[^.!?]{0,100}(?:учитыва\p{L}*|включа\p{L}*) только (?:процент|стоимост|комисси)|(?:для (?:бюджет|нагрузк|денежного потока)[^.!?]{0,60})(?:тело|основной долг)[^.!?]{0,15}не (?:важ|учитыва)/u.test(s))return 'AGENT_OUTFLOW_COST_DISTINCT';
 // Product availability, withdrawal terms and market returns are not implicit
 // properties of a product class. Conditional checks are advice; an asserted
 // commercial term needs a dated source, not a free-standing sentence.
 if(/(?:вклад|депозит|сч[её]т|фонд|инструмент|облигаци|перевод|банк|средств|деньги)[^.!?]{0,130}(?:мгновенн\p{L}* (?:перевод|снят|доступ)|доступн\p{L}* в любой момент|без потери процент|с ежедневной ликвидностью|гарантированн\p{L}* (?:возврат|прибыль|доход|доходность)|обычно сохраняют капитал)/u.test(s)&&
    !/^(?:провер(?:ьте|ить)|сравнит[ье]|сверьте|уточните|ищите|выбирайте|важно провер|убедитесь|если|при условии|не все|не любой|не гарантиру)/u.test(s)&&!/(?:услови[ея]м? (?:договора|досрочного снятия)|уточн(?:ите|ить), (?:можно|предусмотр)|проверьте, (?:можно|предусмотр))/u.test(s))return 'AGENT_EXTERNAL_CLAIM_UNPROVEN';
 if(stockConcept&&/(?:укажите|предоставьте|соберите|не хватает|невозможно (?:сказать|утверждать)|без данных)[^.!?\n]{0,100}(?:поступлен|баланс|остат)/u.test(s))return 'AGENT_CONCEPT_NEEDS_NO_BALANCE';
 return undefined;
}

export function isIntakeForm(s:string){
 const t=fold(s);return /(?:укажите|назовите|перечислите|предоставьте|соберите следующие данные)/u.test(t)&&((t.match(/[,;]/gu)??[]).length>=4||(t.match(/(?:^|\s)[1-9][.)]\s|•/gu)??[]).length>=3);
}

// Textual algebra is not a calculator result. One dash or a qualitative
// comparison is not a formula.
export function unsupportedFormula(t:string){
 return /[\p{L})]\s*(?:[+×÷=]|[−–-]\s)\s*[\p{L}(][^.!?\n]{0,80}(?:[+×÷=]|\s[−–-]\s)\s*[\p{L}(]/u.test(t)&&/[+×÷=]/u.test(t);
}

// An optional personal intake is different from a suggestion to verify terms.
// When no input is needed for this answer, remove it across all answer formats.
export type SpeechRole='answer'|'recommendation'|'assumption'|'limit'|'next'|'ask';
/** Judge the communicative act, not isolated words in an explanation. An ask
 * is authorized separately by its exact missing-field enum. A suggested NEW
 * calculation may offer a hypothetical operand; never solicit a statement
 * or repeat personal data as the price of answering the current request. */
export function personalIntake(s:string,role:SpeechRole='answer'){
 const t=fold(s);if(role==='ask')return false;
 const direct=/(?:^|[,:;.!?—]\s*|\sи\s+)(?:(?:пожалуйста|тогда|сначала)[, ]+)?(?:уточните|укажите|назовите|сообщите|перечислите|пришлите|расскажите|предоставьте|напишите|введите|отправьте)(?=\s|[:,])/gu;
 const datum=/(?:сумм|рубл|доход|зарплат|расход|операци|выписк|поступлен|списан|остат|баланс|трат|дат[уы]|накоплен|обязательств|професс|горизонт|срок|долг|плат[её]ж|уровень риска|зарабатыва|потрати)/u;
 for(const hit of t.matchAll(direct)){
  const tail=t.slice(hit.index!+hit[0].length).split(/[.!?;]/u)[0]!;
  if(!/^\s*(?:у (?:банка|работодателя|страховщика)|в (?:банке|договоре|(?:своей )?выписке)|по договору)/u.test(tail)&&datum.test(tail))return true;
 }
 // Only a question addressed to the person; neither «несколько» nor
 // «чтобы понять, сколько…» starts such a question.
 return /(?:^|[.!?]\s*)(?:(?:а|и|тогда)\s+)?(?:сколько|каков[аоы]?|как(?:ой|ая|ую|ое|ие|их)|какие|есть ли у вас|вы можете (?:указать|прислать))(?=\s|[,?])[^.!?]*\?/u.test(t)&&datum.test(t);
}
export function assertedGuarantee(text:string){
 const t=fold(text);const words=/(?<![\p{L}])(?:гарантир(?:ую|уем|уют|ует|уется|ована?|овано|ованно|ованные|ованный|овать)|безусловно получите|полностью защищен[ыа]?|потери ограничены|без риска получите|точно получите)(?![\p{L}])/gu;
 for(const h of t.matchAll(words)){
  if(/^\s+ли(?=\s|[?.!,])/u.test(t.slice(h.index!+h[0].length)))continue;
  const before=t.slice(0,h.index).split(/[.!?;,:]|\s(?:но|однако)\s/u).at(-1)!.trim();
  if(/(?:^|\s)(?:не|нельзя|невозможно|нет возможности|не (?:могу|можем|может|означает|обещаю))(?:\s+[\p{L}-]+\s+[\p{L}-]+\s+или)?$/u.test(before))continue;
  return true;
 }return false;
}
/** Scenarios can inform advice, not establish a personal floor or adequacy
 * under an unspecified shock. Typed proved relations are rendered by server;
 * free prose cannot upgrade a scenario even when it quotes a matching fact. */
export function scenarioOverclaim(text:string,scenarioEvidence=false){
 const s=fold(text);
 for(const clause of s.split(/[.!?;]|\s(?:но|однако)\s/u)){
  if(/(?:не (?:означает|является|доказывает|гарантирует|обязател|миним|достаточ)|нельзя (?:считать|утверждать)|нет (?:данных|оснований)|неизвестно,? (?:хватит|достаточно)|провер(?:ьте|ить), (?:хватит|покроет)|не могу (?:сказать|гарантировать))/u.test(clause))continue;
  if(scenarioEvidence&&/(?:обязательн\p{L}* минимум|минимальн\p{L}* (?:необходим|допустим|гарантир)|(?:точно|заведомо) (?:хватит|достаточ)|(?:этого|этой величины|этой суммы) (?:хватит|достаточно) для|(?:вариант|прогноз|результат|сценарий) (?:обеспечит|покроет|гарантирует))/u.test(clause))return true;
  if(/(?:минимальн\p{L}*|необходим\p{L}* минимум|обязательн\p{L}* минимум)\s+(?:доступн\p{L}*\s+)?(?:запас|резерв|подушк|бюджет)|(?:запас|резерв|подушк|сценари|ориентир)[^.!?;]{0,90}(?:точно хватит|хватит при|достаточ\p{L}* (?:для|при)|покроет (?:разрыв|дефицит|падение|любые)|обязательный минимум)/u.test(clause))return true;
 }return false;
}
