import { strict as assert } from 'node:assert';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { prepareFinance } from '../src/finance.ts';
import { operationsDataset } from '../src/operations.ts';
import { inspectAcceptanceSeal } from '../src/analyzer-acceptance-seal.ts';
import { prepareStandardAcceptance } from '../src/analyzer-acceptance-provision.ts';
import { postgresFixture } from './postgres.ts';
import { evaluateChecks, parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { catalog, rows as examples, id } from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import { evaluateHistoricalRecurringPrototype as evaluate, proveHistoricalRecurringSource as prove } from './recognition-public-10a-recurring-history-prototype.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-recurring-selection.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'5c22cfc7a7d6c7de03cb26b9bf9535b41d3fceae3d39753a22aca43b9f79ac48');
const fixture=parseAcceptanceFixture(raw.toString('utf8'));
const standard={ownerId:'owned-synthetic',generation:id(1),dataRevision:'0'};
const basis={...standard,asOf:'2026-12-19T23:10:00.000Z',timezone:'Europe/Moscow',globalRevision:0,
  registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
function issue(text:string,scope=basis,entities:readonly {name:string;id:string;role:string}[]=[]){
  const frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(scope)};
  const r=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
  assert.equal(r.status,'issued');return r.source;
}
const question=fixture.scenarios[0]!.turns[0]!.text;
function admitted(text=question,scope=basis){
  const source=issue(text,scope);
  const proof=prove(source,scope,b());assert.equal(proof.status,'proved_history_source',JSON.stringify(proof));
  return {source,recipe:proof.recipe};
}

test('B123 retrospective source: only four completed first turns accepted, no invented dates, scope, follow-up or operation',()=>{
  let completed=0,held=0;
  for(const s of fixture.scenarios){
    const t=s.turns[0]!, result=prove(issue(t.text),basis,b());
    if(t.text.includes('декабря')){
      assert.deepEqual(result,{status:'unavailable',reason:'history_interval_not_completed'});held++;
    }else{
      assert.equal(result.status,'proved_history_source',t.text);
      assert.deepEqual(result.recipe.period,{start:'2026-10-01',end:'2026-12-01'});
      assert.deepEqual(result.recipe.query.filter,{from:'2026-10-01',through:'2026-11-30'});
      assert.equal(result.recipe.query.metric,'gross_expenses');
      assert.equal(result.recipe.query.options?.purpose,'recurring');
      assert.ok(result.recipe.sourceSpans.every(x=>x.start>=0&&x.end<=t.text.length&&x.end>x.start));completed++;
    }
    const followup=s.turns[1]!.text;
    assert.equal(prove(issue(followup),basis,b()).status,'unavailable');
  }
  assert.deepEqual([completed,held],[4,4]);
  for(const text of ['Покажи подписки с 1 октября по 30 ноября 2026','Покажи неоплаченные с 1 октября по 30 ноября 2026',
    'Покажи повторные платежи с 1 октября по 30 ноября','Покажи повторные платежи с 31 февраля по 30 ноября 2026',
    'Покажи повторные платежи с 31 декабря по 2 января 2026','Покажи повторные платежи с 1 октября до 30 ноября 2026',
    question+' со счёта А',question+' и оплати их','«'+question+'»'])
    assert.equal(prove(issue(text),basis,b()).status,'unavailable',text);
  const shadow=issue(question,basis,[{name:'повторные платежи',id:id(2),role:'account'}]);
  assert.equal(prove(shadow,basis,b()).status,'unavailable');
  const stale=issue(question), other={...basis,globalRevision:1};
  assert.equal(prove(stale,other,b()).status,'unavailable');
  assert.equal(prove(stale,basis,b(100)).status,'unavailable');
  const apia={...basis,timezone:'Pacific/Apia'};
  const skip='Покажи повторные платежи с 29 декабря по 31 декабря 2011';
  assert.deepEqual(prove(issue(skip,apia),apia,b()),{status:'unavailable',reason:'history_calendar_unproved'});
});

test('one descriptive bucket: terminal portions counted once; stale/foreign/dubious/unknown-time rows not silently accepted',()=>{
  const {source,recipe}=admitted();
  const a=structuredClone(examples[0]!);
  a.date={precision:'day',date:'2026-10-01'};a.amountMinor='-30000';a.decompositionActive=true;
  a.parts=[{...a.parts[0]!,amountMinor:'-1200'},{...a.parts[0]!,id:id(85),amountMinor:'-1800'},
    {...a.parts[0]!,id:id(86),amountMinor:'-27000',role:'neutral'}];
  const r=structuredClone(examples[1]!);
  r.date={precision:'day',date:'2026-11-30'};r.amountMinor='-1000';r.parts[0]!.amountMinor='-1000';
  const after={...r,id:id(88),date:{precision:'day' as const,date:'2026-12-01'}};
  const refund={...r,id:id(89),parts:[{...r.parts[0]!,amountMinor:'500',id:id(90)}]};
  const snapshot={scope:standard,catalog,rows:[a,r,after,refund],unresolvedRepeatIds:[]};
  const result=evaluate(recipe,snapshot,b());assert.equal(result.status,'observed_history_prototype');
  assert.deepEqual(result.analysis,{value:'4000',count:2,recurring:[{merchant:'Учебный магазин',count:2,totalMinor:'4000'}]});
  assert.equal(result.referenceEligible,false);assert.equal(result.effect,'none');
  for(const x of [{...snapshot,rows:[a,a,r]},{...snapshot,scope:{...standard,ownerId:'foreign'}},
    {...snapshot,scope:{...standard,dataRevision:'1'}},{...snapshot,unresolvedRepeatIds:[a.id]},
    {...snapshot,rows:[{...a,parts:[...a.parts,a.parts[0]!]},r]},
    {...snapshot,rows:[{...a,reviewReasons:['possible_duplicate']},r]},
    {...snapshot,rows:[{...a,date:{precision:'instant' as const,instant:'2026-10-01T00:05:00Z',sourceOffsetMinutes:-60}},r]},
    {...snapshot,rows:[{...a,date:{precision:'instant' as const,instant:'2026-10-01T00:05:00Z'}},r]},
    {...snapshot,rows:[a,{...r,accountId:id(1000)}]}])assert.equal(evaluate(recipe,x,b()).status,'unavailable');
  assert.equal(evaluate(structuredClone(recipe),snapshot,b()).status,'unavailable');
  retireRecognitionExtractionSource(source);
  assert.equal(evaluate(recipe,snapshot,b()).status,'unavailable');
});

test('disposable PostgreSQL: four unchanged completed first turns on the standard ledger seal (prototype only)',{
  skip:!process.env.SECURITY_TEST_DATABASE_URL,
},async()=>{
  const pg=await postgresFixture(), ownerId='synthetic-recurrence-'+randomUUID();
  const sourceSha='e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d';
  const db=await pg.finance.connect();
  try{
    await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic test',$2,true,now(),now())",
      [ownerId,ownerId+'@example.test']);
    await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[ownerId]);
    await db.query('BEGIN');
    await prepareFinance(db,ownerId);
    const seal=await prepareStandardAcceptance(db,ownerId,sourceSha);
    await db.query('COMMIT');
    await db.query('BEGIN READ ONLY');
    await db.query("SELECT set_config('app.user_id',$1,true)",[ownerId]);
    const before=await inspectAcceptanceSeal(db,ownerId,sourceSha,seal);assert.ok(before);
    const dataset=await operationsDataset(db,ownerId);
    const scope={ownerId,generation:dataset.state.generation,dataRevision:dataset.state.revision};
    const snapshot={scope,catalog:dataset.state,rows:dataset.operations,
      unresolvedRepeatIds:dataset.state.duplicateCandidates.flatMap(x=>[x.leftId,x.rightId])};
    let checked=0;
    for(const s of fixture.scenarios){
      const t=s.turns[0]!;
      if(t.text.includes('декабря'))continue;
      const {recipe}=admitted(t.text,{...basis,...scope});
      const answer=evaluate(recipe,snapshot,b());
      assert.equal(answer.status,'observed_history_prototype',JSON.stringify(answer));
      assert.deepEqual(evaluateChecks({answer},t.checks),[]);
      checked+=t.checks.length;
    }
    assert.equal(checked,108);
    assert.deepEqual(await inspectAcceptanceSeal(db,ownerId,sourceSha,seal),before);
    await db.query('ROLLBACK');
  }finally{db.release();await pg.close();}
});
