// Reviewed, dated regulator guidance; a directory title is never legal evidence.
// Re-review if the publisher changes the substantive case or its applicability.
import {createHash} from 'node:crypto';
import {validSourceDay,type VerifiedSource} from '../../../packages/analyzer/src/financial-sources.ts';
export const repaymentRule={
 topic:'consumer_credit_repayment',url:'https://cbr.ru/protection_rights/behavioral_surveillance/ko_cases/ko_cases_28/',
 title:'Банк России: досрочный возврат потребительского кредита',sectionHash:'7fcf18c1bca359dd1a17dcb8c9863cc7f1ed85f8cf7cf340c436959fb18c591f',
 scope:'Российская Федерация; договор потребительского кредита; плата банку именно за досрочный возврат.',
 statement:'По разъяснению Банка России отдельная комиссия за досрочный возврат не предусмотрена; проценты уплачиваются за фактическое пользование кредитом.'
} as const;
export function readRuleSection(html:string,at:string,clean:(s:string)=>string):VerifiedSource|undefined{
 const parts=html.split(/<h1\b[^>]*>/iu);if(parts.length!==2)return;
 const text=clean(parts[1]!),marker='Ответственное структурное подразделение',cut=text.indexOf(marker);
 const days=[...text.matchAll(/Последнее обновление страницы:\s*(\d{2})\.(\d{2})\.(\d{4})/gu)];
 if(cut<0||days.length!==1||createHash('sha256').update(text.slice(0,cut).trim()).digest('hex')!==repaymentRule.sectionHash)return;
 const d=days[0]!,day=d[3]+'-'+d[2]+'-'+d[1];if(!validSourceDay(day)||day>at.slice(0,10))return;
 return {id:'s1',url:repaymentRule.url,title:repaymentRule.title,publishedDate:day,retrievedAt:at,
 facts:[{label:'Область и разъяснение регулятора',value:repaymentRule.scope+' '+repaymentRule.statement,unit:'text'}],
 notice:'Позиция регулятора по указанной ситуации, не анализ договора заёмщика.'};
}
