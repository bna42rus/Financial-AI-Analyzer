import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createPrivateErasureInspector} from './private-erasure-preopen.mjs';
import {recognitionOperatorReport} from '../check-recognition-release-preflight.mjs';
function setup(opt={}) {
  const offset='9007199254740993', binding={version:'recognition-private-erasure/1',journalId:randomUUID(),
    archiveSha256:'c'.repeat(64),archiveAt:'2026-01-01T00:00:00.000Z',offset};
  const job={...binding,targetDatabase:'restore_x',targetSystemId:'18446744073709551614'};
  const ownerId=randomUUID(),generation=randomUUID(),chatId=randomUUID(),chatEpoch=randomUUID(),messageId=randomUUID();
  const events=[{kind:'owner_deleted',ownerId:randomUUID()},{kind:'generation_retired',ownerId:randomUUID(),generation:randomUUID(),currentGeneration:randomUUID()},
    {kind:'chat_deleted',ownerId,generation,chatId:randomUUID(),chatEpoch:randomUUID()},
    {kind:'message_deleted',ownerId,generation,chatId,chatEpoch,messageId,erasureRevision:'12'}]
    .slice(0,opt.n??4).map((e,i)=>({...e,sequence:String(BigInt(offset)+BigInt(i+1)),erasedAt:'2026-01-02T00:00:00.000Z'}));
  const window={...binding,through:String(BigInt(offset)+BigInt(events.length)),tip:'d'.repeat(64),events};
  const log=[],challenges=new Set();
  let heads=0,connections=0,closed=0;
  const target={connect(){++connections;return {release(){log.push('release');},async query(sql,params=[]){
    log.push(sql);
    if(sql.includes('pg_control_system()')){
      assert.deepEqual(params,[job.targetDatabase,job.targetSystemId,['finance_api','control_api','mail_finance','mail_control']]);
      assert.match(sql,/listen_addresses'\)=''/u); assert.match(sql,/pg_stat_activity/u);
      return {rows:[{ok:++closed!==(opt.openAt??0),db_oid:connections===2 && opt.recreated?'101':'100',started:'10.123'}]};
    }
    if(sql.includes('t.tgfoid=p.oid'))return {rows:[{valid:!opt.brokenACL}]};
    if(sql.startsWith('SELECT ARRAY(SELECT DISTINCT'))return {rows:[{r0:opt.overflow?Array(129).fill(messageId):[messageId],r1:[],r2:[],r3:[]}]};
    if(sql.includes('=ANY($2::uuid[])'))return {rows:[{ok:!opt.movedChild}]};
    if(sql.startsWith('SELECT'))return {rows:[{ok:!(opt.badScopeAt===connections && params.includes(messageId))}]};
    if(!['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY','SET LOCAL search_path = pg_catalog','SET LOCAL row_security = off',"SET LOCAL statement_timeout = '15s'","SET LOCAL lock_timeout = '2s'",'COMMIT','ROLLBACK'].includes(sql))assert.fail('unexpected SQL');
    return {rows:[]};
  }}}};
  const authority={readCurrentVerifiedHead({challenge}) {
    assert.ok(!challenges.has(challenge));challenges.add(challenge);++heads;
    const {events,...bound}=window;
    return opt.head?.({...bound,challenge,observedAt:new Date().toISOString()},heads)??{...bound,challenge,observedAt:new Date().toISOString()};
  },readVerifiedWindow(){return opt.window?opt.window(structuredClone(window)):structuredClone(window);}};
  return {prepare:createPrivateErasureInspector({target,authority,jobSource:{readMeasuredJob:()=>opt.job?.({...job})??job}}),
    status:()=>({heads,connections,closed}),log};
}
test('exact contiguous four-level external window measures actual scope twice, never grants or dispatches',async()=>{
  const f=setup(),baseline=await f.prepare();assert.equal(baseline.status,'ERASURE_BASELINE_OBSERVED');
  const result=await baseline.inspectApplied();assert.deepEqual(result,{allowApplicationRead:false,allowDispatch:false,policy:'KEEP_CLOSED',
    status:'ERASURE_POSTCONDITIONS_OBSERVED',checked:4,code:'POSTGRES_ERASURE_RESTORE_NOT_ATTESTED'});
  assert.equal((await baseline.inspectApplied()).code,'BASELINE_CONSUMED');
  assert.deepEqual(f.status(),{heads:2,connections:2,closed:4});
  assert.equal(f.log.filter(v=>v==='COMMIT').length,4);
  assert.ok(!f.log.some(v=>/(?:^|;)\s*(GRANT|ALTER|DELETE|UPDATE|INSERT|TRUNCATE)\b/u.test(v)));
  // Run the real release gate against the strongest *synthetic* inspector
  // result and all current source pins. Neither positive private readback nor
  // an asserted local restore result is authority to open the application.
  const sourcePins=files=>files.map(file=>({file,matches:true}));
  const exactSource={expectedSha:'1'.repeat(40),head:'1'.repeat(40),tree:'2'.repeat(40),clean:true,packageStatus:'match',
    contractPins:sourcePins(['implementation-manifest.json','registry-v11.json','model-prompt-v11.md','semantic.schema.json',
      'plan.schema.json','request-byte-policy.json']),
    bootPins:sourcePins(['main','server','analyzer-next-config','analyzer-recognition-application-startup','analyzer-recognition-local-composition',
      'analyzer-recognition-local-policy','analyzer-recognition-deterministic-runtime'].map(file=>'apps/api/src/'+file+'.ts'))};
  const undecorated=recognitionOperatorReport(exactSource);
  const asserted=recognitionOperatorReport({...exactSource,privateErasureReadback:result,restoreFromBackup:'PASS'});
  assert.deepEqual(asserted,undecorated);
  assert.ok(asserted.contractPins.every(pin=>pin.matches)&&asserted.bootPins.every(pin=>pin.matches));
  assert.equal(asserted.git.expectedMatch,true);
  assert.equal(asserted.package.status,'match');
  assert.equal(asserted.decision,'BLOCKED');
  assert.equal(asserted.deploymentAuthorized,false);
  assert.equal(asserted.deployed,false);
  assert.equal(asserted.paidCalls,0);
  assert.ok(asserted.blockers.includes('RECOGNITION_RUNTIME_TEST_ONLY'));
  assert.ok(asserted.blockers.includes('POSTGRES_ERASURE_RESTORE_NOT_ATTESTED'));
});
test('raw reported attestation, missing independently pinned job or stale head cannot reach a DB',async()=>{
  assert.equal((await createPrivateErasureInspector({authority:{trusted:true,journal:{},mac:'f'.repeat(64)}})()).code,'INDEPENDENT_SOURCE_REQUIRED');
  for(const opt of [
    {job:x=>({...x,version:'v2'})},{job:x=>({...x,targetSystemId:'0'})},{job:x=>({...x,archiveSha256:x.archiveSha256+'\n'})},
    ...['version','journalId','archiveSha256','archiveAt','offset','challenge','observedAt','tip'].map(key=>({head:x=>({...x,[key]:'bad'})})),
    {head:x=>({...x,observedAt:'2026-01-02T00:00:00.000Z'})},{head:x=>({...x,through:'9007199254740992'})},
    {head:x=>({...x,through:'9007199254741300'})},{head:x=>({...x,through:'9223372036854775808'})},
  ]) {const f=setup(opt);assert.equal((await f.prepare()).status,'BLOCKED');assert.equal(f.status().connections,0);}
});
test('truncated, swapped, duplicate, malformed and unsupported entries cannot become a baseline',async()=>{
  const fns=[w=>({...w,offset:'0'}),w=>({...w,tip:'e'.repeat(64)}),w=>({...w,events:w.events.slice(1)}),
    w=>({...w,events:w.events.reverse()}),w=>{delete w.events[0];return w;},w=>{w.events[1]={...w.events[0],sequence:w.events[1].sequence};return w;},
    ...['ownerId','generation','chatId','chatEpoch','messageId','erasureRevision','sequence','erasedAt','kind'].map(k=>w=>{w.events[3][k]='wrong';return w;}),
    w=>{w.events[3].erasureRevision='0';return w;},w=>{w.events[1].currentGeneration=w.events[1].generation;return w;},
    w=>{w.events[3].erasedAt=w.archiveAt;return w;},w=>{w.events[2].privateData='unwanted';return w;},
    w=>{Object.defineProperty(w.events[3],'ownerId',{get(){throw new Error('must not evaluate');},enumerable:true});return w;}
  ];
  for(const window of fns){const f=setup({window});assert.equal((await f.prepare()).status,'BLOCKED');assert.equal(f.status().connections,0);}
});
test('open target, changed ACL, partial replay, wrong preimage, recreated target or advancing external tip refuse',async()=>{
  for(const [opt,code] of [[{openAt:1},'PRIVATE_TARGET_NOT_CLOSED'],[{brokenACL:true},'ERASURE_WRITER_ACL_CHANGED'],
    [{badScopeAt:1},'ERASURE_PREIMAGE_MISSING'],[{openAt:4},'PRIVATE_TARGET_NOT_CLOSED'],[{badScopeAt:2},'ERASURE_POSTCONDITION_MISSING'],
    [{overflow:true},'CHAT_CHILDREN_UNMEASURED'],[{movedChild:true},'ERASURE_POSTCONDITION_MISSING'],
    [{recreated:true},'TARGET_INCARNATION_CHANGED'],[{head:(x,n)=>n===2?{...x,tip:'f'.repeat(64)}:x},'EXTERNAL_HEAD_MOVED'],
    [{head:(x,n)=>n===2?{...x,through:String(BigInt(x.through)+1n)}:x},'EXTERNAL_HEAD_MOVED']]) {
    const f=setup(opt),b=await f.prepare(),r=b.inspectApplied?await b.inspectApplied():b;
    assert.equal(r.code,code);assert.equal(r.policy,'KEEP_CLOSED');assert.equal(r.allowApplicationRead,false);
    if(opt.badScopeAt)assert.ok(f.log.includes('ROLLBACK'));
  }
});
test('empty interval requires an independently measured head; success remains non-authorizing',async()=>{
  const b=await setup({n:0}).prepare();assert.equal((await b.inspectApplied()).checked,0);
  const c=await setup({n:0,window:()=>({trusted:true,events:[]})}).prepare();assert.equal(c.status,'BLOCKED');
});
