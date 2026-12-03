/** Offline component probes, not a model benchmark or full product acceptance. */
import {writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {PrototypeSession} from '../packages/analyzer/src/next/workflow.ts';
import {prepareTask} from '../packages/analyzer/src/next/tasks.ts';
import {intentVersion} from '../packages/analyzer/src/next/intent.ts';
import {presentNextResult} from '../apps/api/src/analyzer-next-presenter.ts';
import {scope,catalog,account,id,rows} from '../packages/analyzer/test/fixtures/next-finances.ts';
import {calculateWidget,parseWidget} from '../packages/finance-core/src/overview.ts';
import {calculatorExamples,exampleMatches} from '../packages/analyzer/test/fixtures/next-calculators.ts';

export async function probeFullReadiness(){
 const probes=[];
 async function probe(name,question,intent,verify){
  const session=new PrototypeSession(scope),env={scope,requestId:id(6000+probes.length),question,date:'2026-11-28',global:{revision:0,filter:{accountIds:[account]},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog};
  let prepared,reads=0;
  const result=await session.run(env,{async understand(){return {relevance:'financial',intent};}},{current:()=>env,async authorize(){},async review(_input,reply){prepared=prepareTask(session.snapshot(),env,reply.intent);return true;},tools:{async guard(){},async read(q){reads++;return calculateWidget(parseWidget({id:scope.chatId,name:'Synthetic',metrics:[q.metric],grouping:q.grouping,filter:q.filter,comparison:{kind:'none'},chart:'table'}),rows,catalog,{},new Date('2026-11-28T12:00:00Z'),'Europe/Moscow',true);}}});
  const work=prepared?.status==='ready'?prepared.task:undefined;
  const answer=result.status==='completed'&&result.outcome.kind==='read'?null:presentNextResult(result,work);
  const passed=verify(result,answer);
  const code=answer?.notice?.code??('code'in result?result.code:result.status==='unsupported'?result.preparation.code:null);
  probes.push({id:name,question,status:passed?'COMPONENT_PASS':code==='TASK_ADAPTER_NOT_IN_PILOT'||code==='NEXT_EXPLANATION_UNSUPPORTED'?'BLOCKED':'FAIL',actualStatus:result.status,actualAnswerMode:answer?.mode??'not_probed',code,financialReads:reads,modelMeasured:false,understanding:'scripted',review:'scripted'});
 }
 const base=(action,parameters)=>({version:intentVersion,action,binding:{mode:'new'},parameters,presentation:{format:'auto',detail:'normal'}});
 for(const question of ['Что ты умеешь?','А какие функции у тебя пока недоступны?'])await probe('capability_help_'+probes.length,question,base('explain',{subject:{kind:'concept',question}}),(_r,a)=>a?.mode==='ai'&&!a.notice);
 const term='Что означает капитализация процентов?';await probe('capitalization_explanation',term,base('explain',{subject:{kind:'concept',question:term}}),(_r,a)=>a?.mode==='ai'&&!a.notice);
 for(const c of calculatorExamples)await probe('adapter_'+c.input.kind,c.question,base('calculate',{calculator:c.input.kind,edits:Object.entries(c.input).filter(([k])=>k!=='kind').map(([field,value])=>({field,op:'set',value,quote:c.question}))}),r=>r.status==='completed'&&r.outcome.kind==='calculation'&&exampleMatches(c,r.outcome.result));
 await probe('loan_zero_control','Рассчитай аннуитетный кредит 120000 рублей под 0% на 12 месяцев.',base('calculate',{calculator:'loan',edits:[{field:'principalRubles',op:'set',value:'120000',quote:'120000 рублей'},{field:'annualRatePercent',op:'set',value:'0',quote:'0%'},{field:'months',op:'set',value:12,quote:'12 месяцев'},{field:'payment',op:'set',value:'annuity',quote:'аннуитетный'}]}),r=>r.status==='completed'&&r.outcome.kind==='loan'&&r.outcome.results.length===1&&r.outcome.results[0].interestMinor==='0'&&r.outcome.results[0].rows.length===12&&r.outcome.results[0].totalPaidMinor==='12000000');
 await probe('read_control','Расходы за октябрь 2025 по категориям.',base('read',{metric:'expenses',grouping:'category',comparison:null,conditions:[{field:'period',op:'set',expression:'октябрь 2025'}],options:{}}),r=>r.status==='completed'&&r.outcome.kind==='read'&&r.outcome.result.totals.expenses==='16800');
 const sources=['packages/analyzer/src/next/tasks.ts','packages/analyzer/src/next/calculation.ts','packages/analyzer/src/next/information.ts','packages/analyzer/src/financial-explanations.ts','apps/api/src/analyzer-next-engine.ts','apps/api/src/analyzer-next-turn.ts','apps/api/src/analyzer-next-presenter.ts'];
 const sourceFilesSha256=Object.fromEntries(await Promise.all(sources.map(async path=>[path,createHash('sha256').update(await readFile(new URL('../'+path,import.meta.url))).digest('hex')])));
 return {version:'cashneuro-full-readiness/2',layer:'server_components_only',sourceFilesSha256,deploymentVerified:false,providerCalls:0,paidCalls:0,databaseConnections:0,completePoolExecuted:false,overall:probes.every(p=>p.status==='COMPONENT_PASS')?'COMPONENTS_PASS':'BLOCKED',counts:Object.fromEntries(['COMPONENT_PASS','BLOCKED','FAIL'].map(s=>[s,probes.filter(p=>p.status===s).length])),probes};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);if(args.length&&!(args.length===2&&args[0]==='--write'))throw Error('FULL_READINESS_OFFLINE_ONLY');
 const report=await probeFullReadiness();if(args.length)await writeFile(args[1],JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(report.overall==='BLOCKED')process.exitCode=2;
}
