import {percentageChange} from '../../../packages/finance-core/src/overview.ts';
import type {compareCompleteRecognitionCategoryPartitions} from './analyzer-recognition-category-comparison-evidence.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';

export const expenseCategoryComparisonProjectionVersion='cashneuro-recognition-expense-category-period-comparison-projection/1' as const;
type Comparison=NonNullable<ReturnType<typeof compareCompleteRecognitionCategoryPartitions>>;
function amount(n:string){
 const v=BigInt(n),abs=v<0n?-v:v;
 return (v<0n?'−':'')+String((abs/100n).toLocaleString('ru-RU'))+','+String(abs%100n).padStart(2,'0')+' ₽';
}
const signedAmount=(n:string)=>(BigInt(n)>0n?'+':'')+amount(n);
function rate(n:string|null){
 if(n===null)return 'процент не определён: база не положительна';
 const shown=n.replace(/^-/u,'−').replace('.',',');
 return (n==='0.00'||n.startsWith('-')?'':'+')+shown+' %';
}

/** Projection of an already authorized native full-pair result only. This
 * shape alone is not a Plan, a source proof or permission to disclose. */
export function expenseCategoryComparisonProjection(comparison:Comparison){
 if(comparison.metric!=='expenses')return null;
 const pair=(baseMinor:string,currentMinor:string,differenceMinor:string)=>({baseMinor,currentMinor,differenceMinor,
  percentageChange:percentageChange(currentMinor,baseMinor)});
 return freezeRecognitionValue({version:expenseCategoryComparisonProjectionVersion,metric:'expenses' as const,unit:'RUB' as const,
  base:comparison.base,current:comparison.current,
  total:pair(comparison.baseTotalMinor,comparison.currentTotalMinor,comparison.totalDifferenceMinor),
  rows:comparison.rows.map(row=>({label:row.label,...pair(row.baseMinor,row.currentMinor,row.differenceMinor)}))});
}
type Projection=NonNullable<ReturnType<typeof expenseCategoryComparisonProjection>>;
export function renderExpenseCategoryComparison(p:Projection){
 const format=(row:Projection['total'])=>amount(row.baseMinor)+' → '+amount(row.currentMinor)+
  '; изменение '+signedAmount(row.differenceMinor)+'; '+rate(row.percentageChange)+'.';
 return ['Чистые расходы по категориям по двум сверенным периодам.',
  `Базовый период: ${p.base.from} – ${p.base.through}. Сравниваемый период: ${p.current.from} – ${p.current.through}.`,
  'Итого: '+format(p.total),...p.rows.map(row=>row.label+': '+format(row))].join('\n');
}
