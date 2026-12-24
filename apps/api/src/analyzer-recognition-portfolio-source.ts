import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { readNamedRubles, readRecognitionNamedSource, splitNamedSource, trimNamedSource } from './analyzer-recognition-named-source.ts';
import type { NamedSourceSpan as Span } from './analyzer-recognition-named-source.ts';
import { recognitionSlotLayout } from './analyzer-recognition-slots.ts';
import type { RegistrySlot } from './analyzer-recognition-slots.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

type Path=readonly (string|number)[];
type Claim=Readonly<{path:Path;value:JsonValue;role:string;unit:string|null;span:Span}>;
type Slot=Readonly<{key:string;schema:RegistrySlot;required:boolean}>;
const titles=['инвестиционная траектория','инвестиционный денежный поток'] as const;
const labels={
  initialRubles:'начальная сумма',changePercent:'годовая доходность',feesRubles:'комиссия при выходе',
  months:'срок',monthlyAdditionRubles:'ежемесячное пополнение',annualFeePercent:'годовая комиссия',cashflow:'условия выплат',
} as const;
const fields={
  taxRatePercent:'налог',inflationPercent:'инфляция',coupons:'купоны',couponTreatment:'режим купонов',
  returnBasis:'база доходности',priceShocks:'изменения цены',
} as const;
const fieldByLabel=new Map<string,keyof typeof fields>(Object.entries(fields).map(([field,label])=>[label,field as keyof typeof fields]));
const instruments=new Map([['портфель','portfolio'],['вклад','deposit'],['деньги','cash']]);
const treatments=new Map([['отдельно','cash'],['реинвестировать','reinvest']]);
const priceOnly=new Map([['без купонов','price']]);

const horizontal=String.raw`[ \t\u00a0\u202f]`;
const unsigned=String.raw`(?:0|[1-9]\d{0,3})(?:[.,]\d{1,2})?`;
const percentage=new RegExp(String.raw`^((?:[+−-]${horizontal}*)?${unsigned})${horizontal}*(%|процент(?:а|ов)?)(?:${horizontal}+(годовых))?$`,'diu');
const term=new RegExp(String.raw`^([1-9]\d{0,2})${horizontal}+(месяц(?:а|ев)?)$`,'diu');
const event=new RegExp(String.raw`^([1-9]\d{0,2})${horizontal}*[:=]${horizontal}*(.+)$`,'du');
const monthSuffix=new RegExp(String.raw`${horizontal}+(в${horizontal}+месяц)$`,'diu');
const overlaps=(a:Span,b:Span)=>a.start<b.end&&a.end>b.start;
const canonical=(s:string)=>s.replace(/[ \t\u00a0\u202f]/gu,'').replace(/^\+/u,'').replace(/^−/u,'-')
  .replace(',','.').replace(/(\.\d*?)0+$/u,'$1').replace(/\.$/u,'');
const range=(outer:Span,[start,end]:[number,number]):Span=>({start:outer.start+start,end:outer.start+end});

function slot(input:RegistrySlot,name:string):Slot|null{
  const row=recognitionSlotLayout(input).find(r=>!r.indexed&&r.members[0]?.name===name);
  if(!row||row.members[0]!.schema.role!==row.key)return null;
  return {key:row.key,schema:row.members[0]!.schema,required:row.required};
}

/** Bounded proof of one independent hypothetical scenario. Units, cadence,
 * instrument, compensation and price events come from the *whole* original
 * named roles. A numeric substring inside a time, ratio, malformed amount or
 * arithmetic expression is never evidence for a schedule index or a rate. */
export function proveExplicitPortfolioCashflowSource(
  source:RecognitionExtractionSource,input:RegistrySlot,budget:RecognitionWorkBudget,frame?:FlatTermsFrame,
){
  if(frame&&(!hasFlatTermsFrame(source,frame)||frame.owner!=='portfolio_cashflow'))return null;
  const {text,lexical,numbers,incomplete}=source.evidence;
  const colon=text.indexOf(':');
  if(colon<1||colon>70||text.length>1000||input.type!=='object'||incomplete.length)return null;
  // Avoid a second whole-input fold on every non-portfolio calculator.
  const title=foldRecognitionText(text.slice(0,colon)).value.replace(/^(?:посчитай|рассчитай) /u,'');
  if(!frame&&!titles.some(t=>t===title))return null;
  const named=readRecognitionNamedSource(source,titles,labels,budget,undefined,frame);
  if(!named)return null;
  for(const row of recognitionSlotLayout(input)){
    const name=row.members[0]?.name as keyof typeof labels|undefined;
    if(row.required&&(!name||!named.fields.has(name)))return null;
  }
  const parameters:JsonObject={},claims:Claim[]=[];
  const raw=(span:Span)=>text.slice(span.start,span.end);
  const normalized=(span:Span)=>foldRecognitionText(raw(span)).value;
  const note=(path:Path,value:JsonValue,meta:Slot,unit:string|null,span:Span)=>claims.push({path,value,role:meta.key,unit,span});
  const unit=(name:string,span:Span)=>{
    budget.tick(lexical.length);
    return lexical.some(l=>l.kind==='unit'&&l.key===name&&!l.quoted&&l.start===span.start&&l.end===span.end);
  };
  const decimal=(span:Span,value:string)=>{
    budget.tick(numbers.length);
    const matching=numbers.filter(n=>overlaps(n,span));
    return matching.length===1&&matching[0]!.start===span.start&&matching[0]!.end===span.end&&!matching[0]!.quoted&&
      matching[0]!.alternatives.some(a=>a.kind==='decimal'&&a.value!==undefined&&canonical(a.value)===value);
  };
  const money=(span:Span,path:Path,meta:Slot,monthly=false)=>{
    if(meta.schema.type!=='money'||meta.schema.unit!=='RUB'||
       meta.schema.cadence!==(monthly?'month':'specified_by_slot'))return null;
    const suffix=monthly?monthSuffix.exec(raw(span)):null;
    const cadence=suffix?range(span,suffix.indices![1]!):null;
    const body=suffix?{start:span.start,end:span.start+suffix.index}:span;
    const literal=readNamedRubles(source,body,budget);
    if(!literal||(cadence&&!unit('money_per_month',{start:literal.unit.start,end:cadence.end})))return null;
    const digits=trimNamedSource(text,span.start,literal.unit.start);
    if(!decimal(digits,canonical(raw(digits))))return null;
    note(path,literal.value,meta,'RUB',digits);note(path,literal.value,meta,'RUB',literal.unit);
    if(cadence)note(path,literal.value,meta,'month',cadence);
    return literal.value;
  };
  const percent=(span:Span,path:Path,meta:Slot,{signed=false,annual=false,registeredAnnual=false}={})=>{
    if(meta.schema.type!=='percentage'||meta.schema.unit!==(registeredAnnual?'percent_per_year':'percent')||
       meta.schema.cadence!==(registeredAnnual?'year':'specified_by_slot'))return null;
    const literal=raw(span);
    if(literal.length>48)return null;
    budget.tick(literal.length);
    const m=percentage.exec(literal);
    if(!m||(!signed&&/^[+−-]/u.test(m[1]!))||(!annual&&m[3]))return null;
    const val=canonical(m[1]!),digits=range(span,m.indices![1]!),symbol=range(span,m.indices![2]!);
    const cadence=m[3]?range(span,m.indices![3]!):null;
    if(val==='-0'||!decimal(digits,val)||!unit('percent',symbol)||(cadence&&!unit('percent_per_year',cadence)))return null;
    note(path,val,meta,meta.schema.unit,digits);note(path,val,meta,'percent',symbol);
    if(cadence)note(path,val,meta,'percent_per_year',cadence);
    return val;
  };
  const duration=(span:Span,path:Path,meta:Slot)=>{
    if(meta.schema.type!=='integer'||meta.schema.unit!=='month')return null;
    const match=term.exec(raw(span));
    if(!match)return null;
    const value=match[1]!,digits=range(span,match.indices![1]!),symbol=range(span,match.indices![2]!);
    if(!decimal(digits,value)||!unit('month',symbol))return null;
    note(path,value,meta,'month',digits);note(path,value,meta,'month',symbol);
    return value;
  };
  const enumeration=(span:Span,path:Path,meta:Slot,choices:ReadonlyMap<string,string>)=>{
    const value=choices.get(normalized(span));
    if(meta.schema.type!=='enum'||!value||!meta.schema.values?.includes(value))return null;
    note(path,value,meta,null,span);return value;
  };
  const list=(span:Span,path:Path,meta:Slot,kind:'coupons'|'priceShocks')=>{
    const {schema}=meta, max=schema.runtimeConstraints?.maxItems;
    if(schema.type!=='list'||schema.items?.type!=='object'||typeof max!=='number')return null;
    const month=slot(schema.items,'month'),amount=slot(schema.items,kind==='coupons'?'amountRubles':'changePercent');
    if(month?.schema.type!=='integer'||month.schema.unit!=='schedule_month_index'||!month.required||!amount?.required)return null;
    if(['нет',kind==='coupons'?'без выплат':'без изменений'].includes(normalized(span))){
      note(path,[],meta,null,span);return [];
    }
    const parts=splitNamedSource(text,span,'/',max,budget);
    if(!parts)return null;
    const rows:JsonObject[]=[];
    for(const [index,row] of parts.entries()){
      const literal=raw(row);
      if(literal.length>96)return null;
      budget.tick(literal.length);
      const m=event.exec(literal);
      if(!m)return null;
      const monthSpan=range(row,m.indices![1]!),amountSpan=range(row,m.indices![2]!);
      const monthValue=m[1]!;
      if(!decimal(monthSpan,monthValue))return null;
      const monthPath=[...path,index,month.key],amountPath=[...path,index,amount.key];
      const value=kind==='coupons'?money(amountSpan,amountPath,amount):percent(amountSpan,amountPath,amount,{signed:true});
      if(value===null)return null;
      note(monthPath,monthValue,month,'schedule_month_index',monthSpan);
      rows.push({[month.key]:monthValue,[amount.key]:value});
    }
    return rows;
  };
  const cashflow=(span:Span,path:Path,meta:Slot)=>{
    if(meta.schema.type!=='object')return null;
    const parts=splitNamedSource(text,span,'|',Object.keys(fields).length+1,budget);
    const instrument=slot(meta.schema,'instrument');
    if(!parts||!instrument?.required)return null;
    const kind=enumeration(parts[0]!,[...path,instrument.key],instrument,instruments);
    if(!kind)return null;
    const values:JsonObject={[instrument.key]:kind};
    const cells=new Set<keyof typeof fields>();
    for(const part of parts.slice(1)){
      const separator=raw(part).indexOf(':');
      if(separator<1)return null;
      const label=trimNamedSource(text,part.start,part.start+separator);
      const rhs=trimNamedSource(text,part.start+separator+1,part.end);
      if(rhs.start===rhs.end)return null;
      const field=fieldByLabel.get(normalized(label));
      if(!field||cells.has(field))return null;
      cells.add(field);
      const metaField=slot(meta.schema,field);
      if(!metaField)return null;
      const p=[...path,metaField.key];
      let v:JsonValue=null,u:string|null=null;
      switch(field){
        case 'taxRatePercent':case 'inflationPercent':
          v=percent(rhs,p,metaField,{annual:field==='inflationPercent'});u='percent';break;
        case 'couponTreatment':v=enumeration(rhs,p,metaField,treatments);break;
        case 'returnBasis':v=enumeration(rhs,p,metaField,priceOnly);break;
        case 'coupons':case 'priceShocks':v=list(rhs,p,metaField,field);break;
      }
      if(v===null)return null;
      values[metaField.key]=v;note(p,v,metaField,u,label);
    }
    // A modeled portfolio with a missing event schedule is not a recorded
    // declaration of no events. Cash/deposit forbid portfolio-only roles via
    // the unchanged native validator. No placeholder list or fee is invented.
    if(kind==='portfolio'&&(!cells.has('coupons')||!cells.has('priceShocks')))return null;
    const coupons=slot(meta.schema,'coupons');
    const events=coupons?values[coupons.key]:undefined;
    if(cells.has('couponTreatment')&&(!Array.isArray(events)||!events.length))return null;
    return values;
  };

  for(const [field,cell] of named.fields){
    const meta=slot(input,field);
    if(!meta)return null;
    const p=['parameters',meta.key], rhs=cell.rhs;
    let v:JsonValue=null,u:string|null=null;
    switch(field){
      case 'initialRubles':case 'feesRubles':case 'monthlyAdditionRubles':
        v=money(rhs,p,meta,field==='monthlyAdditionRubles');u='RUB';break;
      case 'changePercent':
        v=percent(rhs,p,meta,{signed:true,annual:true});u='percent_per_year';break;
      case 'annualFeePercent':
        v=percent(rhs,p,meta,{annual:true,registeredAnnual:true});u='percent_per_year';break;
      case 'months':v=duration(rhs,p,meta);u='month';break;
      case 'cashflow':v=cashflow(rhs,p,meta);break;
    }
    if(v===null)return null;
    parameters[meta.key]=v;note(p,v,meta,u,cell.label);
  }
  return {intent:named.intent,operation:named.operation,parameters,semanticParameters:parameters,claims};
}
