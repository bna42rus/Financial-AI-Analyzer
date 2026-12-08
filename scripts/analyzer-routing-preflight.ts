import {assertRoutingChatCapacity} from './analyzer-live-chat-slots.ts';
import {routingChatCount} from './analyzer-live-cases.ts';

type Post=(path:string,body:unknown)=>Promise<any>;
type ProjectBudget={spentAtoms:string;heldAtoms:string;limitAtoms:string};

export async function verifyRoutingSession(get:(path:string)=>Promise<any>,login:unknown,authorizedEmail:string){
 if((login as {status?:string}|null)?.status!=='authenticated')throw Error('ROUTING_LOGIN_NOT_AUTHENTICATED');
 const session=await get('/session');
 if(typeof session?.email!=='string'||session.email.toLowerCase()!==authorizedEmail.toLowerCase())
  throw Error('ROUTING_ACCOUNT_MISMATCH');
 if(session.scope!=='active'||!Array.isArray(session.capabilities)||!session.capabilities.includes('finance'))
  throw Error('ROUTING_FINANCE_ACCESS_REQUIRED');
 return session.email as string;
}

export type RoutingDataSet='empty_workspace'|'standard_ledger';
export type StandardRoutingSeal={dataSet:'standard_ledger';generation:string;revision:string;workspaceTotal:20;labels:string[];sealSha256:string};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;
export function verifiedStandardRoutingSeal(workspace:any,state:any):StandardRoutingSeal{
 const seal=state?.syntheticAcceptance;
 if(state?.syntheticStrongEligible!==true||!seal||seal.dataSet!=='standard_ledger'||seal.workspaceTotal!==20||workspace.workspaceTotal!==20||
   seal.generation!==workspace.generation||seal.revision!==workspace.revision||!Array.isArray(seal.labels)||seal.labels.length!==20||
   seal.labels.some((id:unknown)=>typeof id!=='string'||!uuid.test(id))||new Set(seal.labels).size!==20||
   typeof seal.sealSha256!=='string'||!/^[a-f0-9]{64}$/u.test(seal.sealSha256))throw Error('ROUTING_STANDARD_SEAL_REQUIRED');
 return seal;
}
export async function assertUnchangedRoutingWorkspace(post:Post,summary:any,seal:StandardRoutingSeal|undefined){
 const workspace=await post('/finance/operations-page',{limit:1});
 if(workspace.generation!==summary.generation||workspace.revision!==summary.revision||workspace.workspaceTotal!==(seal?20:0))
  throw Error('ROUTING_WORKSPACE_CHANGED');
 if(seal){
  const current=verifiedStandardRoutingSeal(workspace,await post('/finance/analyzer-state',{}));
  if(current.sealSha256!==seal.sealSha256||current.labels.some((id,i)=>id!==seal.labels[i]))throw Error('ROUTING_WORKSPACE_CHANGED');
 }
}
export async function inspectRoutingWorkspace(post:Post,budget:ProjectBudget,chatCount:number=routingChatCount,dataSet:RoutingDataSet='empty_workspace'){
 const workspace=await post('/finance/operations-page',{limit:1});
 if(dataSet==='empty_workspace'&&workspace.workspaceTotal!==0)throw Error('ROUTING_EMPTY_TEST_WORKSPACE_REQUIRED');
 if(dataSet!=='empty_workspace'&&dataSet!=='standard_ledger')throw Error('ROUTING_DATASET_INVALID');
 if(BigInt(budget.heldAtoms)!==0n)throw Error('AI_COST_RECONCILIATION_REQUIRED');
 const summary=await post('/finance/summary',{compact:true});
 const state=await post('/finance/analyzer-state',{});
 if(!state.assistantProtocol||!state.taskProtocol||state.providerAvailable!==true)throw Error('ROUTING_PROVIDER_UNAVAILABLE');
 if(!state.customerBudget||state.customerBudget.remaining+state.customerBudget.extra<=0||
  BigInt(budget.spentAtoms)>=BigInt(budget.limitAtoms))throw Error('ROUTING_AI_BUDGET_EXHAUSTED');
 assertRoutingChatCapacity(state,chatCount);
 if(workspace.generation!==summary.generation||workspace.revision!==summary.revision)throw Error('ROUTING_WORKSPACE_CHANGED');
 const food=Array.isArray(summary.categories)?summary.categories.filter((cat:any)=>cat.name?.trim().toLowerCase()==='продукты'):[];
 if(food.length!==1||food[0].hidden||!['expense','both'].includes(food[0].role))throw Error('ROUTING_FOOD_CATEGORY_REQUIRED');
 const context=await post('/finance/analyzer-context',{generation:summary.generation});
 if(!context.filter||Object.keys(context.filter).length>0)throw Error('ROUTING_ACTIVE_GLOBAL_FILTERS');
 const seal=dataSet==='standard_ledger'?verifiedStandardRoutingSeal(workspace,state):undefined;
 return {summary,state,context,seal};
}
