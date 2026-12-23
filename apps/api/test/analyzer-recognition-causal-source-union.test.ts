import {bindApplicationCausalUnion,applicationCausalUnionCurrent} from '../src/analyzer-recognition-application-causal-source.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {recognitionApplicationCausalUnionView,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
import {inspectProtectedLedgerViewStage,permitsRecognitionProtectedLedgerProfile} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {selectRecognitionApplicationComparisonRoute,selectRecognitionPrivateComparisonRoute} from '../src/analyzer-recognition-private-comparison-route.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {reconcile} from '../../../packages/finance-core/src/graph.ts';
import {facet,initialSemantics,type Account,type Graph,type Operation,type Kind,type Link} from '../../../packages/finance-core/src/model.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionExpenseLoanSource,recognitionExpenseLoanSourcePlanProof} from '../src/analyzer-recognition-expense-loan-source.ts';
import {compileRecognitionPlan,type VerifiedRecognitionNode} from '../src/analyzer-recognition-plan.ts';
import {collectCausalRootRecipes,inspectCausalRootSelection,planCausalManifestAssignments,recognitionCausalSourceUnionProfile,isCurrentCausalSourceUnion,
 verifyCausalSourceUnion,type CausalRootRecipe,type CausalSourceLocation,type CausalManifestPin,type VerifiedCausalSourceUnion} from '../src/analyzer-recognition-causal-source-union.ts';
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
const id=(n:number)=>`9d7eadde-31cc-4641-b94c-${String(n).padStart(12,'0')}`;
const basis={ownerId:'ledger-owner',generation:id(1),chatId:id(2),chatEpoch:id(3),certificate:recognitionDigest(null),causalSourceUnionProfile:recognitionCausalSourceUnionProfile,
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',checkpointHead:null,
 checkpointMac:null,asOf:'2026-12-20T14:00:00.000Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash} satisfies JsonObject;
const sourceText='Рассчитай сумму расходов за октябрь 2026 года; затем рассчитай кредит: сумма кредита: итог отчёта; ставка кредита: 0% годовых; срок кредита: 1 месяц; тип платежей: аннуитет; только итог';
const sourceFrame={requestId:id(4),sourceDigest:recognitionDigest(sourceText),basisDigest:recognitionDigest(basis)};
function issue(){const out=issueRecognitionExtractionSource(sourceFrame,sourceText,{basisDigest:sourceFrame.basisDigest,complete:true,entities:[]},b());assert.equal(out.status,'issued');return out.source;}
const period=(start:string,end:string)=>({field:'period',op:'eq',value:{start,end}});
test('sealed source-derived native Plan includes hidden monetary producer even when only loan result is visible',async()=>{
 const source=issue(),bound=bindRecognitionExpenseLoanSource(source,basis,b());assert.ok(bound);
 const proof=recognitionExpenseLoanSourcePlanProof(bound);assert.ok(proof);
 const {envelope}=await compileRecognitionPlan({...sourceFrame,basis,nodes:bound.nodes,bindings:[bound.binding]},{...proof,current:async()=>true},b());assert.ok(envelope);
 assert.equal(envelope.plan.outputs.length,1);assert.equal(envelope.plan.outputs[0]!.ref,'t2');
 const roots=collectCausalRootRecipes(envelope,b());assert.ok(roots);assert.equal(roots.length,1);assert.equal(roots[0]!.visible,false);assert.equal(roots[0]!.stepId,'t1');
 assert.deepEqual(roots[0]!.range,{from:'2026-10-01',through:'2026-10-31'});
 assert.equal(collectCausalRootRecipes(structuredClone(envelope),b()),null,'copied plan is not a nominal plan');
 const forged={} as VerifiedCausalSourceUnion;const noDb=new Proxy({}, {get(){throw new Error('forged grant must not read DB');}}) as Parameters<typeof isCurrentCausalSourceUnion>[0];assert.equal(await isCurrentCausalSourceUnion(noDb,forged,source,envelope,basis),false);
 assert.equal(await verifyCausalSourceUnion(noDb,basis,source,envelope,{} as Parameters<typeof verifyCausalSourceUnion>[4],{},b()),null,'a fake archive cannot reach any financial SQL');
 // Diagnostic envelopes check graph shape, not independent source authority.
 const visible:VerifiedRecognitionNode={id:'visible-bank',proof:'true',visible:true,action:'compute',subject:'report',operation:'sum',parameters:{'analysis.metric':'income'},
  conditions:{rows:{and:[period('2026-11-01','2026-12-01'),{field:'bank',op:'eq',value:'tbank'}]}},requestedOutputs:['report.total']};
 const inert={...visible,id:'pruned-root',visible:false};
 const stitched=await compileRecognitionPlan({...sourceFrame,basis,nodes:[visible,...bound.nodes,inert],bindings:[bound.binding]},
  {current:async()=>true,verifyNode:async()=>true,verifyBinding:async()=>true},b());assert.ok(stitched.envelope);
 assert.deepEqual(stitched.pruned,['pruned-root']);
 const both=collectCausalRootRecipes(stitched.envelope,b());assert.ok(both);assert.deepEqual(both.map(r=>[r.stepId,r.visible]),[['visible-bank',true],['t1',false]]);
 assert.equal(both[0]!.range.bankId,'tbank');
 const unsupported=await compileRecognitionPlan({...sourceFrame,basis,nodes:[{...visible,requestedOutputs:['result.display']}],bindings:[]},{current:async()=>true,verifyNode:async()=>true,verifyBinding:async()=>true},b());assert.ok(unsupported.envelope);
 assert.equal(collectCausalRootRecipes(unsupported.envelope,b()),null,'unimplemented ledger producers must never be silently skipped');
});
const jan={from:'2024-01-01',through:'2024-01-31'} as const,dec={from:'2023-12-01',through:'2023-12-31'} as const;
const accounts:Account[]=[{id:id(20),bankId:'tbank',name:'Synthetic A',type:'bank_account',analyticsEnabled:true,defaultVisible:true,loanMode:null},
 {id:id(21),bankId:'sber',name:'Synthetic B',type:'bank_account',analyticsEnabled:true,defaultVisible:true,loanMode:null}];
const operation=(n:number,kind:Kind,amount:string,day:string,accountId=id(20)):Operation=>({id:id(n),source:{accountId,operationDate:{precision:'day',date:day},postedDate:null,
 amountMinor:amount,currency:'RUB',sourceKind:kind,merchantText:'Synthetic',description:'Synthetic',bankCategory:'Synthetic',bankRefHmac:null,versions:{}},corrections:{},
 semantics:initialSemantics(kind,'Synthetic',amount),comment:'',analyticsOverride:'default',decomposition:false,reviewReasons:[]});
const link=(n:number,source:Operation,target:Operation,amountMinor:string,kind:Link['kind']='refund'):Link=>({id:id(n),sourceId:source.id,targetId:target.id,sourceComponentId:null,targetComponentId:null,
 kind,amountMinor,status:'confirmed',confidence:100,createdBy:'user'});
function snapshot(operations:Operation[],links:Link[]){
 const graph:Graph={accounts,categories:[],operations,components:[],links,loanMode:'cashflow'},projection=reconcile(graph),dataset={state:{accounts,links:projection.links},
  operations:projection.operations.map(o=>({...o,classification:operations.find(x=>x.id===o.id)!.semantics,comment:''})),links:links.map(l=>({id:l.id,source_id:l.sourceId,target_id:l.targetId}))} as unknown as Parameters<typeof inspectCausalRootSelection>[0];
 return {graph,dataset,projection};
}
const recipe=(stepId:string,range:CausalRootRecipe['range']):CausalRootRecipe=>({stepId,visible:true,metric:'expenses',range,
 query:readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:'expenses',filter:range})});
test('actual terminal graph distinguishes a counted refund from an unchanged purchase and covered zero from an unverified zero',()=>{
 const p=operation(30,'purchase','-10000','2023-12-15',id(21)),r=operation(31,'refund','3000','2024-01-12'),g=snapshot([p,r],[link(40,r,p,'3000')]);
 assert.equal(g.projection.links[0]!.active,true);
 const j=inspectCausalRootSelection(g.dataset,g.graph,recipe('j',{...jan,bankId:'tbank'}),'Europe/Moscow',b()),d=inspectCausalRootSelection(g.dataset,g.graph,recipe('d',{...dec,bankId:'sber'}),'Europe/Moscow',b());
 assert.ok(j&&d);assert.equal(j.sum,'-3000');assert.deepEqual(j.scopedIds,[r.id]);assert.deepEqual(j.contributorIds,[r.id]);assert.deepEqual(j.causalIds,[p.id,r.id]);assert.deepEqual(j.retirementIds,[p.id,r.id]);
 assert.equal(d.sum,'10000');assert.deepEqual(d.causalIds,[p.id]);assert.deepEqual(d.retirementIds,[p.id,r.id]);
 const outgoing=operation(32,'transfer_out','-6000','2024-01-15'),incoming=operation(33,'transfer_in','6000','2023-12-17',id(21));
 outgoing.semantics.role=facet('expense','bank'); // The confirmed transfer neutralizes this terminal.
 const x=snapshot([outgoing,incoming],[link(41,outgoing,incoming,'6000','own_transfer')]);assert.equal(x.projection.links[0]!.active,true);
 const zero=inspectCausalRootSelection(x.dataset,x.graph,recipe('zero',jan),'Europe/Moscow',b());assert.ok(zero);assert.equal(zero.sum,'0');assert.deepEqual(zero.contributorIds,[]);assert.deepEqual(zero.causalIds,[outgoing.id,incoming.id]);assert.deepEqual(zero.retirementIds,[outgoing.id,incoming.id]);
 const unrelated=snapshot([p,r],[{...link(40,r,p,'3000'),status:'rejected'}]),unchanged=inspectCausalRootSelection(unrelated.dataset,unrelated.graph,recipe('d',dec),'Europe/Moscow',b());assert.ok(unchanged);
 assert.deepEqual(unchanged.causalIds,[p.id]);assert.deepEqual(unchanged.retirementIds,[p.id,r.id]);
});
const jKey='scope:2024-01-01/2024-01-31/bank:tbank',dKey='scope:2023-12-01/2023-12-31/bank:sber';
const rootJan={stepId:'j',primaryKey:jKey,scopedIds:[id(31)],causalIds:[id(30),id(31)],retirementIds:[id(30),id(31)]};
const rootDec={stepId:'d',primaryKey:dKey,scopedIds:[id(30)],causalIds:[id(30)],retirementIds:[id(30),id(31)]};
const loc:CausalSourceLocation[]=[{id:id(30),accountId:id(21),day:'2023-12-15',fileIds:[id(60)]},{id:id(31),accountId:id(20),day:'2024-01-12',fileIds:[id(61)]}];
const jPin:CausalManifestPin={key:jKey,range:{...jan,bankId:'tbank'},digest:'a'.repeat(64),fileIds:[id(61)]},dPin:CausalManifestPin={key:dKey,range:{...dec,bankId:'sber'},digest:'b'.repeat(64),fileIds:[id(60)]};
const accountKey='account:'+id(21)+'/2023-12-15',extra:CausalManifestPin={key:accountKey,range:{from:'2023-12-15',through:'2023-12-15'},accountId:id(21),digest:'c'.repeat(64),fileIds:[id(60)]};
test('separate account-day certification only when a causally necessary imported source is outside the primary union',()=>{
 const j=planCausalManifestAssignments([rootJan],loc,[jPin],[],b());assert.ok(j);assert.deepEqual(j.missing,[{key:accountKey,accountId:id(21),day:'2023-12-15'}]);
 const complete=planCausalManifestAssignments([rootJan],loc,[jPin],[extra],b());assert.ok(complete);assert.deepEqual(complete.missing,[]);
 assert.deepEqual(complete.allocated[0]?.sources,[{id:id(30),manifestKey:accountKey},{id:id(31),manifestKey:jKey}]);
 const d=planCausalManifestAssignments([rootDec],loc,[dPin],[],b());assert.ok(d);assert.deepEqual(d.missing,[]);assert.deepEqual(d.statementFiles,[id(60),id(61)]); // retirement peer need not be a certified causal operand
 const both=planCausalManifestAssignments([rootJan,rootDec],loc,[dPin,jPin],[],b());assert.ok(both);assert.deepEqual(both.missing,[]);
 assert.equal(both.allocated[0]?.sources[0]?.manifestKey,dKey); // reuse already independent certified primary
 const repeated=planCausalManifestAssignments([rootJan,{...rootJan,stepId:'hidden-2'}],loc,[jPin],[],b());assert.ok(repeated);assert.equal(repeated.missing.length,1);
 for(const invalid of [{...extra,fileIds:[id(61)]},{...extra,accountId:id(20)}, {...extra,key:'forged'}, {...extra,range:{from:'2023-12-14',through:'2023-12-15'}}])assert.equal(planCausalManifestAssignments([rootJan],loc,[jPin],[invalid],b()),null);
 assert.equal(planCausalManifestAssignments([rootJan],loc,[{...jPin,fileIds:[id(60)]}],[],b()),null,'another certified period cannot substitute a missing primary row');
 assert.equal(planCausalManifestAssignments([rootDec],loc,[dPin],[extra],b()),null,'unrelated unused extra proof rejected');
 assert.equal(planCausalManifestAssignments([{...rootJan,causalIds:[id(31)],retirementIds:[id(30)]}],loc,[jPin],[],b()),null);
 assert.equal(planCausalManifestAssignments([rootJan],loc,[jPin],[],b(1)),null);
});

test('new stock C04 /11 proves qualified original span or full hidden DAG, not ordinary old totals or reader stamps',async()=>{
 const {causalSourceUnionProfile:_,...ordinary}=basis,stamped={...ordinary,protectedLedgerView:recognitionApplicationCausalUnionView,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile};
 function src(text:string,current:JsonObject){const out=issueRecognitionCatalogSource({requestId:id(4),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(current)},text,
  {catalog:{accounts:[],categories:[],counterparties:[]},exactNames:{accounts:new Set(),categories:new Set(),counterparties:new Set()}},b());assert.equal(out.status,'issued');return out.source;}
 const regular='Покажи сумму расходов за январь 2024 года';
 for(const [text,mode] of [['По сверенным выпискам: '+regular,'total'],['По подтверждённым выпискам: Рассчитай сумму доходов за январь 2024 года','total'],[sourceText,'loan'],['Рассчитай сумму расходов за январь 2024 года; затем вычисли 12,5% из результата: итог отчёта; только итог','percentage']] as const){
  const s=src(text,ordinary),candidate=bindApplicationCausalUnion(s,ordinary,b());assert.ok(candidate,text);assert.equal(candidate.mode,mode);assert.equal(applicationCausalUnionCurrent(candidate,ordinary),false);
  assert.equal(selectRecognitionApplicationComparisonRoute(s,ordinary,b()).status,'protected');assert.equal(selectRecognitionPrivateComparisonRoute(s,ordinary,b()).status,'deny');
  const original=src(text,stamped),g=bindApplicationCausalUnion(original,stamped,b());assert.ok(g);assert.equal(applicationCausalUnionCurrent(g,stamped),true);
  const {envelope}=await compileRecognitionPlan({...original.frame,basis:stamped,nodes:g.nodes,bindings:g.bindings},{...g.planProof,current:async()=>true},b());assert.ok(envelope);assert.ok(collectCausalRootRecipes(envelope,b()));
  assert.equal(applicationCausalUnionCurrent({...g},stamped),false);
  const receipt={version:'cashneuro-recognition-protected-ledger-view/11',view:recognitionApplicationCausalUnionView,frame:original.frame,parent:null,proofDigest:'a'.repeat(64),projectionDigest:'b'.repeat(64),transactionsDigest:'c'.repeat(64),statementFilesDigest:'d'.repeat(64)};
  const stage=(output:object)=>({outcomes:[{id:'request',status:'view_ready',output}],execution:null,planDigest:null});
  assert.equal(inspectProtectedLedgerViewStage(stage(receipt),original.frame).status,'protected_view');
  assert.equal(inspectProtectedLedgerViewStage(stage({...receipt,version:'cashneuro-recognition-protected-ledger-view/1'}),original.frame).status,'invalid');
  assert.equal(permitsRecognitionProtectedLedgerProfile(receipt.view,stamped,true,false,false,false,true),true);assert.equal(permitsRecognitionProtectedLedgerProfile(receipt.view,stamped,true,false,false,false,false),false);
 }
 assert.equal(bindApplicationCausalUnion(src(regular,ordinary),ordinary,b()),null);assert.equal(selectRecognitionApplicationComparisonRoute(src(regular,ordinary),ordinary,b()).status,'ordinary');
 for(const text of ['По сверенным выпискам: '+regular+' кроме такси','По сверенным выпискам: Покажи список операций по расходам за январь 2024 года',sourceText+' и ещё сравни банки'])assert.equal(bindApplicationCausalUnion(src(text,ordinary),ordinary,b()),null);
});
