import {assertClosedSchema} from '../closed-schema.ts';
import {deriveReportFact,type Fact} from '../report.ts';
import {resultSummary,type ToolAdapter} from './registry.ts';
import {meaning,type AgentFact,type NewFact,type AgentFacts,type AgentBasis} from './facts.ts';
const operations=['difference','sum','ratio','percentage','multiply','divide'] as const;
type Operation=typeof operations[number];
const ref={type:'string',pattern:'^f[1-9][0-9]{0,3}$'};
// Comparability is structural. Matching labels or equal ruble values are not proof.
export function provenRelation(a:AgentFact,b:AgentFact,op:Operation){
 if(a.ref===b.ref||!['money','percent','count','months','days'].includes(a.unit)||a.unit!==b.unit||a.coverage==='unknown'||b.coverage==='unknown'||meaning(a)!==meaning(b))return false;
 if(a.sourceKind==='calculation'&&b.sourceKind==='calculation'&&a.comparisonKey&&a.comparisonKey===b.comparisonKey&&a.coverage===b.coverage)return op==='difference'||op==='ratio'&&BigInt(b.value)>0n;
 if(!a.period||!b.period||a.period.from!==b.period.from||a.period.through!==b.period.through)return false;
 if(a.sourceKind!=='ledger'||b.sourceKind!=='ledger')return false;
 if(a.wholeRef===b.ref&&a.method==='group_sum'&&b.method==='sum')return op==='ratio'&&BigInt(b.value)>0n;
 if(a.wholeRef&&a.wholeRef===b.wholeRef&&a.method==='group_sum'&&b.method==='group_sum')return op==='sum'||op==='difference'||op==='ratio'&&BigInt(b.value)>0n;
 return false;
}
// A projection of the SAME admission predicate the runtime enforces. Give a
// bounded signature, not thousands of repeated JSON branches. Operands must
// have the relationship identified by wholeRef or the same scenarioFamily.
const portionBase=(a:AgentFact)=>a.unit==='money'&&a.sourceKind==='ledger'&&!!a.period&&!!a.direction&&['sum','group_sum'].includes(a.method??'');
const portionRate=(a:AgentFact)=>a.unit==='percent'&&a.sourceKind==='user'&&a.outputKey==='stated_percentage';
export function currentDerivation(id:string,facts:readonly AgentFact[]){
 const enumOf=(s:Iterable<string>)=>({type:'string',enum:[...new Set(s)]});const shape=(props:Record<string,unknown>)=>({type:'object',additionalProperties:false,required:Object.keys(props),properties:props});
 if(id==='scenario.portion'){const base=facts.filter(portionBase).map(x=>x.ref),percent=facts.filter(portionRate).map(x=>x.ref);return base.length&&percent.length?shape({base:enumOf(base),percent:enumOf(percent)}):null;}
 if(id!=='scenario.compose'&&id!=='scenario.compare')return;
 const ops=id==='scenario.compare'?['difference','ratio'] as const:['sum','difference','ratio'] as const;
 // Emit only actual compatible triples, not a Cartesian product. A bounded
 // menu of proved pairs is a convenience, never evidence that other facts
 // or operations do not exist. The runtime repeats comparison and unit checks.
 let overflow=false;const knownLeft=new Set<string>(),knownRight=new Set<string>(),knownOps=new Set<string>();
 const grouped=new Map<string,{ops:string[];left:string[];right:string[]}>();
 for(const op of ops)for(const a of facts){
  const all=facts.filter(b=>provenRelation(a,b,op)).map(x=>x.ref);if(!all.length)continue;knownLeft.add(a.ref);all.forEach(r=>knownRight.add(r));knownOps.add(op);if(all.length>24)overflow=true;const right=all.slice(0,24);
  const k=JSON.stringify([op,right]);let group=grouped.get(k);if(!group){if(grouped.size>=18){overflow=true;continue;}group={ops:[op],left:[],right};grouped.set(k,group);}if(group.left.length<24)group.left.push(a.ref);else overflow=true;
 }
 // Validators still test the actual triple; a display cap must not make an eligible operand unreachable.
 if(overflow)return shape({op:enumOf(knownOps),left:enumOf(knownLeft),right:enumOf(knownRight)});
 const forms=[...grouped.values()].map(v=>shape({op:enumOf(v.ops),left:enumOf(v.left),right:enumOf(v.right)}));return forms.length>1?{anyOf:forms}:forms[0]??null;
}
/** Caller proves comparability and shared basis for the particular decision.
 * Same currency is not sufficient to compare *income* and *capital*. */
export function portionAdapter():ToolAdapter{
 const schema={type:'object',additionalProperties:false,required:['base','percent'],properties:{base:ref,percent:ref}};
 return {descriptor:{id:'scenario.portion',version:'1',title:'Процент от суммы',description:'Посчитать часть подтверждённой суммы по указанному пользователем проценту. Это величина изменения, не новый остаток и не фактическая операция.',effect:'calculate',inputSchema:schema,outputSchema:resultSummary},
  parse(c,x){assertClosedSchema(c.args,schema);if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');
   const a=x.facts.get(x.basis,c.args.base as string),p=x.facts.get(x.basis,c.args.percent as string);
   if(!portionBase(a)||!portionRate(p))throw Error('AGENT_PERCENT_BASIS_INVALID');return {a,p};},
  async execute(raw){const {a,p}=raw as {a:AgentFact;p:AgentFact};
   const values:Fact[]=[{ref:a.ref,value:a.value,display:a.display,label:a.label,unit:'money'},{ref:p.ref,value:p.value,display:p.display,label:p.label,unit:'percent'}];
   const result=deriveReportFact({kind:'derive',operation:'percentage',left:a.ref,right:{ref:p.ref},label:'Доля от суммы'},1,values).value;
   return {status:a.coverage==='partial'?'partial':'ok',facts:[{outputKey:'portion_amount',label:'Доля от суммы: '+a.label,value:String(result),unit:'money',method:'percentage',meaning:'forecast',sourceKind:'calculation',coverage:a.coverage==='partial'?'partial':'conditional',period:a.period,dependencies:[a.ref,p.ref],sourceRefs:[]}],warnings:[]};}
 };
}
export function scenarioAdapters(comparable:(a:AgentFact,b:AgentFact,op:Operation)=>boolean):ToolAdapter[]{
 return (['compose','compare'] as const).map(mode=>{
  const input={type:'object',properties:{op:{type:'string',enum:mode==='compare'?['difference','ratio']:operations},left:ref,right:ref},required:['op','left','right'],additionalProperties:false};
  return {descriptor:{id:'scenario.'+mode,version:'1',effect:'calculate',title:mode==='compare'?'Сравнение вариантов':'Связанный расчёт',description:'Результат по двум совместимым ссылкам. ratio: левое / правое в процентах; для доли группы справа её wholeRef. difference: левое минус правое. Несовместимые основания не вычисляются.',inputSchema:input,outputSchema:resultSummary},
   parse(c,x){if(c.bindings.length)throw new TypeError('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,input);
    const left=x.facts.get(x.basis,c.args.left as string),right=x.facts.get(x.basis,c.args.right as string),op=c.args.op as Operation;
    if(left.ref===right.ref||!comparable(left,right,op)||!['money','percent','count','months','days'].includes(left.unit)||!['money','percent','count','months','days'].includes(right.unit))throw new TypeError('AGENT_SCENARIOS_NOT_COMPARABLE');
    if((op==='difference'||op==='sum'||op==='ratio')&&left.unit!==right.unit||(['divide','multiply'] as string[]).includes(op)&&(left.unit==='months'||left.unit==='days'||right.unit==='months'||right.unit==='days'))throw new TypeError('AGENT_BINDING_UNIT');
    return {left,right,op};
   },async execute(raw){
    const {left,right,op}=raw as {left:AgentFact;right:AgentFact;op:Operation};
    if((op==='ratio'||op==='divide')&&right.value==='0')return {status:'unavailable',facts:[],warnings:['AGENT_ZERO_DENOMINATOR']};
    const old=(f:AgentFact):Fact=>({ref:f.ref,label:f.label,value:f.value,display:f.display,unit:['days','months'].includes(f.unit)?'count':f.unit as Fact['unit']});
    const label={difference:'Разница',sum:'Сумма',ratio:'Отношение, %',percentage:'Доля',multiply:'Произведение',divide:'Частное'}[op];
    const d=deriveReportFact({kind:'derive',operation:op,left:left.ref,right:{ref:right.ref},label},1,[old(left),old(right)]);
    const coverage=left.coverage==='partial'||right.coverage==='partial'?'partial':left.coverage==='conditional'||right.coverage==='conditional'?'conditional':'exact';
    const roleLabel=label+': '+left.label+({ratio:' / ',difference:' минус ',sum:' плюс ',percentage:' × ',multiply:' × ',divide:' / '}[op])+right.label;
    const fact:NewFact={outputKey:'result',method:op,label:roleLabel.slice(0,160),...(left.period&&right.period&&left.period.from===right.period.from&&left.period.through===right.period.through?{period:left.period}:{}),unit:(op==='difference'||op==='sum')?left.unit:d.unit,value:d.value,sourceKind:'calculation',coverage,dependencies:[left.ref,right.ref],sourceRefs:[...new Set([...left.sourceRefs,...right.sourceRefs])]};
    return {status:coverage==='partial'?'partial':'ok',facts:[fact],warnings:coverage==='partial'?['AGENT_INCOMPLETE_INPUT']:[]};
   }};
 });
}

// Build one explicitly hypothetical variant on a single authorized monthly
// cashflow result. The adapter numbers matched observations within that one
// result (no raw category ID). Never join by label, amount or another period.
export function monthlyExpenseOption(book:AgentFacts,basis:AgentBasis,rows:readonly AgentFact[],goal:AgentFact){
 const money=(f:AgentFact)=>f.sourceKind==='ledger'&&f.unit==='money'&&f.meaning==='flow'&&['exact','partial'].includes(f.coverage);
 const base=rows.find(f=>f.outputKey==='monthly_net_flow'&&f.method==='mean'&&money(f));
 if(!base?.period||goal.outputKey!=='target_contribution'||goal.unit!=='money'||goal.sourceKind!=='calculation'||goal.meaning!=='forecast')return [];
 const same=(f:AgentFact)=>money(f)&&f.period?.from===base.period!.from&&f.period?.through===base.period!.through&&f.scopeLabel===base.scopeLabel;
 const pairs=rows.flatMap(avg=>{
  if(!same(avg)||avg.method!=='mean'||!/^adjustable_mean_[0-9]+$/u.test(avg.outputKey??''))return [];
  const mins=rows.filter(v=>same(v)&&v.method==='minimum'&&v.outputKey===avg.outputKey!.replace('_mean_','_min_'));
  if(mins.length!==1||BigInt(mins[0]!.value)<0n||BigInt(avg.value)<=BigInt(mins[0]!.value))return [];
  return [{avg,min:mins[0]!,delta:BigInt(avg.value)-BigInt(mins[0]!.value)}];
 }).sort((a,b)=>a.delta===b.delta?0:a.delta>b.delta?-1:1);
 const pick=pairs[0];if(!pick)return [];
 const category=pick.avg.label.replace(/^Средний расход за месяц: /u,'');if(!category||category.length>75)return [];
 const flow=BigInt(base.value)+pick.delta,gap=BigInt(goal.value)-flow;
 if([flow,gap,pick.delta].some(n=>(n<0n?-n:n).toString().length>32))return [];
 const dependencies=[base.ref,pick.avg.ref,pick.min.ref];
 const common={unit:'money' as const,coverage:'conditional' as const,meaning:'forecast' as const,sourceKind:'calculation' as const,method:'modelled' as const,period:base.period,sourceRefs:[],dependencies};
 const fresh=book.addBatch(basis,[
  {...common,label:'Если расходы «'+category+'» снизятся со среднего до наблюдаемого минимума: экономия в месяц',outputKey:'conditional_monthly_saving',value:String(pick.delta)},
  {...common,label:'Остаток в месяц в этом сценарии при прочих равных',outputKey:'conditional_adjusted_surplus',value:String(flow)},
  {...common,label:gap>=0n?'Недостаёт до нужного взноса в месяц при этом сценарии':'Превышение нужного месячного взноса при этом сценарии',outputKey:gap>=0n?'conditional_monthly_shortfall':'conditional_monthly_headroom',value:String(gap<0n?-gap:gap),dependencies:[...dependencies,goal.ref]}
 ]);
 return [base,...fresh];
}

// Reclassify *only* as an offered, unadopted recurring scenario input. A
// sample can be partial; that does not turn it into a pledge or a stock.
export function contributionOptions(book:AgentFacts,basis:AgentBasis,visible:readonly AgentFact[]){
 const options:AgentFact[]=[];
 for(const f of visible){
  if(options.length>=8)break;
  if(f.sourceKind!=='ledger'||!f.period||f.unit!=='money'||f.meaning!=='flow'||!['partial','exact'].includes(f.coverage)||BigInt(f.value)<=0n)continue;
  const definition=f.outputKey==='monthly_net_flow'&&f.method==='mean'?'среднему':f.outputKey==='monthly_net_flow_minimum'&&f.method==='minimum'?'минимальному':undefined;if(!definition)continue;
  const key='conditional_monthly_contribution';
  const old=book.list(basis).find(x=>x.outputKey===key&&x.dependencies.length===1&&x.dependencies[0]===f.ref);
  options.push(old??book.get(basis,book.add(basis,{label:'Если взнос в месяц равен '+definition+' наблюдаемому потоку',outputKey:key,value:f.value,unit:'money',sourceKind:'calculation',coverage:'conditional',meaning:'forecast',method:'modelled',period:f.period,bindFields:['monthlyAdditionRubles'],dependencies:[f.ref],sourceRefs:[]})));
 }
 return options;
}
