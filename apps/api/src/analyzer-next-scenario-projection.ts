/** Version 2 of the provider affordance for fresh independent alternatives.
 * Never a calculator, a grammar for the original question, or execution authority.
 * Keep every executable argument type and every non-calculation alternative. */
import {registeredCalculatorBranches,registeredCalculatorCatalog} from './analyzer-next-capability-contract.ts';
import {analyzerLexicon} from '../../../packages/analyzer/src/next/lexicon.ts';
import {calculatorGrammarInventory,localExplicitCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {freshScenarioRequest,unlabelledScenarioFrame} from '../../../packages/analyzer/src/next/fresh-scenarios.ts';
import {sourceQuotedClauses} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import {isDeepStrictEqual} from 'node:util';
import type {CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';

type S={type?:string;enum?:string[];properties?:Record<string,S>;required?:string[];items?:S;anyOf?:S[];[key:string]:unknown};
const gram=calculatorGrammarInventory();
const names=(k:string)=>[...new Set([...analyzerLexicon.filter(x=>x.family==='calculator'&&x.key===k).flatMap(x=>[x.label,...x.forms]),...gram.filter(x=>x.kind===k).flatMap(x=>x.names),...(k==='cashflow_calendar'?['Календарь денежных потоков']:[])])];
const regBranches=registeredCalculatorBranches() as S[];
const act=(s:S)=>s.properties?.action?.enum?.[0];
const en=(values:string[])=>({type:'string',enum:values});
const marker='cashneuro-fresh-alternatives/2';
const may=(question:string)=>!!(freshScenarioRequest(question)||unlabelledScenarioFrame(question));
export const hasFreshScenarios=(i:ProviderInput)=>!i.context.pending&&may(i.question);
function stableParts(q:string){
 const numbered=freshScenarioRequest(q);if(numbered)return numbered.parts;
 const frame=unlabelledScenarioFrame(q);if(!frame)return null;
 // Only trust whole-source, uniquely segmented explicit disjunctions. An "и"
 // within a value is not proof that a new independent operand begins there.
 const clauses=frame.body.split(/\s+(?:или|либо|против)\s+/iu).map(v=>({quote:v.trim(),body:v.trim()}));
 return clauses.length>=2&&clauses.length<=5&&sourceQuotedClauses(frame.body,clauses.map(x=>({sourceQuote:x.quote})),'alternatives')?clauses:null;
}
function bind(parts:ReturnType<typeof stableParts>,kinds:string[]){
 return parts?.map((part,i)=>{
  // This parser requires a complete labelled clause and quotes its own input.
  // Never reuse a fuzzy substring/merchant name or suppress an unknown condition.
  const parsed=localExplicitCalculatorIntent(part.body);
  const proof=parsed?.action==='calculate'&&parsed.binding.mode==='new'&&parsed.presentation.format==='auto'&&parsed.presentation.detail==='normal'&&kinds.includes(parsed.parameters.calculator)?parsed:null;
  const heading=/^([^:;]{1,100}):\s*\S/u.exec(part.body)?.[1];
  const matches=heading?kinds.filter(k=>names(k).some(s=>foldSource(s)===foldSource(heading))):[];
  return {key:'v'+(i+1),quote:part.quote,kind:proof?.parameters.calculator??(matches.length===1?matches[0]!:null),proof};
 })??[];
}
function grouped(rows:S[]){
 const exact:S[]=[];const groups=new Map<string,{t:S;e:Map<string,S>}>();
 for(const raw of rows){
  const t=structuredClone(raw),p=t.properties,items=p?.edits?.items?.anyOf,kinds=p?.calculator?.enum;
  if(!p||!items||!kinds||!items.every(e=>e.properties?.field?.enum?.length)){exact.push(raw);continue;}
  p.calculator!.enum=[];p.edits!.items!.anyOf=[];
  const id=JSON.stringify(t),g=groups.get(id)??{t,e:new Map<string,S>()};groups.set(id,g);
  const calc=g.t.properties!.calculator!;calc.enum=[...new Set([...calc.enum!,...kinds])];
  for(const entry of items){
   if(entry.properties?.op?.enum?.[0]!=='set')continue; // freshChildParameters permits set only
   const e=structuredClone(entry),fs=e.properties!.field!.enum!;e.properties!.field!.enum=[];
   const key=JSON.stringify(e),saved=g.e.get(key)??e;saved.properties!.field!.enum=[...new Set([...saved.properties!.field!.enum!,...fs])];g.e.set(key,saved);
  }
 }
 return [...exact,...[...groups.values()].map(({t,e})=>{t.properties!.edits!.items!.anyOf=[...e.values()];return t;})];
}
export function projectFreshScenarios(base:CompletionInput,input:ProviderInput):CompletionInput{
 if(!hasFreshScenarios(input))return base;
 const schema=structuredClone(base.schema) as S,financial=schema.anyOf?.find(e=>e.properties?.relevance?.enum?.includes('financial'))?.properties?.intent;
 const reports=(financial?.anyOf??(financial?[financial]:[])).filter(s=>act(s)==='report');
 if(reports.length!==1)return base;
 const step=reports[0]!.properties?.parameters?.properties?.steps?.items;
 const children=step?.properties?.intent?.anyOf;
 if(!step?.required?.includes('sourceQuote')||!children)return base;
 const cs=children.filter(x=>act(x)==='calculate');if(!cs.length)return base;
 const all=cs.flatMap(c=>c.properties?.parameters?.anyOf??[]).flatMap(p=>{
  const ks=p.properties?.calculator?.enum??[];
  // A legacy wire groups registered fields by type. Recover the exact
  // executable per-family branches before building a field dictionary.
  if(ks.length>1){const bs=ks.map(k=>regBranches.find(b=>b.properties?.calculator?.enum?.[0]===k));if(bs.every((x):x is S=>!!x))return bs;}
  return [p];
 });
 const kinds=[...new Set(all.flatMap(x=>x.properties?.calculator?.enum??[]))],bindings=bind(stableParts(input.question),kinds);
 const closed=bindings.length>=2&&bindings.every(b=>b.kind!==null);
 const offered=closed?kinds.filter(k=>bindings.some(b=>b.kind===k)):kinds;
 const rows=all.filter(p=>p.properties!.calculator!.enum!.some(k=>offered.includes(k)));
 const target=structuredClone(cs[0]!);target.properties!.parameters={anyOf:closed?rows:grouped(rows)};
 const references=bindings.filter(b=>b.proof).map(b=>b.key);
 step.properties!.intent={anyOf:[target,...children.filter(x=>act(x)!=='calculate'),...(references.length?[{type:'object',additionalProperties:false,required:['provenStep'],properties:{provenStep:en(references)}}]:[])]};
 const catalog=offered.map(k=>{
  const fs=rows.filter(b=>b.properties?.calculator?.enum?.includes(k)).flatMap(b=>b.properties?.edits?.items?.anyOf?.flatMap(e=>e.properties?.field?.enum??[])??[]);
  return k+' = '+(names(k)[0]??k.replaceAll('_',' '))+': '+[...new Set(fs)].join(', ');
 }).join('\n');
 const old=registeredCalculatorCatalog();const prompt=base.prompt.replace('Для зарегистрированных расчётов используй только поля выбранного калькулятора, перечисленные ниже.\n'+old,'');
 return {...base,schema,input:{...base.input as object,scenarioProjection:{version:marker,mode:closed?'identified':'catalog',parts:bindings.filter(b=>b.kind).map(b=>({key:b.key,sourceQuote:b.quote,calculator:b.kind,...(b.proof?{proven:true}:{} )}))}},
  prompt:prompt+'\nВыбирай calculator по цели каждого варианта. В каталоге: calculator = назначение: допустимые поля edits. Типы значений объединены в схеме; поле разрешено только для его calculator. Денежные суммы в рублях и годовые проценты — строки; месяцы — целые числа. Для шага с proven=true верни intent={"provenStep":"vN"}: его условия уже разобраны сервером; не разбирай их повторно. При заданном calculator без proven заполни только явно названные условия. Для варианта без подтверждённого типа доступны все перечисленные семейства. Не теряй условия/отрицания или зависимость; если её нельзя выразить в этом режиме независимых альтернатив — уточни.\n'+catalog};
}
/** Resolve references only against the exact question, never against model-
 * supplied labels or positions alone. The unchanged canonical parser, source
 * compiler, per-family bounds and full independent review still run next. */
export function bindFreshScenarioReply(raw:any,call:CompletionInput,question:string){
 const p=(call.input as any)?.scenarioProjection;if(p?.version!==marker||raw?.relevance!=='financial')return raw;
 const frame=raw.intent,steps=frame?.parameters?.steps??frame?.steps;
 if(!Array.isArray(steps)||frame.action!=='report')return raw;
 const parts=stableParts(question);let copied=false;
 const out=steps.map((step:any,i:number)=>{
  const child=step?.intent,ref=child?.provenStep,known=p.parts.find((v:any)=>v.key===step?.key);
  if(!known&&ref===undefined)return step;
  if(!known||step.key!=='v'+(i+1)||step.sourceQuote!==known.sourceQuote||!parts?.[i]||parts[i]!.quote!==known.sourceQuote)throw new PreparationError('TASK_COMPOSITION_SCOPE_UNRESOLVED');
  if(ref!==undefined){
   if(!known.proven||ref!==known.key||!isDeepStrictEqual(child,{provenStep:ref}))throw new PreparationError('TASK_COMPOSITION_SCOPE_UNRESOLVED');
   const intent=localExplicitCalculatorIntent(parts![i]!.body);
   if(intent?.action!=='calculate'||intent.parameters.calculator!==known.calculator)throw new PreparationError('TASK_COMPOSITION_SCOPE_UNRESOLVED');
   copied=true;return {...step,intent};
  }
  if(child?.action!=='calculate'||(child.parameters?.calculator??child.calculator)!==known.calculator)throw new PreparationError('TASK_COMPOSITION_SCOPE_UNRESOLVED');
  return step;
 });
 if(!copied)return raw;
 return {...raw,intent:frame.parameters?{...frame,parameters:{...frame.parameters,steps:out}}:{...frame,steps:out}};
}
