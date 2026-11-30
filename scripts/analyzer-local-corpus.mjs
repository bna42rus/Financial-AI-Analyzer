/** Execute compatible corpus entries through the no-dispatch engine and verify scope. */
import {writeFile} from 'node:fs/promises';
import {executeNextTurn} from '../apps/api/src/analyzer-next-turn.ts';
import {PrototypeSession} from '../packages/analyzer/src/next/workflow.ts';
import {calculateWidget,parseWidget} from '../packages/finance-core/src/overview.ts';
import {registryVersion} from '../packages/analyzer/src/registry.ts';
import {catalog as fixture,rows,scope,id} from '../packages/analyzer/test/fixtures/next-finances.ts';
import {questionVariants} from './analyzer-question-variants.mjs';

const variants=questionVariants();
const extend=(group,field,extra,offset)=>{
 const names=[...new Set(variants.flatMap(c=>c.expected[field]?[c.expected[field]]:[]))];
 return [...fixture[group],...names.filter(name=>!fixture[group].some(item=>item.name===name)).map((name,i)=>({id:id(offset+i),name,...extra}))];
};
const catalog={
 accounts:extend('accounts','account',{bankId:'tbank',type:'bank_account',analyticsEnabled:true,defaultVisible:true,loanMode:null},1000),
 categories:extend('categories','category',{parentId:null,role:'expense',hidden:false},2000),
 counterparties:extend('counterparties','party',{},3000),
};
const blocked=()=>{throw Error('SCOPE_MODEL_REQUIRED');};
const day='2026-11-07',now=new Date(day+'T12:00:00Z');
function evaluate(answer,expected){
 const q=answer?.query;
 if(!q||!answer.result)return false;
 const metric=expected.metric==='net'?'difference':expected.metric;
 const namesMatch=(key,group,name)=>{
  const selected=q.filter[key];
  if(!name)return !selected?.length;
  return selected?.length===1&&catalog[group].find(item=>item.id===selected[0])?.name===name;
 };
 const direction={in:'transfers_in',out:'transfers_out',any:'operation_count'};
 return q.filter.from===expected.from&&q.filter.through===expected.through&&(!metric||q.metric===metric)&&
  (!expected.direction||q.metric===direction[expected.direction])&&(!expected.group||(expected.group==='day'?q.grouping==='time'&&q.options.granularity==='day':q.grouping===expected.group))&&
  namesMatch('categoryIds','categories',expected.category)&&namesMatch('accountIds','accounts',expected.account)&&
  namesMatch('counterpartyIds','counterparties',expected.party)&&
  (expected.expectedRows===undefined||answer.result.operationCount===expected.expectedRows);
}
const output=process.argv[2];
if(!output||process.argv.length!==3)throw Error('ANALYZER_CORPUS_ARGUMENTS');
const measurements=[];
for(const [index,c] of variants.entries()){
 const followUp=c.family==='follow_up'&&c.context.length===1;
 if(c.route!=='read'||c.context.length&&!followUp||!c.expected.from){
  measurements.push({id:c.id,status:'NOT_RUN',reason:c.context.length?'REQUIRES_CONTEXT':'REQUIRES_ORACLE_OR_MODEL'});
  continue;
 }
 const env={scope,requestId:id(10000+index),question:c.question,date:day,global:{revision:0,filter:{},touched:{}},dataRevision:'fixture/1',accessRevision:'fixture/1',catalog};
 try{
  const journal={receipt:{fingerprint:'0'.repeat(64),calls:[]},persist:blocked,reserve:blocked,settle:blocked};
  const read=async q=>{
   const widget=parseWidget({id:scope.chatId,name:'Синтетическая выборка',metrics:[q.metric],grouping:q.grouping,filter:q.filter,chart:'table',comparison:{kind:'none'}});
   return {answer:{registryVersion,query:q,result:calculateWidget(widget,rows,catalog,{},now,'Europe/Moscow',true),mode:'deterministic',text:'Синтетический расчёт'}};
  };
  const session=new PrototypeSession(scope);
  const execute=input=>executeNextTurn(session,input,blocked,journal,async()=>{},read,'replay_only',{readReport:queries=>Promise.all(queries.map(({query})=>read(query)))});
  let expected=c.expected;
  if(followUp){
   expected={...expected,account:'Основная карта'};
   const seed=await execute({...env,requestId:id(20000+index),question:c.context[0]});
   const parts=seed.answer.report?.sections??[],metrics=parts.map(part=>part.answer?.query?.metric).sort();
   if(seed.result.understandingCalls!==0||metrics.join()!=='expenses,income'||parts.some(part=>!evaluate(part.answer,{...expected,metric:undefined,group:undefined}))){
    measurements.push({id:c.id,status:'OFFLINE_SCOPE_FAIL',reason:'INVALID_CONTEXT_SEED'});continue;
   }
  }
  const result=await execute(env);
  const answers=result.answer.report?.sections.map(part=>part.answer)??[result.answer];
  const rightShape=!followUp||answers.map(answer=>answer?.query?.metric).sort().join()===(expected.metric?'expenses':'expenses,income');
  measurements.push({id:c.id,status:result.result.understandingCalls===0&&rightShape&&answers.length>0&&answers.every(answer=>evaluate(answer,expected))?'OFFLINE_SCOPE_PASS':'OFFLINE_SCOPE_FAIL',
   ...(result.answer.notice?.code?{code:result.answer.notice.code}:{})});
 }catch(error){
  if(error?.message!=='SCOPE_MODEL_REQUIRED')throw error;
  measurements.push({id:c.id,status:'NOT_RUN',reason:'MODEL_REQUIRED'});
 }
}
const counts=Object.fromEntries(['OFFLINE_SCOPE_PASS','OFFLINE_SCOPE_FAIL','NOT_RUN'].map(status=>[status,measurements.filter(result=>result.status===status).length]));
await writeFile(output,JSON.stringify({version:'cashneuro-local-corpus/1',paidCalls:0,counts,measurements},null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('CORPUS_SCOPE '+JSON.stringify(counts));
if(counts.OFFLINE_SCOPE_FAIL)process.exitCode=1;
