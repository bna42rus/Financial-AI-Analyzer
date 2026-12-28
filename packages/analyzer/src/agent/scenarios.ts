import {assertClosedSchema} from '../closed-schema.ts';
import {deriveReportFact,type Fact} from '../report.ts';
import {resultSummary,type ToolAdapter} from './registry.ts';
import type {AgentFact,NewFact} from './facts.ts';
const operations=['difference','sum','ratio','percentage','multiply','divide'] as const;
type Operation=typeof operations[number];
const ref={type:'string',pattern:'^f[1-9][0-9]{0,3}$'};
/** Caller proves comparability and shared basis for the particular decision.
 * Same currency is not sufficient to compare *income* and *capital*. */
export function scenarioAdapters(comparable:(a:AgentFact,b:AgentFact,op:Operation)=>boolean):ToolAdapter[]{
 return (['compose','compare'] as const).map(mode=>{
  const input={type:'object',properties:{op:{type:'string',enum:mode==='compare'?['difference','ratio']:operations},left:ref,right:ref},required:['op','left','right'],additionalProperties:false};
  return {descriptor:{id:'scenario.'+mode,version:'1',effect:'calculate',title:mode==='compare'?'Сравнение вариантов':'Связанный расчёт',description:'Сопоставить или объединить проверенные факты существующим исполнителем.',inputSchema:input,outputSchema:resultSummary},
   parse(c,x){if(c.bindings.length)throw new TypeError('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,input);
    const left=x.facts.get(x.basis,c.args.left as string),right=x.facts.get(x.basis,c.args.right as string),op=c.args.op as Operation;
    if(left.ref===right.ref||!comparable(left,right,op)||!['money','percent','count','months','days'].includes(left.unit)||!['money','percent','count','months','days'].includes(right.unit))throw new TypeError('AGENT_SCENARIOS_NOT_COMPARABLE');
    if((op==='difference'||op==='sum'||op==='ratio')&&left.unit!==right.unit||(['divide','multiply'] as string[]).includes(op)&&(left.unit==='months'||left.unit==='days'||right.unit==='months'||right.unit==='days'))throw new TypeError('AGENT_BINDING_UNIT');
    return {left,right,op};
   },async execute(raw){
    const {left,right,op}=raw as {left:AgentFact;right:AgentFact;op:Operation};
    if((op==='ratio'||op==='divide')&&right.value==='0')return {status:'unavailable',facts:[],warnings:['AGENT_ZERO_DENOMINATOR']};
    const old=(f:AgentFact):Fact=>({ref:f.ref,label:f.label,value:f.value,display:f.display,unit:['days','months'].includes(f.unit)?'count':f.unit as Fact['unit']});
    const label={difference:'Разница',sum:'Сумма',ratio:'Отношение',percentage:'Доля',multiply:'Произведение',divide:'Частное'}[op];
    const d=deriveReportFact({kind:'derive',operation:op,left:left.ref,right:{ref:right.ref},label},1,[old(left),old(right)]);
    const coverage=left.coverage==='partial'||right.coverage==='partial'?'partial':left.coverage==='conditional'||right.coverage==='conditional'?'conditional':'exact';
    const fact:NewFact={outputKey:'result',label,unit:(op==='difference'||op==='sum')?left.unit:d.unit,value:d.value,sourceKind:'calculation',coverage,dependencies:[left.ref,right.ref],sourceRefs:[...new Set([...left.sourceRefs,...right.sourceRefs])]};
    return {status:coverage==='partial'?'partial':'ok',facts:[fact],warnings:coverage==='partial'?['AGENT_INCOMPLETE_INPUT']:[]};
   }};
 });
}
