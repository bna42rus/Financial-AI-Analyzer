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
export function verifyServerEquivalence(sha:string,name:string,expected:string,row:any){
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
