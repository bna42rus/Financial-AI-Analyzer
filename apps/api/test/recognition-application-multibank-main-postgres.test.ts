/** Independent black-box client. Two artificial banks, separate independent
 * declarations and verifier material; the ordinary main process has no hooks. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp,open,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {setupAppComparisonBooks} from './recognition-application-comparison-archive-fixture.ts';

const port=39767,origin='http://127.0.0.1:'+port,all='Покажи сумму расходов за январь 2024 года';
const pair=(n:string)=>'Сравни расходы по счетам «Учебный счёт архива» и «'+n+'» за январь 2024. Покажи разницу в рублях';
const ab=pair('Карта для поездок'),aa=pair('Накопительный карман');
test('stock main uses each of two separately attested banks; omitted, mismatched and withdrawn B cannot be replaced by A',
 {timeout:140_000},async t=>{
 const h=await setupAppComparisonBooks(t,port,'two_banks'),opt=h.pg.finance.options;
 const folder=await mkdtemp(join(tmpdir(),'cn-two-source-'));t.after(()=>rm(folder,{recursive:true,force:true}));
 assert.equal(opt.host,'127.0.0.1');assert.equal(opt.user,'finance_api');assert.equal(typeof opt.password,'string');
 const dsn=new URL('postgres://127.0.0.1');dsn.port=String(opt.port);dsn.username='finance_api';dsn.password=String(opt.password);dsn.pathname='/'+opt.database;
 async function start(mode:Parameters<typeof h.localStartup>[0]){
  const {manifest,keys}=h.localStartup(mode),file=join(folder,'profile'),material=join(folder,'verification');
  try{await writeFile(file,JSON.stringify(manifest),{mode:0o600});await writeFile(material,keys,{mode:0o600});}finally{keys.fill(0);}
  const fds=await Promise.all([open(file,'r'),open(material,'r')]);
  const c=spawn(process.execPath,['--import','tsx','src/main.ts','--recognition-application-source'],{cwd:new URL('../',import.meta.url),
   env:{APP_ENV:'development',API_PROFILE:'finance',PORT:String(port),DATABASE_URL:dsn.toString(),API_BASE_URL:origin,WEB_ORIGIN:origin,
    AUTH_SECRET:h.config.authSecret,WRAPPING_KEY_BASE64:h.config.wrappingKey.toString('base64')},stdio:['ignore','ignore','pipe',fds[0]!.fd,fds[1]!.fd]});
  const done=new Promise<number|null>((resolve,reject)=>{c.once('error',reject);c.once('exit',resolve);});void done.catch(()=>{});
  let err='';c.stderr!.on('data',x=>{err=(err+String(x)).slice(-1024);});await Promise.all(fds.map(x=>x.close()));
  async function stop(){if(c.exitCode===null&&c.signalCode===null){c.kill('SIGTERM');await Promise.race([done,delay(2500,undefined,{ref:false})]);}
   if(c.exitCode===null&&c.signalCode===null)c.kill('SIGKILL');await done;}
  try{for(let i=0;i<140;i++){
   if(c.exitCode!==null)assert.fail('main did not accept operator inputs: '+err.replace(/postgres:\/\/[^\s]+/gu,'[dsn]'));
   const check=await fetch(origin+'/health',{signal:AbortSignal.timeout(350)}).catch(()=>null);if(check?.ok)return stop;await delay(100);
  }assert.fail('normal startup timed out');}catch(e){await stop();throw e;}
 }
 let stop=await start('both');
 try{
  let cookie='';
  async function post(url:string,body:object){const r=await fetch(origin+url,{method:'POST',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15_000)});return {s:r.status,v:await r.json(),cookies:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};}
  const auth=await post('/auth/sign-in/email',{email:h.owner.email,password:h.owner.password});assert.equal(auth.s,200,JSON.stringify(auth.v));assert.ok(auth.cookies);cookie=auth.cookies;
  const ctx=await post('/finance/analyzer-context',{generation:h.generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}});assert.equal(ctx.s,200,JSON.stringify(ctx.v));
  const fresh=async(text:string)=>{const chatId=randomUUID(),c=await post('/finance/analyzer-chat',{id:chatId,create:true});assert.equal(c.s,200);
   return {id:randomUUID(),chatId,chatEpoch:String(c.v.chatEpoch),generation:h.generation,globalRevision:ctx.v.revision,text};};
  type Turn=Awaited<ReturnType<typeof fresh>>;const send=(q:Turn)=>post('/finance/analyzer-task',q);
  async function verified(q:Turn,kind:'total'|'ab'|'aa',replay=false){const {s,v}=await send(q);assert.equal(s,200,JSON.stringify(v));assert.equal(v.result.replayed,replay);
   assert.equal(v.result.understandingCalls,0);assert.equal(v.answer.mode,'deterministic');if(kind==='total'){assert.equal(v.result.status,'ok');assert.equal(v.answer.analysis.value,'41000');}
   else{assert.equal(v.result.status,'planless');const text=v.answer.text.replace(/[\u00a0\u202f]/gu,' ');assert.match(text,/«Учебный счёт архива»: 350,00 ₽/u);
    if(kind==='ab')assert.match(text,/«Карта для поездок»: 32,00 ₽\.\nРазница между счетами: 318,00 ₽/u);
    else assert.match(text,/«Накопительный карман»: 28,00 ₽\.\nРазница между счетами: 322,00 ₽/u);}
   return v.answer;
  }
  async function refused(q:Turn){const {s,v}=await send(q);assert.ok([404,409].includes(s)||s===200&&v.answer.mode==='unavailable',JSON.stringify(v));
   assert.ok(!v.answer?.analysis&&!v.answer?.categoryGroups&&!v.answer?.query);assert.doesNotMatch(JSON.stringify(v),/350,00|318,00|32,00|410,00|"41000"/u);}
  // The documented stock ledger total may deliberately show known rows, as
  // distinct from a certified complete window. The protected selected pair
  // above, however, must never borrow that weaker answer or reveal its rows.
  async function partialTotal(){const q=await fresh(all),{s,v}=await send(q);assert.equal(s,200,JSON.stringify(v));assert.equal(v.result.status,'partial');
   assert.equal(v.result.understandingCalls,0);assert.equal(v.answer.analysis.value,'41000');assert.equal(v.answer.analysis.count,6);
   assert.match(v.answer.text,/по сохранённым операциям/u);assert.match(v.answer.text,/Полнота выписок не подтверждена/u);
   assert.ok(v.answer.analysis.notes.some((n:string)=>n.includes('только известные операции')));}
  async function state(q:Turn,visible:boolean,answer?:unknown){const v=await post('/finance/analyzer-state',{chatId:q.chatId,search:''});assert.equal(v.s,200,JSON.stringify(v.v));
   const m=v.v.chats.find((c:{id:string})=>c.id===q.chatId).messages.find((m:{id:string})=>m.id===q.id);assert.ok(m);
   assert.equal(m.recognitionDisplay.kind,visible?'current_verified':'historical_unavailable');if(visible)assert.deepEqual(m.answer,answer);else assert.equal(m.answer.mode,'unavailable');}
  const total=await fresh(all),mixedPair=await fresh(ab),onlyA=await fresh(aa);
  const ta=await verified(total,'total'),ba=await verified(mixedPair,'ab'),a=await verified(onlyA,'aa');
  const jan=h.records.filter(r=>r.month==='01');
  for(const [request,records] of [[total,jan],[mixedPair,jan.filter(r=>r.index<2)],[onlyA,jan.filter(r=>r.bank==='tbank')]] as const){
   const d=(await h.pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',[h.owner.id,request.id])).rows.map(x=>x.file_id);
   assert.deepEqual(d,records.map(r=>r.seed.fileId).sort());
  }
  await state(total,true,ta);await state(mixedPair,true,ba);await state(onlyA,true,a);
  await stop();stop=await start('both');await state(mixedPair,true,ba);assert.deepEqual(await verified(mixedPair,'ab',true),ba);
  // Retire one precise B attestation: even when the profile and process
  // stayed unchanged, only publications that used this B file go stale.
  // Exercise incorrect/missing profile on still-valid source rows first.
  for(const mode of ['wrong-b','only-a'] as const){await stop();stop=await start(mode);await state(mixedPair,false);
   await refused(mixedPair);await partialTotal();await refused(await fresh(ab));await verified(await fresh(aa),'aa');}
  await stop();stop=await start('both');await state(total,true,ta);await state(mixedPair,true,ba);await state(onlyA,true,a);
  await h.withdraw(1,'01');await state(total,false);await state(mixedPair,false);await state(onlyA,true,a);await refused(mixedPair);
  assert.deepEqual(await verified(onlyA,'aa',true),a);await partialTotal();
  const amounts=(await h.pg.owner.query('SELECT (SELECT count(*) FROM commerce.ai_cost_reservation)+(SELECT count(*) FROM commerce.analyzer_request)+(SELECT count(*) FROM commerce.analyzer_usage) AS n')).rows[0];assert.equal(amounts.n,'0');
 }finally{await stop();}
});
