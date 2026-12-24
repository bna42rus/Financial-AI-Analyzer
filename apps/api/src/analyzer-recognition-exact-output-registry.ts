import {nativeExactMoneyDescriptors,exactMoneyCandidateVersion} from '../../../packages/analyzer/src/native-exact-money.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
export const syntheticExactRefPurpose='cashneuro-synthetic-same-turn-exact-financial-reference/1';
type Product=Readonly<{owner:string;output:string;flow:'period_total'|'stock'|'once_amount';locator:string;labels:readonly string[]}>;
const products:Product[]=[];
for(const d of nativeExactMoneyDescriptors){
 const cap=recognitionNativeCalculator(d.owner),o=cap?.outputs[d.role] as undefined|{wireKey:string;binding?:{role:string;unit:string}|null;metric?:{unit:string;labels:readonly string[]}};
 if(!cap?.displayOnly||cap.variant!=='registered'||d.flow==='monthly_rate'||!o||o.wireKey!==d.output||o.binding?.role!=='money'||
  o.binding.unit!=='money'||o.metric?.unit!=='money'||!o.metric.labels?.length)continue;
 products.push(Object.freeze({owner:d.owner,output:d.output,flow:d.flow,locator:'native_exact_v1:'+d.output,labels:Object.freeze([...o.metric.labels])}));
}
export const syntheticExactRefProducts=Object.freeze(products);
export const syntheticExactRefDigest=recognitionDigest({purpose:syntheticExactRefPurpose,native:exactMoneyCandidateVersion,registry:recognitionWire.registryHash,
 consumer:'percentage:scenario.base',layout:'section1_to_section2_only',products});
const fold=(x:string)=>x.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
export function exactProduct(owner:string,label:string){
 const key=fold(label),matches=products.filter(p=>p.owner===owner&&p.labels.some(s=>fold(s)===key));
 return matches.length===1?matches[0]:undefined;
}

export const pinnedExactRefDigest='c823b1124925f98a82ac98172e1c6e7200a0010eede214e1058c4de8f3ef1ed5';

// A distinct grant compiled from known source observations AND independently
// executable, source-proved destination codecs. A tagged money field alone
// never becomes an assignable financial role.
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionCalculatorSlot,recognitionFormulaVariableBranch} from './analyzer-recognition-calculators.ts';
import {recognitionExecutionKey,recognitionLeafSignature} from './analyzer-recognition-catalogue.ts';
export const syntheticConsumersPurpose='cashneuro-synthetic-same-turn-exact-financial-reference/2';
export type NativeExactOwner='delivery_savings'|'transit_savings'|'savings_alternatives'|'income_allocation'|'cash_schedule'|'fee_tariff'|'tax_by_rules';
export function nativeExactOwner(s:unknown):s is NativeExactOwner{return typeof s==='string'&&nativeExactMoneyDescriptors.some(d=>d.owner===s);}
const useCases=[
 {owner:'percentage',key:'scenario.base',unit:'money',path:['scenario.base'],flow:'finite'},
 {owner:'financial_expression',key:'formula.variables.value',unit:'money',path:['formula.variables',0,'formula.variables.value'],flow:'finite'},
 {owner:'financial_expression',key:'formula.variables.value',unit:'monthly_money',path:['formula.variables',0,'formula.variables.value'],flow:'monthly_rate'},
 {owner:'savings_schedule',key:'savings.initialCapital',unit:'money',path:['savings.initialCapital'],flow:'stock'},
] as const;
const work=recognitionWorkBudget(1000,()=>0,65536);
const destinations=useCases.filter(c=>{
 const variable=c.owner==='financial_expression',slot=recognitionCalculatorSlot(recognitionExecutionKey(recognitionLeafSignature(c.owner)),'registered',c.path,work,
  variable?recognitionFormulaVariableBranch(c.unit):undefined)?.slot;
 return slot?.role===c.key&&(variable?slot.type==='dependent_decimal'&&slot.unitFromSibling==='formula.variables.unit':slot.type==='money'&&slot.unit==='RUB'&&slot.cadence==='specified_by_slot');
});
const candidates=nativeExactMoneyDescriptors.flatMap(d=>{
 const cap=recognitionNativeCalculator(d.owner),o=cap?.outputs[d.role] as undefined|{wireKey:string;binding?:{role:string;unit:string}|null;metric?:{unit:string;labels:readonly string[]}};
 const role=d.flow==='monthly_rate'?'monthly_money':'money';
 if(!nativeExactOwner(d.owner)||!cap?.displayOnly||cap.variant!=='registered'||o?.wireKey!==d.output||o.binding?.role!==role||o.binding.unit!=='money'||o.metric?.unit!=='money'||!o.metric.labels?.length)return [];
 return [Object.freeze({owner:d.owner,output:d.output,flow:d.flow,role,locator:'native_exact_v2:'+d.output,labels:Object.freeze([...o.metric.labels])} as const)];
});
export const syntheticConsumerCases=Object.freeze(candidates.flatMap(p=>destinations.filter(d=>d.flow==='finite'?p.flow!=='monthly_rate':p.flow===d.flow).map(d=>freezeRecognitionValue({p,d}))));
export const syntheticConsumersDigest=recognitionDigest({purpose:syntheticConsumersPurpose,oldEvidence:exactMoneyCandidateVersion,registry:recognitionWire.registryHash,
 edges:syntheticConsumerCases,scope:'fresh_two_sections_single_edge_terminal:hypothetical_explicit_no_overlapping_additions'});
export const pinnedConsumersDigest='968a15a1de3010ea10b2ec40968006c94d2cc1dee89ff1835582663f5a49d5b5';
export function exactConsumerCase(owner:string,label:string,consumer:string,role:string,unit:unknown){
 const out=syntheticConsumerCases.filter(({p,d})=>p.owner===owner&&d.owner===consumer&&d.key===role&&d.unit===unit&&p.labels.some(s=>fold(s)===fold(label)));
 return out.length===1?out[0]:undefined;
}
