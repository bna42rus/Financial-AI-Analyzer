import { strict as assert } from 'node:assert';
import test from 'node:test';
import { renderRecognitionPlannedObligationList } from '../src/analyzer-recognition-obligation-list-display.ts';
import { decodeRecognitionPlannedObligationReceipt,inspectRecognitionPlannedObligationStaging,plannedRecognitionObligationDependencyEvidence,
  recognitionPlannedObligationIntent as mode,recognitionPlannedObligationPlaceholder as placeholder,
  recognitionPlannedObligationReady as ready,recognitionPlannedObligationReceiptVersion as version } from '../src/analyzer-recognition-obligation-list-receipt.ts';
import { inspectRecognitionSavedViewStaging } from '../src/analyzer-recognition-saved-view-receipt.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';

const id=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const frame={requestId:id(1),sourceDigest:'f'.repeat(64),basisDigest:'0'.repeat(64)};
const descriptor={version,frame,recipeDigest:'a'.repeat(64)};
const branch={id:'request',status:ready,output:descriptor};
const stage={outcomes:[branch],execution:null,planDigest:null};
const inspect=(actual:unknown,expected:unknown=mode,text:unknown=placeholder)=>inspectRecognitionPlannedObligationStaging(actual,frame,expected,text).status;

test('closed data-free marker only: authenticating C10 and re-opening an owned book are separate',()=>{
  const d=decodeRecognitionPlannedObligationReceipt(descriptor,frame);assert.ok(d);assert.deepEqual(d,descriptor);
  assert.ok(Object.isFrozen(d)&&Object.isFrozen(d.frame));assert.equal(inspect(stage),'marked_planned_obligation');
  assert.equal(inspectRecognitionSavedViewStaging(stage,frame).status,'not_view');
  for(const extra of [{calculation:{ending:'131337'}},{amountMinor:'131337'},{rows:[]},{text:'Аренда'},{selection:{names:['Аренда']}},
    {query:{}},{parent:{head:id(2)}},{plan:{steps:[]}},{displayDigest:'5'.repeat(64)},{scope:{ownerId:'another'}},{frame:{...frame,requestId:id(2)}},
    {frame:{...frame,basisDigest:'7'.repeat(64)}},{frame:{...frame,sourceDigest:'6'.repeat(64)}},{recipeDigest:'b'.repeat(64)+'\n'}]){
    const mutated={...descriptor,...extra};assert.equal(decodeRecognitionPlannedObligationReceipt(mutated,frame),null);
    assert.equal(inspect({...stage,outcomes:[{...branch,output:mutated}]}),'invalid');
  }
  for(const staged of [{...stage,execution:{outputs:[]}},{...stage,planDigest:descriptor.recipeDigest},
    {...stage,outcomes:[{...branch,nodes:[]}]},{...stage,outcomes:[branch,branch]},
    {...stage,outcomes:[{...branch,status:'view_ready'}]},{...stage,outcomes:[{...branch,output:null}]},
    {...stage,outcomes:[{...branch,output:{...descriptor,version:version+'-future'}}]}])assert.equal(inspect(staged),'invalid');
  assert.equal(inspect(stage,mode,'Аренда — 131337 руб.'),'invalid');
  assert.equal(inspect(stage,'other',placeholder),'invalid');
  assert.equal(inspectRecognitionPlannedObligationStaging(stage,frame,undefined,'обычный текст').status,'invalid');
  assert.equal(inspectRecognitionPlannedObligationStaging({outcomes:[{id:'request',status:'view_ready',output:{version:'cashneuro-recognition-saved-view/1'}}]},
    frame,undefined,'обычный текст').status,'not_planned_obligation');
  const accessor={...descriptor};Object.defineProperty(accessor,'recipeDigest',{enumerable:true,get(){throw Error('must not evaluate getter');}});
  assert.equal(decodeRecognitionPlannedObligationReceipt(accessor,frame),null);
});
test('private ordered complete dependency evidence includes exclusion witnesses and keeps an empty list signed in its own domain',()=>{
  const raw=[{id:id(2),revision:'0',role:'display'}, {id:id(8),revision:'9223372036854775807',role:'selector_witness'}];
  const edges=plannedRecognitionObligationDependencyEvidence(raw);assert.ok(edges);assert.deepEqual(edges.plannedObligations.edges,raw);
  assert.notStrictEqual(edges.plannedObligations.edges,raw);assert.ok(Object.isFrozen(edges.plannedObligations.edges[0]));
  const empty=plannedRecognitionObligationDependencyEvidence([]);assert.ok(empty);
  assert.notEqual(recognitionDigest(empty),recognitionDigest({transactions:[],statementFiles:[]}));
  for(const values of [[...raw].reverse(),[raw[0],raw[0]],[{...raw[0],id:id(2).replace('100','AAA')}],
    [{...raw[0],label:'Аренда'}],[{...raw[0],role:'payment_link'}],[{...raw[0],revision:'9223372036854775808'}],
    [{...raw[0],revision:'00'}],Array.from({length:121},(_,i)=>({...raw[0],id:id(i)})),Array(1),Object.assign([...raw],{related:['extra']})]){
    assert.equal(plannedRecognitionObligationDependencyEvidence(values),null);
  }
  const changed=plannedRecognitionObligationDependencyEvidence(raw.slice(0,1));assert.ok(changed);
  assert.notEqual(recognitionDigest(changed),recognitionDigest(edges));
});
test('only ephemeral presentation receives user labels and amounts; saved terms do not assert fact or payment',()=>{
  const text=renderRecognitionPlannedObligationList({kind:'saved_obligation_list',scope:'include',rows:[
    {label:'Аренда',kind:'mandatory',certainty:'conditional',enabled:false,amountMinor:'131337',firstDate:'2026-12-01',repeat:'months',interval:1,endDate:'2027-12-01',dayRule:'end_of_month'},
    {label:'Договор',kind:'income',certainty:'confirmed',enabled:true,amountMinor:'0',firstDate:'2026-12-12',repeat:'once'},
  ]});
  assert.match(text,/сохранено как подтверждённое условие/u);assert.match(text,/Аренда.+1[\s\u00A0]313,37 ₽.+условный план; приостановлено/u);
  assert.match(text,/в последний день месяца/u);assert.match(text,/не сведения об оплате/u);assert.match(text,/разово/u);
  assert.match(renderRecognitionPlannedObligationList({kind:'saved_obligation_list',scope:'all',rows:[]}),/Нет сохранённых записей в выбранной области/u);
  const retained=JSON.stringify(stage);assert.doesNotMatch(retained,/Аренда|131337|313,37|2026-12-01/u);
});
