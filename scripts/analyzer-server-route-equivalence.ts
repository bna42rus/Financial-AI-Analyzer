/** Owner-approved PUBLIC SYNTHETIC alternative proof, not an observed model
 * route nor a change to the original fixture/acceptance-route classifier. */
import {isDeepStrictEqual as equal} from 'node:util';
const fixture='94ecf6058c2c00cf1d34d2684fd05fea9c42bffce81e1310dcd3f2a3b0c286dd';
const rule='standard-ledger-exact-server/1';
const cases:Record<string,[string|null,string|null,boolean,number[]]>={
 'food-bank-threshold-base-t01':['100001',null,false,[1]],'food-bank-threshold-spoken-t01':['100001',null,true,[1]],
 'food-bank-threshold-structural-t01':['100001',null,true,[1]],'food-bank-threshold-boundary-t01':['240001',null,true,[]],
 'food-bank-upper-strict-t01':[null,'239999',true,[]],'food-bank-upper-inclusive-t01':[null,'240000',true,[1]],
 'food-bank-lower-inclusive-t01':['240000',null,true,[1]],'food-bank-equality-t01':['240000','240000',true,[1]]};
const scope=(k:string,food:string)=>{
 const [lo,hi,purchase]=cases[k]!;
 return {name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',options:{},filter:{
  from:'2026-10-01',through:'2026-10-31',categoryIds:[food],bankId:'tbank',amountBasis:'absolute_operation',
  ...(lo?{amountFrom:lo}:{}),...(hi?{amountThrough:hi}:{}),...(purchase?{kind:'purchase'}:{})}};
};
export function equivalentFoodEvidence(sha:string,name:string){
 if(sha!==fixture||!Object.hasOwn(cases,name))return null;
 return {rule,originalRouteOk:false,originalRoute:'weak',observed:'server',scope:scope(name,'root:expense:Продукты'),
  selection:cases[name]![3],totalMinor:cases[name]![3].length?'240000':'0',review:'local_grammar',journalEntries:0,providerDispatches:0,reservations:0,workspaceUnchanged:true};
}
export function verifyServerEquivalence(sha:string,name:string,expected:string,row:any,original?:Original){
 if(row?.routeEquivalence?.rule==='cashneuro-source-conditions/1')return !!original&&expected===original.route&&verifyConditions(sha,name,row,original);
 const wanted=equivalentFoodEvidence(sha,name);
 return !!wanted&&expected==='weak'&&row?.actualRoute==='server'&&row.calls===0&&row.inputTokens===0&&row.outputTokens===0&&
  (row.spentAtoms??row.simulatedSpentAtoms)==='0'&&row.heldAtoms==='0'&&equal(row.routeEquivalence,wanted);
}
export function observeServerEquivalence(sha:string,name:string,turn:{route:string;status:string},reply:any,receipt:any,verdict:{actualRoute:string;statusOk:boolean;checks:unknown[]},observed:{categoryId:string;labels:number[]|undefined;dispatches:number;billing:unknown[];unchanged:boolean}){
 const wanted=equivalentFoodEvidence(sha,name);
 if(!wanted||turn.route!=='weak'||turn.status!=='completed'||!verdict.statusOk||verdict.checks.length||verdict.actualRoute!=='server'||
  reply?.result?.status!=='completed'||reply?.result?.replayed===true||reply?.answer?.proposal!==undefined||
  !equal(receipt?.calls,[])||receipt?.result?.timings?.route!=='server'||receipt?.result?.timings?.reviewDecision!=='local_grammar'||!equal(receipt?.result?.timings?.calls,[])||
  observed.dispatches!==0||!equal(observed.billing,[])||!observed.unchanged||!observed.categoryId||
  !equal(reply.answer?.query,scope(name,observed.categoryId))||!equal(observed.labels,wanted.selection)||reply.answer?.analysis?.value!==wanted.totalMinor)return null;
 return wanted;
}

/** In these pinned public synthetic fixtures the original route remains
 * visible; acceptance of a different observed route requires exact independent
 * observations for EVERY original predicate, a complete source witness and a
 * matching model/billing journal. Never apply to another test corpus. */
const conditionFixtures=new Set(['2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb','c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1','fe55bbc39632d92dfab968341a9d4ffb28dfb815501a12a9d8fb035fcc3f5e79','94ecf6058c2c00cf1d34d2684fd05fea9c42bffce81e1310dcd3f2a3b0c286dd']);
type Original={route:string;status:string;text:string;checks:readonly {id:string;op:string;path:string;value?:unknown}[]};
function conditionKind(sha:string,name:string){
 if(!conditionFixtures.has(sha))return null;
 if(sha==='2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb'){
  if(name==='deposit-free-edit-and-compare-t04')return 'saved_pair_metric_v1';
  if(name==='alternative-free-numbered-t01'||name==='alternative-free-unnumbered-t01')return 'fresh_operand_terms_v1';
 }
 return name==='deposit-free-edit-and-compare-t02'?'source_calculator_edits_v1':name.startsWith('goal-')&&name.endsWith('-t01')?'source_goal_roles_v1':null;
}
function exactPredicates(turn:Original,values:unknown[]){
 return values.length===turn.checks.length&&turn.checks.every((c,i)=>{
  const v=values[i];
  return c.op==='length'?Number.isSafeInteger(v)&&v===c.value:c.op==='eq'?equal(v,c.value):c.op==='absent'?v===null:c.op==='contains'?typeof v==='string'&&typeof c.value==='string'&&v.includes(c.value):false;
 });
}
function verifyConditions(sha:string,name:string,row:any,turn?:Original){
 const kind=conditionKind(sha,name),p=row.routeEquivalence;
 return !!kind&&turn&&p?.rule==='cashneuro-source-conditions/1'&&turn.route===p.originalRoute&&['weak','weak_review'].includes(turn.route)&&p.case===name&&p.fixture===sha
  &&p.conditionProof===kind&&p.originalRouteOk===false&&p.status===turn.status&&p.actualRoute===row.actualRoute
  &&['server','weak_one'].includes(p.actualRoute)&&p.calls===row.calls&&p.calls===(p.actualRoute==='server'?0:1)&&p.calls===p.dispatches
  &&p.calls===p.journalEntries&&p.calls===p.reservations&&p.review===(p.calls?'server_proof':'local_grammar')
  &&p.spent===(row.spentAtoms??row.simulatedSpentAtoms)&&p.held===row.heldAtoms&&p.held==='0'&&(p.calls?BigInt(p.spent)>0n:p.spent==='0')
  &&p.workspaceUnchanged===true&&p.noWrite===true&&Array.isArray(p.values)&&exactPredicates(turn,p.values);
}
export function observeConditionEquivalence(sha:string,name:string,turn:Original,reply:any,receipt:any,verdict:{actualRoute:string;routeOk:boolean;statusOk:boolean;checks:unknown[]},dispatches:number,billing:any[],unchanged:boolean){
 const kind=conditionKind(sha,name),tm=receipt?.result?.timings;
 if(!kind||verdict.routeOk||!verdict.statusOk||verdict.checks.length||reply?.result?.replayed!==false||reply.answer?.proposal!==undefined||!unchanged||tm?.conditionProof!==kind||!Array.isArray(receipt.calls)||billing.some(b=>b.state!=='settled'))return null;
 const spent=billing.reduce((a,b)=>a+BigInt(b.spent),0n).toString();
 const values=turn.checks.map(c=>{let v=reply;for(const k of c.path.split('.'))v=v!=null&&Object.hasOwn(v,k)?v[k]:undefined;return c.op==='length'&&Array.isArray(v)?v.length:c.op==='absent'?(v===undefined?null:'present'):v;});
 const proof={rule:'cashneuro-source-conditions/1',conditionProof:kind,case:name,fixture:sha,originalRoute:turn.route,originalRouteOk:false,actualRoute:verdict.actualRoute,status:reply.result.status,
  noWrite:true,workspaceUnchanged:unchanged,review:tm.reviewDecision,calls:billing.length,reservations:billing.length,dispatches,journalEntries:receipt.calls.length,held:'0',spent,values};
 return verifyConditions(sha,name,{routeEquivalence:proof,actualRoute:verdict.actualRoute,calls:billing.length,spentAtoms:spent,heldAtoms:'0'},turn)?proof:null;
}
