import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {recognitionDigest,freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import type {RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {recognitionCoordinatedLedgerChoice} from './analyzer-recognition-read-contract.ts';

export const coordinatedLedgerChoiceQuestionVersion='cashneuro-recognition-coordinated-ledger-choice-question/1' as const;
export const coordinatedLedgerChoiceResolutionVersion='cashneuro-recognition-coordinated-ledger-choice-resolution/1' as const;
export const coordinatedLedgerChoiceQuestionNotice='ANALYZER_LEDGER_OUTPUT_CHOICE_WITH_DEFINITION_REQUIRED' as const;
export type CoordinatedPublicDefinitionPin=Readonly<{concept:string;sourceDigest:string;definitionDigest:string}>;
export type CoordinatedLedgerChoiceDraft=Readonly<{
 version:typeof recognitionCoordinatedLedgerChoice;frame:RecognitionSourceFrame;
 claimsDigest:string;partitionDigest:string;accountsDigest:string;
 selector:Readonly<{metric:'expenses'|'income';period:Readonly<{start:string;end:string}>}>;
 alternatives:readonly ['total','rows'];publicDefinition:CoordinatedPublicDefinitionPin;
}>;
const hex=(input:unknown):input is string=>typeof input==='string'&&input.length===64&&/^[a-f0-9]{64}$/u.test(input);
const fields=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>!!value&&typeof value==='object'&&
 Object.getPrototypeOf(value)===Object.prototype&&Reflect.ownKeys(value).length===keys.length&&keys.every(key=>{
  const field=Object.getOwnPropertyDescriptor(value,key);return field?.enumerable===true&&Object.hasOwn(field,'value');
 });
const semantic=(concept:string,definition:string)=>({concept,definition});

/** Compare recorded public data only. This does not open a question or issue a
 * source/selection grant. Live C04 and the authenticated C10 lineage are separate. */
export function readCoordinatedPublicDefinition(pin:unknown){
 if(!fields(pin,['concept','sourceDigest','definitionDigest'])||typeof pin.concept!=='string'||pin.concept.length>120||
  !hex(pin.sourceDigest)||!hex(pin.definitionDigest))return null;
 const descriptor=findFinancialGlossaryTerm(pin.concept);
 if(descriptor?.term!==pin.concept||recognitionDigest(semantic(descriptor.term,descriptor.definition))!==pin.definitionDigest)
  return null;
 return descriptor.definition;
}
export function coordinatedPublicDefinitionPin(concept:string,definition:string,sourceDigest:string):CoordinatedPublicDefinitionPin|null{
 const pin=freezeRecognitionValue({concept,sourceDigest,definitionDigest:recognitionDigest(semantic(concept,definition))});
 return readCoordinatedPublicDefinition(pin)===definition?pin:null;
}
