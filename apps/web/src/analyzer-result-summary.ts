import type {Answer} from '../../../packages/analyzer/src/types';
import type {FinanceState} from './finance-client';
import {formatMoney} from './demo/overview';
/** Pure display from the typed query. No question-text routing, no model call. */
export function summarizeLocalResult(a:Answer,state:Pick<FinanceState,'categories'>){
 const q=a.query,r=a.result;if(a.mode!=='deterministic'||!q||!r||!r.operationCount||a.report||q.options||a.followUp||q.comparison!=='none'||q.grouping!=='none'||!['expenses','income'].includes(q.metric))return null;
 const f=q.filter,raw=a.analysis?.value??r.totals[q.metric];
 if(!raw||a.analysis?.value===null||a.analysis&&a.analysis.statistic!=='sum'||Object.keys(f).some(k=>!['categoryIds','subcategoryIds','from','through'].includes(k)))return null;
 if(!f.from||!f.through)return null;
 const ids=f.subcategoryIds??f.categoryIds;if(!ids||ids.length!==1||f.categoryIds&&f.subcategoryIds)return null;
 const name=state.categories.find(c=>c.id===ids[0])?.name;if(!name)return null;
 const start=new Date(f.from+'T00:00:00Z'),end=new Date(f.through+'T00:00:00Z');
 if(isNaN(+start)||isNaN(+end))return null;
 const last=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0));
 const when=start.getUTCDate()===1&&+last===+end?'за '+new Intl.DateTimeFormat('ru-RU',{month:'long',timeZone:'UTC'}).format(start)+' '+start.getUTCFullYear()+' года':'с '+f.from+' по '+f.through;
 return (q.metric==='expenses'?'Расходы':'Доходы')+' по категории «'+name+'» '+when+': '+formatMoney(raw).replace(/,00(?=\s*₽)/gu,'')+'.';
}
