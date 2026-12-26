/** Domain and fields of one independently quoted funding alternative.  Never
 * inspect neighbouring words to establish a rate, term or compounding rule.
 * Repeated principal is checked against the preceding operand separately. */
import {foldSource} from './source-literals.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {localLoanMonths,localLoanRate} from '../local-plan.ts';
import {spokenMoneyLiteral,spokenDurationMonths,spokenPercentLiteral} from './spoken-numbers.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent,CalculationParameters} from './intent.ts';
type Calc=Extract<SimpleIntent,{action:'calculate'}>;
function money(s:string){
 try{const n=BigInt(parseMoneyLiteral(spokenMoneyLiteral(s,true)??s));if(n<0n||n>1_000_000_000_000_000n)return null;return String(n/100n)+(n%100n?'.'+String(n%100n).padStart(2,'0'):'');}catch{return null;}
}
export function fundingOperand(body:string){
 const src=foldSource(body).replace(/[.!?]+$/u,'');
 const h=/^(положу(?: на вклад)?|размещу на (?:вклад|депозит)|открою вклад на|отложу|начну копить с|начну накопления с) (.+)$/u.exec(src);
 if(!h||src.length>600)return null;
 const kind=/^(?:положу|размещу|открою)/u.test(h[1]!)?'deposit':'savings_schedule', initial=kind==='deposit'?'principalRubles':'initialRubles';
 const edits:{op:'set';field:string;value:unknown;quote:string}[]=[],seen=new Set<string>();let complete=true,repeated=false;
 function add(field:string,value:unknown,quote:string){
  if(value===null||seen.has(field)){complete=false;return;}
  seen.add(field);edits.push({op:'set',field,value,quote});
 }
 const chunks=h[2]!.split(/\s*[,;]\s*(?!\d)|\s+и\s+(?=(?:без|с |ставка|пополнени|капитализац))/u);
 const first=chunks.shift()!;
 // Delimit initial, duration and a possible additional clause; numbers alone
 // in another position never acquire a financial role.
 const head=/^(те же )?(.+?) на (.+?)(?= (?:без |с (?:капитализац|пополнени)|под )|$)(.*)$/u.exec(first);
 if(!head)return {kind,edits,repeated,complete:false,intent:null,initial:null};
 repeated=!!head[1];const capital=money(head[2]!);add(initial,capital,head[2]!);
 const term=localLoanMonths(head[3]!)??spokenDurationMonths(head[3]!);add('months',term&&term<=600?term:null,head[3]!);
 if(head[4]!.trim())chunks.unshift(head[4]!.trim());
 for(const q of chunks){
  const rate=/^(?:ставка\s*[:=]?\s*|под )?(.+?(?:%| процент(?:а|ов)?)(?: годовых)?)$/u.exec(q);
  if(rate){add('annualRatePercent',localLoanRate(spokenPercentLiteral(rate[1]!)??rate[1]!),rate[1]!);continue;}
  if(/^(?:процентов не будет|без процентов|без начисления процентов|проценты не начисляются)$/u.test(q)){add('annualRatePercent','0',q);continue;}
  if(kind==='deposit'&&/^(?:с (?:ежемесячной )?капитализацией|капитализация ежемесячная|без капитализации)$/u.test(q)){
   add('capitalization',q!=='без капитализации',q);continue;
  }
  if(/^(?:без (?:новых |ежемесячных |дополнительных )?(?:взносов|пополнений)|пополнений не будет)$/u.test(q)){
   add(kind==='deposit'?'monthlyAdditionRubles':'additions',kind==='deposit'?'0':[],q);continue;
  }
  complete=false;
 }
 complete=complete&&['months','annualRatePercent',initial,...(kind==='deposit'?['capitalization']:['additions'])].every(k=>seen.has(k));
 const intent:Calc={version:intentVersion,action:'calculate',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{calculator:kind,edits} as CalculationParameters};
 return {kind,edits,initial:capital,repeated,complete,intent:complete?intent:null};
}
