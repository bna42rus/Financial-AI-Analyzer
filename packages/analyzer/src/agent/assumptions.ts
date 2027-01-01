import {assertClosedSchema} from '../closed-schema.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {resultSummary,type ToolAdapter} from './registry.ts';
const choices={initialRubles:['Сценарная начальная сумма','money'],principalRubles:['Сценарная сумма размещения','money'],annualRatePercent:['Сценарная годовая ставка','percent'],inflationPercent:['Сценарная инфляция','percent'],
 gainPercent:['Сценарный рост цены','percent'],lossPercent:['Сценарное снижение цены','percent'],months:['Сценарный горизонт','months'],
 monthlyAdditionRubles:['Сценарный взнос в месяц','money'],monthlyIncomeRubles:['Сценарный доход в месяц','money'],
 monthlyExpensesRubles:['Сценарные расходы в месяц','money']} as const;
export function assumptionAdapter():ToolAdapter{
 const fieldForm=(unit:string,pattern:string)=>({type:'object',properties:{field:{type:'string',enum:Object.keys(choices).filter(k=>choices[k as keyof typeof choices][1]===unit)},value:{type:'string',pattern}},required:['field','value'],additionalProperties:false});
 const schema={anyOf:[fieldForm('months','^(?:[1-9]|[1-9][0-9]|[1-5][0-9]{2}|600)$'),fieldForm('percent','^(?:(?:0|[1-9][0-9]{0,2})(?:[.,][0-9]{1,2})?|1000(?:[.,]0{1,2})?)$'),fieldForm('money','^(?:0|[1-9][0-9]{0,10})(?:[.,][0-9]{1,2})?$')]};
 return {descriptor:{id:'scenario.assume',version:'1',title:'Условие для сравнения',description:'Только гипотетический вход: не реальная ставка банка, текущий доход или обещание доходности.',effect:'calculate',inputSchema:schema,outputSchema:resultSummary},
  parse(c){if(c.bindings.length)throw new TypeError('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,schema);
   const fld=c.args.field as keyof typeof choices,[label,unit]=choices[fld],v=c.args.value as string;
   if(unit==='months'&&(!/^[1-9]\d{0,2}$/u.test(v)||Number(v)>600)||unit==='percent'&&BigInt(calculatorRublesMinor(v))>100000n)throw new TypeError('AGENT_ASSUMPTION_OUT_OF_BOUNDS');
   return {fld,unit,label,value:unit==='months'?v:calculatorRublesMinor(v)};},
  async execute(raw){const f=raw as {fld:keyof typeof choices;unit:'money'|'percent'|'months';label:string;value:string};
   return {status:'ok',warnings:['AGENT_HYPOTHETICAL_ONLY'],facts:[{outputKey:'assumption',sourceKind:'assumption',coverage:'conditional',dependencies:[],sourceRefs:[],bindFields:[f.fld],label:f.label,unit:f.unit,value:f.value}]};}};
}
