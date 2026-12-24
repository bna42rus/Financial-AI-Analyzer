import {nativeExactMoneyDescriptors,exactMoneyCandidateVersion} from '../../../packages/analyzer/src/native-exact-money.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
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
