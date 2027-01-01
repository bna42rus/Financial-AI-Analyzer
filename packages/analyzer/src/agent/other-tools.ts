import {assertClosedSchema} from '../closed-schema.ts';
import {sectionFacts} from '../report.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import type {State} from '../next/tasks.ts';
import type {AgentBasis,NewFact} from './facts.ts';
import {assertSameAgentBasis} from './facts.ts';
import {resultSummary,type ToolAdapter} from './registry.ts';
import type {ObligationBook} from '../obligations.ts';
const emptySchema={type:'object',properties:{},required:[],additionalProperties:false};
const reject=(s:string):never=>{throw new TypeError(s);};
export function obligationAdapter(basis:AgentBasis,read:()=>Promise<ObligationBook>):ToolAdapter{
 return {descriptor:{id:'obligations.read',version:'1',title:'Записанные обязательства',description:'До 12 активных сохранённых правил с названиями, первыми датами и частотой. Для общей суммы или дат в конкретном окне используй obligations.window.',effect:'read',inputSchema:emptySchema,outputSchema:resultSummary},
  parse(c,x){assertSameAgentBasis(basis,x.basis);if(c.bindings.length)reject('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,emptySchema);return null;},
  async execute(){const book=await read();if(book.generation!==basis.generation)reject('AGENT_BASIS_CHANGED');
   const active=book.entries.filter(e=>e.enabled&&e.entry.kind==='mandatory');
   if(!active.length)return {status:'ok',facts:[{label:'Число записанных обязательных платежей',outputKey:'recorded_obligation_count',meaning:'observation',unit:'count',value:'0',sourceKind:'ledger',coverage:'exact',dependencies:[],sourceRefs:[]}],warnings:['AGENT_NO_RECORDED_OBLIGATIONS']};
   const facts:NewFact[]=active.slice(0,12).flatMap(({entry:e})=>[
    {meaning:'liability',label:'Сумма по записи: '+e.label,value:calculatorRublesMinor(e.amountRubles),unit:'money',coverage:'conditional',sourceKind:'ledger',dependencies:[],sourceRefs:[]},
    {label:'Первая дата: '+e.label,value:e.firstDate,unit:'date',coverage:'exact',sourceKind:'ledger',dependencies:[],sourceRefs:[]},
    {label:'Периодичность: '+e.label,value:e.repeat==='once'?'Разово':e.repeat==='months'?'Каждые '+e.interval+' мес.':'Каждые '+e.interval+' дн.',unit:'text',coverage:'exact',sourceKind:'ledger',dependencies:[],sourceRefs:[]}]);
   return {status:'partial',facts,warnings:['AGENT_SCHEDULE_NOT_ACTUAL_DEBT',...(active.length>12?['AGENT_TRUNCATED']:[])]};
  }};
}
export function historyAdapter(basis:AgentBasis,state:State):ToolAdapter|null{
 if(state.scope.ownerId!==basis.ownerId||state.scope.chatId!==basis.chatId||state.scope.chatEpoch!==basis.chatEpoch||state.scope.generation!==basis.generation)throw new TypeError('AGENT_BASIS_CHANGED');
 const saved=state.history.filter(s=>s.kind==='read'||s.kind==='calculation').slice(-12);
 if(!saved.length)return null;
 const input={type:'object',properties:{result:{type:'string',enum:saved.map(s=>s.handle)}},required:['result'],additionalProperties:false};
 return {descriptor:{id:'history.read',version:'1',title:'Предыдущий результат',description:'Открывает сохранённый результат этого чата. Исторический результат не является текущим балансом.',effect:'read',inputSchema:input,outputSchema:resultSummary},
  parse(c,x){assertSameAgentBasis(basis,x.basis);if(c.bindings.length)reject('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,input);return c.args.result;},
  async execute(h){const old=saved.find(r=>r.handle===h);if(!old)throw new TypeError('AGENT_HISTORY_UNKNOWN');
   const stale=old.dataRevision!==basis.dataRevision;
   const savedFacts=sectionFacts(old.kind==='calculation'?{index:1,label:'Сохранённый расчёт',calculation:old.result}:
    {index:1,label:'По сохранённым операциям',answer:{mode:'deterministic',text:'',registryVersion:'',query:old.node.query,result:old.result}});
   const facts=savedFacts.slice(0,32).map((f):NewFact=>({...(old.kind==='calculation'?{calculatorKind:old.result.kind}:{}),outputKey:f.ref.slice('s1.'.length),label:f.label,value:f.value,unit:f.unit,...(old.kind==='read'&&old.node.query.filter.from&&old.node.query.filter.through?{period:{from:old.node.query.filter.from,through:old.node.query.filter.through}}:{}),coverage:old.kind==='calculation'?'conditional':'partial',sourceKind:old.kind==='calculation'?'calculation':'ledger',sourceRefs:[],dependencies:[]}));
   return {status:'partial',facts,warnings:[stale?'AGENT_HISTORICAL_REVISION':'AGENT_SAVED_RESULT',...(savedFacts.length>32?['AGENT_TRUNCATED']:[])]};
  }};
}
/** Only the server can mint an offer after normal intent/selection/rights
 * resolution. There is deliberately no function to commit or pay here.
 * Idempotent storage of the preview is the existing backend's responsibility. */
export function proposalAdapter(basis:AgentBasis,prepare:()=>Promise<void>):ToolAdapter{
 return {descriptor:{id:'proposal.prepare',version:'1',title:'Подготовить предложение',description:'Только ранее определённое изменение. Применяется пользователем через обычное подтверждение.',effect:'propose',inputSchema:emptySchema,outputSchema:resultSummary},
  parse(c,x){assertSameAgentBasis(basis,x.basis);if(c.bindings.length)reject('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,emptySchema);return null;},
  async execute(){await prepare();return {status:'ok',facts:[],warnings:['AGENT_USER_CONFIRMATION_REQUIRED']};}};
}
