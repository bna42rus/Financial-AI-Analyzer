import {foldSource} from './source-literals.ts';
/** Closed no-rule requests; this is never permission to expand a selection. */
export function similarPurchaseCategoryRequest(question:string){
 return /^(?:проставь такую же категорию похожим покупкам,? правило не создавай|назначь категорию образца похожим покупкам,? без правила на будущее|перенеси категорию подтвержденного образца на похожие покупки из этой выборки,? правило не создавай|поставь похожим покупкам такую же категорию,? только существующим операциям,? без правила)[.!?]?$/u.test(foldSource(question));
}
