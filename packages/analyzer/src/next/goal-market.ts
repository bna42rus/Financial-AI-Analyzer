import type {FinancialSourceRequest} from '../financial-sources.ts';
import type {GoalDraft} from './goal-context.ts';
import {mortgageMarketProduct} from './mortgage-program.ts';
import {foldSource} from './source-literals.ts';
export function goalMarketRequest(question:string,draft:GoalDraft):Extract<FinancialSourceRequest,{kind:'market_reference'}>|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const s=draft.related;
 if(!s||s.ratePercent!==undefined||s.kind==='income_stress')return null;
 if(q==='не знаю'&&draft.questionFields?.length===1&&['comparison_rate','mortgage_rate'].includes(draft.questionFields[0]!))return {kind:'market_reference',product:s.kind==='mortgage'?mortgageMarketProduct(s.mortgageProgram??'market'):'deposit'};
 if(!/^(?:не знаю(?: ставку| процентную ставку)|возьми среднюю(?: ставку)?|возьмите среднюю(?: ставку)?|найди среднюю ставку|посмотри актуальную ставку|подбери среднюю ставку)$/u.test(q))return null;
 return {kind:'market_reference',product:s.kind==='mortgage'?mortgageMarketProduct(s.mortgageProgram??'market'):'deposit'};
}
