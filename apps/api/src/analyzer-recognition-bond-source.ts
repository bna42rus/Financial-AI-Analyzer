import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionSlotLayout } from './analyzer-recognition-slots.ts';
import type { RegistrySlot } from './analyzer-recognition-slots.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { readRecognitionNamedSource, readNamedAnnualPercent, readNamedBarePercent, readNamedIsoDate, readNamedRubles, splitNamedSource } from './analyzer-recognition-named-source.ts';
import type { NamedSourceSpan } from './analyzer-recognition-named-source.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

type Span=NamedSourceSpan;
type Claim=Readonly<{ path:readonly (string|number)[]; value:JsonValue; role:string; unit:string|null; span:Span }>;
const names=['облигации','расчет облигаций','денежные потоки облигаций'] as const;
const labels={
  quantity:'количество',nominalRubles:'номинал',purchaseDate:'дата покупки',exitDate:'дата выхода',
  purchasePricePercent:'чистая цена покупки',purchaseAccruedRubles:'нкд при покупке',exitKind:'выход',
  exitPricePercent:'чистая цена выхода',exitAccruedRubles:'нкд при выходе',entryFeesRubles:'комиссия покупки',
  exitFeesRubles:'комиссия выхода',coupons:'купоны на бумагу',redemptions:'амортизация на бумагу',
  couponTaxPercent:'условный налог с купонов',capitalTaxPercent:'условный налог с результата',
  depositComparison:'сравниваемый вклад',
} as const;
type Field=keyof typeof labels;
const normalize=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/[ \t\u00a0\u202f]+/gu,' ').trim();
const cohort=(layout:RegistrySlot,native:string)=>{
  const row=recognitionSlotLayout(layout).find(r=>!r.indexed&&r.members.length===1&&r.members[0]!.name===native);
  return row?{ key:row.key, slot:row.members[0]!.schema, required:row.required }:null;
};
const exactRow=/^(\d{4}-\d{2}-\d{2})[ \t\u00a0\u202f]+(.+)$/du;

/** Only the existing literal, hypothetical bond scenario. Every typed leaf
 * owns exact source offsets and the active registered key. No quotes, IDs,
 * context, rate feeds, periodic/floating coupon or inferred zero. */
export function proveExplicitBondCashflowSource(
  source:RecognitionExtractionSource,input:RegistrySlot,budget:RecognitionWorkBudget,frame?:FlatTermsFrame,
) {
  if(frame&&(!hasFlatTermsFrame(source,frame)||frame.owner!=='bond_cashflow'))return null;
  const sourceFields=readRecognitionNamedSource(source,names,labels,budget,undefined,frame);
  if(!sourceFields||input.type!=='object')return null;
  for(const field of recognitionSlotLayout(input)){
    const name=field.members[0]?.name as Field|undefined;
    if(field.required&&(!name||!sourceFields.fields.has(name)))return null;
  }
  const {text}=source.evidence, parameters:JsonObject={}, semanticParameters:JsonObject={}, claims:Claim[]=[];
  const raw=(span:Span)=>normalize(text.slice(span.start,span.end));
  const evidence=(path:Claim['path'],value:JsonValue,role:string,unit:string|null,span:Span)=>claims.push({path,value,role,unit,span});
  const money=(span:Span,role:string,path:Claim['path'],schema:RegistrySlot)=>{
    if(schema.type!=='money'||schema.unit!=='RUB'||schema.role!==role)return null;
    // The amount fields for accrued coupon income are per paper, unlike the
    // entry/exit fees. An explicit matching suffix is not a new scalar.
    const perPaper=role==='bond.purchaseAccrued'||role==='bond.exitAccrued';
    const m=readNamedRubles(source,span,budget,perPaper);
    if(!m)return null;
    evidence(path,m.value,role,'RUB',span);
    evidence(path,m.value,role,'RUB',m.unit);
    if(m.denomination)evidence(path,m.value,role,'RUB',m.denomination);
    return m.value;
  };
  const percentage=(span:Span,role:string,path:Claim['path'],schema:RegistrySlot,annual=false)=>{
    if(schema.type!=='percentage'||schema.role!==role||schema.unit!==(annual?'percent_per_year':'percent'))return null;
    // In the registered comparison tuple, its first element has a fixed
    // annual ACT/365 basis. It is not a generally qualified annual percent.
    const p=annual?readNamedAnnualPercent(source,span,budget):readNamedBarePercent(source,span,budget);
    if(!p)return null;
    evidence(path,p.value,role,annual?'percent_per_year':'percent',span);
    evidence(path,p.value,role,'percent',p.unit);
    if(p.cadence)evidence(path,p.value,role,'percent_per_year',p.cadence);
    return p.value;
  };
  const tax=(span:Span,role:string,path:Claim['path'],schema:RegistrySlot):string|null|undefined=>{
    if(schema.anyOf?.length!==2||!schema.anyOf.some(x=>x.type==='explicit_null'&&x.role===role))return;
    if(raw(span)==='не учитывать'){
      evidence(path,text.slice(span.start,span.end),role,null,span);return null;
    }
    const typed=schema.anyOf.find(x=>x.type==='percentage');
    return typed?percentage(span,role,path,typed)??undefined:undefined;
  };
  for(const [name,field] of sourceFields.fields){
    budget.tick();
    const meta=cohort(input,name);
    if(!meta)return null;
    const {key,slot}=meta, path=['parameters',key], rhs=field.rhs;
    let value:JsonValue|undefined, semanticValue:JsonValue|undefined, unit:string|null=null;
    let rhsAlreadyClaimed=false;
    if(name==='quantity'){
      const m=/^([1-9]\d{0,7}) (?:бумага|бумаги|бумаг|облигация|облигации|облигаций|шт\.?)$/u.exec(raw(rhs));
      if(!m||slot.type!=='integer'||slot.role!==key||slot.unit!=='count')return null;
      value=m[1]!;unit='count';
    }else if(name==='purchaseDate'||name==='exitDate'){
      if(slot.type!=='local_date'||slot.role!==key)return null;
      value=readNamedIsoDate(source,rhs)?.value;unit='local_date';
    }else if(name==='exitKind'){
      if(slot.type!=='enum'||slot.role!==key)return null;
      const label=raw(rhs);
      value=label==='продажа'?'sale':label==='погашение'?'redemption':undefined;
      if(value===undefined||!slot.values?.includes(value))return null;
    }else if(name==='purchasePricePercent'||name==='exitPricePercent'){
      unit='percent';
      value=percentage(rhs,key,path,slot)??undefined;rhsAlreadyClaimed=true;
    }else if(name==='couponTaxPercent'||name==='capitalTaxPercent'){
      value=tax(rhs,key,path,slot);unit=value===null?null:'percent';rhsAlreadyClaimed=true;
      if(value===null)semanticValue=text.slice(rhs.start,rhs.end);
    }else if(name==='coupons'||name==='redemptions'){
      if(slot.type!=='list'||slot.role!==key||slot.items?.type!=='object')return null;
      const date=cohort(slot.items,'date'), amount=cohort(slot.items,'amountRubles'), max=slot.runtimeConstraints?.maxItems;
      if(date?.slot.type!=='local_date'||date.slot.role!==date.key||!date.required||!amount?.required||typeof max!=='number')return null;
      const rows:JsonObject[]=[];
      if(!['нет','без выплат'].includes(raw(rhs))){
        const parts=splitNamedSource(text,rhs,'/',max,budget);
        if(!parts)return null;
        for(const [index,part] of parts.entries()){
          const literal=text.slice(part.start,part.end);
          if(literal.length>80)return null;
          budget.tick(literal.length);
          // The global numeric scanner deliberately keeps "ISO amount" one
          // maximal envelope. Only this whole exact registered row grammar can
          // distinguish a date plus RUB payout without cropping its children.
          const match=exactRow.exec(literal);
          if(!match)return null;
          const range=(i:number):Span=>({start:part.start+match.indices![i]![0],end:part.start+match.indices![i]![1]});
          const d=readNamedIsoDate(source,range(1));
          const m=money(range(2),amount.key,[...path,index,amount.key],amount.slot);
          if(!d||m===null||m==='0')return null;
          evidence([...path,index,date.key],d.value,date.key,'local_date',d);
          rows.push({[date.key]:d.value,[amount.key]:m});
        }
      }
      value=rows;
    }else if(name==='depositComparison'){
      if(slot.type!=='object')return null;
      const rate=cohort(slot,'annualRatePercent'),fee=cohort(slot,'feesRubles'),t=cohort(slot,'taxPercent');
      const tuple=splitNamedSource(text,rhs,'/',3,budget);
      if(!rate?.required||!fee?.required||!t?.required||tuple?.length!==3)return null;
      const p=percentage(tuple[0]!,rate.key,[...path,rate.key],rate.slot,true);
      const f=money(tuple[1]!,fee.key,[...path,fee.key],fee.slot);
      const q=tax(tuple[2]!,t.key,[...path,t.key],t.slot);
      if(p===null||f===null||q===undefined)return null;
      value={[rate.key]:p,[fee.key]:f,[t.key]:q};
      if(q===null)semanticValue={...value,[t.key]:text.slice(tuple[2]!.start,tuple[2]!.end)};
    }else{
      unit='RUB';
      value=money(rhs,key,path,slot)??undefined;rhsAlreadyClaimed=true;
    }
    if(value===undefined)return null;
    parameters[key]=value;
    // Semantic /9 preserves explicit source wording, not JSON null. Only the
    // consumed exact tax opt-out is encoded as null in the C04 execution node.
    semanticValue??=value;
    semanticParameters[key]=semanticValue;
    evidence(path,semanticValue,key,unit,field.label);
    if(!rhsAlreadyClaimed)evidence(path,semanticValue,key,unit,rhs);
  }
  return {intent:sourceFields.intent,operation:sourceFields.operation,parameters,semanticParameters,claims};
}
