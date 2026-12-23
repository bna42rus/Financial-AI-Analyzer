import test from 'node:test';
import assert from 'node:assert/strict';
import {initialSemantics,facet,type Account,type Graph,type Operation,type Kind,type Role} from '../../../packages/finance-core/src/model.ts';
import {reconcile} from '../../../packages/finance-core/src/graph.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {inspectCausalRootSelection,type CausalRootRecipe} from '../src/analyzer-recognition-causal-source-union.ts';
import {observeRecognitionGoalBudget,recognitionGoalBudgetCandidateMetrics,recognitionGoalBudgetCandidateRootId} from '../src/analyzer-recognition-goal-budget-observation.ts';
import {expenseEntityWindowFromPeriod} from '../src/analyzer-recognition-exact-civil-window.ts';
const id=(n:number)=>'313d92c1-eed8-44c1-8c8a-'+String(n).padStart(12,'0');
const work=()=>recognitionWorkBudget(1000,()=>0,65536);
const periods=[{start:'2026-09-01',end:'2026-10-01'},{start:'2026-10-01',end:'2026-11-01'},{start:'2026-11-01',end:'2026-12-01'}];
function inspect(mode:'economic'|'cashflow',extra?:{kind:Kind;role:Role;amount:string}){
 const account:Account={id:id(1),bankId:'test',name:'Synthetic',type:'bank_account',analyticsEnabled:true,defaultVisible:true,loanMode:mode};
 const graph:Graph={accounts:[account],categories:[],operations:[],components:[],links:[],loanMode:mode};
 function add(n:number,kind:Kind,role:Role,amount:string,day:string,decomposition=false){
  const op:Operation={id:id(n),source:{accountId:account.id,operationDate:{precision:'day',date:day},postedDate:null,amountMinor:amount,currency:'RUB',sourceKind:kind,
   merchantText:'Synthetic',description:'Synthetic',bankCategory:'Synthetic',bankRefHmac:null,versions:{}},corrections:{},semantics:initialSemantics(kind,'Test',amount),comment:'',analyticsOverride:'default',decomposition,reviewReasons:[]};
  op.semantics.role=facet(role,'user');graph.operations.push(op);return op;
 }
 for(let i=0;i<3;i++){
  const day=periods[i]!.start,n=10*(i+1);
  add(n,'other','income','100000',day);add(n+1,'purchase','expense','-20000',day);
  const payment=add(n+2,'loan_payment','expense','-12500',day,true);
  for(const [j,{type,amountMinor}] of ([{type:'principal',amountMinor:'-10000'},{type:'interest',amountMinor:'-2500'}] as const).entries()){
   graph.components.push({id:id(n+400+j),transactionId:payment.id,type,amountMinor,role:facet('expense','bank'),category:facet(null,'bank'),subcategory:facet(null,'bank')});
  }
 }
 if(extra)add(60,extra.kind,extra.role,extra.amount,periods[1]!.start);
 const projected=reconcile(graph),rows=projected.operations.map(p=>({...p,classification:graph.operations.find(o=>o.id===p.id)!.semantics,comment:'',
  componentTypes:Object.fromEntries(graph.components.filter(c=>c.transactionId===p.id).map(c=>[c.id,c.type]))}));
 const dataset={state:{accounts:[account],links:projected.links},operations:rows,links:[]} as unknown as Parameters<typeof inspectCausalRootSelection>[0];
 const selections=periods.flatMap((p,i)=>recognitionGoalBudgetCandidateMetrics.map(metric=>{
  const range=expenseEntityWindowFromPeriod(p)!,recipe:CausalRootRecipe={stepId:recognitionGoalBudgetCandidateRootId(i,metric),visible:true,metric,range,
   query:readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric,filter:range})};
  const sel=inspectCausalRootSelection(dataset,graph,recipe,'Europe/Moscow',work());assert.ok(sel);return sel;
 }));
 return {rows,selections};
}
test('economic and cashflow principal populations agree on actual outflow without double counting; observations contain no transaction identities',()=>{
 for(const mode of ['economic','cashflow'] as const){
  const {rows,selections}=inspect(mode),got=observeRecognitionGoalBudget(selections,rows,periods,work());assert.ok(got);
  assert.deepEqual(got.blockers,[]);assert.equal(got.maximumOutflowMinor,'32500');assert.equal(got.months.length,3);
  assert.equal(got.months[0]!.principalMinor,'10000');assert.equal(got.months[0]!.additionalPrincipalMinor,mode==='cashflow'?'0':'10000');
  assert.equal(got.months[0]!.remainingMinor,'67500');assert.equal(JSON.stringify(got).includes(id(10)),false);
 }
});
test('cash withdrawal, real external transfer and unresolved terminal independently prevent a historical expense offer',()=>{
 for(const [kind,role,block] of [['cash_withdrawal','neutral','unattributed_cash_withdrawals'],['transfer_out','expense','external_outgoing_transfers'],['other','unresolved','unresolved_operations']] as const){
  const {rows,selections}=inspect('economic',{kind,role,amount:'-700'}),got=observeRecognitionGoalBudget(selections,rows,periods,work());assert.ok(got);assert.ok(got.blockers.includes(block));
 }
});
test('same sum with altered terminal population, repeated calendar months, missing root, cross-month overlap, or tiny budget cannot substantiate the figure',()=>{
 const {selections,rows}=inspect('economic'),bad=[...selections],s=bad[2]!,t=s.terminals[0]!;
 bad[2]={...s,terminals:[{...t,componentId:'unrelated'},...s.terminals.slice(1)]};
 assert.equal(observeRecognitionGoalBudget(bad,rows,periods,work()),null);
 assert.equal(observeRecognitionGoalBudget(selections,rows,[periods[1]!,periods[1]!,periods[2]!],work()),null);
 assert.equal(observeRecognitionGoalBudget(selections.slice(1),rows,periods,work()),null);
 const overlap=selections.map((root,i)=>i>=4&&i<8?{...root,scopedIds:selections[0]!.scopedIds}:root);
 assert.equal(observeRecognitionGoalBudget(overlap,rows,periods,work()),null);
 assert.equal(observeRecognitionGoalBudget(selections,rows,periods,recognitionWorkBudget(1000,()=>0,1)),null);
});
