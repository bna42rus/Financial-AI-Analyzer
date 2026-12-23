import {inspectRelationSelection} from '../src/analyzer-recognition-application-relation-selection.ts';
import {facet,type Graph,type Operation,type Kind} from '../../../packages/finance-core/src/model.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindApplicationRelationSelection,currentApplicationRelationSelection} from '../src/analyzer-recognition-relation-selection-source.ts';
import {recognitionApplicationRelationSelectionView,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
import {inspectProtectedLedgerViewStage,permitsRecognitionProtectedLedgerProfile} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {selectRecognitionApplicationComparisonRoute,selectRecognitionPrivateComparisonRoute} from '../src/analyzer-recognition-private-comparison-route.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
const basis={ownerId:'ledger-owner',generation:'same-generation',chatId:'same-chat',chatEpoch:'same-epoch',certificate:recognitionDigest(null),
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',checkpointHead:null,
 checkpointMac:null,asOf:'2026-12-20T14:00:00.000Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const stamped={...basis,protectedLedgerView:recognitionApplicationRelationSelectionView,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile};
function issue(text:string,current:JsonObject=basis){const source=issueRecognitionCatalogSource({requestId:'same-request',basisDigest:recognitionDigest(current),sourceDigest:recognitionDigest(text)},text,
 {catalog:{accounts:[],categories:[],counterparties:[]},exactNames:{accounts:new Set(),categories:new Set(),counterparties:new Set()}},b());assert.equal(source.status,'issued');return source.source;}
test('explicit physical union admits relation-specific sources only, not a financial contribution or command',()=>{
 for(const [text,kind,kinds] of [['Покажи список покупок и возвратов за январь 2024 года','purchase_refund',['purchase','refund']],
  ['Список возвратов и покупок за январь 2024 года','purchase_refund',['purchase','refund']],['Выведи список банковских переводов за январь 2024 года','bank_transfer',['transfer_in','transfer_out','own_transfer']],
  ['Список переводов за январь 2024 года','bank_transfer',['transfer_in','transfer_out','own_transfer']]] as const){
  const s=issue(text),p=bindApplicationRelationSelection(s,basis,b());assert.ok(p,text);assert.equal(p.kind,kind);assert.deepEqual(p.kinds,kinds);
  assert.deepEqual(p.period,{start:'2024-01-01',end:'2024-02-01'});assert.equal(p.node.parameters?.['analysis.metric'],'operation_count');
  assert.equal(currentApplicationRelationSelection(p,s,basis),false);assert.equal(selectRecognitionPrivateComparisonRoute(s,basis,b()).status,'deny');
  assert.equal(selectRecognitionApplicationComparisonRoute(s,basis,b()).status,'protected');
  const source=issue(text,stamped),g=bindApplicationRelationSelection(source,stamped,b());assert.ok(g);assert.equal(currentApplicationRelationSelection(g,source,stamped),true);
  assert.equal(currentApplicationRelationSelection({...g},source,stamped),false);retireRecognitionExtractionSource(source);assert.equal(currentApplicationRelationSelection(g,source,stamped),false);
 }
 for(const s of ['Список расходных операций за январь 2024 года','Список покупок и покупок за январь 2024 года','Список возвратов за январь 2024 года','Список покупок и возвратов за январь 2024 года кроме такси',
  'Свяжи покупки и возвраты за январь 2024 года','Список переводов по банку «Т-Банк» за январь 2024 года','Список переводов за январь 2027 года'])assert.equal(bindApplicationRelationSelection(issue(s),basis,b()),null,s);
 const source=issue('Список переводов за январь 2024 года',stamped);assert.equal(bindApplicationRelationSelection(source,stamped,b(1)),null);
 const receipt={version:'cashneuro-recognition-protected-ledger-view/10',view:recognitionApplicationRelationSelectionView,frame:source.frame,parent:null,proofDigest:'a'.repeat(64),projectionDigest:'b'.repeat(64),transactionsDigest:'c'.repeat(64),statementFilesDigest:'d'.repeat(64)};
 const stage=(output:object)=>({outcomes:[{id:'request',status:'view_ready',output}],execution:null,planDigest:null});
 assert.equal(inspectProtectedLedgerViewStage(stage(receipt),source.frame).status,'protected_view');
 assert.equal(inspectProtectedLedgerViewStage(stage({...receipt,version:'cashneuro-recognition-protected-ledger-view/9'}),source.frame).status,'invalid');
 assert.equal(permitsRecognitionProtectedLedgerProfile(receipt.view,stamped,true,false,false,false,true),true);assert.equal(permitsRecognitionProtectedLedgerProfile(receipt.view,stamped,true,false,false,false,false),false);
});

test('physical operands retain exact identity, direction, account, whole kinds and no hidden third row',()=>{
 const id=(n:number)=>`9d7eadde-31cc-4641-b94c-${String(n).padStart(12,'0')}`;
 const day={precision:'day' as const,date:'2024-01-03'};
 const op=(n:number,kind:Kind,amountMinor:string,accountId=id(20),bankCounterpartyId=id(21)):Operation=>({
  id:id(n),source:{accountId,operationDate:day,postedDate:day,amountMinor,currency:'RUB',sourceKind:kind,merchantText:'Одинаковая подпись',description:'Учебный источник',bankCategory:'Учебная',bankRefHmac:null,versions:{}},bankCounterpartyId,
  corrections:{},semantics:{kind:facet(kind),role:facet(kind==='purchase'?'expense':'unresolved'),category:facet(null),subcategory:facet(null),merchant:facet('Одинаковая подпись'),counterparty:facet(null)},comment:'',analyticsOverride:'default',decomposition:false,reviewReasons:[]});
 const query=(operations:Operation[],kind:'purchase_refund'|'bank_transfer',links:Graph['links']=[])=>{
  const source=issue(kind==='purchase_refund'?'Список покупок и возвратов за январь 2024 года':'Список банковских переводов за январь 2024 года',stamped),grant=bindApplicationRelationSelection(source,stamped,b());assert.ok(grant);
  const graph={operations,links} as Graph,dataset={state:{accounts:[{id:id(20)},{id:id(22)}]},operations:operations.map(o=>({id:o.id,date:o.source.operationDate,amountMinor:o.source.amountMinor,accountId:o.source.accountId,classification:o.semantics}))} as unknown as Parameters<typeof inspectRelationSelection>[0];
  return inspectRelationSelection(dataset,graph,grant,{from:'2024-01-01',through:'2024-01-31'},'Europe/Moscow',b());
 };
 const purchase=op(1,'purchase','-10000'),refund=op(2,'refund','2000'),transfer=op(3,'transfer_out','-2000'),another=op(4,'transfer_out','-3000');
 assert.deepEqual(query([purchase,refund],'purchase_refund')?.selected,[id(1),id(2)]);
 assert.equal(query([purchase,refund,op(5,'purchase','-12')],'purchase_refund'),null);
 assert.equal(query([purchase,{...refund,decomposition:true}],'purchase_refund'),null);
 assert.equal(query([purchase,refund],'purchase_refund',[{sourceId:refund.id,targetId:purchase.id,status:'confirmed'} as Graph['links'][number]]),null);
 assert.deepEqual(query([transfer,another],'bank_transfer')?.selected,[id(3),id(4)]);
 for(const row of [op(4,'transfer_out','-3000',id(22)),op(4,'transfer_out','-3000',id(20),id(23)),op(4,'transfer_in','3000'),op(4,'own_transfer','-3000'),{...another,bankCounterpartyId:undefined}])assert.equal(query([transfer,row],'bank_transfer'),null);
});
