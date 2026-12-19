import { strict as assert } from 'node:assert';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { Obligation, ObligationEntry } from '../../../packages/analyzer/src/obligations.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { materializeRecognitionPlannedObligationList, matchesRecognitionPlannedObligationLineage } from '../src/analyzer-recognition-obligation-list-lineage.ts';
import type { PlannedObligationBookRead } from '../src/analyzer-recognition-obligation-list-lineage.ts';
import { proveRecognitionPlannedObligationSource, verifyRecognitionPlannedObligationSource, verifyRecognitionPlannedObligationTask } from '../src/analyzer-recognition-obligation-list-source.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
const uuid=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const pin={ownerId:'user-example',chatId:uuid(1),chatEpoch:uuid(2),generation:uuid(3),dataRevision:'18',accessRevision:'8',erasureRevision:'6',
  globalRevision:0,globalSnapshotDigest:'b'.repeat(64),timezone:'Europe/Moscow'};
const basis:JsonObject={...pin,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalScope:'unfiltered'};
const head='Покажи сохранённые обязательства', label1='Связь 1', label2='Аренда', label3='Резерв';
function attemptSource(text:string, ownBasis:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
  const frame={requestId:uuid(4),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(ownBasis)};
  return issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
}
function src(text:string, ownBasis:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
  const v=attemptSource(text,ownBasis,entities);assert.equal(v.status,'issued',text);return v.source;
}
function proof(text:string,ownBasis=basis){const source=src(text,ownBasis),p=proveRecognitionPlannedObligationSource(source,ownBasis,b());
  assert.ok(p,text);return {p,source};}
function row(n:number,label:string, enabled=true, rest:Partial<ObligationEntry>={}):Obligation{
  return {id:uuid(n),revision:'0',enabled,entry:{label,kind:'mandatory',certainty:'confirmed',amountRubles:'120.25',firstDate:'2026-12-01',repeat:'once',...rest}};
}
const rows=[row(10,label1),row(11,label2,false,{repeat:'months',interval:1,endDate:'2027-12-01',dayRule:'anchor',certainty:'conditional'}),row(12,label3,true,{kind:'savings',amountRubles:'1001'})];
const book=(entries=rows):PlannedObligationBookRead=>({complete:true,pin:{...pin},book:{generation:pin.generation,entries}});

test('closed C04 operation: one planned list read, no period, compute, effect, history, actuals, bindings or Ref',async()=>{
  for(const [text,scope,names] of [[`${head}.`,'all',[]],[`Перечисли все сохраненные обязательства.`, 'all',[]],
    [`Выведи реестр обязательств: «${label1}», и "${label2}".`, 'include',[label1,label2]],
    [`Какие у меня сохраненные обязательства кроме «${label2}»; только по плану?`,'exclude',[label2]]] as const){
    const {p,source}=proof(text);
    assert.deepEqual(p.selection,{scope,names,settlementMode:'planned'});
    assert.equal(p.node.operation,'obligation_list');assert.equal(p.node.action,'read');assert.equal(p.node.subject,'obligation');
    assert.deepEqual(p.expectedTask.parameters,{'calendar.registrySelection':{'analysis.scope':scope,'analysis.names':names,'analysis.settlementMode':'planned'}});
    assert.ok(verifyRecognitionPlannedObligationTask(p,source,basis,structuredClone(p.expectedTask)));
    const g=await compileRecognitionPlan({...p.frame,basis,nodes:[p.node],bindings:[]},{current:async()=>true,verifyBinding:async()=>false,
      verifyNode:async(n,d,f)=>d.adapter==='registry'&&!d.internal&&f.sourceDigest===p.frame.sourceDigest&&
        f.basisDigest===p.frame.basisDigest&&isDeepStrictEqual(n,p.node)&&verifyRecognitionPlannedObligationTask(p,source,f.basis,p.expectedTask)},b());
    assert.ok(g.envelope);const plan=g.envelope;
    assert.deepEqual(plan.plan.steps,[{id:'obligation-list',action:'read',source:'exec:read:obligation:obligation_list',inputs:p.expectedTask.parameters}]);
    assert.deepEqual(plan.plan.outputs,[{ref:'obligation-list',output:recognitionResultKey}]);
    assert.deepEqual(recognitionStepDescriptor(plan,plan.plan.steps[0]!).outputs,[{key:recognitionResultKey,type:'display_result',reference:false}]);
  }
});
test('whole original UTF-16 roles and named selectors do not turn quote text, period or scope into capabilities',()=>{
  const text=' \tПокажи сохранённые обязательства кроме «Аренда (дом) 🏡» и “Счёт 7”; только по плану?  ',{p,source}=proof(text);
  assert.equal(p.selection.scope,'exclude');
  assert.deepEqual([p.roles.action,p.roles.subject,p.roles.selector!,p.roles.planned!,...p.roles.names.flatMap(n=>[n.quoteSpan,n.valueSpan])]
    .map(s=>text.slice(s.start,s.end)),['Покажи','сохранённые обязательства','кроме','только по плану','«Аренда (дом) 🏡»','Аренда (дом) 🏡','“Счёт 7”','Счёт 7']);
  for(const text of ['Покажи ближайшие обязательные платежи по известным графикам','Какие выплаты предстоят через две недели?',
    'Какие платежи повторяются по выписке?', 'Покажи предыдущий ответ об обязательствах','Покажи обязательства',
    `${head} с 2026-12-01 по 2026-12-31`,`${head} и сверь с фактическими платежами`,`${head} только за неделю`,
    `${head} и оплати их`,`${head} в счёте «Аренда»`,`${head} кроме Аренды`,`${head} кроме`,`${head} только`,
    `${head} кроме «Аренда» и внеси «Резерв»`,`${head}: «Аренда», кроме «Резерв»`,`${head}: «Аренда» и "аренда"`,`${head}: «Аренда»,`,
    `${head}: «Аренда` ,`${head}: « "Аренда" »`,`${head.slice(0,-1)}\u200bа`,`${head}\n`,`${head}；только по плану`]){
    const s=attemptSource(text);assert.equal(s.status==='issued'?proveRecognitionPlannedObligationSource(s.source,basis,b()):null,null,text);
  }
  const collision=src(`${head} «${label2}»`,basis,[{name:label2,role:'account',id:uuid(99)}]);
  assert.equal(proveRecognitionPlannedObligationSource(collision,basis,b()),null);
  assert.equal(proveRecognitionPlannedObligationSource(source,basis,b(1)),null);
  assert.equal(verifyRecognitionPlannedObligationTask(p,source,basis,{...p.expectedTask,operation:'obligation_reconcile'}),false);
  assert.equal(verifyRecognitionPlannedObligationTask(p,source,basis,{...p.expectedTask,conditions:{rows:{junk:true}}}),false);
  assert.equal(verifyRecognitionPlannedObligationSource(structuredClone(p),source,basis),false);
  assert.equal(verifyRecognitionPlannedObligationSource(p,structuredClone(source),basis),false);
  retireRecognitionExtractionSource(source);assert.equal(verifyRecognitionPlannedObligationSource(p,source,basis),false);
});
test('complete owned read preserves paused/conditional planned terms, exact RUB minor units and only the applicable private witness edges',()=>{
  const {p,source}=proof(`${head} кроме «${label2}»`);
  const data=materializeRecognitionPlannedObligationList(p,source,basis,book(),b());assert.ok(data);
  assert.deepEqual(data.display,{kind:'saved_obligation_list',scope:'exclude',rows:[
    {label:label1,kind:'mandatory',certainty:'confirmed',enabled:true,amountMinor:'12025',firstDate:'2026-12-01',repeat:'once'},
    {label:label3,kind:'savings',certainty:'confirmed',enabled:true,amountMinor:'100100',firstDate:'2026-12-01',repeat:'once'},
  ]});
  assert.deepEqual(data.lineage.edges,[{id:uuid(10),revision:'0',role:'display'},{id:uuid(11),revision:'0',role:'selector_witness'},{id:uuid(12),revision:'0',role:'display'}]);
  assert.equal(data.lineage.displayDigest,recognitionDigest(data.display));
  const display=JSON.stringify(data.display),privateLineage=JSON.stringify(data.lineage);
  assert.ok(!display.includes(uuid(11))&&!display.includes(label2)&&!privateLineage.includes(label2)&&!privateLineage.includes('12025'));
  const i=proof(`${head} только «${label2}»`),included=materializeRecognitionPlannedObligationList(i.p,i.source,basis,book(),b());
  assert.ok(included);assert.deepEqual(included.display.rows,[{label:label2,kind:'mandatory',certainty:'conditional',enabled:false,amountMinor:'12025',firstDate:'2026-12-01',repeat:'months',interval:1,endDate:'2027-12-01',dayRule:'anchor'}]);
  assert.deepEqual(included.lineage.edges,[{id:uuid(11),revision:'0',role:'display'}]);
  const all=proof(head),empty=materializeRecognitionPlannedObligationList(all.p,all.source,basis,book([]),b());
  assert.ok(empty);assert.deepEqual(empty.display.rows,[]);assert.deepEqual(empty.lineage.edges,[]);
});
test('no label fallback, stale/foreign/incomplete/oversized book, manipulated lineage or id@0 workspace ABA',()=>{
  const {p,source}=proof(`${head} кроме «${label2}»`),read=book(),data=materializeRecognitionPlannedObligationList(p,source,basis,read,b());
  assert.ok(data);assert.equal(matchesRecognitionPlannedObligationLineage(structuredClone(data.lineage),p,source,basis,read,b()),true);
  const badPins=[{ownerId:'foreign'},{chatId:uuid(70)},{chatEpoch:uuid(71)},{accessRevision:'9'},{erasureRevision:'7'},{dataRevision:'19'},
    {generation:uuid(72)},{globalRevision:2},{globalSnapshotDigest:'c'.repeat(64)},{timezone:'UTC'}];
  for(const change of badPins){const stale={...read,pin:{...read.pin,...change}};assert.equal(materializeRecognitionPlannedObligationList(p,source,basis,stale,b()),null);}
  for(const items of [[],[rows[0]!],[...rows,row(40,'АРЕНДА')],[...rows,row(10,'Другой')],
    Array.from({length:121},(_,i)=>row(100+i,`Специальное имя ${i}`)),[...rows.slice(0,2),{...rows[2]!,revision:'9223372036854775808'}],
    [...rows,{...row(45,'Не читаем'),entry:{...rows[0]!.entry,label:'Не читаем',firstDate:'2026-02-31'}}]])assert.equal(materializeRecognitionPlannedObligationList(p,source,basis,book(items),b()),null);
  assert.equal(materializeRecognitionPlannedObligationList(p,source,basis,{...read,complete:false} as unknown as PlannedObligationBookRead,b()),null);
  assert.equal(materializeRecognitionPlannedObligationList(p,source,basis,{...read,book:{...read.book,settlements:[{fake:true}]}} as unknown as PlannedObligationBookRead,b()),null);
  const next=book(rows.map(r=>r.id===uuid(11)?{...r,revision:'1'}:r));
  assert.equal(matchesRecognitionPlannedObligationLineage(data.lineage,p,source,basis,next,b()),false);
  const replacement=book(rows.map(r=>r.id===uuid(11)?{...r,id:uuid(20)}:r));
  assert.equal(matchesRecognitionPlannedObligationLineage(data.lineage,p,source,basis,replacement,b()),false);
  assert.equal(matchesRecognitionPlannedObligationLineage({...data.lineage,edges:data.lineage.edges.filter(x=>x.role!=='selector_witness')},p,source,basis,read,b()),false);
  assert.equal(matchesRecognitionPlannedObligationLineage({...data.lineage,displayDigest:'c'.repeat(64)},p,source,basis,read,b()),false);
  // Redelivered id@0 and identical label/terms do not evade the workspace ABA check.
  const recreated={...read,pin:{...read.pin,dataRevision:'19'}};
  assert.equal(matchesRecognitionPlannedObligationLineage(data.lineage,p,source,basis,recreated,b()),false);
  const successor={...basis,dataRevision:'19'},s=proof(`${head} кроме «${label2}»`,successor);
  assert.ok(materializeRecognitionPlannedObligationList(s.p,s.source,successor,recreated,b()));
  assert.equal(matchesRecognitionPlannedObligationLineage(data.lineage,s.p,s.source,successor,recreated,b()),false);
  const restricted={...basis,globalScope:'restricted'};assert.equal(proveRecognitionPlannedObligationSource(src(head,restricted),restricted,b()),null);
  assert.equal(materializeRecognitionPlannedObligationList(p,source,basis,read,b(1)),null);
});
