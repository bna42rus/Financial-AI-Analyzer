import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {Pool} from 'pg';
import type {FastifyRequest} from 'fastify';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {exactUnifiedStatePermitVersion,isExactUnifiedStateDisplayText,issueExactUnifiedStatePermit,readExactUnifiedState,readExactUnifiedStateChatInput,
 readExactUnifiedStateCaseInput,readExactUnifiedStateEnrollment,readExactUnifiedStateForEnrolledCase,retireExactUnifiedStatePermit,type ExactUnifiedStatePermit} from '../src/analyzer-recognition-exact-unified-state.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {Config} from '../src/types.ts';

const id=(n:number)=>'da22b98d-d5a4-4a14-9c88-'+String(n).padStart(12,'0');
const now=Date.now();
const database={name:'finance_security_test_23c3ee2d4149fa39',port:56439};
const artifact={revision:'a'.repeat(40),tree:'b'.repeat(40),sourceSha256:'c'.repeat(64)};
const enrollment={version:exactUnifiedStatePermitVersion,artifact,database,permitId:id(1),validUntilMs:now+60_000,scope:{
 ownerId:'synthetic-source-archive-0123456789abcdef',sessionId:'synthetic-opaque-session-id',chatId:id(2),chatEpoch:id(3),
 generation:id(4),requestId:id(5),dataRevision:'7',accessRevision:'4',erasureRevision:'0',globalRevision:2,
 checkedOriginal:'Сравни чистые расходы по двум категориям за октябрь 2026 года.',
 statementDependencyDigest:'d'.repeat(64)}};
const poolOptions={host:'127.0.0.1',port:database.port,database:database.name,user:'finance_api'};
const base=(pool:Pool):Config=>({profile:'finance',environment:'test',pool,baseURL:'http://127.0.0.1:39751',
 origin:'http://127.0.0.1:39752',authSecret:'isolated-synthetic-'.repeat(3),wrappingKey:Buffer.alloc(32,14)});

test('one exact operator enrollment protects one approved synthetic chat/source/session/certificate scope',async t=>{
 const pool=new Pool(poolOptions);t.after(()=>pool.end());const config=base(pool);
 const accepted=readExactUnifiedStateEnrollment(config,enrollment,now);
 assert.deepEqual(accepted,enrollment);assert.ok(Object.isFrozen(accepted?.scope));
 for(const candidate of [
  {...enrollment,permitId:'caller-authority'},{...enrollment,validUntilMs:now},{...enrollment,validUntilMs:now+3_600_001},
  {...enrollment,artifact:{...artifact,tree:'not-attested'}},{...enrollment,database:{...database,port:database.port+1}},
  {...enrollment,mode:'unified'},{...enrollment,scope:{...enrollment.scope,ownerId:'non-synthetic-owner'}},
  {...enrollment,scope:{...enrollment.scope,sessionId:'synthetic-session\\n'}},{...enrollment,scope:{...enrollment.scope,chatEpoch:'unknown'}},
  {...enrollment,scope:{...enrollment.scope,checkedOriginal:''}},{...enrollment,scope:{...enrollment.scope,erasureRevision:'-1'}},
  {...enrollment,scope:{...enrollment.scope,globalRevision:-1}},
  {...enrollment,scope:{...enrollment.scope,statementDependencyDigest:recognitionDigest([])}},
 ])assert.equal(readExactUnifiedStateEnrollment(config,candidate,now),null);
 for(const wrong of [
  {...config,environment:'production'},{...config,origin:'http://localhost:39752'},{...config,origin:'http://127.0.0.1:39752/'},
  {...config,baseURL:'http://0.0.0.0:39751'},{...config,accessPayments:{}},{...config,classificationEnabled:true},
  {...config,assistantProvider:{}},{...config,wrappingKey:Buffer.alloc(31)},
 ])assert.equal(readExactUnifiedStateEnrollment(wrong,enrollment,now),null);
 const wrongPool=new Pool({...poolOptions,host:'192.0.2.7'});t.after(()=>wrongPool.end());
 assert.equal(readExactUnifiedStateEnrollment(base(wrongPool),enrollment,now),null);
});

test('a caller has no state mode or enrollment knobs and a cloned permit never looks up an HTTP request',async()=>{
 assert.equal(readExactUnifiedStateChatInput({chatId:id(2)}),id(2));
 for(const input of [{},{chatId:id(2),ownerId:'owner'},{chatId:id(2),history:true},{chatId:id(2),version:'protected'},
  {chatId:id(2),requestId:id(5)},{chatId:id(2),includeData:true},{get chatId(){throw Error('must not call getter');}},null])
  assert.equal(readExactUnifiedStateChatInput(input),null);
 const copied={version:exactUnifiedStatePermitVersion} as ExactUnifiedStatePermit;
 retireExactUnifiedStatePermit(copied);
 const unreadable=new Proxy({}, {get(){throw Error('must not read any request without a live permit');}}) as FastifyRequest;
 assert.deepEqual(await readExactUnifiedState(copied,unreadable),{status:'unavailable',text:'Сохранённый расчёт недоступен.'});
 assert.deepEqual(await readExactUnifiedStateForEnrolledCase(copied,unreadable),{status:'unavailable',text:'Сохранённый расчёт недоступен.'});
});

test('genuine unified handle and provider do not substitute for a current enrolled operator archive',async t=>{
 const pool=new Pool(poolOptions);t.after(()=>pool.end());const config=base(pool);
 const unified=createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeUnifiedLedgerComparisonViews:true});
 const provider=createTestAssistantProvider(pool,async()=>assert.fail('never reach any transport'),{
  projectId:'test/statement-source-archive-http',projectPeriodStart:'2020-01-01T00:00:00Z',
  projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},[enrollment.scope.ownerId+'@example.test']);
 assert.equal(await issueExactUnifiedStatePermit(config,unified,provider,enrollment),null);
 assert.equal(await issueExactUnifiedStatePermit(config,createRecognitionHttpTestRuntime(),provider,enrollment),null);
 assert.equal(await issueExactUnifiedStatePermit(config,{...unified},provider,enrollment),null);
 assert.equal(await issueExactUnifiedStatePermit(config,unified,{...provider},enrollment),null);
 assert.equal(pool.totalCount,0,'no query/socket for invalid enrollment');
});


test('rendered state does not surface technical references or truncate a malformed result',()=>{
 assert.equal(isExactUnifiedStateDisplayText('Продукты: 500 ₽; изменение −100 ₽.'),true);
 for(const x of [undefined,'','   ','д'.repeat(16_385),'ID '+id(1),'Источник '+recognitionDigest('local-fixture')])
  assert.equal(isExactUnifiedStateDisplayText(x),false);
});

test('fixed enrolled browser reader accepts no client case or query options',()=>{
 const path='/__test/cashneuro/exact-archive-pilot/state';
 assert.equal(readExactUnifiedStateCaseInput(path,{}),true);
 for(const body of [null,[],Object.create(null),{chatId:id(2)},{sessionId:'native-session'},{scope:'own'},{mode:'pilot'}])
  assert.equal(readExactUnifiedStateCaseInput(path,body),false);
 for(const wrong of [path+'/',path+'?chatId='+id(2),'/finance/analyzer-state',undefined])
  assert.equal(readExactUnifiedStateCaseInput(wrong,{}),false);
});
