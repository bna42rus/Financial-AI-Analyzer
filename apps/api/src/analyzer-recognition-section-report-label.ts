import {isRecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';

export const sectionReportLabelVersion='cashneuro-recognition-section-report-label/1' as const;
/** Private data-free label. Authority comes only from the verified signed C10
 * publication containing it, not from this shape or request-supplied JSON. */
export type RecognitionSectionReportLabel=Readonly<{
 version:typeof sectionReportLabelVersion;label:'t1';authorizedBy:string;
 origin:RecognitionCheckpoint;originPlanDigest:string;
}>;
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&
 Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
export function decodeRecognitionSectionReportLabel(raw:unknown,authorizedBy:string,pin:RecognitionCheckpoint):RecognitionSectionReportLabel|null{
 if(!exact(raw,['version','label','authorizedBy','origin','originPlanDigest'])||
    raw.version!==sectionReportLabelVersion||raw.label!=='t1'||raw.authorizedBy!==authorizedBy||
    !exact(raw.origin,['version','head','mac'])||!isRecognitionCheckpoint(raw.origin)||raw.origin.head===authorizedBy||
    raw.origin.version!==pin.version||raw.origin.head!==pin.head||raw.origin.mac!==pin.mac||
    typeof raw.originPlanDigest!=='string'||raw.originPlanDigest.length!==64||!(/^[a-f0-9]+$/u).test(raw.originPlanDigest))return null;
 return freezeRecognitionValue({version:sectionReportLabelVersion,label:'t1',authorizedBy,
  origin:{...raw.origin},originPlanDigest:raw.originPlanDigest});
}
