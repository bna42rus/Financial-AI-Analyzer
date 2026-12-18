import {factDisplay} from '../../../packages/analyzer/src/fact-display';
import type {Message,RecognitionCategoryGroups} from '../../../packages/analyzer/src/types';

export function recognitionCategoryMessage(workspace:{generation:string;revision:string},registryVersion='test'){
 const groups=[{label:'Продукты',amountMinor:'400000'},{label:'Еда вне дома',amountMinor:'100000'},
  {label:'Такси',amountMinor:'60000'},{label:'Возвраты',amountMinor:'-50000'}];
 const categoryGroups:RecognitionCategoryGroups={version:'cashneuro-category-ledger-display/1',metric:'expenses',unit:'RUB',
  totalMinor:'510000',groups,coverageBasis:'declared_source_dates',sourceCoverage:'unverified'};
 const note='Показаны только сохранённые операции по датам источника. Группы с нулевым итогом не показаны. Полнота выписок в часовом поясе профиля не подтверждена.';
 const query={name:'query_finances' as const,metric:'expenses' as const,grouping:'category' as const,comparison:'none' as const,
  filter:{from:'2026-10-01',through:'2026-10-31'},options:{topN:50}};
 const text='Расходы по категориям по сохранённым операциям за период 2026-10-01 — 2026-10-31 включительно. '+
  'Итог по известным операциям: '+factDisplay(categoryGroups.totalMinor,'money')+'. '+
  groups.map(({label,amountMinor})=>label+': '+factDisplay(amountMinor,'money')).join('; ')+'. '+note;
 const stamp='2026-10-31T12:00:00.000Z';
 const message:Message&{recognitionDisplay:{version:string;kind:string;generation:string;observedRevision:string}}={
  id:'00000000-0000-4000-8000-000000000001',question:'Расходы по категориям за октябрь',
  createdAt:stamp,actionId:null,answer:{...workspace,registryVersion,mode:'deterministic',text,categoryGroups,query,computedAt:stamp,
   analysis:{version:'cashneuro-analysis/1',statistic:'sum',unit:'money',value:'510000',sum:'510000',
    count:5,mean:null,median:null,minimum:null,maximum:null,notes:[note]}},
  recognitionDisplay:{version:'cashneuro-recognition-transcript/1',kind:'current_verified',
    generation:workspace.generation,observedRevision:workspace.revision},
 };
 return message;
}
