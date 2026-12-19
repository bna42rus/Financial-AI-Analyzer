import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createPrivateDispatchInspector} from './private-dispatch-preopen.mjs';

const instant='2026-01-02T00:00:00.123456Z';
function fixture(opt={}){
  const job={version:'recognition-private-dispatch/1',journalId:randomUUID(),archiveSha256:'c'.repeat(64),
    archiveAt:'2026-01-01T00:00:00.000Z',offset:'9',targetDatabase:'private_recovery',targetSystemId:'9007199254740993'};
  const {targetDatabase,targetSystemId,...bind}=job, ownerId='opaque-'+randomUUID(), requestId=randomUUID();
  const marker={kind:'unresolved_dispatch',sequence:'10',observedAt:'2026-01-02T00:00:00.124Z',ownerId,requestId,
    step:'assistant_0',fingerprint:'f'.repeat(64),requestState:'unknown',reservationState:'unknown',
    reservedAtoms:'9007199254740993',projectId:'test/synthetic',provider:'cashneuro-analyzer-next/1',
    requestModel:'request-model/v1',quotedModel:'bound-model',dispatchUntil:instant,
    dispatchedAt:instant,projectPeriodStart:instant,anchorAt:instant,budgetPeriodStart:instant,
    requestAnchorAt:instant,requestPeriodStart:instant};
  const events=opt.empty?[]:[marker,{...marker,sequence:'11',requestId:randomUUID(),step:'classification',dispatchUntil:null}];
  const {length}=events, window={...bind,through:String(BigInt(job.offset)+BigInt(length)),tip:'d'.repeat(64),events};
  const seen=new Set(),queries=[];
  let connections=0,heads=0,probes=0,released=0;
  const authority={readCurrentVerifiedHead({challenge}){
    assert.ok(!seen.has(challenge));seen.add(challenge);++heads;
    const {events,...bound}=window,w={...bound,challenge,observedAt:new Date().toISOString()};
    return opt.head?.(w,heads)??w;
  },readVerifiedWindow(){return opt.window?.(structuredClone(window))??structuredClone(window);}};
  const target={connect(){++connections;return {release(){released++;},async query(sql,params=[]){
    queries.push(sql);
    if(sql.includes('pg_control_system()')){
      assert.deepEqual(params,[targetDatabase,targetSystemId,['finance_api','control_api','mail_finance','mail_control']]);
      return {rows:[{ok:!opt.open,db_oid:'100',started:'10.123'}]};
    }
    if(sql.includes('t.tgfoid=p.oid'))return {rows:[{valid:true}]};
    if(sql.includes('commerce.analyzer_request')){
      assert.match(sql,/r\.usage_state='unknown'/u);
      assert.match(sql,/c\.state=\$8 AND c\.reserved_atoms=\$9/u);
      assert.match(sql,/dispatch_until IS NOT DISTINCT FROM \$14/u);
      assert.match(sql,/x\.step<>'classification'/u);
      const e=events[probes++];
      assert.deepEqual(params,[e.ownerId,e.requestId,e.step,e.fingerprint,e.requestState,e.dispatchedAt,e.provider,e.reservationState,
        e.reservedAtoms,e.projectId,e.projectPeriodStart,e.anchorAt,e.budgetPeriodStart,e.dispatchUntil,e.quotedModel,
        e.requestAnchorAt,e.requestPeriodStart,e.requestModel]);
      return {rows:[{ok:opt.missing!==probes}]};
    }
    assert.ok(/^(BEGIN |SET LOCAL |COMMIT$|ROLLBACK$)/u.test(sql));
    return {rows:[]};
  }}}};
  return {inspect:createPrivateDispatchInspector({jobSource:{readMeasuredJob:()=>job},authority,target}),
    counts:()=>({connections,heads,probes,released}),queries};
}
test('an advanced unresolved tombstone and exact held cost are observed but neither dispatch nor reads can open',async()=>{
  const f=fixture();
  assert.deepEqual(await f.inspect(),{policy:'KEEP_CLOSED',allowApplicationRead:false,allowDispatch:false,
    status:'UNRESOLVED_DISPATCH_HOLDS_OBSERVED',checked:2,code:'POSTGRES_DISPATCH_RESTORE_NOT_ATTESTED'});
  assert.deepEqual(f.counts(),{connections:1,heads:2,probes:2,released:1});
  assert.ok(!f.queries.some(q=>/(?:^|;)\s*(INSERT|UPDATE|DELETE|ALTER|GRANT|SET ROLE)\b/u.test(q)));
});
test('unknown journal or incompatible, stale or partial advancement is rejected before connecting',async()=>{
  assert.equal((await createPrivateDispatchInspector({authority:{trusted:true}})()).code,'INDEPENDENT_SOURCE_REQUIRED');
  const corrupt=[
    {head:x=>({...x,version:'recognition-private-erasure/1'})},{head:x=>({...x,challenge:randomUUID()})},
    {head:x=>({...x,observedAt:'2026-01-01T00:00:00.000Z'})},{head:x=>({...x,archiveSha256:'e'.repeat(64)})},
    {window:x=>({...x,events:x.events.slice(1)})},{window:x=>({...x,tip:'e'.repeat(64)})},
    {window:x=>({...x,events:x.events.reverse()})},{window:x=>{x.events[1]={...x.events[0],sequence:'11'};return x;}},
    ...[
      ['kind','released'],['ownerId','some@example.test'],['requestState','completed'],['reservationState','released'],
      ['reservedAtoms','0'],['reservedAtoms',9],['reservedAtoms','1.25'],['quotedModel','raw quote text'],
      ['fingerprint','a'.repeat(64)+'\n'],['dispatchedAt','2026-01-02T00:00:00.123Z'],
      ['requestId','forged'],['step','assistant_3'],['dispatchUntil','unknown'],['observedAt','2026-01-01T00:00:00.000Z'],
    ].map(([k,v])=>({window:x=>{x.events[0][k]=v;return x;}})),
  ];
  for(const opt of corrupt){
    const f=fixture(opt);assert.equal((await f.inspect()).status,'BLOCKED');assert.equal(f.counts().connections,0);
  }
});
test('old archive or partial ledger, unsafe target, or advancing journal cannot be called reconciled',async()=>{
  for(const [opt,code] of [[{missing:1},'UNCERTAIN_DISPATCH_HOLD_MISSING'],
    [{missing:2},'UNCERTAIN_DISPATCH_HOLD_MISSING'],[{open:true},'PRIVATE_TARGET_NOT_CLOSED'],
    [{head:(x,n)=>n===2?{...x,tip:'e'.repeat(64)}:x},'EXTERNAL_HEAD_MOVED']]){
    const f=fixture(opt),r=await f.inspect();assert.equal(r.code,code);assert.equal(r.allowDispatch,false);
    if(opt.missing)assert.ok(f.queries.includes('ROLLBACK'));
  }
  const empty=await fixture({empty:true}).inspect();
  assert.equal(empty.status,'NO_UNRESOLVED_ADVANCES_OBSERVED');assert.equal(empty.allowDispatch,false);
});
