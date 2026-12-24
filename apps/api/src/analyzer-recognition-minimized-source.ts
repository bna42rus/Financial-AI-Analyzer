/** Closed, positive declassification; never scrub then forward a residual string. Unknown bytes deny the WHOLE request.
 * Every string sent is a constant or public schema key. Source locations, amounts, names and identifiers stay local. */
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proposalRegistryOwner,registryProposalSelection} from './analyzer-recognition-proposal-registry.ts';
import {minimizedHeading} from './analyzer-recognition-proposal-scope.ts';
import {recognitionScalarFinancePolicy} from './analyzer-recognition-scalar-finance-policy.ts';
import {recognitionDigest,freezeRecognitionValue,type JsonObject} from './analyzer-recognition-wire.ts';
const fold=(s:string)=>s.toLowerCase().replaceAll('ё','е').trim();
const unitPatterns=[['RUB',/^(?:рублей|рубля|рубль|руб\.?|₽)$/u],['percent_per_year',/^% годовых$/u],['percent',/^%$/u],['month',/^(?:месяц|месяца|месяцев)$/u],['day',/^(?:день|дня|дней)$/u],['money_per_month',/^(?:рублей|рубля|рубль|₽) в месяц$/u]] as const;
const fixedPremises=new Map(Object.entries({'оба кредита аннуитетные':'два аннуитетных графика','оба графика аннуитетные':'два аннуитетных графика','без доходов':'нет доходов','доходов нет':'нет доходов','без дохода':'нет доходов','для одной операции по заданному тарифу без минимума и максимума':'одна операция без границ комиссии','для одной операции по заданному тарифу':'одна операция с границами комиссии'}));
export function stagedDirective(s:RecognitionExtractionSource){
 // This version permits just the documented native refinance expense scenario. Never infer zero for any generic role.
 const m=/^(?:(не) )?учитывай разовые расходы\. +/iu.exec(s.evidence.text);return m?{start:0,end:m[0].length,relation:m[1]?'exclude':'include',role:'refinance.upfrontFees'} as const:null;
}
type Slot={ref:string;roles:string[];unit:string;start:number;end:number};
type Payload={version:'stated-text/1';query:string;candidates:string[];slots:{ref:string;roles:string[];unit:string}[]};
export type MinimizedPacket=Readonly<{public:Payload;relation:string;frame:RecognitionExtractionSource['frame'];slots:readonly Slot[]}>;
const packets=new WeakMap<MinimizedPacket,RecognitionExtractionSource>();
export function isMinimizedPacket(p:MinimizedPacket,s?:RecognitionExtractionSource){const a=packets.get(p);return !!a&&(!s||a===s)&&isIssuedRecognitionExtractionSource(a);}
export function minimizeStatedSource(s:RecognitionExtractionSource,basis:JsonObject,b:RecognitionWorkBudget){
 const sel=registryProposalSelection(s,basis,b);if(!sel||basis.ownerId===undefined||s.frame.basisDigest!==recognitionDigest(basis))return null;
 const t=s.evidence.text,head=t.indexOf(':'),directive=stagedDirective(s),offset=directive?.end??0;
 const owners=sel.owners.filter(k=>proposalRegistryOwner(k)&&(!directive||k==='refinance')&&minimizedHeading(s,k,offset));if(!owners.length)return null;
 const candidates=sel.owners,allowed=new Set(candidates.flatMap(k=>{const p=recognitionScalarFinancePolicy(k)!;return [...p.terms,...(p.optional??[])].map(([r])=>r);}));
 const requireTexts=new Map<string,string[]>(),premises=new Map(fixedPremises);for(const k of candidates){const p=recognitionScalarFinancePolicy(k)!;for(const [id,words] of Object.entries(p.proofs??{})){const canonical=words[0]!;requireTexts.set(k+':'+id,[canonical]);for(const word of words)premises.set(fold(word),canonical);}}
 const slots:Slot[]=[],words:string[]=[],seen=new Set<string>();let pos=head+1;
 for(const cell of t.slice(pos).split(';')){b.tick();const start=pos+cell.length-cell.trimStart().length,clean=cell.trim(),end=start+clean.length;pos+=cell.length+1;
  const premise=premises.get(fold(clean));if(premise){if(seen.has(premise))return null;seen.add(premise);words.push(premise);continue;}
  const m=/^([^:;]+?)\s*:\s*([0-9]+(?:[ ,\u00a0\u202f][0-9]+)*(?:[.,][0-9]+)?)\s*(.+)$/u.exec(clean);if(!m)return null;
  const num=s.evidence.numbers.filter(x=>x.start>=start&&x.end<=end);if(num.length!==1||num[0]!.quoted||num[0]!.raw!==m[2]||!num[0]!.alternatives.some(x=>x.kind==='decimal'))return null;
  const unit=unitPatterns.find(([,r])=>r.test(fold(m[3]!)))?.[0],roles=[...new Set(s.evidence.lexical.filter(x=>x.kind==='parameter'&&allowed.has(x.key)&&!x.quoted&&x.start===start&&x.end===start+m[1]!.trimEnd().length).map(x=>x.key))].sort();
  if(!unit||!roles.length)return null;const ref='v'+String.fromCharCode(97+slots.length);slots.push({ref,roles,unit,start:num[0]!.start,end:num[0]!.end});words.push(roles.join('|')+' = '+ref+' '+unit);
 }
 if(!slots.length||slots.length>16||slots.length!==s.evidence.numbers.length)return null;
 // Check readily provable omissions before consuming a paid slot, without turning a structurally compatible family into an execution grant.
 if(!owners.some(k=>{const p=recognitionScalarFinancePolicy(k)!;return p.terms.every(([r])=>slots.some(x=>x.roles.includes(r)))&&(!p.proofs||Object.keys(p.proofs).every(key=>requireTexts.get(k+':'+key)?.some(w=>seen.has(w))))&&
  (p.premise==='none'||p.premise==='two_annuities'&&seen.has('два аннуитетных графика')||p.premise==='no_income'&&seen.has('нет доходов')||p.premise==='one_bounded_fee'&&seen.has('одна операция с границами комиссии')||p.premise==='one_unbounded_fee'&&seen.has('одна операция без границ комиссии'));}))return null;
 const target=directive&&slots.filter(x=>x.roles.includes(directive.role));if(directive&&target?.length!==1)return null;
 const relation=directive?directive.relation+':'+target![0]!.ref:'as_stated';
 const query=(directive?(directive.relation==='exclude'?'Не учитывай ':'Учитывай ')+target![0]!.ref+' при расчёте. ':'')+owners.map(k=>minimizedHeading(s,k,offset)!).join(' / ')+' при условиях: '+words.join('; ');
 const p=freezeRecognitionValue({frame:s.frame,slots,relation,public:{version:'stated-text/1' as const,query,candidates:[...candidates],slots:slots.map(({ref,roles,unit})=>({ref,roles,unit}))}});packets.set(p,s);return p;
}
