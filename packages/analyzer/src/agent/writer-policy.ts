// Pure model-facing policy. No I/O or identity. Numbers belong to data
// cards/calculator results; incidental list layout does not assert an amount.
import {parseMoneyLiteral} from '../money-literals.ts';
import {meaning,type AgentFact} from './facts.ts';
const fold=(s:string)=>s.toLocaleLowerCase('ru').replace(/ё/gu,'е').replace(/[\s\u2007\u202f]+/gu,' ').trim();
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
export function writerPolicy(facts:readonly AgentFact[]){
 const days=new Set(facts.flatMap(f=>[...(f.period?[f.period.from,f.period.through]:[]),...(f.unit==='date'?[f.display]:[])]));
 const periods=new Set(facts.filter(f=>f.period&&f.period.from.slice(0,7)===f.period.through.slice(0,7)).map(f=>f.period!.from.slice(0,7)));
 const months=['январ','феврал','март','апрел','ма','июн','июл','август','сентябр','октябр','ноябр','декабр'];
 // The text is retained verbatim; this is only a validation projection. The
 // action/quantity pair denotes a proposed observation procedure, not money,
 // an investment horizon, asserted performance or existing account history.
 const maskActions=(s:string)=>s
  .replace(/((?:выберите|отберите|соберите|изучите|сопоставьте|сравните|проверьте|попробуйте|протестируйте)\s+)([1-9]\d?)(?:\s*[-–—]\s*([1-9]\d?))?(\s+(?:(?:[а-яё]+(?:ых|их)|для\s+[а-яё]+)\s+){0,4}(?:формат(?:а|ов)?|объявлени[яй]|вариант(?:а|ов)?|предложени[яй]|заказ(?:а|ов)?|пример(?:а|ов)?|канал(?:а|ов)?|способ(?:а|ов)?|источник(?:а|ов)?|сценари[яй]|гипотез(?:ы)?))(?!\p{L})/giu,(all,p:string,a:string,b:string|undefined,n:string)=>!b||Number(b)>=Number(a)?p+'несколько'+n:all)
  .replace(/((?:зафиксируйте|фиксируйте|записывайте|соберите|проверьте|изучите|сравните|отслеживайте)\s+(?:(?:доходы|операции|расходы|расходов|данные|учёт|учет|записи|выписки|историю|истории|обязательные|свои|ваши|регулярные|и|о|по)\s+){1,9}(?:за|в течение)\s+)([1-9]\d?)(?:\s*[-–—]\s*([1-9]\d?))?(\s+(?:месяц(?:а|ев)?|недел(?:ь|и)|дн(?:я|ей)))(?!\p{L})/giu,(all,p:string,a:string,b:string|undefined,n:string)=>!b||Number(b)>=Number(a)?p+'несколько'+n:all);
 const maskRoleAmounts=(s:string)=>s.replace(/((?:цель|цели|целью|первоначальный взнос|стоимость квартиры)(?:\s+(?:в|на))?\s+)(\d+(?:[,.]\d{1,2})?\s*(?:млн\.?|миллион[а-я]*|тыс\.?|тысяч[а-я]*|рублей|₽))(?![\p{L}\p{N}]|\s*[%₽])/giu,(all,role:string,literal:string)=>{
  const field=/стоимость/iu.test(role)?'priceRubles':'targetRubles';try{return facts.some(f=>f.sourceKind==='user'&&f.bindFields?.includes(field)&&f.value===parseMoneyLiteral(literal))?role+'указанная сумма':all;}catch{return all;}
 });
 const maskDates=(s:string)=>maskRoleAmounts(maskActions(s)).replace(/(?<![\p{L}\d.-])\d{4}-\d\d-\d\d(?![\d.%-])/gu,d=>days.has(d)?'дата':d)
 .replace(/(?<![\p{L}\d])((?:январ|феврал|март|апрел|ма[йея]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-яё]*)\s+(20\d\d|19\d\d)(?![.,]\d|[\p{L}\d]|\s*(?:[%₽$€]|рубл|копей|процент|миллион|тысяч))/giu,(all,m:string,y:string)=>{
  const month=months.findIndex(n=>fold(m).startsWith(n));
  return periods.has(y+'-'+String(month+1).padStart(2,'0'))?'месяц отчётного периода':all;
 });
 const prepareText=(str:string,field:string)=>{
  // Recognise actual list item delimiters, not numbers with financial units.
  let index=1;
  let s=str.replace(/(^|[\s:;])([1-9]\d?)([.)])\s+(?=[*\p{L}])/gu,(all,prefix:string,n:string,_mark:string,offset:number)=>{
   if(Number(n)!==index||index===1&&offset!==0&&!/[:;\n]\s*$/u.test(str.slice(0,offset)+prefix))return all;
   if(/^(?:рубл|копе|процент|тысяч|млн|миллион|мес\.|месяц|год|дн[яей]|день)/iu.test(str.slice(offset+all.length)))return all;
   index++;return prefix+'• ';
  });
  // An explicitly illustrative count of actions (not a price, rate, term
  // or balance) can be expressed without manufacturing a quantitative fact.
  if(field==='advice')s=s.replace(/(?:как (?:необязательный )?пример|например)[,:]?\s*(?:на\s+)?\d{1,2}\s*[-–‑]\s*\d{1,2}\s+месяц(?:ев|а) (?:расходов|трат)(?!\s*(?:равн|—|=|это))/giu,'как условный пример — несколько месяцев расходов');
  if(field==='advice')s=s.replace(/например,?\s+до\s+\d{1,2}\s*[-–‑]\s*\d{1,2}\s+раз в месяц/giu,'например, заранее ограничив частоту в месяц');
  // Replace only the full label + exact formatted amount. A coincidentally
  // equal number without role, a negative, a changed unit, or an ambiguous
  // duplicate label must never be upgraded.
  for(const f of facts){
   if(!['money','percent','months','days','count'].includes(f.unit)||facts.some(o=>o.ref!==f.ref&&fold(o.label)===fold(f.label)))continue;
   // Match the ENTIRE signed statement as its own clause. Do not treat
   // coincidentally equal digits, a rounded amount, denial or a different
   // unit as evidence. Literal punctuation in user category names is data.
   const v=BigInt(f.value),a=v<0n?-v:v;
   let val:string;
   if(f.unit==='money'||f.unit==='percent'){
    const digits=(a/100n).toLocaleString('ru-RU').replace(/[\s\u00a0\u202f]+/gu,'[\\s\\u00a0\\u202f]?');
    const hundredths=(a%100n).toString().padStart(2,'0');
    const fraction=hundredths==='00'?'(?:[.,]0{1,2})?':hundredths.endsWith('0')?'[.,]'+hundredths[0]+'0?':'[.,]'+hundredths;
    val=(v<0n?'[−-]':'')+digits+fraction+'\\s*'+(f.unit==='money'?'₽':'%');
   }else val=escape(f.display);
   const rx=new RegExp('(^|[.!?;]\\s+|\\n\\s*)'+escape(f.label)+'\\s*[:—–]\\s*'+val+'(?=[.;!?](?:\\s|$)|\\s*$)','giu');
   s=s.replace(rx,(_all,prefix:string)=>prefix+'{'+f.ref+'}');

  }
  return s;
 };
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
 return {prepareText,maskDates,roleQuestion};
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
