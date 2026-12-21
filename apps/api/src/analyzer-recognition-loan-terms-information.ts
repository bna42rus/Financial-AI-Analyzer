/** A planless explanation of the missing roles of an authenticated /1 loan
 * draft. Only field names are recorded; no loan conditions or financial data.
 * '/1' is the shape for *this* branch, not a new meaning of an old receipt. */
import {pendingQuestionIntent} from '../../../packages/analyzer/src/next/pending-question-intent.ts';
const prefix='loan-gap-information-v1:';
const fields=[
 {role:'loan.principal',label:'сумма кредита в рублях',intent:'capital',reason:'Это сумма самого кредита, не ежемесячный платёж.'},
 {role:'loan.annualRate',label:'годовая ставка',intent:'rate',reason:'По ставке кредита начисляются проценты на остаток долга.'},
 {role:'loan.months',label:'срок кредита',intent:'term',reason:'От срока зависит, на сколько месяцев распределяются платежи.'}
] as const;
type Missing=readonly {readonly path:readonly [string]}[];
export const loanGapInformationNotice='ANALYZER_LOAN_TERMS_EXPLAINED' as const;
export function loanGapInformationBranch(missing:Missing){
 const keys=fields.filter(f=>missing.some(x=>x.path[0]===f.role)).map(f=>f.role);
 return keys.length&&keys.length===missing.length&&keys.every((k,i)=>k===missing[i]!.path[0])
  ?prefix+keys.map(k=>k.slice(5)).join('+'):null;
}
export function loanGapInformationText(original:string,branch:string){
 if(original.length>512||!branch.startsWith(prefix))return null;
 const kinds=branch.slice(prefix.length).split('+'),missing=fields.filter(f=>kinds.includes(f.role.slice(5)));
 if(loanGapInformationBranch(missing.map(f=>({path:[f.role]})))!==branch)return null;
 const intent=pendingQuestionIntent(original);
 if(!intent||intent!=='generic'&&!missing.some(f=>f.intent===intent))return null;
 const selected=intent==='generic'?missing:missing.filter(f=>f.intent===intent);
 return 'Осталось уточнить: '+missing.map(f=>f.label).join(', ')+'. '+selected.map(f=>f.reason).join(' ')+
  ' Без этих условий нельзя точно определить платежи и проценты. Уже заданные условия сохранены.';
}
