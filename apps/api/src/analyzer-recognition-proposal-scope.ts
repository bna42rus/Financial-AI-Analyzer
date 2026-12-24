/** Closed presentation-only calculator catalogue, NOT a capability to read
 * accounts or send an arbitrary chat to a live provider. This local opt-in
 * has no real staging credential, network transport or activation mapping. */
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
export const proposalOwners=Object.freeze(['loan_capacity','loan_term','refinance'] as const);
export type ProposalOwner=typeof proposalOwners[number];
export const proposalOwner=(x:unknown):x is ProposalOwner=>(proposalOwners as readonly unknown[]).includes(x);
export const proposalCandidates=Object.freeze(proposalOwners.map(k=>'calc:'+k).sort());
export const proposalResponseBound=640; // synthetic upper byte bound; not a claim about a real tokenizer.
const privateOrEffect=/(?:@|https?:|www\.|(?:номер|данные)\s+(?:карт|сч[её]т|паспорт|договора)|паспорт|телефон|логин|пароль|выписк|контрагент|кошел[её]к|по\s+(?:моим|моей|счету|счёту)\s|истори[ию]|операци[ию]\s+(?:со|на)\s+сч[её]т|(?:переведи|оплати|выплати|спиши|отправь|погаси)\s|\b[A-Z]{2}[0-9]{2}[A-Z0-9]{8,}|(?:[0-9][ -]?){12,})/iu;
export function isSyntheticProposalSource(s:RecognitionExtractionSource,basis:JsonObject){
 if(!isIssuedRecognitionExtractionSource(s)||s.frame.basisDigest!==recognitionDigest(basis)||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
  basis.checkpointHead!==null||basis.checkpointMac!==null||basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined)return false;
 const e=s.evidence,q=e.text;
 // A clearly named, registered but ungranted calculator cannot use this
 // union as a fallback. No recognized owner is required to propose a task.
 const end=q.indexOf(':');if(end>=0&&e.lexical.some(x=>x.kind==='operation'&&x.start<end&&x.end<=end&&
   recognitionNativeCalculator(x.key)&&!proposalOwner(x.key)))return false;
 return q.length>=12&&q.length<=900&&Buffer.byteLength(q)<=1800&&!e.incomplete.length&&!e.syntax.length&&!/[\p{Cf}\p{Cs}\x00-\x1f\x7f]/u.test(q)&&!privateOrEffect.test(q)&&
  e.numbers.length>=2&&e.numbers.length<=16&&!e.lexical.some(x=>x.quoted||x.kind==='entity')&&e.lexical.some(x=>x.kind==='unit'&&x.key==='RUB');
}
/** Post-reply witness only: independently find the proposed operation in a
 * neutral question heading. Unknown or financially meaningful modifiers are
 * not stripped. All operand clauses are then rebound using their actual
 * offsets by the existing C04 role table, units and model-premise checks. */
const discourse=new Set('а бы дай давай для меня мне можно пожалуйста помоги помогите посчитать рассчитать вычислить понять узнать узнать что даст каков какой будет был результат итог расчёт расчет оценить сравнить хочу вопрос про по'.split(' '));
export function proposedHeading(s:RecognitionExtractionSource,owner:ProposalOwner){
 const q=s.evidence.text,end=q.indexOf(':');if(end<3||end>160)return null;
 const h=s.evidence.lexical.filter(x=>x.kind==='operation'&&x.start<end&&x.end<=end);
 const own=h.filter(x=>x.key===owner);
 if(!own.length||h.some(x=>x.key!==owner)||own.some(x=>x.start!==own[0]!.start||x.end!==own[0]!.end))return null;
 const a=own[0]!,rest=q.slice(0,a.start)+' '+q.slice(a.end,end);
 const words=rest.toLocaleLowerCase('ru').replaceAll('ё','е').split(/[\s,?!—–-]+/u).filter(Boolean);
 if(!words.length||words.some(w=>!discourse.has(w)))return null;
 return {start:0,end};
}
