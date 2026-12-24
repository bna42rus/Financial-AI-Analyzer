import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createPrivateStatementSourceInspector,readStatementSourceRetirements} from './private-statement-source-preopen.mjs';

function fixture(opts={}){
  const job={version:'recognition-private-statement-source/1',journalId:randomUUID(),archiveSha256:'c'.repeat(64),
    archiveAt:'2026-01-01T00:00:00.000Z',offset:'9007199254740993',targetDatabase:'private_recovery',targetSystemId:'9007199254740995'};
  const {targetDatabase,targetSystemId,...bind}=job;
  const event={kind:'source_receipt_retired',sequence:'9007199254740994',retiredAt:'2026-01-02T00:00:00.000Z',
    ownerId:'opaque-'+randomUUID(),generation:randomUUID(),fileId:randomUUID(),receiptDigest:'f'.repeat(64)};
  const {receiptDigest,...file}=event,events=opts.empty?[]:[event,{...file,kind:'source_file_retired',sequence:'9007199254740995',fileId:randomUUID()}];
  const window={...bind,through:String(BigInt(job.offset)+BigInt(events.length)),tip:'d'.repeat(64),events};
  const challenges=new Set(),queries=[];let heads=0,connections=0,closed=0,probes=0,released=0;
  const authority={readCurrentVerifiedHead({challenge}){
    assert.ok(!challenges.has(challenge));challenges.add(challenge);++heads;
    const {events,...bound}=window,w={...bound,challenge,observedAt:new Date().toISOString()};
    return opts.head?.(w,heads)??w;
  },readVerifiedWindow(){return opts.window?.(structuredClone(window))??structuredClone(window);}};
  const target={connect(){++connections;return {release(){++released;},async query(sql,params=[]){
    queries.push(sql);
    if(sql.includes('pg_control_system()')){
      ++closed;assert.deepEqual(params,[targetDatabase,targetSystemId,['finance_api','control_api','mail_finance','mail_control']]);
      assert.match(sql,/current_setting\('listen_addresses'\)=''/u);
      return {rows:[{ok:opts.openAt!==closed,db_oid:opts.changedAt===closed?'101':'100',started:'10.123'}]};
    }
    if(sql.includes('t.tgfoid=p.oid'))return {rows:[{valid:!opts.badAcl}]};
    if(sql.includes('finance.statement_source_operation_grant')){
      ++probes;assert.match(sql,/NOT EXISTS \(SELECT FROM finance.statement_source_operation_grant\)/u);
      assert.match(sql,/\(a\.user_id,a\.generation,a\.file_id\)=\(m\.owner_id,m\.generation,m\.file_id\)/u);
      assert.match(sql,/m\.receipt_digest IS NULL OR/u);
      assert.match(sql,/sha256\(convert_to\(a\.receipt_mac,'UTF8'\)\)/u);
      assert.deepEqual(JSON.parse(params[0]),events.map(e=>({owner_id:e.ownerId,generation:e.generation,file_id:e.fileId,
        receipt_digest:e.kind==='source_receipt_retired'?e.receiptDigest:null})));
      return {rows:[{grants_retired:!opts.grantsRemain,receipts_retired:!opts.receiptsRemain}]};
    }
    assert.ok(/^(BEGIN |SET LOCAL |COMMIT$|ROLLBACK$)/u.test(sql));
    return {rows:[]};
  }}}};
  return {inspect:createPrivateStatementSourceInspector({jobSource:{readMeasuredJob:()=>job},authority,target}),
    counts:()=>({heads,connections,closed,probes,released}),queries};
}
test('exact receipt and file retirement scopes are checked in one closed snapshot; no authority to open',async()=>{
  const f=fixture(),r=await f.inspect();
  assert.deepEqual(r,{policy:'KEEP_CLOSED',allowApplicationRead:false,allowDispatch:false,
    status:'SOURCE_RETIREMENT_POSTCONDITIONS_OBSERVED',checked:2,code:'POSTGRES_STATEMENT_SOURCE_RESTORE_NOT_ATTESTED'});
  assert.deepEqual(f.counts(),{heads:2,connections:1,closed:2,probes:1,released:1});
  assert.ok(!f.queries.some(q=>/(?:^|;)\s*(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|GRANT|SET ROLE)\b/u.test(q)));
});
test('even an empty retirement window requires all restored grants gone',async()=>{
  const clean=fixture({empty:true});assert.equal((await clean.inspect()).checked,0);assert.equal(clean.counts().probes,1);
  const stale=fixture({empty:true,grantsRemain:true});assert.equal((await stale.inspect()).code,'RESTORED_SOURCE_GRANTS_REMAIN');
  const revoked=fixture({receiptsRemain:true});assert.equal((await revoked.inspect()).code,'RETIRED_SOURCE_RECEIPTS_REMAIN');
});
test('unverified, stale, malformed, incomplete or expanded retirement scopes fail before connection',async()=>{
  assert.equal((await createPrivateStatementSourceInspector({authority:{trusted:true}})()).code,'INDEPENDENT_SOURCE_REQUIRED');
  const cases=[
    {head:x=>({...x,version:'recognition-private-erasure/1'})},{head:x=>({...x,challenge:randomUUID()})},
    {head:x=>({...x,observedAt:'2026-01-01T00:00:00.000Z'})},{head:x=>({...x,archiveSha256:'e'.repeat(64)})},
    {window:x=>({...x,events:x.events.slice(1)})},{window:x=>({...x,tip:'e'.repeat(64)})},
    {window:x=>({...x,events:x.events.reverse()})},{window:x=>{delete x.events[0];return x;}},
    {window:x=>{x.events[1]={...x.events[0],sequence:x.events[1].sequence};return x;}},
    ...[['kind','source_profile_retired'],['ownerId','person@example.test'],['generation','bad'],['fileId','bad'],['receiptDigest','bad'],
      ['sequence','9007199254740993'],['retiredAt','2026-01-01T00:00:00.000Z']].map(([key,v])=>({window:x=>{x.events[0][key]=v;return x;}})),
    {window:x=>{x.events[1].receiptDigest='f'.repeat(64);return x;}},
    {window:x=>{Object.defineProperty(x.events[0],'ownerId',{enumerable:true,get(){throw Error('must not evaluate');}});return x;}}
  ];
  for(const opt of cases){const f=fixture(opt);assert.equal((await f.inspect()).status,'BLOCKED');assert.equal(f.counts().connections,0);}
});
test('unclosed or changed private target, changed ACL, moving external tip leave closed',async()=>{
  for(const [opt,code] of [[{openAt:1},'PRIVATE_TARGET_NOT_CLOSED'],[{badAcl:true},'ERASURE_WRITER_ACL_CHANGED'],
    [{openAt:2},'PRIVATE_TARGET_NOT_CLOSED'],[{changedAt:2},'TARGET_INCARNATION_CHANGED'],
    [{head:(x,n)=>n===2?{...x,tip:'e'.repeat(64)}:x},'EXTERNAL_HEAD_MOVED']]){
    const f=fixture(opt),r=await f.inspect();assert.equal(r.code,code);assert.equal(r.policy,'KEEP_CLOSED');
  }
});

test('malformed direct row scopes cannot create a vacuous positive predicate',async()=>{
  for(const events of [new Array(1),[{}],[{kind:'unknown'}],null,Array(257).fill({})])
    assert.deepEqual(await readStatementSourceRetirements({query(){assert.fail('malformed scope must not query');}},events),{grantsRetired:false,receiptsRetired:false});
});
