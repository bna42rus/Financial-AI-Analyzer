import {calculateFinancial,calculatorText} from '../../../packages/analyzer/src/calculators';
import type {CalculatorInput,CalculatorResult} from '../../../packages/analyzer/src/calculators';
import {createHash} from 'node:crypto';
import {test,expect} from '@playwright/test';
import type {Page} from '@playwright/test';
import {createServer} from 'vite';
import type {ViteDevServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {syntheticDetail,syntheticPreview} from '../test/synthetic-finance';
import {recognitionPurchaseMessage} from '../test/recognition-purchase-message';
import {recognitionCategoryMessage} from '../test/recognition-category-message';
import {aggregate} from '../../../packages/finance-core/src/graph';
import {calculateOverview,defaultOverview,parseOverviewView} from '../../../packages/finance-core/src/overview';
import {queryOperations,parseOperationsQuery} from '../../../packages/finance-core/src/operations';
import type {FinanceState} from '../src/finance-client';
import {interpret,registryVersion} from '../../../packages/analyzer/src/registry';
import type {Chat,Message,PendingTask,Quota} from '../../../packages/analyzer/src/types';
import type {TaskReply} from '../src/analyzer-task-reply';
import {applyAnalyzerTaskReply} from '../src/analyzer-task-reply';
import {publicNativeReplayDigest,readPublicNativeReplay} from '../../../scripts/recognition-public-10a-native-replay';
import type {NativeReplayRow} from '../../../scripts/recognition-public-10a-native-replay';
import {verifyNativeRendered,forbiddenActionNames} from './native-calculation-dom';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview';
let server:ViteDevServer,base:string;
test.beforeAll(async()=>{server=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),cacheDir:fileURLToPath(new URL('../node_modules/.vite-overview-'+process.pid,import.meta.url)),server:{host:'127.0.0.1',port:0},define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify('http://127.0.0.1:3000')}});await server.listen();base=server.resolvedUrls!.local[0]!;});
test.afterAll(async()=>{await server?.close();});
type SyntheticNativeReply = (body:PendingTask,state:FinanceState,quota:Quota)=>TaskReply;
async function setup(page:Page,beforeOpen?:()=>Promise<void>,customerBudget?:{limit:number;remaining:number;extra:number;resetAt:string;exhausted?:boolean;awaitingSettlement?:boolean},nativeReply?:SyntheticNativeReply,replay?:NativeReplayRow){await page.clock.setFixedTime(new Date('2026-09-10T12:00:00Z'));const consoleKeys:string[]=[];page.on('console',m=>{if(m.text().includes('same key'))consoleKeys.push(m.text());});const detail=syntheticDetail(),category=crypto.randomUUID(),other=crypto.randomUUID(),op={...detail.projection,classification:detail.semantics,comment:''};op.date={precision:'day',date:'2026-09-03'};op.amountMinor='-10000';op.parts=op.parts.map(p=>({...p,amountMinor:'-10000',categoryId:category,role:'expense' as const,included:true}));op.classification.category.value=category;op.classification.merchant.value='Synthetic shop';op.reviewReasons=[];const second=structuredClone(op);second.id=crypto.randomUUID();second.amountMinor='-20000';second.parts[0]!.amountMinor='-20000';second.parts[0]!.categoryId=other;second.classification.category.value=other;second.classification.merchant.value='Synthetic shop plus';second.date={precision:'day',date:'2026-09-05'};
 const state:FinanceState={generation:detail.generation,revision:'1',accounts:[{id:detail.source.accountId,name:'Synthetic account',bankId:'tbank',type:'bank_account',analyticsEnabled:true,defaultVisible:true,loanMode:null}],mergedAccounts:[],categories:[{id:category,name:'Synthetic food',parentId:null,role:'expense',hidden:false},{id:other,name:'Synthetic other',parentId:null,role:'expense',hidden:false}],counterparties:[],rules:[],operations:[op,second],summary:aggregate([op,second])},views:any[]=[],calls:{path:string;body:Record<string,any>}[]=[],pending=new Map<string,Record<string,any>>();let blocked=false;const chats:Chat[]=[];let failNext=false,failActionNext=false;
 const quota:Quota={available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null};
 if(replay){
  if(nativeReply)throw Error('PUBLIC_10A_NATIVE_REPLAY_MIXED_LANES');
  const {request:task,reply}=replay, timestamp=reply.answer.computedAt!;
  Object.assign(state,{generation:task.generation,revision:reply.result.asOfRevision,accounts:[],operations:[],categories:[],summary:aggregate([])});
  const chat={id:task.chatId,chatEpoch:task.chatEpoch,title:'Архив проверки представления',pinned:false,
   createdAt:timestamp,modifiedAt:timestamp,messages:[]};
  // Use the real client C10 checks to make the transcript. Do not copy or
  // invent a recognized display tag or rewrite any captured response value.
  const book=applyAnalyzerTaskReply({chats:[chat],quota:reply.quota,registryVersion,providerAvailable:false},task,reply,state);
  if(!book||book.chats.length!==1||book.chats[0]?.messages.length!==1)throw Error('PUBLIC_10A_NATIVE_REPLAY_CLIENT_REJECTED');
  chats.push(book.chats[0]);
 }
 let globalRevision=0, globalFilter:unknown={};
 await page.route('http://127.0.0.1:3000/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname,body=req.postDataJSON()??{},headers={'Access-Control-Allow-Origin':req.headers().origin??new URL(base).origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});calls.push({path,body});let result:unknown={},status=200;
 if(replay&&['/finance/analyzer-query','/finance/analyzer-task','/finance/analyzer-context','/finance/analyzer-chat',
  '/finance/analyzer-propose','/finance/preview','/finance/commit','/finance/analyzer-answer-rows'].includes(path)){
  status=403;result={code:'PUBLIC_10A_NATIVE_REPLAY_READ_ONLY'};
 }
 else if(path==='/session')result={name:'Synthetic user',scope:blocked?'restricted':'active',capabilities:['finance'],indefinite:true,timezone:'Europe/Moscow'};
 else if(path==='/access/tariffs')result={tariffs:[]};else if(path.startsWith('/access/')){status=404;result={code:'NOT_FOUND'};}
 else if(blocked&&path.startsWith('/finance/')){status=403;result={code:'FINANCE_ACCESS_REQUIRED'};}
 else if(path==='/finance/summary'||path==='/finance/state')result={...state,summary:aggregate(state.operations,body)};
 else if(path==='/finance/imports')result={batches:[],nextCursor:null};
 else if(path==='/finance/review-sessions')result={sessions:[]};
 else if(path==='/finance/analyzer-state')result={customerBudget,chats:chats.map(c=>({...c,matches:!body.search||(c.title+' '+c.messages.map(m=>m.question).join(' ')).toLocaleLowerCase('ru').includes(body.search.toLocaleLowerCase('ru')),messages:c.id===(body.chatId??chats[0]?.id)?c.messages:[]})),quota,providerAvailable:false,registryVersion,...(nativeReply?{taskProtocol:'cashneuro-analyzer-tasks/1'}:{})};
 else if(path==='/finance/analyzer-chat'){let c=chats.find(c=>c.id===body.id);if(body.create&&!c){c={id:body.id,title:'Новый диалог',pinned:false,createdAt:new Date().toISOString(),modifiedAt:new Date().toISOString(),messages:[],...(nativeReply?{chatEpoch:crypto.randomUUID()}:{})};chats.unshift(c);}if(body.delete)chats.splice(chats.findIndex(c=>c.id===body.id),1);else if(c){if(body.title)c.title=body.title;if(body.pinned!==undefined)c.pinned=body.pinned;}result={id:body.id,...(nativeReply&&c?{chatEpoch:c.chatEpoch}:{})};}
 else if(path==='/finance/analyzer-context'&&nativeReply){
  if(body.generation!==state.generation||(body.change&&body.change.revision!==globalRevision)){
   status=409;result={code:'AI_CONTEXT_CHANGED'};
  }else{
   if(body.change){globalRevision++;globalFilter=body.change.filter;}
   result={revision:globalRevision,filter:globalFilter,touched:{}};
  }
 }
 else if(path==='/finance/analyzer-task'&&nativeReply){
  const chat=chats.find(c=>c.id===body.chatId&&c.chatEpoch===body.chatEpoch);
  if(!chat||body.generation!==state.generation||body.globalRevision!==globalRevision){status=409;result={code:'AI_STATE_CHANGED'};}
  else{
   const reply=nativeReply(body as PendingTask,state,quota);
   if(reply.answer.revision===state.revision){
    const message={id:body.id,question:body.text,answer:reply.answer,createdAt:reply.answer.computedAt!,actionId:null,
     ...((reply.result as {version?:string})?.version==='cashneuro-recognition-checkpoint/1'?{recognitionDisplay:{version:'cashneuro-recognition-transcript/1',kind:'current_verified',generation:state.generation,observedRevision:state.revision}}:{})};
    if(chat.messages.some(m=>m.id===message.id))throw Error('DUPLICATE_SYNTHETIC_T8_REQUEST');
    chat.messages.push(message);
   }
   result=reply;
  }
 }
 else if(path==='/finance/analyzer-query'){const c=chats.find(c=>c.id===body.chatId)!;let m=c.messages.find(m=>m.id===body.id);if(!m){const prior=c.messages.find(m=>m.id===body.contextId),i=interpret(body.text,body.filter,prior?.answer.query,new Date('2026-10-11T12:00:00Z'));let answer:any={mode:i.relevance==='unrelated'?'redirect':i.relevance==='ambiguous'?'clarification':'unavailable',text:i.relevance==='unrelated'?'Я помогаю разбираться в финансах.':i.relevance==='ambiguous'?'Уточните показатель и период.':'Для такого вопроса нужна подключённая AI-модель.',registryVersion};if(i.query){const w=parseWidget({id:crypto.randomUUID(),name:'Расходы',metrics:[i.query.metric],grouping:i.query.grouping,comparison:{kind:i.query.comparison},filter:i.query.filter,chart:'table'});answer={...answer,mode:'deterministic',text:'Расчёт по вашим сохранённым операциям.',query:i.query,widget:w,result:calculateWidget(w,state.operations,state,{}),generation:state.generation,revision:state.revision,accountCount:1,periodFromQuestion:i.periodFromQuestion,followUp:i.followUp,computedAt:'2026-10-11T12:00:00Z'};c.title=body.text.slice(0,100);}m={id:body.id,question:body.text,answer,createdAt:new Date().toISOString(),actionId:null};c.messages.push(m);}result={id:m.id,answer:m.answer};if(failNext){failNext=false;return route.abort('failed');}}
 else if(path==='/finance/analyzer-propose'){const m=chats.flatMap(c=>c.messages).find(m=>m.id===body.tool.answerId)!;m.actionId=body.actionId;m.outcome={status:'previewed',tool:body.tool,confirmation:true};pending.set(body.actionId,body.tool.name==='finance_action'?body.tool.intent:{kind:'bulk_operations',operationIds:state.operations.map(o=>o.id),patch:body.tool.name==='set_inclusion'?{analyticsOverride:body.tool.value}:body.tool.patch});result={...syntheticPreview(body.actionId,detail),impact:{...syntheticPreview(body.actionId,detail).impact,details:{kind:pending.get(body.actionId)!.kind,operationIds:state.operations.map(o=>o.id)}},generation:state.generation,requiresConfirmation:true};}
 else if(path==='/finance/overview-views')result={views};
 else if(path==='/finance/overview')result={generation:state.generation,revision:state.revision,timezone:'Europe/Moscow',budgetOptions:[],...calculateOverview(state.operations,state,body.filter??{},body.widgets??defaultOverview().widgets)};
 else if(path==='/finance/operations-views')result={views:[]};
 else if(path==='/finance/operations-page'){const q=parseOperationsQuery(body.query??{}),r=queryOperations(state.operations,state,q);result={...r,operations:r.operations.slice(0,50),generation:state.generation,revision:state.revision,workspaceTotal:state.operations.length,offset:0,nextCursor:null};}
 else if(path==='/finance/operation')result={...detail,projection:state.operations.find(o=>o.id===body.id),revision:state.revision};
 else if(path==='/finance/preview'){pending.set(body.actionId,body.intent);result={...syntheticPreview(body.actionId,detail),impact:{before:state.summary,after:state.summary,affectedOperationIds:[],dependencyConflicts:[],details:{kind:body.intent.kind,name:body.intent.name,widgets:body.intent.definition?.widgets.length,operationsChanged:0}}};}
 else if(path==='/finance/commit'){const intent=pending.get(body.actionId)!;if(intent.kind==='save_overview_view'){const saved={id:intent.id,name:intent.name,isDefault:intent.isDefault,definition:parseOverviewView(intent.definition),dependencyStatus:'ready' as const,revision:'1',position:views.length,modifiedAt:'2026-10-11T00:00:00Z'};if(intent.isDefault)views.forEach(v=>v.isDefault=false);const index=views.findIndex(v=>v.id===intent.id);if(index<0)views.push(saved);else views[index]=saved;}if(intent.kind==='delete_overview_view')views.splice(views.findIndex(v=>v.id===intent.id),1);state.revision=String(Number(state.revision)+1);result={status:'committed',actionId:body.actionId,generation:state.generation,revision:state.revision};}
 if(failActionNext&&path==='/finance/analyzer-propose'){failActionNext=false;return route.abort();}
 await route.fulfill({status,headers,json:result});
 });if(beforeOpen)await beforeOpen();await page.goto(base+'#workspace');await expect(page.getByRole('navigation',{name:'Разделы сайта',exact:true})).toBeVisible();if(!replay)await expect(page.getByRole('region',{name:'Основные показатели'})).toBeVisible();await page.getByRole('link',{name:'Анализатор',exact:true}).click();await expect(page.getByRole('region',{name:'Финансовый диалог'})).toBeVisible();return {consoleKeys,state,chats,views,calls,category,other,fail:()=>{failNext=true;},failAction:()=>{failActionNext=true;},block:()=>{blocked=true;}};}

const log=(page:Page)=>page.getByRole('log',{name:'Сообщения диалога'});
async function send(page:Page,text:string){const input=page.getByLabel('Ваш финансовый вопрос',{exact:true});await input.fill(text);await expect(input).toHaveValue(text);await page.getByRole('button',{name:'Отправить вопрос',exact:true}).click();}
async function history(page:Page){if(page.viewportSize()!.width<700){const button=page.getByRole('button',{name:'Диалоги',exact:true});await expect(button).toBeVisible();await button.click();}}
test('semantic clarification restores the exact question for editing without submitting or overriding a draft',async({page})=>{
 const q='Покажи расходы в категории «Продукты» за тот период.',quote='за тот период',issued:string[]=[];
 await setup(page,undefined,undefined,(t,state,quota)=>{
  issued.push(t.text);return {id:t.id,quota,answer:{mode:'clarification',registryVersion,text:'За какой период считать?',notice:{kind:'clarification',code:'TASK_CLARIFICATION_REQUIRED'},clarificationDraft:{question:q,quote},generation:state.generation,revision:state.revision,computedAt:'2026-09-10T12:00:00.000Z'},result:{status:'ambiguous'}};
 });
 await send(page,q);
 const edit=log(page).getByRole('button',{name:'Дополнить исходный вопрос'}),composer=page.getByLabel('Ваш финансовый вопрос',{exact:true});
 await expect(edit).toBeEnabled();await composer.fill('Мой черновик');await expect(edit).toBeDisabled();await composer.fill('');await edit.click();
 await expect(composer).toHaveValue(q);await expect.poll(()=>composer.evaluate((el:HTMLTextAreaElement)=>el.value.slice(el.selectionStart,el.selectionEnd))).toBe(quote);expect(issued).toEqual([q]);
});
test('ledger clarification offers are explicit buttons; only a click submits the selected answer',async({page})=>{
 const q='Посчитай мою категорию «Продуктв»',chosen='Выбираю вариант 1 · '+('c'.repeat(32)),issued:string[]=[];
 await setup(page,undefined,undefined,(t,state,quota)=>{
  issued.push(t.text);
  const a=t.text===q?{mode:'clarification' as const,text:'Точного совпадения нет. Какую запись использовать?',notice:{kind:'clarification' as const,code:'TASK_ENTITY_CHOICE_REQUIRED'},
   entityChoices:[{label:'категория «Продукты»',reply:chosen}]}:{mode:'deterministic' as const,text:'Условия подтверждены.'};
  return {id:t.id,quota,answer:{...a,registryVersion,generation:state.generation,revision:state.revision,computedAt:'2026-09-10T12:00:00.000Z'},result:{status:t.text===q?'ambiguous':'completed'}};
 });
 await send(page,q);const option=log(page).getByRole('button',{name:'категория «Продукты»',exact:true});await expect(option).toBeVisible();
 expect(issued).toEqual([q]);await option.click();await expect.poll(()=>issued).toEqual([q,chosen]);await expect(log(page)).toContainText('Условия подтверждены.');
 await expect(option).toHaveCount(0);
});
test('current saved finance calculations, question period, context and exact operations drill',async({page},info)=>{const h=await setup(page);await send(page,'Мои расходы за сентябрь 2026');await expect(log(page)).toContainText('300 ₽');await expect(log(page)).toContainText('Период взят из вопроса');await send(page,'А по категориям?');await expect(log(page).getByRole('table')).toContainText('Synthetic food');await expect(log(page)).toContainText('данные пересчитаны заново');await page.screenshot({path:info.outputPath('analyzer-connected.png'),fullPage:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);await log(page).getByRole('button',{name:'Открыть в Операциях',exact:true}).last().click();await expect(page.getByRole('heading',{name:'Операции',exact:true})).toBeVisible();await expect.poll(()=>h.calls.filter(c=>c.path==='/finance/operations-page').at(-1)?.body.query.filter.from).toBe('2026-09-01');expect(await page.evaluate(()=>Object.keys(sessionStorage))).toEqual([]);});
test('history persists after reload, independent chat scope, explicit delete and rename',async({page})=>{const h=await setup(page);await send(page,'Мои расходы');await expect(log(page)).toContainText('300 ₽');await history(page);await page.getByRole('button',{name:'Настроить диалог: Мои расходы',exact:true}).click();await page.getByLabel('Название диалога',{exact:true}).fill('Saved question');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await expect(page.getByRole('dialog',{name:'Настройки диалога'})).toHaveCount(0);await history(page);await page.getByRole('button',{name:'Новый диалог',exact:true}).filter({visible:true}).click();await send(page,'А по категориям?');await expect(log(page)).toContainText('Уточните показатель');expect(h.chats).toHaveLength(2);await page.reload();await expect(page.getByRole('navigation',{name:'Разделы сайта',exact:true})).toBeVisible();await page.getByRole('link',{name:'Анализатор',exact:true}).click();await history(page);await page.getByRole('button',{name:'Saved question',exact:true}).filter({visible:true}).click();await expect(log(page)).toContainText('300 ₽');await history(page);await page.getByRole('button',{name:'Настроить диалог: Saved question',exact:true}).click();await page.getByRole('dialog',{name:'Настройки диалога'}).getByRole('button',{name:'Удалить',exact:true}).click();expect(h.chats).toHaveLength(2);await page.getByRole('button',{name:'Удалить диалог',exact:true}).click();await expect.poll(()=>h.chats.length).toBe(1);expect(h.state.operations).toHaveLength(2);});
test('local sanitation precedes network and raw query never enters storage or URL',async({page})=>{const h=await setup(page);await send(page,'Карта 4111 1111 1111 1111 someone@example.test');await expect(log(page)).toBeVisible();await expect.poll(()=>h.calls.filter(c=>c.path==='/finance/analyzer-query').length).toBe(1);const b=h.calls.filter(c=>c.path==='/finance/analyzer-query')[0]!.body;expect(b.text).not.toContain('4111');expect(b.text).not.toContain('someone@');expect(page.url()).not.toContain('4111');expect(await page.evaluate(()=>Object.keys(localStorage))).toEqual([]);expect(await page.evaluate(()=>Object.keys(sessionStorage))).toEqual([]);expect(h.consoleKeys).toEqual([]);});
test('untyped share validation keeps the whole draft editable and submits the edited text under a fresh id',async({page})=>{
 // HTTP/PG coverage separately verifies the code and real calculation. Here
 // the page is deliberately given only validation errors, never a fake answer.
 const h=await setup(page,undefined,undefined,()=>{throw Error('UNEXPECTED_UNSTUBBED_SHARE');});
 const sent:PendingTask[]=[];
 await page.route('http://127.0.0.1:3000/finance/analyzer-task',async route=>{
  if(route.request().method()==='OPTIONS')return route.fallback();
  sent.push(route.request().postDataJSON() as PendingTask);
  await route.fulfill({status:409,headers:{'Access-Control-Allow-Origin':new URL(base).origin,
   'Access-Control-Allow-Credentials':'true'},json:{code:sent.length===1?'ANALYZER_SHARE_NAME_ROLE_REQUIRED':'DEPENDENCY_UNAVAILABLE'}});
 });
 const question='Какую долю всех расходов занимает «Учебная лавка» за январь 2024 года?';
 const edited=question.replace('занимает «','занимает категория «'),input=page.getByLabel('Ваш финансовый вопрос',{exact:true});
 await send(page,question);await expect(page.getByRole('alert')).toContainText('категория, продавец или счёт');
 await expect(input).toHaveValue(question);await expect(input).toBeEditable();
 await expect(page.getByRole('button',{name:'Повторить тот же вопрос',exact:true})).toHaveCount(0);
 await send(page,edited);await expect.poll(()=>sent.length).toBe(2);
 expect(sent.map(x=>x.text)).toEqual([question,edited]);
 expect(sent[1]!.id).not.toBe(sent[0]!.id);expect(sent[1]!.chatId).toBe(sent[0]!.chatId);
 expect(sent[1]!.chatEpoch).toBe(sent[0]!.chatEpoch);expect(h.chats[0]!.messages).toHaveLength(0);
 expect(h.calls.filter(c=>c.path==='/finance/analyzer-task-cancel')).toHaveLength(0);
});
test('untyped share validation never replaces a newer draft during initial chat creation or in an existing chat',async({page})=>{
 const h=await setup(page,undefined,undefined,()=>{throw Error('UNEXPECTED_UNSTUBBED_SHARE');});
 const question='Какую долю всех расходов занимает «Учебная лавка» за январь 2024 года?',newer='Другой вопрос, ещё не отправляю';
 const input=page.getByLabel('Ваш финансовый вопрос',{exact:true}),button=page.getByRole('button',{name:'Отправить вопрос',exact:true});
 const ctx=()=>{let open!:()=>void;const wait=new Promise<void>(r=>open=r);return {open,wait};};
 const create=ctx(),creating=ctx(),posted=ctx(),releaseReply=ctx();let count=0;
 await page.route('http://127.0.0.1:3000/finance/analyzer-chat',async route=>{
  if(route.request().method()==='OPTIONS')return route.fallback();
  creating.open();await create.wait;return route.fallback();
 });
 await page.route('http://127.0.0.1:3000/finance/analyzer-task',async route=>{
  if(route.request().method()==='OPTIONS')return route.fallback();
  if(++count===2){posted.open();await releaseReply.wait;}
  await route.fulfill({status:409,headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true'},
   json:{code:'ANALYZER_SHARE_NAME_ROLE_REQUIRED'}});
 });
 await send(page,question);await creating.wait;
 try{await input.fill(newer);}finally{create.open();}
 await expect.poll(()=>count).toBe(1);await expect(button).toBeEnabled();await expect(input).toHaveValue(newer);
 await expect(page.getByRole('alert')).toHaveCount(0);expect(h.chats).toHaveLength(1);
 // Reload authoritative chat metadata. It has no claimed first turn.
 await page.getByRole('link',{name:'Операции',exact:true}).click();
 await page.getByRole('link',{name:'Анализатор',exact:true}).click();
 await send(page,question);await posted.wait;
 try{await input.fill(newer);await input.clear();}finally{releaseReply.open();}
 await expect(button).toBeVisible();await expect(input).toHaveValue('');await expect(button).toBeDisabled();
 await expect(page.getByRole('alert')).toHaveCount(0);expect(h.chats).toHaveLength(1);
 expect(h.calls.filter(c=>c.path==='/finance/analyzer-task-cancel')).toHaveLength(0);
});
test('lost response retries exact question ID without duplicating saved answer',async({page})=>{const h=await setup(page);h.fail();await send(page,'Мои расходы');await expect(page.getByRole('button',{name:'Повторить тот же вопрос'})).toBeVisible();await page.getByRole('button',{name:'Повторить тот же вопрос'}).click();await expect(log(page)).toContainText('300 ₽');const requests=h.calls.filter(c=>c.path==='/finance/analyzer-query');expect(requests).toHaveLength(2);expect(requests[0]!.body).toEqual(requests[1]!.body);expect(h.chats[0]!.messages).toHaveLength(1);});
test('revoked access during delayed response removes transcript and rejects its late resurrection',async({page})=>{const h=await setup(page);let release!:()=>void,seen!:()=>void,finished!:()=>void;const gate=new Promise<void>(r=>release=r),started=new Promise<void>(r=>seen=r),delivered=new Promise<void>(r=>finished=r);await page.route('http://127.0.0.1:3000/finance/analyzer-query',async route=>{if(route.request().method()==='OPTIONS')return route.fallback();seen();await gate;try{await route.fulfill({headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true'},json:{id:crypto.randomUUID(),answer:{text:'Late private result'}}});}catch{}finally{finished();}});await send(page,'Мои расходы');await started;h.block();try{await page.evaluate(()=>document.querySelector<HTMLButtonElement>('button[aria-label="Обновить данные"]')?.click());await expect(page.getByRole('heading',{name:'Доступ ещё не активен',exact:true})).toBeVisible();}finally{release();}await delivered;await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));await expect(page.getByRole('region',{name:'Финансовый диалог'})).toHaveCount(0);await expect(page.getByText('Late private result')).toHaveCount(0);});

test('malformed chat response leaves Review and navigation usable and exposes retry',async({page})=>{await setup(page);await page.route('http://127.0.0.1:3000/finance/analyzer-state',async route=>{if(route.request().method()==='OPTIONS')return route.fallback();await route.fulfill({headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true'},json:{}});});await page.getByRole('link',{name:'Обзор',exact:true}).click();await page.getByRole('link',{name:'Анализатор',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Не удалось проверить ответ сервера');await expect(page.getByRole('button',{name:'Повторить загрузку диалогов'})).toBeEnabled();await page.getByRole('link',{name:'Операции',exact:true}).click();await expect(page.getByRole('heading',{name:'Операции',exact:true})).toBeVisible();});

test('Analyzer shared filters apply global scope and explicit question dates override it',async({page})=>{const h=await setup(page);const dialog=page.getByRole('group',{name:'Общие фильтры'});await dialog.getByLabel('С даты',{exact:true}).fill('2026-10-01');await dialog.getByLabel('По дату',{exact:true}).fill('2026-10-31');await send(page,'Мои расходы');await expect(log(page)).toContainText('0 ₽');await send(page,'Мои расходы за сентябрь 2026');await expect(log(page)).toContainText('300 ₽');const requests=h.calls.filter(c=>c.path==='/finance/analyzer-query');expect(requests[0]!.body.filter.from).toBe('2026-10-01');expect(h.chats[0]!.messages[1]!.answer.query!.filter.from).toBe('2026-09-01');});


test('chat selection survives a later background search while its first response is delayed',async({page})=>{const h=await setup(page);await send(page,'Мои расходы');await expect(log(page)).toContainText('300 ₽');await history(page);await page.getByRole('button',{name:'Новый диалог',exact:true}).filter({visible:true}).click();await send(page,'А по категориям?');await expect(log(page)).toContainText('Уточните показатель');const wanted=h.chats[1]!.id;let release!:()=>void,seen!:()=>void,hold=true;const gate=new Promise<void>(r=>release=r),started=new Promise<void>(r=>seen=r),reads:string[]=[];await page.route('http://127.0.0.1:3000/finance/analyzer-state',async route=>{if(route.request().method()==='OPTIONS')return route.fallback();const body=route.request().postDataJSON();reads.push(body.chatId);if(body.chatId===wanted&&hold){hold=false;seen();await gate;}await route.fulfill({headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true'},json:{chats:h.chats.map(c=>({...c,matches:true,messages:c.id===body.chatId?c.messages:[]})),quota:{available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null},providerAvailable:false,registryVersion}});});await history(page);await page.getByRole('button',{name:'Мои расходы',exact:true}).filter({visible:true}).click();await started;await history(page);const priorReads=reads.length;try{await page.getByLabel('Поиск диалогов',{exact:true}).filter({visible:true}).fill('Мои');await expect.poll(()=>reads.length).toBeGreaterThan(priorReads);expect(reads.at(-1)).toBe(wanted);}finally{release();}await expect(log(page)).toContainText('300 ₽');const opened=page.getByRole('dialog',{name:'Диалоги',exact:true});if(await opened.count())await opened.getByRole('button',{name:'Закрыть',exact:true}).click();await expect(opened).toHaveCount(0);});


test('editing the next question while a request is in flight preserves the new draft',async({page})=>{const h=await setup(page);let release!:()=>void,seen!:()=>void,hold=true;const gate=new Promise<void>(r=>release=r),started=new Promise<void>(r=>seen=r);await page.route('http://127.0.0.1:3000/finance/analyzer-query',async route=>{if(route.request().method()==='OPTIONS')return route.fallback();if(hold){hold=false;seen();await gate;}return route.fallback();});await send(page,'Мои расходы');await started;const input=page.getByLabel('Ваш финансовый вопрос',{exact:true});try{await history(page);await page.getByLabel('Поиск диалогов',{exact:true}).filter({visible:true}).fill('Новый');await expect.poll(()=>h.calls.some(c=>c.path==='/finance/analyzer-state'&&c.body.search==='Новый')).toBe(true);await expect(page.locator('button[aria-current="true"]').filter({visible:true})).toHaveText('Новый диалог');if(page.viewportSize()!.width<700)await page.getByRole('button',{name:'Закрыть: Диалоги',exact:true}).click();await input.fill('А по категориям?');await expect(page.getByRole('button',{name:'Отправить вопрос',exact:true})).toBeDisabled();}finally{release();}await expect(log(page)).toContainText('300 ₽');await expect(page.getByRole('button',{name:'Отправить вопрос',exact:true})).toBeEnabled();await expect(input).toHaveValue('А по категориям?');await page.getByRole('button',{name:'Отправить вопрос',exact:true}).click();await expect(log(page).getByRole('table')).toContainText('Synthetic food');});


test('calculator answers show the exact assumptions and natural proposals require explicit confirmation',async({page})=>{
 const h=await setup(page),chat={id:crypto.randomUUID(),title:'Расчёты и настройки',pinned:false,createdAt:new Date().toISOString(),modifiedAt:new Date().toISOString(),messages:[] as Message[]};
 const calculation=calculateFinancial({kind:'loan',principalRubles:'100',annualRatePercent:'12',months:1,payment:'annuity'});
 chat.messages.push({id:crypto.randomUUID(),question:'Аннуитет 100 рублей, 12%, месяц',answer:{mode:'ai',registryVersion,text:'Проценты: 1 ₽. Всего: 101 ₽.',calculation},createdAt:new Date().toISOString(),actionId:null});
 const id=crypto.randomUUID(),intent={kind:'account' as const,id:h.state.accounts[0]!.id,patch:{name:'Основной счёт'}};
 chat.messages.push({id,question:'Переименуй счёт',answer:{mode:'ai',registryVersion,text:'Пока ничего не сохранено.',proposal:{version:'cashneuro-change-proposal/1',intent,title:'Название счёта',description:['Основной счёт'],sourceAnswerId:null}},createdAt:new Date().toISOString(),actionId:null});
 h.chats.unshift(chat);await page.getByRole('button',{name:'Обновить данные',exact:true}).click();await page.getByRole('link',{name:'Операции',exact:true}).click();await page.getByRole('link',{name:'Анализатор',exact:true}).click();
 await page.getByText('Как рассчитано · условия и график',{exact:true}).click();await expect(page.getByRole('region',{name:'Расчётный график кредита'})).toContainText('101');await expect(page.getByRole('log')).toContainText('не официальный график банка');
 await page.getByRole('button',{name:'Проверить последствия предложения',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();expect(h.calls.filter(c=>c.path==='/finance/commit')).toHaveLength(0);
 expect(h.calls.filter(c=>c.path==='/finance/analyzer-propose').at(-1)?.body.tool).toEqual({name:'finance_action',answerId:id,intent});
 await page.getByRole('button',{name:'Отмена',exact:true}).click();expect(h.calls.filter(c=>c.path==='/finance/commit')).toHaveLength(0);await expect(page.getByRole('button',{name:'Проверить последствия предложения',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

test('device commands show a local proposal, apply and undo without an AI or financial write',async({page})=>{
 const h=await setup(page);await send(page,'Включи тёмную тему');
 const panel=page.getByRole('region',{name:'Настройка из Анализатора'});await expect(panel).toBeVisible();expect(h.calls.filter(c=>['/finance/analyzer-query','/finance/analyzer-task','/finance/preview','/finance/commit'].includes(c.path))).toHaveLength(0);
 await panel.getByRole('button',{name:'Применить настройку',exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await panel.getByRole('button',{name:'Отменить настройку',exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-theme','system');expect(h.calls.filter(c=>c.path==='/finance/commit')).toHaveLength(0);
});


test('monthly budget shows the purchased Analyzer units within the total limit',async({page})=>{
 await setup(page,undefined,{limit:10000,remaining:8300,extra:2000,resetAt:'2026-11-30T21:00:00Z'});
 await page.getByRole('button',{name:'Лимит Анализатора',exact:true}).click();
 const limit=page.getByRole('dialog',{name:'Лимит Анализатора'});
 await expect(limit).toContainText(/Осталось 10\s300 из 12\s000 ед\./);
 await expect(limit).toContainText(/Из них докупленных — 2\s000 единиц/);
 await expect(limit.getByRole('button',{name:'Докупить лимит'})).toBeVisible();
});


test('pending question can be resumed with the retry button without creating another request',async({page})=>{const h=await setup(page);h.fail();await send(page,'Мои расходы за сентябрь 2026');await expect(page.getByRole('button',{name:'Повторить тот же вопрос',exact:true})).toBeVisible();const resume=page.getByRole('button',{name:'Повторить тот же вопрос',exact:true});await expect(resume).toBeEnabled();await resume.click();await expect(page.getByRole('button',{name:'Отправить вопрос',exact:true})).toBeVisible();await expect.poll(()=>h.calls.filter(c=>c.path==='/finance/analyzer-query').length).toBe(2);await expect.poll(()=>h.chats[0]!.messages.length).toBe(1);const queries=h.calls.filter(c=>c.path==='/finance/analyzer-query');expect(queries).toHaveLength(2);expect(queries[0]!.body.id).toBe(queries[1]!.body.id);expect(h.chats[0]!.messages).toHaveLength(1);});

test('pending question immediately shows the submitted text and waiting state, then becomes one saved message',async({page})=>{
 const h=await setup(page);let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route('http://127.0.0.1:3000/finance/analyzer-query',async route=>{
  if(route.request().method()==='OPTIONS')return route.fallback();
  await gate;await route.fallback();
 });
 try{
  await send(page,'Мои расходы за сентябрь 2026');
  const pending=log(page).locator('article[data-pending-question]');
  await expect(pending).toBeVisible();await expect(pending).toContainText('Мои расходы за сентябрь 2026');
  await expect(pending.getByRole('status')).toHaveText('Готовим ответ…');
 }finally{release();}
 await expect(log(page)).toContainText('300 ₽');
 await expect(log(page).locator('article[data-pending-question]')).toHaveCount(0);
 await expect(log(page).getByText('Мои расходы за сентябрь 2026',{exact:true})).toHaveCount(1);
 expect(h.calls.filter(c=>c.path==='/finance/analyzer-query')).toHaveLength(1);
});

test('Analyzer packages keep catalog prices and show payment only when configured',async({page})=>{
 await setup(page,async()=>{
  await page.route('http://127.0.0.1:3000/finance/ai-packages',async route=>{
   if(route.request().method()==='OPTIONS')return route.fallback();
   await route.fulfill({headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true'},json:{enabled:false,pending:[],packages:[
    {id:'pack-1000',units:1000,priceMinor:3900},{id:'pack-2000',units:2000,priceMinor:6900},{id:'pack-5000',units:5000,priceMinor:14900},{id:'pack-10000',units:10000,priceMinor:26900},
   ]}});
  });
 });
 await page.getByRole('button',{name:'Лимит Анализатора',exact:true}).click();
 await page.getByRole('button',{name:'Докупить лимит',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Пополнить лимит Анализатора'});
 await expect(dialog.getByRole('radio')).toHaveCount(4);
 await expect(dialog.getByText('Неиспользованные единицы из купленных пакетов переносятся на следующий месяц.')).toBeVisible();
 await dialog.getByRole('radio',{name:/5\s000 единиц/}).check();
 await expect(dialog.getByRole('button',{name:/Перейти к оплате · 149/})).toBeDisabled();
 await expect(dialog.getByText('Оплата пока не подключена.',{exact:false})).toHaveCount(0);
});

test('multi-step report shows calculations, official source links and red step errors without page overflow',async({page})=>{
 const h=await setup(page),chat:Chat={id:crypto.randomUUID(),title:'Связанный расчёт',pinned:false,createdAt:new Date().toISOString(),modifiedAt:new Date().toISOString(),messages:[]};
 chat.messages.push({id:crypto.randomUUID(),question:'Расчёт и источник',answer:{mode:'ai',registryVersion,text:'Связанный ответ',report:{version:'cashneuro-report/1',facts:[],narrative:[{kind:'conclusion',text:'Расчёт по заданным условиям.'}],sections:[
  {index:1,label:'Проценты',calculation:calculateFinancial({kind:'percentage',baseRubles:'1000',percent:'10'})},
  {index:2,label:'Официальный источник',sources:{version:'cashneuro-financial-sources/1',request:{kind:'key_rate'},sources:[{id:'s1',title:'Банк России',url:'https://www.cbr.ru/hd_base/KeyRate/',retrievedAt:'2026-09-10T12:00:00Z',publishedDate:'2026-09-10',facts:[{label:'Тестовая ставка',value:'10%',unit:'percent'}],notice:'Ставка договора задаётся отдельно.'}]}},
  {index:3,label:'Недостающие условия',error:{code:'REPORT_REFERENCE_MISSING',text:'Укажите сумму и срок для этого расчёта.'}},
  {index:4,label:'Налог',calculation:calculateFinancial({kind:'tax_by_rules',incomeRubles:'1000',exemptionRubles:'100',rounding:'kopeck',bands:[{upToRubles:null,ratePercent:'10'}]})},
  {index:5,label:'Нерегулярные взносы',calculation:calculateFinancial({kind:'savings_schedule',initialRubles:'0',annualRatePercent:'0',months:3,additions:[{month:1,amountRubles:'100'},{month:3,amountRubles:'200'}]})}
 ]}},createdAt:new Date().toISOString(),actionId:null});
 h.chats.unshift(chat);await page.getByRole('button',{name:'Обновить данные',exact:true}).click();await page.getByRole('link',{name:'Операции',exact:true}).click();await page.getByRole('link',{name:'Анализатор',exact:true}).click();
 const report=page.getByRole('region',{name:'Связанный финансовый ответ'});await expect(report).toBeVisible();await expect(report.getByRole('link',{name:'Банк России'})).toHaveAttribute('href','https://www.cbr.ru/hd_base/KeyRate/');await report.getByText('Источник и актуальность',{exact:true}).click();await expect(report).toContainText('по МСК');for(const summary of await report.locator('summary').filter({hasText:'Как рассчитано и условия'}).all())await summary.click();await expect(report).toContainText('Ставки и пороги');await expect(report).toContainText('Месяц 3: 200 ₽');const alert=report.getByRole('alert');await expect(alert).toContainText('Укажите сумму и срок');await expect(alert).toHaveCSS('color',/rgb\((181, 45, 70|255, 166, 181)\)/);expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});


test('new chat waits for creation before accepting a draft and preserves the previous draft',async({page})=>{
 const h=await setup(page);await send(page,'Мои расходы');await expect(log(page)).toContainText('300 ₽');
 const input=page.getByLabel('Ваш финансовый вопрос',{exact:true});await input.fill('Несохранённый прежний вопрос');
 let release!:()=>void,started!:()=>void;const gate=new Promise<void>(r=>release=r),seen=new Promise<void>(r=>started=r);
 await page.route('http://127.0.0.1:3000/finance/analyzer-chat',async route=>{if(route.request().method()==='OPTIONS')return route.fallback();if(route.request().postDataJSON().create){started();await gate;}return route.fallback();});
 await history(page);await page.getByRole('button',{name:'Новый диалог',exact:true}).filter({visible:true}).click();await seen;
 try{await expect(input).toBeDisabled();}finally{release();}
 await expect(input).toBeEditable();await expect(input).toHaveValue('');await input.fill('Вопрос нового диалога');await expect(input).toHaveValue('Вопрос нового диалога');expect(h.chats[1]!.messages).toHaveLength(1);
 await history(page);await page.getByRole('button',{name:'Мои расходы',exact:true}).filter({visible:true}).click();await expect(input).toHaveValue('Несохранённый прежний вопрос');
});

test('deleting a chat keeps confirmation until the refreshed context can accept the next question',async({page})=>{
 const h=await setup(page);await send(page,'Мои расходы');await expect(log(page)).toContainText('300 ₽');const deletedId=h.chats[0]!.id;
 let deleted=false,release!:()=>void,started!:()=>void;const gate=new Promise<void>(r=>release=r),seen=new Promise<void>(r=>started=r);
 await page.route('http://127.0.0.1:3000/finance/analyzer-chat',async route=>{if(route.request().method()!=='OPTIONS'&&route.request().postDataJSON().delete)deleted=true;return route.fallback();});
 await page.route('http://127.0.0.1:3000/finance/analyzer-state',async route=>{if(route.request().method()!=='OPTIONS'&&deleted){started();await gate;}return route.fallback();});
 await history(page);await page.getByRole('button',{name:/^Настроить диалог:/}).filter({visible:true}).click();await page.getByRole('dialog',{name:'Настройки диалога',exact:true}).getByRole('button',{name:'Удалить',exact:true}).click();
 const confirmation=page.getByRole('dialog',{name:'Удалить диалог?',exact:true});await confirmation.getByRole('button',{name:'Удалить диалог',exact:true}).click();await seen;
 try{await expect(confirmation).toBeVisible();await expect(page.getByLabel('Ваш финансовый вопрос',{exact:true})).toBeDisabled();}finally{release();}
 await expect(confirmation).toHaveCount(0);const field=page.getByLabel('Ваш финансовый вопрос',{exact:true});await expect(field).toBeEditable();await expect(field).toHaveValue('');await field.fill('Мои расходы');
 await expect(page.getByRole('button',{name:'Отправить вопрос',exact:true})).toBeEnabled();await page.getByRole('button',{name:'Отправить вопрос',exact:true}).click();await expect(log(page)).toContainText('300 ₽');expect(h.chats).toHaveLength(1);expect(h.chats[0]!.id).not.toBe(deletedId);
});

test('loan answer shows monthly payment components, exact comparison totals and spaced pagination without internal versions',async({page},info)=>{
 const h=await setup(page),a=calculateFinancial({kind:'loan',principalRubles:'420000',annualRatePercent:'19.5',months:48,payment:'annuity'}),b=calculateFinancial({kind:'loan',principalRubles:'420000',annualRatePercent:'19.5',months:48,payment:'differentiated'});
 h.chats.unshift({id:crypto.randomUUID(),title:'Сравнение кредитов',pinned:false,createdAt:new Date().toISOString(),modifiedAt:new Date().toISOString(),messages:[{id:crypto.randomUUID(),question:'Сравни эти два варианта',answer:{mode:'ai',registryVersion,text:'Расчёты по заданным условиям.',report:{version:'cashneuro-report/1',facts:[],narrative:[],sections:[{index:1,label:'Аннуитетный',calculation:a},{index:2,label:'Дифференцированный',calculation:b}]}},createdAt:new Date().toISOString(),actionId:null}]});
 await page.getByRole('button',{name:'Обновить данные',exact:true}).click();await page.getByRole('link',{name:'Операции',exact:true}).click();await page.getByRole('link',{name:'Анализатор',exact:true}).click();
 await expect(page.getByRole('region',{name:'Сравнение кредитных расчётов',exact:true})).toBeVisible();await expect(log(page)).not.toContainText('Наименьшая сумма процентов');await expect(page.getByRole('img',{name:/Ежемесячные платежи: основной долг и проценты/})).toHaveCount(2);await expect(log(page)).not.toContainText('Версия');await expect(log(page)).not.toContainText('Экономия процентов');
 const section=page.getByRole('region',{name:'Дифференцированный',exact:true});await section.getByText('Как рассчитано · условия и график',{exact:true}).click();const table=section.getByRole('region',{name:'Расчётный график кредита',exact:true}),more=section.getByRole('button',{name:'Показать ещё месяцы · 12 из 48',exact:true});
 await expect(table.getByRole('columnheader')).toHaveCount(5);const bounds=await table.boundingBox(),button=await more.boundingBox();expect(button!.y-(bounds!.y+bounds!.height)).toBeGreaterThanOrEqual(12);await more.click();await expect(table.getByRole('row')).toHaveCount(37);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);await page.screenshot({path:info.outputPath('loan-payment-comparison.png'),fullPage:true});expect(h.calls.filter(c=>['/finance/analyzer-query','/finance/analyzer-task'].includes(c.path))).toHaveLength(0);
});

test('answers expose only calculation details and operation navigation; returning to Analyzer keeps the loaded transcript',async({page})=>{
 const h=await setup(page);await send(page,'Мои расходы');await expect(log(page)).toContainText('300 ₽');
 const actions=log(page).locator('article').last();await expect(actions.getByRole('button',{name:'Как рассчитано',exact:true})).toBeVisible();await expect(actions.getByRole('button',{name:'Открыть в Операциях',exact:true})).toBeVisible();
 for(const name of ['Сохранить на Обзор','Изменить данные','Исключить операции ответа'])await expect(actions.getByRole('button',{name,exact:true})).toHaveCount(0);
 await page.getByRole('link',{name:'Обзор',exact:true}).click();let release!:()=>void;const gate=new Promise<void>(r=>release=r);
 await page.route('http://127.0.0.1:3000/finance/analyzer-state',async route=>{if(route.request().method()==='OPTIONS')return route.fallback();await gate;await route.fallback();});
 try{await page.getByRole('link',{name:'Анализатор',exact:true}).click();await expect(log(page)).toContainText('300 ₽',{timeout:1000});await expect(page.getByText('Загружаем диалоги…',{exact:true})).toHaveCount(0);}finally{release();}
 expect(h.calls.filter(c=>c.path==='/finance/commit')).toHaveLength(0);
});

test('unverified history after a successful query retains the exact request until it is confirmed',async({page})=>{
 const h=await setup(page);let malformed=true;
 await page.route('http://127.0.0.1:3000/finance/analyzer-state',async route=>{
  if(route.request().method()==='OPTIONS')return route.fallback();
  if(malformed&&h.chats.some(c=>c.messages.length)){
   malformed=false;
   await route.fulfill({headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true'},json:{}});
  }else await route.fallback();
 });
 await send(page,'Мои расходы');
 await expect(page.getByRole('button',{name:'Повторить тот же вопрос',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Повторить тот же вопрос',exact:true}).click();
 await expect(log(page)).toContainText('300 ₽');
 const requests=h.calls.filter(c=>c.path==='/finance/analyzer-query');
 expect(requests).toHaveLength(2);expect(requests[0]!.body).toEqual(requests[1]!.body);
 expect(h.chats[0]!.messages).toHaveLength(1);
});

test('historical results retain their saved values and show current-data warning and specific guidance',async({page})=>{
 const h=await setup(page);
 await send(page,'Мои расходы');await expect(log(page)).toContainText('300 ₽');
 const m=h.chats[0]!.messages[0]!;m.answer.text='Проверьте, какими из этих сервисов вы пользуетесь.';
 h.state.revision='2';
 await page.getByRole('button',{name:'Обновить данные',exact:true}).click();
 await expect(log(page)).toContainText('Сохранённый расчёт: финансовые данные изменились');
 await expect(log(page)).toContainText('Проверьте, какими из этих сервисов вы пользуетесь.');
 await expect(log(page)).toContainText('300 ₽');
});

// Connected app UI, synthetic task transport: this is not authenticated API/PG or formal T8.
test('synthetic purchase list renders whole amounts and expense shares on send and reload',async({page})=>{
 const h=await setup(page,undefined,undefined,(task,w,quota)=>({id:task.id,quota,answer:recognitionPurchaseMessage(w,registryVersion).answer,
  result:{version:'cashneuro-recognition-checkpoint/1',historical:false,replayed:false,status:'ok',asOfRevision:w.revision}}));
 const question=recognitionPurchaseMessage(h.state).question;
 const body=log(page).getByRole('article').filter({hasText:question});
 const check=async()=>{
  const table=body.getByRole('table',{name:'Покупки, учтённые в расходах',exact:true});
  await expect(table).toBeVisible();
  await expect(table.getByRole('columnheader')).toHaveText(['Дата','Полная сумма покупки','Учтено в расходах']);
  const rows=table.locator('tbody tr');await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).locator('td')).toHaveText(['25.01.2024','154,99 ₽','39,99 ₽']);
  await expect(rows.nth(1).locator('td')).toHaveText(['25.01.2024','154,99 ₽','0,00 ₽']);
  await expect(rows.nth(2).locator('td')).toHaveText(['15.01.2024','120,00 ₽','−0,25 ₽']);
  await expect(body.locator('button,a,[data-operation-id]')).toHaveCount(0);
  const region=body.getByRole('region',{name:'Строки покупок'});await region.focus();await expect(region).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 };
 await send(page,question);await check();await page.reload();
 await page.getByRole('link',{name:'Анализатор',exact:true}).click();await check();
 expect(h.calls.filter(c=>c.path==='/finance/analyzer-task')).toHaveLength(1);
 // Same operator, no typed list: never create rows from the question or an unavailable summary.
 for(const m of h.chats[0]!.messages){delete m.answer.purchaseList;m.answer.mode='unavailable';m.answer.text='Полный список покупок не подтверждён.';}
 await page.reload();await page.getByRole('link',{name:'Анализатор',exact:true}).click();
 await expect(body).toContainText('Полный список покупок не подтверждён.');
 await expect(body.getByRole('table')).toHaveCount(0);await expect(body).not.toContainText('нет покупок');
 expect(h.calls.filter(c=>['/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/commit'].includes(c.path))).toHaveLength(0);
});

test('synthetic purchase list: at 320px all 50 rows and long exact amounts stay inside the scrollable table',async({page},info)=>{
 test.skip(info.project.name!=='mobile','Original 320px reflow check');
 await page.setViewportSize({width:320,height:700});
 const h=await setup(page,undefined,undefined,(task,w,quota)=>{
  const {answer}=recognitionPurchaseMessage(w,registryVersion);
  // Whole magnitude of signed BIGINT minimum. Deliberately keep both long columns;
  // no binary float conversion, deduplication, clipping or page-wide overflow.
  const row={day:'2024-01-15',purchaseMinor:'9223372036854775808',expenseMinor:'9223372036854775807'};
  return {id:task.id,quota,answer:{...answer,text:'Расходы по подтверждённой выборке. Покупок: 50.',
   purchaseList:{version:answer.purchaseList.version,rows:Array(50).fill(row),count:50,totalMinor:'461168601842738790350'}},
   result:{version:'cashneuro-recognition-checkpoint/1',historical:false,replayed:false,status:'ok',asOfRevision:w.revision}};
 });
 await send(page,recognitionPurchaseMessage(h.state).question);
 const region=log(page).getByRole('region',{name:'Строки покупок'}),rows=region.getByRole('table').locator('tbody tr');
 await expect(rows).toHaveCount(50);
 await expect(rows.last().locator('td')).toHaveText(['15.01.2024','92 233 720 368 547 758,08 ₽','92 233 720 368 547 758,07 ₽']);
 expect(await region.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
 await region.focus();await page.keyboard.press('ArrowRight');await expect.poll(()=>region.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

test('verified category groups are responsive read-only rows with one signed coverage explanation',async({page})=>{
 const h=await setup(page),m=recognitionCategoryMessage(h.state,registryVersion);
 m.answer.text+=' Возврат отнесён к выбранному периоду.';
 h.chats.unshift({id:crypto.randomUUID(),chatEpoch:crypto.randomUUID(),title:'Категории расходов',pinned:false,
  createdAt:m.createdAt,modifiedAt:m.createdAt,messages:[m]});
 await page.getByRole('button',{name:'Обновить данные',exact:true}).click();
 await page.getByRole('link',{name:'Операции',exact:true}).click();
 await page.getByRole('link',{name:'Анализатор',exact:true}).click();
 const article=log(page).getByRole('article').filter({hasText:m.question});
 const table=article.getByRole('table',{name:'Расходы по категориям'});
 await expect(table).toBeVisible();
 await expect(table.getByRole('columnheader')).toHaveCount(2);
 await expect(table.getByRole('row')).toHaveCount(6);
 await expect(table.getByRole('row',{name:/Возвраты/})).toContainText(/−500,00\s₽/u);
 await expect(table.getByRole('row',{name:/Итог по известным операциям/})).toContainText(/5\s100,00\s₽/u);
 await expect(article).toContainText('01.10.2026 — 31.10.2026 включительно');
 await expect(article.getByText('Полнота выписок в часовом поясе профиля не подтверждена.',{exact:false})).toHaveCount(1);
 await expect(article.getByText('Возврат отнесён к выбранному периоду.',{exact:true})).toBeVisible();
 await expect(article.getByText(/Продукты:\s4\s000/)).toHaveCount(0);
 await expect(article.locator('a,button,[data-operation-id]')).toHaveCount(0);
 expect(h.calls.filter(c=>['/finance/analyzer-query','/finance/analyzer-task','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/commit'].includes(c.path))).toHaveLength(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

// A connected browser regression against the existing component tree. The
// native financial result is real typed calculator output; the task transport
// is explicitly synthetic. It cannot certify PostgreSQL, admin export or 10A.
const hypotheticalProfiles = [
 {name:'already reached goal', question:'До какой даты нужна сумма цели 500000 рублей при начальных 500000, ставке 0% и взносе 150000 в месяц?',
  input:{kind:'goal_term',targetRubles:'500000',initialRubles:'500000',annualRatePercent:'0',monthlyAdditionRubles:'150000'},
  facts:['50000000','15000000','0','50000000'],rows:0},
 {name:'goal term growth',question:'Какой срок накопления 5000 рублей при начальных 2000, ставке 12% и взносе 1000 рублей в месяц?',
  input:{kind:'goal_term',targetRubles:'5000',initialRubles:'2000',annualRatePercent:'12',monthlyAdditionRubles:'1000'},
  facts:['500000','100000','3','509070'],rows:3},
 {name:'saving goal with full schedule',question:'Сколько нужно откладывать, чтобы за 14 месяцев накопить 14000 рублей с 0% от нуля?',
  input:{kind:'savings_goal',targetRubles:'14000',initialRubles:'0',annualRatePercent:'0',months:14},
  facts:['1400000','100000','14','1400000'],rows:14},
 {name:'native deposit',question:'Рассчитай вклад 100000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией.',
  input:{kind:'deposit',principalRubles:'100000',annualRatePercent:'12',months:2,capitalization:true},
  facts:['10000000','201000','10201000'],rows:2},
 {name:'native zero-rate loan',question:'Кредит 120000 рублей под 0% на 1 год, дифференцированный платёж.',
  input:{kind:'loan',principalRubles:'120000',annualRatePercent:'0',months:12,payment:'differentiated'},
  facts:['12000000','1000000','0','12000000'],rows:12},
] as const satisfies readonly {name:string;question:string;input:CalculatorInput;facts:readonly string[];rows:number}[];
const checkNativeReply=(calculation:CalculatorResult,question:string,stale=false):SyntheticNativeReply=>(task,state,quota)=>{
 expect(task.text).toBe(question);
 const revision=stale?'0':state.revision;
 const isGoal=calculation.kind==='savings_goal'||calculation.kind==='goal_term';
 const answer={mode:'deterministic' as const,registryVersion,generation:state.generation,revision,
  computedAt:'2026-09-10T12:00:00.000Z',calculation,
  text:calculatorText(calculation)+(isGoal?' '+calculation.assumptions.join(' '):'')};
 // This digest is an opaque synthetic wire sentinel, never a real C10 MAC.
 const planDigest=createHash('sha256').update('synthetic browser fixture\0').update(JSON.stringify([task.id,calculation.input])).digest('hex');
 return {id:task.id,answer,quota,result:{version:'cashneuro-recognition-checkpoint/1',status:'ok',asOfRevision:revision,
   replayed:false,historical:false,understandingCalls:0,planDigest}};
};
const containOnlyLocalNetwork=async(page:Page)=>page.route('**/*',route=>{
 const url=new URL(route.request().url());
 return url.origin===new URL(base).origin||url.origin==='http://127.0.0.1:3000'?route.fallback():route.abort();
});
for(const spec of hypotheticalProfiles)test('synthetic T8 web: '+spec.name,async({page},info)=>{
 const native=calculateFinancial(spec.input),jsErrors:string[]=[];
 page.on('pageerror',error=>jsErrors.push(error.name));
 expect(native.kind).toBe(spec.input.kind);
 if(!('rows'in native))throw Error('MISSING_NATIVE_ROWS');
 expect(native.rows.length).toBe(spec.rows);
 const typedFacts='metrics'in native?native.metrics.map(m=>m.value):native.kind==='deposit'?
  [native.contributedMinor,native.interestMinor,native.endingMinor]:
  [native.principalMinor,native.regularPaymentMinor,native.interestMinor,native.totalPaidMinor];
 expect(typedFacts).toEqual(spec.facts);
 await containOnlyLocalNetwork(page);
 const h=await setup(page,undefined,undefined,checkNativeReply(native,spec.question));
 const at=()=>log(page).getByRole('article').filter({has:page.getByText(spec.question,{exact:true})});
 const api=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/finance/analyzer-task');
 await send(page,spec.question);
 const response=await api,wire=await response.json() as TaskReply;
 expect(response.status()).toBe(200);expect(wire.answer.calculation).toEqual(native);
 expect(wire.id).toBe(response.request().postDataJSON().id);
 await verifyNativeRendered(at(),native,(wire.result as {planDigest:string}).planDigest,info.project.name);
 expect(h.calls.filter(c=>c.path==='/finance/analyzer-task')).toHaveLength(1);
 expect(h.calls.filter(c=>['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose',
  '/finance/preview','/finance/commit'].includes(c.path))).toHaveLength(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 expect(jsErrors).toEqual([]);
});

test('synthetic T8 web: stale calculator reply cannot render a current result or offer an action',async({page})=>{
 const spec=hypotheticalProfiles[2],native=calculateFinancial(spec.input);
 await containOnlyLocalNetwork(page);
 const h=await setup(page,undefined,undefined,checkNativeReply(native,spec.question,true));
 await send(page,spec.question);
 await expect(page.getByRole('alert')).toContainText('Сервер не подтвердил сохранение ответа');
 await expect(page.getByRole('region',{name:'План накопления на цель'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:forbiddenActionNames})).toHaveCount(0);
 expect(h.chats.flatMap(c=>c.messages)).toHaveLength(0);
 expect(h.calls.filter(c=>c.path==='/finance/analyzer-task')).toHaveLength(1);
});


const replayPath=process.env.CASHNEURO_PUBLIC_10A_REPLAY_FILE;
const replayPin=process.env.CASHNEURO_PUBLIC_10A_REPLAY_SHA;
if((replayPath!==undefined||replayPin!==undefined)&&(!replayPath||!replayPin))throw Error('PUBLIC_10A_NATIVE_REPLAY_BOTH_PIN_AND_FILE_REQUIRED');
if(replayPath&&replayPin){
 const packet=readPublicNativeReplay(replayPath,replayPin);
 for(const row of packet.turns)test('protected native browser replay: '+row.caseId,async({page},info)=>{
  const native=row.reply.answer.calculation,errors:string[]=[];
  if(!native||!('rows'in native))throw Error('PUBLIC_10A_NATIVE_REPLAY_MISSING_RESULT');
  page.on('pageerror',error=>errors.push(error.name));
  await containOnlyLocalNetwork(page);
  const h=await setup(page,undefined,undefined,undefined,row);
  const article=log(page).getByRole('article').filter({has:page.getByText(row.request.text,{exact:true})});
  await verifyNativeRendered(article,native,row.reply.result.planDigest,info.project.name);
  const stored=h.chats[0]!.messages[0]!;
  if(stored.id!==row.reply.id||publicNativeReplayDigest(stored.answer)!==publicNativeReplayDigest(row.reply.answer))
   throw Error('PUBLIC_10A_NATIVE_REPLAY_RENDERED_DIFFERENT_ANSWER');
  const visible=await article.textContent()??'';
  if([row.request.id,row.request.chatId,row.request.chatEpoch,row.request.generation,row.basisDigest,row.publicationResultDigest,row.replyDigest]
    .some(digest=>visible.includes(digest)))throw Error('PUBLIC_10A_NATIVE_REPLAY_PRIVATE_MARKER_VISIBLE');
  expect(h.calls.filter(c=>['/finance/analyzer-query','/finance/analyzer-task','/finance/analyzer-propose',
    '/finance/preview','/finance/commit','/finance/analyzer-answer-rows'].includes(c.path))).toHaveLength(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  expect(errors).toEqual([]);
 });
}

test('A9 UI: exhausted account keeps history and uses a single existing top-up dialog without resend',async({page})=>{
 const allowance={limit:10,remaining:0,extra:0,resetAt:'2026-10-01T00:00:00Z',exhausted:true};let checks=0,settled=0,paymentConfirmed=false;
 const h=await setup(page,async()=>{
  await page.route('http://127.0.0.1:3000/finance/ai-packages',async route=>{
   if(route.request().method()==='OPTIONS')return route.fallback();
   checks++;await route.fulfill({headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true'},json:{enabled:paymentConfirmed,pending:paymentConfirmed?[{id:'synthetic-existing-order',status:'pending',units:100,redirect:null}]:[],packages:[]}});
  });
  await page.route('http://127.0.0.1:3000/finance/ai-topup',async route=>{
   if(route.request().method()==='OPTIONS')return route.fallback();
   expect(route.request().postDataJSON()).toEqual({id:'synthetic-existing-order'});settled++;
   Object.assign(allowance,{extra:100,exhausted:false});
   await route.fulfill({headers:{'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true'},json:{id:'synthetic-existing-order',units:100,status:'paid',redirect:null}});
  });
 },allowance);
 const input=page.getByRole('textbox',{name:'Ваш финансовый вопрос'});
 await expect(input).toBeDisabled();await expect(page.getByRole('button',{name:'Отправить вопрос'})).toBeDisabled();
 await expect(page.getByText('Лимит ИИ исчерпан',{exact:true})).toBeVisible();
 await page.getByRole('region',{name:'Лимит ИИ'}).getByRole('button',{name:'Докупить лимит'}).click();
 const purchase=page.getByRole('dialog',{name:'Пополнить лимит Анализатора'});await expect(purchase).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(1);await purchase.getByRole('button',{name:'Закрыть',exact:true}).click();paymentConfirmed=true;
 await page.getByRole('button',{name:'Лимит Анализатора',exact:true}).click();
 await page.getByRole('dialog',{name:'Лимит Анализатора'}) .getByRole('button',{name:'Докупить лимит'}).click();const paid=page.getByRole('dialog',{name:'Оплата подтверждена'});await expect(paid).toBeVisible();await paid.getByRole('button',{name:'Понятно'}).click();await expect(input).toBeEnabled();await expect(purchase).toHaveCount(0);expect(checks).toBeGreaterThanOrEqual(2);expect(settled).toBe(1);
 expect(h.calls.filter(c=>['/finance/analyzer-query','/finance/analyzer-task','/finance/ai-topup'].includes(c.path))).toHaveLength(0);
});
test('A9 UI: selected figures and ordinary explanations are visible; basis stays expandable',async({page})=>{
 const h=await setup(page);const z=new Date().toISOString(),id=crypto.randomUUID();
 h.chats.unshift({id,title:'Синтетическая разбивка',pinned:false,createdAt:z,modifiedAt:z,messages:[{id:crypto.randomUUID(),question:'На что уходят деньги?',createdAt:z,actionId:null,answer:{mode:'ai',registryVersion,text:'Тестовый ответ',advice:{version:'cashneuro-agent/1',status:'partial',blocks:[{kind:'conclusion',text:'По учтённым операциям за октябрь: 6 100 ₽.'},{kind:'explanation',prominent:true,text:'Продукты: 4 000 ₽; транспорт: 600 ₽.'},{kind:'recommendation',text:'Начните с продуктов.'}],basisNotes:['Период выписки: октябрь 2026 года.'],sources:[],unresolved:[],nextSteps:['Хотите разобрать крупные покупки?']}}}]});
 await page.reload();const answer=page.getByRole('region',{name:'Ответ финансового помощника'});await expect(answer).toBeVisible();
 await expect(answer.getByText(/6 100/)).toBeVisible();await expect(answer.getByText(/Продукты: 4 000/)).toBeVisible();await expect(answer.getByText('Хотите разобрать крупные покупки?')).toBeVisible();await expect(answer.getByText('Следующий шаг',{exact:true})).toHaveCount(0);
 await expect(answer.getByText('Период выписки: октябрь 2026 года.')).toBeHidden();await answer.getByText('На чём основан вывод').click();await expect(answer.getByText('Период выписки: октябрь 2026 года.')).toBeVisible();
});


for(const [title,variable,ids] of [
 ['independent UI: both server-only E10 amounts actually render from captured API responses','CASHNEURO_E10_UI_REPLAY',['one-sum','other-scalar']],
 ['M13 UI: the original F7 public response renders the scoped transport result','CASHNEURO_M13_UI_REPLAY',['transport-only']]
] as const)test(title,async({page})=>{
 const file=process.env[variable];
 test.skip(!file,'local PG18 public synthetic replay required');
 const cap=JSON.parse((await import('node:fs')).readFileSync(file!,'utf8'));
 expect(cap.map((v:any)=>v.case)).toEqual(ids);
 const h=await setup(page),now=new Date().toISOString();
 for(const item of cap){
  const a=item.answer,r=a.query.filter;expect(a.mode).toBe('deterministic');expect(a.analysis.value).toBe('60000');
  expect(a.text).toBe('Расчёт по вашим сохранённым операциям.');expect(r.categoryIds).toHaveLength(1);expect(r.from).toBe('2026-10-01');expect(r.through).toBe('2026-10-31');expect(a.query.metric).toBe('expenses');
  // Bind the list to the captured server generation and exact synthetic category.
  // Do not change the response or its amount before handing it to ServerAnalyzer.
  Object.assign(h.state,{generation:a.generation,revision:a.revision,categories:[{id:r.categoryIds[0],name:'Транспорт',parentId:null,role:'expense',hidden:false}]});
  h.chats.unshift({id:crypto.randomUUID(),title:item.case,pinned:false,createdAt:now,modifiedAt:now,messages:[{id:crypto.randomUUID(),question:item.question,createdAt:now,actionId:null,answer:a}]});
  await page.reload();
  const result=log(page).locator('strong').filter({hasText:/600\s*₽/u});
  await expect(result).toBeVisible();
  await expect(page.getByText(a.text,{exact:true})).toHaveCount(0);
  await expect(log(page)).toContainText(item.question);
  await expect(page.getByRole('button',{name:'Как рассчитано'})).toBeVisible();
  h.chats.splice(0);
 }
 expect(h.calls.filter(c=>['/finance/analyzer-query','/finance/analyzer-task','/finance/analyzer-propose','/finance/commit'].includes(c.path))).toHaveLength(0);
});
