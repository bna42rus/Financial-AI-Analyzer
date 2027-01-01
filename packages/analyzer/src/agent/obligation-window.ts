/** Model-selected forward window over saved schedule terms only. Never opens operations
 * or guesses which historic cashflow belongs to an expected future payment. */
import {sourceOccurrences} from '../next/source-literals.ts';
import {obligationOccurrences,type ObligationBook} from '../obligations.ts';
import {assertClosedSchema} from '../closed-schema.ts';
import {assertSameAgentBasis,type AgentBasis,type NewFact} from './facts.ts';
import {resultSummary,type ToolAdapter} from './registry.ts';
type Window={from:string;through:string;view:'summary'|'details'};
type Filter={from?:string;through?:string};
const DAY=86400000;
const date=(s:unknown)=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/u.test(s))throw Error('AGENT_CALENDAR_DATE_REQUIRED');const n=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)throw Error('AGENT_CALENDAR_DATE_REQUIRED');return n;};
const iso=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const day={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},view={type:'string',enum:['summary','details']};
const schema={anyOf:[{type:'object',properties:{view,window:{type:'string',enum:['next_7_days','next_30_days','next_calendar_month']}},required:[],additionalProperties:false},{type:'object',properties:{view,from:day,through:day},required:['from','through'],additionalProperties:false}]};
export function resolveObligationWindow(a:Record<string,unknown>,today:string):Window{
 assertClosedSchema(a,schema);const base=date(today),next=new Date(base);let start=base,end=base+29*DAY;
 if('from'in a){start=date(a.from);end=date(a.through);}
 else if(a.window==='next_7_days')end=base+6*DAY;
 else if(a.window==='next_calendar_month'){next.setUTCDate(1);next.setUTCMonth(next.getUTCMonth()+1);start=next.getTime();next.setUTCMonth(next.getUTCMonth()+1);end=next.getTime()-DAY;}
 if(start<base||end<start||end-start>=366*DAY)throw Error('AGENT_FUTURE_WINDOW_REQUIRED');
 return {from:iso(start),through:iso(end),view:a.view==='details'?'details':'summary'};
}
export function obligationWindowAdapter(basis:AgentBasis,read:()=>Promise<ObligationBook>,today:string,limits:Filter={},optInQuestion?:string):ToolAdapter{
 const narrow={anyOf:schema.anyOf.map(arm=>({...arm,properties:{...arm.properties,view:{type:'string',enum:['summary']},quote:{type:'string',minLength:3,maxLength:320}},required:[...arm.required,'quote']}))};
 const unavailable=(code:string)=>({status:'unavailable' as const,facts:[],warnings:[code]});
 return {descriptor:{id:'obligations.window',version:'1',title:'Будущие платежи за период',description:'По умолчанию сводка по сохранённым графикам за 30 дней с сегодняшнего дня; можно выбрать другое окно или обе даты включительно. Только для сумм и дат отдельных платежей выбери details. Это план до сверки оплат, не долг и не исторические расходы.'+(optInQuestion?' В этом запросе доступна только сводка: quote — точная цитата из вопроса, зачем она нужна.':''),effect:'read',inputSchema:optInQuestion?narrow:schema,outputSchema:resultSummary},
 parse(c,x){assertSameAgentBasis(basis,x.basis);if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');if(optInQuestion){assertClosedSchema(c.args,narrow);const {quote,...rest}=c.args;if(typeof quote!=='string'||sourceOccurrences(quote,optInQuestion).length!==1)throw Error('AGENT_PERSONAL_BASIS_NOT_GROUNDED');return resolveObligationWindow(rest,today);}return resolveObligationWindow(c.args,today);},
 async execute(v){const {from,through,view}=v as Window,period={from,through};
  if((limits.from&&from<limits.from)||(limits.through&&through>limits.through))return unavailable('AGENT_PERIOD_OUTSIDE_SCOPE');
  const book=await read();if(book.generation!==basis.generation)throw Error('AGENT_BASIS_CHANGED');if(book.entries.length>120)return unavailable('AGENT_REGISTER_LIMIT_TOTAL_UNKNOWN');
  const active=book.entries.filter(r=>r.enabled&&r.entry.kind==='mandatory');let rows;
  try{rows=obligationOccurrences(active,from,through,[]);}catch{return unavailable('AGENT_SCHEDULE_PROJECTION_UNAVAILABLE');}
  const certainty=new Map(active.map(r=>[r.id,r.entry.certainty]));
  const fact=(outputKey:string,label:string,value:string,unit:NewFact['unit'],coverage:NewFact['coverage']):NewFact=>({outputKey,label,value,unit,coverage,period,sourceKind:'ledger',meaning:unit==='count'?'observation':'forecast',dependencies:[],sourceRefs:[]});
  const facts=[fact('scheduled_occurrences','Платежей по записям за выбранный период',String(rows.length),'count','exact')];
  const warnings=['AGENT_REGISTERED_SCHEDULE_ONLY','AGENT_PAYMENTS_NOT_RECONCILED',view==='summary'?'AGENT_OBLIGATIONS_SUMMARY':'AGENT_OBLIGATIONS_DETAILS'];
  if(!rows.length){warnings.push(active.length?'AGENT_NO_DUE_IN_WINDOW':'AGENT_NO_RECORDED_OBLIGATIONS');return {status:'ok',facts,warnings};}
  for(const kind of ['confirmed','conditional'] as const){const selected=rows.filter(r=>certainty.get(r.obligationId)===kind);
   if(selected.length)facts.push(fact(kind==='confirmed'?'planned_mandatory_total':'possible_mandatory_total',kind==='confirmed'?'По подтверждённым графикам до сверки оплат':'Отдельно по условным графикам',String(selected.reduce((n,r)=>n+BigInt(r.plannedMinor),0n)),'money','conditional'));}
  if(view==='details'){for(const [i,r] of rows.slice(0,8).entries()){facts.push(fact('planned_line_'+(i+1),'По графику «'+r.label+'» на '+r.dueDate+(certainty.get(r.obligationId)==='conditional'?' (условно)':''),r.plannedMinor,'money','conditional'));}
   if(rows.length>8)warnings.push('AGENT_DETAIL_FIRST_EIGHT_TOTAL_COMPLETE');}
  return {status:'ok',facts,warnings};
 }};
}
