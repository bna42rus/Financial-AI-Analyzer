import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';

export const expenseEntityComparisonProjectionVersion='cashneuro-recognition-expense-entity-comparison-projection/1' as const;
export type ExpenseEntityRole='account'|'category';
export type ExpenseEntityComparisonRequest='pair'|'pair_and_ruble_difference';
const minor=/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u;
const caption=(x:string)=>x.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const safeLabel=(label:string)=>label===label.trim()&&label.length>0&&label.length<=160&&
 !/[\p{Cc}\p{Cf}]/u.test(label);
type Line=Readonly<{label:string;amountMinor:string}>;
type Window=Readonly<{from:string;through:string}>;

/** Private display projection of two proved, disjoint current native roots.
 * The supplied values alone are never evidence of authority or completeness. */
export function expenseEntityComparisonProjection(role:ExpenseEntityRole,window:Window,result:ExpenseEntityComparisonRequest,a:Line,b:Line){
 if(!safeLabel(a.label)||!safeLabel(b.label)||caption(a.label)===caption(b.label)||
    !minor.test(a.amountMinor)||!minor.test(b.amountMinor))return null;
 const delta=BigInt(a.amountMinor)-BigInt(b.amountMinor);
 const difference=result==='pair_and_ruble_difference'?String(delta<0n?-delta:delta):null;
 return freezeRecognitionValue({version:expenseEntityComparisonProjectionVersion,metric:'expenses' as const,unit:'RUB' as const,
  role,window,amounts:[{...a},{...b}],...(difference!==null?{differenceMinor:difference}:{})});
}
const money=(s:string)=>{
 const n=BigInt(s),z=n<0n?-n:n;
 return (n<0n?'−':'')+(z/100n).toLocaleString('ru-RU')+','+String(z%100n).padStart(2,'0')+' ₽';
};
export function renderExpenseEntityComparison(p:NonNullable<ReturnType<typeof expenseEntityComparisonProjection>>){
 const {from,through}=p.window;
 const role=p.role==='account'?'счетам':'категориям';
 return [`Чистые расходы по двум ${role} за ${from} – ${through} по сверенным выпискам.`,
  ...p.amounts.map(({label,amountMinor})=>`«${label}»: ${money(amountMinor)}.`),
  ...(p.differenceMinor===undefined?[]:[`Разница между ${p.role==='account'?'счетами':'категориями'}: ${money(p.differenceMinor)}.`])].join('\n');
}
