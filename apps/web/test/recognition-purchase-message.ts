import type {Message,RecognitionPurchaseList} from '../../../packages/analyzer/src/types';

export function recognitionPurchaseMessage(workspace:{generation:string;revision:string},registryVersion='test'){
 const stamp='2024-01-31T12:00:00.000Z';
 const purchaseList:RecognitionPurchaseList={version:'cashneuro-recognition-purchase-list/1',count:3,totalMinor:'3974',rows:[
  {day:'2024-01-25',purchaseMinor:'15499',expenseMinor:'3999'},
  {day:'2024-01-25',purchaseMinor:'15499',expenseMinor:'0'},
  {day:'2024-01-15',purchaseMinor:'12000',expenseMinor:'-25'},
 ]};
 return {id:'00000000-0000-4000-8000-000000000001',question:'Покажи покупки за январь 2024 от 120 рублей.',
  actionId:null,createdAt:stamp,answer:{generation:workspace.generation,revision:workspace.revision,registryVersion,computedAt:stamp,timezone:'Europe/Moscow',mode:'deterministic',
   text:'Покупки, учтённые в расходах, с суммой операции не меньше 120 ₽ за 2024-01-01 – 2024-01-31. Расходы: 39,74 ₽. Покупок: 3.',purchaseList},
  recognitionDisplay:{version:'cashneuro-recognition-transcript/1',kind:'current_verified',generation:workspace.generation,observedRevision:workspace.revision},
 } satisfies Message&{recognitionDisplay:{version:string;kind:string;generation:string;observedRevision:string}};
}
