/** Test subprocess only. Its only inputs come over the parent test's IPC. */
import {strict as assert} from 'node:assert';
import {Pool} from 'pg';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import {attachSyntheticRecognitionOperatorArchive} from '../src/analyzer-recognition-ledger-window.ts';
import {createServer} from '../src/server.ts';

const recognitionColdStartOrigin='http://127.0.0.1';
const loopback='127.0.0.1';
export type RecognitionColdStartInput=Readonly<{
 connection:{host:'127.0.0.1';port:number;database:string;user:'finance_api';password:string};
 scope:Parameters<typeof attachSyntheticRecognitionOperatorArchive>[2];
 outsider:string;
 sourceKey:string;
 authSecret:string;
 wrappingKey:string;
}>;
export type RecognitionColdStartOutput=
 | {kind:'ready';port:number;pid:number}
 | {kind:'done';providerCalls:number;compiledPlans:number;publications:number}
 | {kind:'setup_failed';phase:'configuration'|'database'|'archive'|'server'|'shutdown'};
let phase:Extract<RecognitionColdStartOutput,{kind:'setup_failed'}>['phase']='configuration';

async function run(input:RecognitionColdStartInput){
 const {connection,scope,outsider,sourceKey,authSecret,wrappingKey}=input;
 assert.equal(connection.host,loopback);
 assert.equal(connection.user,'finance_api');
 assert.match(connection.database,/^finance_security_test_[0-9a-f]{16}$/u);
 assert.match(connection.password,/^[0-9a-f]{64}$/u);
 assert.ok(Number.isInteger(connection.port)&&connection.port>=1024&&connection.port<=65535);
 assert.match(scope.ownerId,/^synthetic-source-archive-[a-f0-9]{16}$/u);
 assert.match(outsider,/^synthetic-cold-recognition-outsider-[\da-f-]{36}$/u);
 assert.match(sourceKey,/^[\da-f]{64}$/u);assert.match(wrappingKey,/^[\da-f]{64}$/u);
 const pool=new Pool({host:loopback,port:connection.port,database:connection.database,user:'finance_api',password:connection.password,ssl:false,max:4});
 let app:Awaited<ReturnType<typeof createServer>>|undefined,authority:Awaited<ReturnType<typeof attachSyntheticRecognitionOperatorArchive>>|undefined;
 let providerCalls=0,compiledPlans=0,publications=0;
 try{
  phase='database';
  const {rows:[db]}=await pool.query("SELECT current_database() AS database,session_user AS role,host(inet_server_addr()) AS host,current_setting('server_version_num') AS version");
  assert.deepEqual({database:db?.database,role:db?.role,host:db?.host},{database:connection.database,role:'finance_api',host:loopback});
  assert.match(db?.version??'',/^18\d{4}$/u);
  const emails=[scope.ownerId+'@example.test',outsider+'@example.test'];
  const provider=createTestAssistantProvider(pool,async()=>{providerCalls++;throw Error('COLD_RECOVERY_PROVIDER_DENIED');},{
   projectId:'test/statement-source-archive-http',projectPeriodStart:'2020-01-01T00:00:00Z',
   projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'},emails);
  phase='archive';
  authority=await attachSyntheticRecognitionOperatorArchive(provider,Buffer.from(sourceKey,'hex'),scope);
  phase='server';
  app=await createServer({profile:'finance',pool,baseURL:recognitionColdStartOrigin,origin:recognitionColdStartOrigin,
   authSecret,wrappingKey:Buffer.from(wrappingKey,'hex'),environment:'test',assistantProvider:provider,analyzerNextEmails:[emails[0]!]},
   createRecognitionHttpTestRuntime(undefined,async()=>{publications++;},observations=>{
    assert.ok(isDeliveredRecognitionHttpStages(observations));compiledPlans+=observations.filter(o=>o.stage==='compiled_plan').length;
   }));
  await app.app.listen(0,loopback);
  const addr=app.fastify.server.address();assert.ok(addr&&typeof addr!=='string'&&addr.address===loopback);
  await new Promise<void>(resolve=>{
   process.once('message',message=>{assert.equal(message,'stop');resolve();});
   process.once('disconnect',resolve);
   send({kind:'ready',port:addr.port,pid:process.pid});
  });
  phase='shutdown';
 }finally{
  authority?.retire();try{await app?.close();}finally{await pool.end();}
 }
 send({kind:'done',providerCalls,compiledPlans,publications});
}
function send(value:RecognitionColdStartOutput){if(process.connected)process.send?.(value);}
if(!process.connected)throw Error('Test subprocess requires private IPC');
process.once('message',(input:RecognitionColdStartInput)=>{
 void run(input).catch(()=>{process.exitCode=1;send({kind:'setup_failed',phase});}).finally(()=>{if(process.connected)process.disconnect?.();});
});
