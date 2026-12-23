import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RegistrySlot} from './analyzer-recognition-slots.ts';

type Lex=RecognitionExtractionSource['evidence']['lexical'][number];
// The registered destination, its role and the independently extracted enum
// must agree. Neither a dictionary priority nor an otherwise valid enum from
// another family is evidence. Initial binding and a signed edit share this rule.
export function recognitionSlotEnum(shape:RegistrySlot|undefined,key:string,hit:Lex,t:string){
 if(!shape||shape.role!==key||hit.kind!=='enum'||!hit.key.startsWith(key+'.'))return;
 const candidate=hit.key.slice(key.length+1);
 if(key==='loan.payment'&&candidate==='annuity'&&!/^ан+уит/iu.test(t.slice(hit.start,hit.end)))return;
 if(shape.type==='enum'&&shape.values?.includes(candidate))return candidate;
 if(shape.type==='boolean'&&key==='deposit.capitalization'&&['monthly','none'].includes(candidate))return candidate==='monthly';
}
