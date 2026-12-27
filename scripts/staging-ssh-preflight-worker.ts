/** Private subprocess of the fixed staging SSH preflight service. */
import {readFileSync,readSync,writeSync} from 'node:fs';
import {inspectRoutingWorkspace, verifyRoutingSession, verifyActiveRoutingSession, assertUnchangedRoutingWorkspace} from './analyzer-routing-preflight.ts';
import {deepSeekStrongPilotProfile,acceptanceBatchMode} from '../packages/analyzer/src/cloud-model-prices.ts';
import {tokenCost,tokenPrice} from '../packages/analyzer/src/cost.ts';

const requests=new Set([
 'GET /health','GET /session','POST /auth/sign-in/email','POST /auth/sign-out',
 'POST /finance/analyzer-state','POST /finance/operations-page',
 'POST /finance/summary','POST /finance/analyzer-context',
]);
// Closed labels, not arbitrary URLs, HTTP response bodies or credentials.
const routeLabels:Record<string,string>={
 'GET /health':'HEALTH','GET /session':'SESSION',
 'POST /auth/sign-in/email':'SIGN_IN','POST /auth/sign-out':'SIGN_OUT',
 'POST /finance/analyzer-state':'STATE','POST /finance/operations-page':'OPERATIONS',
 'POST /finance/summary':'SUMMARY','POST /finance/analyzer-context':'CONTEXT',
};
const statusLabels:Record<number,string>={
 400:'BAD_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',
 409:'CONFLICT',422:'INVALID_INPUT',429:'RATE_LIMITED',
 500:'SERVER_ERROR',502:'BAD_GATEWAY',503:'UNAVAILABLE',504:'TIMEOUT',
};
const fd=process.env.CASHNEURO_PREFLIGHT_SESSION_FD;
if(fd!==undefined&&(!/^[0-9]{1,5}$/u.test(fd)||Number(fd)<3))throw Error('PREFLIGHT_ROUTE_DENIED');
function sessionRead(method:string,path:string,body?:unknown){
 if(path.startsWith('/auth/'))throw Error('PREFLIGHT_ROUTE_DENIED');
 const buf=Buffer.from(JSON.stringify({op:'http',method,path,body})+'\n');
 let sent=0;while(sent<buf.length)sent+=writeSync(Number(fd),buf,sent,buf.length-sent);
 const data=Buffer.alloc(1048576);let n=0;
 while(n<data.length){const k=readSync(Number(fd),data,n,data.length-n,null);if(!k)break;n+=k;
  if(data[n-1]===10){const r=JSON.parse(data.subarray(0,n).toString('utf8'));
   if(r.status!==200||!Array.isArray(r.cookies)||r.cookies.length)throw Error('PREFLIGHT_HTTP_'+routeLabels[method+' '+path]+'_'+(statusLabels[r.status]??'UNEXPECTED_STATUS'));
   return JSON.parse(r.body);}
 }
 throw Error('PREFLIGHT_SESSION_UNAVAILABLE');
}
const cookies=new Map<string,string>();
async function request(method:'GET'|'POST',path:string,body?:unknown){
 if(!requests.has(method+' '+path))throw Error('PREFLIGHT_ROUTE_DENIED');
 if(fd!==undefined)return sessionRead(method,path,body);
 const response=await fetch('http://127.0.0.1:3000'+path,{
  method,redirect:'error',signal:AbortSignal.timeout(6000),
  headers:{origin:'https://test.cashneuro.ru','content-type':'application/json',
   cookie:[...cookies].map(([key,value])=>key+'='+value).join('; ')},
  ...(method==='POST'?{body:JSON.stringify(body)}:{}),
 });
 if(!response.ok)throw Error('PREFLIGHT_HTTP_'+routeLabels[method+' '+path]+'_'+(statusLabels[response.status]??'UNEXPECTED_STATUS'));
 for(const item of response.headers.getSetCookie()){
  const pair=item.split(';')[0]!,separator=pair.indexOf('=');
  if(separator>0)cookies.set(pair.slice(0,separator),pair.slice(separator+1));
 }
 return response.json();
}
const get=(path:string)=>request('GET',path);
const post=(path:string,body:unknown)=>request('POST',path,body);
const {account,accounting}=JSON.parse(readFileSync(0,'utf8'));
try{
 const health=await get('/health');
 if(health.status!=='ok'||health.profile!=='finance'||health.analyzerNext!=='all-staging'||
    health.models?.weak!=='ready')throw Error('ROUTING_MODEL_NOT_READY');
 const weakQuote={price:tokenPrice(accounting.price),inputTokens:131072,outputTokens:2400};
 const mode=accounting.acceptanceRequests===undefined?
   (accounting.limitAtoms!==null&&health.models?.strong==='ready'?'mixed':'weak_only'):
   acceptanceBatchMode(accounting.acceptanceRequests,weakQuote,accounting.limitAtoms);
 if(mode==='mixed'&&health.models?.strong!=='ready')throw Error('ROUTING_MODEL_NOT_READY');
 if(accounting.acceptanceRequests!==undefined&&account.dataSet==='empty_workspace'&&mode!=='weak_only')
  throw Error('PREFLIGHT_ACCEPTANCE_QUOTE_INVALID');
 const login=fd!==undefined?null:await post('/auth/sign-in/email',{email:account.email,password:account.password});
 let failed=false;
 try{
  if(fd!==undefined){if('password'in account)throw Error('PREFLIGHT_SCOPE_CHANGED');await verifyActiveRoutingSession(get,account.email);}
  else await verifyRoutingSession(get,login,account.email);
  const state=await post('/finance/analyzer-state',{});
  if(state.syntheticStrongEligible!==true||
     (account.dataSet==='empty_workspace'?!!state.syntheticAcceptance:state.syntheticAcceptance?.dataSet!==account.dataSet))
   throw Error('PREFLIGHT_SYNTHETIC_SEAL_REQUIRED');
  const prepared=await inspectRoutingWorkspace(post,accounting,account.chatSlots,account.dataSet);
  const weak=tokenCost(tokenPrice(accounting.price),131072,2400);
  const strong=tokenCost(deepSeekStrongPilotProfile.price,deepSeekStrongPilotProfile.inputTokens,deepSeekStrongPilotProfile.outputTokens);
  const maximum=mode==='mixed'?2n*weak+strong:3n*weak;
  const {remaining,extra}=prepared.state.customerBudget;
  if(!Number.isSafeInteger(remaining)||!Number.isSafeInteger(extra)||remaining<0||extra<0||
     BigInt(remaining+extra)*10_000_000n<maximum||
     (accounting.limitAtoms!==null&&BigInt(accounting.limitAtoms)-BigInt(accounting.spentAtoms)-BigInt(accounting.heldAtoms)<maximum))
   throw Error('ROUTING_RESERVATION_CAPACITY_REQUIRED');
  await assertUnchangedRoutingWorkspace(post,prepared.summary,prepared.seal);
 }catch(error){failed=true;throw error;}
 finally{
  try{if(fd===undefined)await post('/auth/sign-out',{});}
  catch(error){if(!failed)throw error;}
 }
 console.log('PREFLIGHT_WORKER_OK');
}catch(error){
 const message=error instanceof Error?error.message:'';
 console.log('PREFLIGHT_WORKER_FAILED '+(/^(?:PREFLIGHT|ROUTING|AI_COST)_[A-Z_]{1,70}$/.test(message)?message:'INTERNAL_ERROR'));
 process.exitCode=1;
}
