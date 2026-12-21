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
const formatChange=(row:Projection['total'])=>amount(row.baseMinor)+' → '+amount(row.currentMinor)+
 '; изменение '+signedAmount(row.differenceMinor)+'; '+rate(row.percentageChange)+'.';
export function renderExpenseCategoryComparison(p:Projection){
 return ['Чистые расходы по категориям по двум сверенным периодам.',
  `Базовый период: ${p.base.from} – ${p.base.through}. Сравниваемый период: ${p.current.from} – ${p.current.through}.`,
  'Итого: '+formatChange(p.total),...p.rows.map(row=>row.label+': '+formatChange(row))].join('\n');
}

export const expenseCategoryHistoryGrowthProjectionVersion='cashneuro-recognition-expense-category-history-growth-projection/1' as const;
/** Closed financial evidence is established by the caller, not by this
 * projection. Order by actual positive ruble change, never by a missing rate. */
export function expenseCategoryHistoryGrowthProjection(comparison:Comparison){
 const read=expenseCategoryComparisonProjection(comparison);
 if(!read||read.base.through>=read.current.from)return null;
 const rows=read.rows.filter(row=>BigInt(row.differenceMinor)>0n).sort((a,b)=>{
  const difference=BigInt(b.differenceMinor)-BigInt(a.differenceMinor);
  return difference===0n?a.label.localeCompare(b.label,'ru-RU')||(a.label<b.label?-1:a.label>b.label?1:0):difference>0n?1:-1;
 });
 return freezeRecognitionValue({version:expenseCategoryHistoryGrowthProjectionVersion,metric:read.metric,unit:read.unit,
  base:read.base,current:read.current,rows});
}
export function renderExpenseCategoryHistoryGrowth(p:NonNullable<ReturnType<typeof expenseCategoryHistoryGrowthProjection>>){
 return ['Категории с ростом чистых расходов по двум последним сверенным отчётам.',
  `Базовый месяц: ${p.base.from} – ${p.base.through}. Сравниваемый месяц: ${p.current.from} – ${p.current.through}.`,
  ...(p.rows.length?p.rows.map(row=>row.label+': '+formatChange(row)):['Категорий с ростом нет.'])].join('\n');
}
