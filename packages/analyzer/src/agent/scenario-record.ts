/** A recipe is the input used for a particular published calculation, not an
 * asset or authorization. Store it on its owning message; send only a header
 * until the user/model selects the record. */
import {parseCalculatorInput,calculatorVersion,calculatorRublesMinor} from '../calculators.ts';
import {calculatorFieldLabel} from '../next/local-calculators.ts';
import type {AgentFact,NewFact} from './facts.ts';
import type {VariantOrder} from './dialogue-memory.ts';
export type RecipeArgs={kind:string}&Record<string,unknown>;
export type FieldProof={role:'user'|'interpreted'|'default'|'conditional'|'derived'|'native';message:string;quote?:string;notice?:string;fact?:string;source?:string;period?:{from:string;through:string}};
export type Recipe={v:1;calculator:typeof calculatorVersion;kernel?:'cashneuro-calculator/1'|'cashneuro-scenario/1';args:RecipeArgs;fields:Record<string,FieldProof>;restricted:boolean;resultPointer?:{message:string;section?:number};parent?:{message:string;slot:number};order?:VariantOrder;outputs:(Pick<AgentFact,'label'|'unit'|'value'|'outputKey'>&{ref:string})[]};
export type RecipeHeader={slot:number;kind:string;digest:string;restricted:boolean;order?:VariantOrder;fieldCount?:number;preview?:Record<string,string|number|boolean>;lastOutputs?:{metric:string;value:string;unit:string}[]};
export const kernelVersion=(kind:string)=>['loan','deposit','real_return'].includes(kind)?calculatorVersion:'cashneuro-scenario/1' as const;
export function scalarHundredths(v:string){const n=BigInt(calculatorRublesMinor(v.replace(/^-/u,'')));return String(v.startsWith('-')?-n:n);}
export function canonicalRecipe(input:unknown):RecipeArgs{return JSON.parse(JSON.stringify(parseCalculatorInput(input))) as RecipeArgs;}
export function recipePreview(r:Recipe){const p:Record<string,string|number|boolean>={};for(const [k,v] of Object.entries(r.args)){
 if(k!=='kind'&&['native','user'].includes(r.fields[k]?.role??'')&&['number','boolean','string'].includes(typeof v)&&String(v).length<=24&&Object.keys(p).length<12&&new TextEncoder().encode(JSON.stringify({...p,[k]:v})).length<=400)p[k]=v as string|number|boolean;
 }return p;}
const clean=(v:string)=>v.replace(/[\u0000-\u001f\u007f]/gu,' ');
export function lastOutputs(r:Recipe){return r.outputs.filter(f=>f.unit!=='text').slice(0,2).map(f=>({metric:f.outputKey??f.label.slice(0,60),value:(f.unit==='money'||f.unit==='percent')?((f.value.startsWith('-')?'-':'')+(BigInt(f.value.replace('-',''))/100n)+'.'+String(BigInt(f.value.replace('-',''))%100n).padStart(2,'0')):f.value,unit:({money:'RUB',percent:'%',months:'months',days:'days',count:'count',date:'date',text:'text'})[f.unit]}));}
export function inputFacts(r:Recipe):NewFact[]{
 const out:NewFact[]=[];const chunk=(label:string,value:string,assumed:boolean)=>{for(let i=0;i<value.length;i+=300)out.push({label:(label+(value.length>300?' ['+(i/300+1)+']':'')).slice(0,160),unit:'text',value:clean(value.slice(i,i+300))||'—',sourceKind:assumed?'assumption':'user',coverage:'conditional',meaning:'input',method:'input',dependencies:[],sourceRefs:[]});};
 for(const [k,v] of Object.entries(r.args)){if(k==='kind')continue;const p=r.fields[k],given=p?.role==='user',name=calculatorFieldLabel(r.args.kind,k)??k,label=(given?name:(p?.role==='default'?'По умолчанию: ':p?.role==='derived'?'Основа прежнего расчёта: ':'Условие сценария: ')+name).slice(0,160);
  const unit=k.endsWith('Rubles')?'money':k.endsWith('Percent')?'percent':/^(months|.*Months)$/u.test(k)?'months':null;
  if(unit&&['number','string'].includes(typeof v)&&/^-?\d+(?:\.\d{1,2})?$/u.test(String(v))){out.push({label,unit,value:unit==='months'?String(v):scalarHundredths(String(v)),sourceKind:given?'user':'assumption',coverage:'conditional',meaning:'input',method:'input',dependencies:[],sourceRefs:[],...(given?{bindKind:r.args.kind,bindFields:[k]}:{})});}
  // IDs/source selectors belong to the server. They remain in the
  // authenticated recipe for verification, never in model-visible text.
  else if(r.restricted&&/id$|registry|source/i.test(k))chunk(label,'Привязка к источнику сохранена сервером.',true);
  else chunk(label,typeof v==='string'?v:JSON.stringify(v,(key,x)=>r.restricted&&/id$|registry|source/i.test(key)?'…':x),!given);
 }
 return out;
}
export function recipePage(r:Recipe,part:number,section:'inputs'|'outputs'='inputs'):{facts:NewFact[];more:boolean}{const all=section==='inputs'?inputFacts(r):r.outputs.flatMap(f=>{const values=f.unit==='text'?Array.from({length:Math.ceil(f.value.length/300)},(_,i)=>clean(f.value.slice(i*300,(i+1)*300))):[f.value];return values.filter(v=>v.trim()).map(value=>({unit:f.unit,label:'Результат сценария: '+f.label.slice(0,120),value,sourceKind:'calculation' as const,calculatorKind:r.args.kind,coverage:'conditional' as const,meaning:'forecast' as const,method:'modelled' as const,dependencies:[],sourceRefs:[],...(f.outputKey?{outputKey:f.outputKey}:{})}));}),facts=all.slice((part-1)*8,part*8);return {facts,more:all.length>part*8};}
