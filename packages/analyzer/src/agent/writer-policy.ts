// Pure model-facing policy. No I/O or identity. Numbers belong to data
// cards/calculator results; incidental list layout does not assert an amount.
import {meaning,type AgentFact} from './facts.ts';
const fold=(s:string)=>s.toLocaleLowerCase('ru').replace(/ё/gu,'е').replace(/[\s\u2007\u202f]+/gu,' ').trim();
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
export function writerPolicy(facts:readonly AgentFact[]){
 const days=new Set(facts.flatMap(f=>[...(f.period?[f.period.from,f.period.through]:[]),...(f.unit==='date'?[f.display]:[])]));
 const periods=new Set(facts.filter(f=>f.period&&f.period.from.slice(0,7)===f.period.through.slice(0,7)).map(f=>f.period!.from.slice(0,7)));
 const months=['январ','феврал','март','апрел','ма','июн','июл','август','сентябр','октябр','ноябр','декабр'];
 const maskDates=(s:string)=>s.replace(/(?<![\p{L}\d.-])\d{4}-\d\d-\d\d(?![\d.%-])/gu,d=>days.has(d)?'дата':d)
 .replace(/(?<![\p{L}\d])((?:январ|феврал|март|апрел|ма[йея]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-яё]*)\s+(20\d\d|19\d\d)(?![\d%₽])/giu,(all,m:string,y:string)=>{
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
 return {prepareText,maskDates};
}
// A period's surplus supplies no current reserve position. Identify an
// affirmative/negative personal coverage claim or a false gap, not merely
// mention of the related subject. Numbers are validated separately.
export function incompatibleClaim(text:string,facts:AgentFact[],gap:'unknown'|'covered'|'short',stockConcept=false){
 const s=fold(text),hasTarget=facts.some(f=>meaning(f)==='reserve_target');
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
export function personalIntake(s:string){
 const t=fold(s);return /(?:(?:уточните|укажите|назовите|сообщите|перечислите|пришлите|расскажите|предоставьте|напишите|введите|како[йв]а?|сколько)[^.!?]{0,80}(?:ваш|вы |у вас|пожалуйста|баланс|текущ.{0,6} остат|общую сумму|доход|зарплат|сумму долга|расход)|сколько[^!?]{0,70}(?:зарабатываете|тратите|накопили))/iu.test(t)&&!/(?:у банка|в банке|по договору|в своей выписке|в выписке|у работодателя|у страховщика)/iu.test(t);
}
