/** Typed projections between financial tools. Only provenance-compatible
 * declared inputs are reusable. Nothing in a prior display, factual ledger,
 * advertised offer, or rate for another product becomes a new input. */
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {recognitionCalculatorSlot,validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionCheckpointVersion,isRecognitionCheckpoint,recognitionGoalToolSwitchVersion} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

export const goalSwitchTargets=['goal_term','deposit'] as const;
export type GoalSwitchTarget=typeof goalSwitchTargets[number];
export const goalSwitchTarget=(v:unknown):v is GoalSwitchTarget=>goalSwitchTargets.some(x=>x===v);
const horizons='(?:для (?:этой|той) же цели|по (?:этой|той) же цели)';
const head=new RegExp('^\\s*'+horizons+'\\s+(?:посчитай(?:те)?|рассчитай(?:те)?)\\s+','iu');
export const potentialGoalToolSwitch=(text:string)=>text.length<=512&&head.test(text);
type Span=Readonly<{start:number;end:number}>;
type Mark=Readonly<{role:string;unit:string|null;value:JsonValue;span:Span;kind:'parameter'|'reference'|'operation'}>;
const issued=new WeakMap<object,RecognitionExtractionSource>();
const sharedMoney='savings.initialCapital',sharedTarget='savings.target',sharedRate='savings.annualRate',sharedMonths='savings.months';
const monthFlow='savings.monthlyAddition',depositRate='deposit.annualRate',depositCap='deposit.capitalization';
const definitions={
 goal_term:{inherits:{'savings.target':sharedTarget,'savings.initialCapital':sharedMoney,'savings.annualRate':sharedRate},own:[monthFlow]},
 deposit:{inherits:{'deposit.principal':sharedMoney,'deposit.months':sharedMonths},own:[depositRate,depositCap]},
} as const;
const domain=(input:unknown)=>typeof input==='string'&&/^(?:0|[1-9][0-9]{0,15})$/u.test(input);
export function proveGoalToolSwitch(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||basis.savingsTargetEdit!==recognitionGoalToolSwitchVersion||!isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac})||source.frame.basisDigest!==recognitionDigest(basis))return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(!potentialGoalToolSwitch(text)||/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(text)||syntax.length||incomplete.length)return null;
 try{
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.kind==='entity'||x.entityRef!==undefined||x.quoted))return null;
  const prefix=head.exec(text)![0],tail=text.slice(prefix.length),marks:Mark[]=[];
  // Current source states both the inverse calculation and an independently
  // monthly amount. In particular, last turn's computed payment is NOT cash.
  const operation=/^(?<name>срок (?:накопления|достижения цели)|вклад)\s*:\s*/idu.exec(tail);
  if(!operation?.indices?.groups?.name)return null;
  const [a,b]=operation.indices.groups.name,goal=operation.groups!.name!.toLowerCase()!=='вклад';
  const target:GoalSwitchTarget=goal?'goal_term':'deposit';
  const fields:Record<string,Span>={name:{start:prefix.length+a,end:prefix.length+b}};
  const begin=prefix.length+operation[0].length,body=text.slice(begin).trimEnd().replace(/[.!]$/u,'');
  const chunks=body.split(';');
  if(chunks.length!==(goal?1:4))return null;
  const patterns=goal?[/^\s*(?<role>ежемесячн(?:ый взнос|ое пополнение))\s*[:=]?\s*(?<rhs>.+?)\s*$/idu]:[
   /^\s*(?<inherit>(?:возьми|используй(?:те)?) (?:е[её] |прежн(?:ие |ий ))?(?:(?:начальный капитал|начальную сумму) и срок|срок и (?:начальный капитал|начальную сумму)))\s*$/idu,
   /^\s*(?<rate>ставка вклада)\s*[:=]?\s*(?<rhs>.+?)\s*$/idu,
   /^\s*(?<cap>без капитализации|с ежемесячной капитализацией)\s*$/idu,
   /^\s*(?<empty>без пополнений)\s*$/idu,
  ];
  let offset=begin;
  for(const clause of chunks){
   const matches=patterns.map(r=>r.exec(clause)).filter(x=>x!==null);if(matches.length!==1)return null;
   for(const [k,[a,b]] of Object.entries(matches[0]!.indices!.groups!)){
    if(Object.hasOwn(fields,k))return null;
    fields[k]={start:offset+a,end:offset+b};
   }
   offset+=clause.length+1;
  }
  const which=(key:string):Span=>fields[key]!;
  const cap=recognitionNativeCalculator(target)!;
  const role=goal?monthFlow:depositRate,valueSpan=which('rhs');
  const q=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:cap.variant,path:[role],mode:'hypothesis'},budget,valueSpan);
  if(q.status!=='scalar_proposal'||typeof q.normalizedValue!=='string'||q.sourceUnit!==(goal?'money_per_month':'percent_per_year')||
   goal&&!domain(q.normalizedValue))return null;
  const params:JsonObject={[role]:q.normalizedValue};
  const add=(r:string,v:JsonValue,unit:string|null,span:Span,kind:Mark['kind']='parameter')=>marks.push({role:r,value:v,unit,span,kind});
  add('authorized_goal_inputs','active_signed_goal',null,goal?{start:0,end:prefix.length}:which('inherit'),'reference');
  add('operation',cap.surface.operation!,null,which('name'),'operation');
  for(const s of [which(goal?'role':'rate'),q.spans.value,q.spans.unit])add(role,q.normalizedValue,q.sourceUnit,s);
  if(!goal){
   const capSpan=which('cap'),capitalization=text.slice(capSpan.start,capSpan.end).toLowerCase().startsWith('с ');
   if(!lexical.some(l=>l.kind==='enum'&&l.start===capSpan.start&&l.end===capSpan.end&&
      l.key===(capitalization?'deposit.capitalization.monthly':'deposit.capitalization.none')))return null;
   params[depositCap]=capitalization;add(depositCap,capitalization,null,capSpan);
   add('deposit.monthlyAddition','explicitly_absent',null,which('empty'),'reference');
  }
  const proof=freezeRecognitionValue({operation:'switch_tool' as const,frame:source.frame,target,params,marks});
  issued.set(proof,source);return proof;
 }catch(e){if(e instanceof TypeError||e instanceof RecognitionWorkLimit)return null;throw e;}
}
export type GoalToolSwitch=NonNullable<ReturnType<typeof proveGoalToolSwitch>>;
export function transferGoalInputs(proof:GoalToolSwitch,source:RecognitionExtractionSource,parent:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedGoalToolSwitch(proof,source))return null;
 try{
  const {inherits,own}=definitions[proof.target],cap=recognitionNativeCalculator(proof.target)!;
  if(Object.keys(proof.params).length!==own.length||!own.every(k=>Object.hasOwn(proof.params,k)))return null;
  const params={...proof.params};
  const root=recognitionNativeCalculator('savings_goal')!;
  for(const [to,from] of Object.entries(inherits)){
   const v=parent[from],old=recognitionCalculatorSlot(root.key,root.variant,[from],budget),next=recognitionCalculatorSlot(cap.key,cap.variant,[to],budget);
   if(typeof v!=='string'||!old||!next||old.slot.role!==from||next.slot.role!==to||
    old.slot.type!==next.slot.type||old.slot.unit!==next.slot.unit||old.slot.cadence!==next.slot.cadence||
    old.decode(v)!==next.decode(v))return null;
   params[to]=v;
  }
  validateRecognitionStandaloneCalculatorInput(cap.key,cap.variant,params,budget);
  return params;
 }catch(e){if(e instanceof TypeError||e instanceof RecognitionWorkLimit)return null;throw e;}
}
export const isIssuedGoalToolSwitch=(p:GoalToolSwitch,s:RecognitionExtractionSource)=>isIssuedRecognitionExtractionSource(s)&&issued.get(p)===s;
