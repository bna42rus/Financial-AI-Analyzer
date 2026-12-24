import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionCalculatorSlot, validateRecognitionStandaloneCalculatorInput } from './analyzer-recognition-calculators.ts';
import { isRecognitionCatalogExpenseLabel } from './analyzer-recognition-entity-source.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource as Source } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionLiteralNormalization } from './analyzer-recognition-literal-normalization.ts';
import { proposeRecognitionScalarAt } from './analyzer-recognition-literal.ts';
import { recognitionNativeCalculator } from './analyzer-recognition-native-calculators.ts';
import { readRecognitionNamedSource } from './analyzer-recognition-named-source.ts';
import type { NamedSourceSpan as Span } from './analyzer-recognition-named-source.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

type Kind='delivery_savings'|'transit_savings';
type Field = Readonly<{role:Span;rhs:Span}>;
type Claim = Readonly<{role:string;unit:string;value:JsonValue;span:Span;normalization?:RecognitionLiteralNormalization}>;
const maxSource=640;
const families={
  delivery_savings:{titles:['экономия на доставке','замена доставок'],labels:{
    delivery:'стоимость доставки',replacement:'стоимость замены',count:'доставок в неделю',duration:'недель',
  },slots:{delivery:['budget.deliveryCost','RUB'],replacement:['scenario.replacementCost','RUB'],
    count:['scenario.weeklyCount','count'],duration:['scenario.weeks','week']}},
  transit_savings:{titles:['такси или проездной','замена такси проездным'],labels:{
    taxi:'такси в месяц',pass:'проездной в месяц',remaining:'оставшееся такси в месяц',duration:'срок',
  },slots:{taxi:['budget.taxiCost','monthly'],pass:['budget.transitCost','monthly'],
    remaining:['budget.residualTaxiCost','monthly'],duration:['scenario.months','month']}},
} as const;
// Exact compatible connective grammars. The groups are occurrences, not values;
// neither a matching title nor a numeral admits any partial/actual/compound task.
// A decimal comma may be part of an amount. The scalar proof below rejects any
// competing numeral, inadmissible suffix or unclaimed part of that cell.
const amount=String.raw`[^;?!]{1,82}?`;
const ordinal=String.raw`[^,;?!]{1,48}?`;
const asksSaving=String.raw`(сколько (?:(?:я )?сэкономлю|можно сэкономить))`;
const deliveryNatural=new RegExp(String.raw`^(если (?:заменять|заменить)) (${ordinal}) (достав(?:ку|ки|ок) в неделю) (в течение) (${ordinal}), ((?:один заказ|одна доставка) (?:стоит|обходится в)) (${amount}), (замена (?:стоит|обойдется в|обходится в)) (${amount}), ${asksSaving}$`,'du');
const transitNatural=new RegExp(String.raw`^((?:сейчас )?на такси (?:уходит|трачу)) (${amount}), (проездной (?:стоит|обойдется в)) (${amount}), (на оставшиеся поездки на такси (?:уйдет|пойдет)) (${amount}), ${asksSaving} (за) (${ordinal})$`,'du');
const namedLead=/^(?:(?:посчитай|рассчитай) )?(?:(?:экономия на доставке|замена доставок)|(?:такси или проездной|замена такси проездным))\s*:/u;
const naturalLead=/^(?:если замен(?:ять|ить) |(?:сейчас )?на такси (?:уходит|трачу) )/u;
const monthTail=/[ \t\u00a0\u202f]+(в[ \t\u00a0\u202f]+месяц)$/diu;
const overlaps=(a:Span,b:Span)=>a.start<b.end&&a.end>b.start;

function proveCount(source:Source,rhs:Span,budget:RecognitionWorkBudget){
  const {text,numbers,wordNumbers}=source.evidence;
  budget.tick(numbers.length+wordNumbers.length+rhs.end-rhs.start);
  const words=wordNumbers.filter(n=>overlaps(n,rhs)),digits=numbers.filter(n=>overlaps(n,rhs));
  if(words.length){
    const n=words[0]!;
    if(words.length!==1||n.kind!=='word_number'||n.quoted||n.formatAmbiguous||n.consumedScale||n.start!==rhs.start||n.end!==rhs.end||digits.length||
       !/^(?:0|[1-9]\d{0,3})$/u.test(n.value))return null;
    return n.value;
  }
  const n=digits[0],raw=text.slice(rhs.start,rhs.end);
  return digits.length===1&&n&&!n.quoted&&!n.wordNumberSpan&&n.start===rhs.start&&n.end===rhs.end&&n.alternatives.length===1&&
    n.alternatives[0]?.kind==='decimal'&&n.alternatives[0].value===raw&&/^(?:0|[1-9]\d{0,3})$/u.test(raw)?raw:null;
}

/** Complete original-source hypothetical replacement prices, cadence, and
 * duration. No transaction, personal category inference, frequency history,
 * forecast, available fare or booking comes from this proof. */
export function proveRecognitionSubstitutionSource(source:Source,budget:RecognitionWorkBudget,frame?:FlatTermsFrame|null){
  if(!isIssuedRecognitionExtractionSource(source))return null;
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>maxSource||syntax.length||incomplete.length)return null;
  const originalLead=text.slice(0,78);
  const scoped=frame&&hasFlatTermsFrame(source,frame)&&(frame.owner==='delivery_savings'||frame.owner==='transit_savings')?frame:null;
  if(!scoped&&!/(?:достав|такси)/iu.test(originalLead))return null;
  budget.tick(originalLead.length);
  const lead=foldRecognitionText(originalLead).value;
  const named=!!scoped||namedLead.test(lead);
  if(!named&&!naturalLead.test(lead))return null;
  budget.tick(text.length+lexical.length);
  // Inspect shadows only after the closed role grammar succeeds; a bare or
  // quoted entity is never a substitute for one of the explicit amounts.
  const entities=lexical.filter(x=>x.kind==='entity');
  const onlyTaxiLabel=(allowed:readonly Span[])=>{
    const positions=new Set<number>();
    const oneId=entities[0]?.entityRef;
    return entities.every(entity=>{
      budget.tick(allowed.length+1);
      if(!oneId||entity.entityRef!==oneId||positions.has(entity.start)||entity.quoted||
         text.slice(entity.start,entity.end).toLocaleLowerCase('ru')!=='такси'||
         !allowed.some(span=>entity.start>=span.start&&entity.end<=span.end)||
         !isRecognitionCatalogExpenseLabel(source,entity,budget))return false;
      positions.add(entity.start);return true;
    });
  };
  const {value,spans}=foldRecognitionText(text);
  const range=([a,b]:[number,number]):Span=>({start:spans[a]!.start,end:spans[b-1]!.end});
  const cleanEnd=/[?!]$/u.test(value)||value.endsWith('.')&&!lexical.some(x=>x.kind==='unit'&&x.end===spans.at(-1)?.end);
  const sentence=cleanEnd?value.slice(0,-1).trimEnd():value;
  const resultFor=(owner:Kind,operation:Span,intent:Span,fields:ReadonlyMap<string,Field>,cadenceFromLabels:boolean)=>{
    const cap=recognitionNativeCalculator(owner);
    if(!cap?.displayOnly||cap.variant!=='registered')return null;
    const parameters:JsonObject={},claims:Claim[]=[];
    const spec=families[owner];
    if(fields.size!==Object.keys(spec.slots).length)return null;
    for(const [name,[role,type]] of Object.entries(spec.slots)){
      const field=fields.get(name);
      if(!field)return null;
      const {rhs}=field,path=[role];
      let valueSpan=rhs, amountSpan=rhs, cadence:Span|undefined;
      const monthly=type==='monthly';
      if(monthly){
        const suffix=monthTail.exec(text.slice(rhs.start,rhs.end));
        if(suffix){
          const [a,b]=suffix.indices![1]!;
          cadence={start:rhs.start+a,end:rhs.start+b};amountSpan={start:rhs.start,end:rhs.start+suffix.index};
        }else if(!cadenceFromLabels)return null;
      }
      const slot=recognitionCalculatorSlot(cap.key,cap.variant,path,budget);
      if(!slot||slot.slot.role!==role||slot.slot.unit!==(monthly?'RUB':type)||
         slot.slot.type!==(monthly||type==='RUB'?'money':'integer')||
         (monthly||type==='RUB')&&slot.slot.cadence!=='specified_by_slot')return null;
      let unitSpan:Span|undefined,normalization:Claim['normalization'];
      const bareDuration=cadenceFromLabels&&type==='week'?proveCount(source,rhs,budget):null;
      if(type==='count'||bareDuration!==null){
        const count=bareDuration??proveCount(source,rhs,budget);
        if(count===null)return null;
        parameters[role]=count;
      }else{
        const val=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:cap.variant,
          path,mode:'hypothesis',allowAbbreviatedMoneyScale:true},budget,amountSpan);
        if(val.status!=='scalar_proposal'||typeof val.normalizedValue!=='string'||val.normalizedValue.startsWith('-')||
           /^(?:[+−-]|(?:плюс|минус)\s)/iu.test(text.slice(val.spans.value.start,val.spans.value.end)))return null;
        normalization=val.normalization;
        if(cadence){
          budget.tick(lexical.length);
          if(!lexical.some(x=>x.kind==='unit'&&x.key==='money_per_month'&&!x.quoted&&x.start===val.spans.unit.start&&x.end===cadence!.end))return null;
        }
        parameters[role]=val.normalizedValue;
        valueSpan=val.spans.value;unitSpan=val.spans.unit;
        if(val.spans.scale)claims.push({role,value:val.normalizedValue,unit:val.sourceUnit,span:val.spans.scale,...(normalization?{normalization}:{})});
      }
      const value=parameters[role]!,unit=monthly?'money_per_month':type;
      claims.push({role,value,unit,span:field.role},{role,value,unit,span:valueSpan,...(normalization?{normalization}:{})});
      if(unitSpan)claims.push({role,value,unit:monthly?'RUB':unit,span:unitSpan});
      if(cadence)claims.push({role,value,unit,span:cadence});
    }
    try{validateRecognitionStandaloneCalculatorInput(cap.key,cap.variant,parameters,budget);}
    catch(error){if(error instanceof TypeError&&error.message==='ANALYZER_CALCULATOR_CODEC_INVALID')return null;throw error;}
    return {owner,operation,intent,parameters,claims};
  };
  if(named){
    const owner:Kind=scoped?scoped.owner as Kind:/^(?:(?:посчитай|рассчитай) )?(?:такси или проездной|замена такси проездным)\s*:/u.test(lead)?'transit_savings':'delivery_savings';
    const spec=families[owner];
    const structure=readRecognitionNamedSource<string>(source,spec.titles,spec.labels,budget,owner==='transit_savings'?
      ({operation,fields})=>fields.size===4&&onlyTaxiLabel([operation,fields.get('taxi')!.label,fields.get('remaining')!.label]):undefined,scoped);
    return structure&&resultFor(owner,structure.operation,structure.intent,
      new Map([...structure.fields].map(([key,{label,rhs}])=>[key,{role:label,rhs}])),true);
  }
  const delivery=deliveryNatural.exec(sentence),transit=delivery?null:transitNatural.exec(sentence);
  const match=delivery??transit;
  if(!match)return null;
  const piece=(n:number)=>range(match.indices![n]!);
  if(delivery?entities.length>0:!onlyTaxiLabel([piece(1),piece(5)]))return null;
  const pair=(role:number,rhs:number):Field=>({role:piece(role),rhs:piece(rhs)});
  return delivery?resultFor('delivery_savings',piece(1),piece(10),new Map([
    ['count',pair(3,2)],['duration',pair(4,5)],['delivery',pair(6,7)],['replacement',pair(8,9)],
  ]),false):resultFor('transit_savings',piece(1),piece(7),new Map([
    ['taxi',pair(1,2)],['pass',pair(3,4)],['remaining',pair(5,6)],['duration',pair(8,9)],
  ]),false);
}
