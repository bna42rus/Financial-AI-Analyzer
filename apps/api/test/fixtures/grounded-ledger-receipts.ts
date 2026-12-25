/** Only the two public synthetic model outputs needed for reproduction. No provider or DB identifiers. */
export const paidLedgerQuestion='Посчитай продукты по Т-Банку дороже 1000 рублей за октябрь 2026.';
export const paidLedgerReplies=[['Т-Банку','none'],['Т-Банк',null]].map(([merchant,comparison])=>({relevance:'financial',intent:{
 action:'read',binding:{mode:'new'},version:'cashneuro-intent-prototype/1',parameters:{metric:'expenses',options:{},grouping:'none',comparison,conditions:[
 {op:'set',field:'period',expression:'октябрь 2026'},{op:'set',field:'merchant',expression:merchant!},{op:'set',field:'amount',expression:'>1000'}]},presentation:{detail:'normal',format:'auto'}}}));
