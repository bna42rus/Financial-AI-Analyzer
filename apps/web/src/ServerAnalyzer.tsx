import {summarizeLocalResult} from './analyzer-result-summary';
import {FinancialAgentAnswer} from './FinancialAgentAnswer';
import {AnalyzerReport,verifiedReportLead} from './AnalyzerReport';
import {FinancialSourcesDetails} from './FinancialSourcesDetails';
import {AnalyzerAnalysis} from './AnalyzerAnalysis';
import {lazy,Suspense} from 'react';
const OverviewChart=lazy(()=>import('./OverviewChart'));
import {countMetric} from '../../../packages/analyzer/src/analysis';
import {interfaceAction} from '../../../packages/analyzer/src/interface-actions';
import type {InterfaceAction} from '../../../packages/analyzer/src/interface-actions';
import {AnalyzerDeviceAction} from './AnalyzerDeviceAction';
import type {AnalyzerDeviceControls} from './AnalyzerDeviceAction';
import {AnalyzerTopup} from './AnalyzerTopup';
import {AnalyzerAnswerRows} from './AnalyzerAnswerRows';
import {RecognitionPurchaseExtrema} from './RecognitionPurchaseExtrema';
import {RecognitionPurchaseList} from './RecognitionPurchaseList';
import {RecognitionStructuredPreview} from './RecognitionStructuredPreview';
import {RecognitionOperationList} from './RecognitionOperationList';
import {RecognitionCategoryGroups} from './RecognitionCategoryGroups';
import {CalculatorDetails} from './CalculatorDetails';
import {merchantRuleDraft} from '../../../packages/analyzer/src/merchant-rule';
import {RuleEditor} from './SettingsRules';
import type {Rule} from '../../../packages/finance-core/src/rules';
import type {AnalyzerFilterQueue} from './analyzer-filter-queue';
import {applyAnalyzerTaskReply,analyzerRetryableCodes,analyzerStaleCodes,analyzerTaskMessageDisplay,claimsHistoricalRecognitionReplay,hasRecognitionTranscriptDisplay,historicalAnalyzerAnswer,isCurrentDepositExplanationText} from './analyzer-task-reply';
import type {TaskReply} from './analyzer-task-reply';
import {recognitionNativeLead} from './recognition-native-lead';
import type {PendingTask} from '../../../packages/analyzer/src/types';
import type {ReactNode} from 'react';
import {useCallback,useEffect,useRef,useState} from 'react';
import {OperationDialog,OperationField} from './OperationDialog';
import {ArrowUp,Info,List,LoaderCircle,MoreHorizontal,Plus,Search,Sparkles,Square} from 'lucide-react';
import type {ActionTool} from '../../../packages/analyzer/src/actions';
import type {AnalyzerState,Chat,Message} from '../../../packages/analyzer/src/types';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations';
import {metricNames} from '../../../packages/finance-core/src/overview';
import {sanitizeText} from '../../../packages/privacy/src/text';
import {api,ApiError} from './server-client';
import type {FinanceState,FinancePreview,FinanceReceipt} from './finance-client';
import type {CommandState,WorkspaceCommand} from './workspace-command';
import {formatMoney} from './demo/overview';
import {historyGroup} from './demo/analyzer';
import {FilterContext} from './FilterContext';
import base from './App.module.css';
import styles from './Analyzer.module.css';
import own from './ServerAnalyzer.module.css';
const examples=['Сколько я потратил за выбранный период?','Расходы по категориям за выбранный период','Доходы за выбранный период','Какие операции требуют внимания за выбранный период?','Сравни расходы за выбранный период с предыдущим'];
const moreExamples=['Какие покупки были самыми крупными в прошлом месяце?','Покажи переводы за последние семь дней','Сколько я потратил на продукты за октябрь?','Какие расходы вернулись на карту?','Чем вклад отличается от накопительного счёта?','Сколько откладывать в месяц, чтобы накопить 120 000 ₽ за год без процентов?'];

type RuntimeAnalyzerState=AnalyzerState&{financialAgentEnabled?:boolean;assistantProtocol?:string;assistantProfile?:{timezone:string|null};customerBudget?:{exhausted?:boolean;awaitingSettlement?:boolean;totalLimit?:number;limit:number;remaining:number;extra:number;resetAt:string;manual?:boolean}};
type Pending=PendingTask|{id:string;chatId:string;text:string;filter:OperationsFilter;contextId?:string};
export function ServerAnalyzer({visible=true,demo=false,device,state,filter,filterQueue,filtersControl,disabled,command,commandState,onOpenOperations,onOpenPaymentPlan,onAccessError}:{visible?:boolean;demo?:boolean;device?:AnalyzerDeviceControls;onTimezoneChange?:(timezone:string)=>void;state:FinanceState;filter:OperationsFilter;filterQueue:AnalyzerFilterQueue;filtersControl:ReactNode;disabled:boolean;command:WorkspaceCommand|null;commandState:CommandState;onOpenOperations:(filter:OperationsFilter,name:string)=>void;onOpenPaymentPlan:()=>void;onAccessError:(e:unknown)=>boolean}){
 const [book,setBook]=useState<RuntimeAnalyzerState|null>(null),[active,setActive]=useState<string|null>(null),[drafts,setDrafts]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(false),[search,setSearch]=useState(''),[historyOpen,setHistoryOpen]=useState(false),[manage,setManage]=useState<Chat|null>(null),[title,setTitle]=useState(''),[deleting,setDeleting]=useState(false),[details,setDetails]=useState<Message|null>(null);
 const [topup,setTopup]=useState(()=>window.location.hash==='#analyzer/payment');
 const [creatingChat,setCreatingChat]=useState(false),[cancelling,setCancelling]=useState(false);
 const [transcriptFresh,setTranscriptFresh]=useState(false),[rejectedByAllowance,setRejectedByAllowance]=useState(false);
 const preparing=useRef(false),executing=useRef(false),cancelInFlight=useRef(false);
 const [infoOpen,setInfoOpen]=useState(false),[manageError,setManageError]=useState('');
 const [deviceAction,setDeviceAction]=useState<InterfaceAction|null>(null);
 const [ruleDraft,setRuleDraft]=useState<Rule|null>(null);
 const previousSearch=useRef(''),chatCache=useRef(new Map<string,Chat>());
 const execution=useRef(0),mounted=useRef(true),turn=useRef(0),activeRef=useRef<string|null>(null),searchRef=useRef(''),pending=useRef<Pending|null>(null),mutation=useRef<{actionId:string;tool:ActionTool;replacesActionId?:string}|null>(null),composer=useRef<HTMLTextAreaElement>(null),log=useRef<HTMLDivElement>(null);
 // A newly created chat may have no committed message yet. Retain only its
 // server-acknowledged composer coordinates, never a financial result or a local chat.
 const [firstDraft,setFirstDraft]=useState<Pick<PendingTask,'chatId'|'chatEpoch'|'generation'>|null>(null);
 const edits=useRef(0);
 const chat=book?.chats.find(c=>c.id===active)??book?.chats[0];
 const draftChat=!chat&&book?.taskProtocol&&firstDraft?.generation===state.generation?firstDraft:null;
 const draftKey=pending.current?.chatId??chat?.id??draftChat?.chatId??'new';
 const messages=chat?.messages.filter(m=>{const kind=analyzerTaskMessageDisplay(m,state);return kind==='normal'||kind!=='waiting_for_state'&&visible&&!disabled;});
 const [submittedQuestion,setSubmittedQuestion]=useState<Pending|null>(null);
 const pendingDisplay=pending.current&&(submittedQuestion?.id===pending.current.id?submittedQuestion:pending.current);
 const pendingMessage=pendingDisplay&&(!chat||chat.id===pendingDisplay.chatId)&&!chat?.messages.some(m=>m.id===pendingDisplay.id)?pendingDisplay:null;
 const [agentProgress,setAgentProgress]=useState<{id:string;label:string}|null>(null);
 const progressId=pendingMessage&&'chatEpoch'in pendingMessage?pendingMessage.id:null,progressEpoch=pendingMessage&&'chatEpoch'in pendingMessage?pendingMessage.chatEpoch:null,progressChat=pendingMessage?.chatId;
 useEffect(()=>{
  if(!progressId||!progressEpoch||!progressChat||!visible||disabled||!busy||!book?.financialAgentEnabled)return;
  let closed=false,timer:ReturnType<typeof setTimeout>;
  const labels:Record<string,string>={thinking:'Разбираю задачу…',tools:'Проверяю данные и расчёты…',source:'Проверяю публичные источники…',reconcile:'Уточняется состояние отправки.',complete:'Ответ готов.',cancelled:'Запрос остановлен.'};
  const tick=async()=>{try{const x=await api<{phase:string;tools:number}>('/finance/analyzer-progress',{id:progressId,chatId:progressChat,chatEpoch:progressEpoch});
   if(!closed&&labels[x.phase])setAgentProgress({id:progressId,label:labels[x.phase]!});}catch{/* Existing request status remains usable. */}
   if(!closed)timer=setTimeout(()=>void tick(),2500);
  };timer=setTimeout(()=>void tick(),800);return ()=>{closed=true;clearTimeout(timer);};
 },[progressId,progressEpoch,progressChat,visible,disabled,busy,book?.financialAgentEnabled]);
 const report=useCallback((e:unknown)=>{if(!mounted.current)return;if(onAccessError(e))return;setError(e instanceof Error?e.message:'Не удалось обновить диалог.');},[onAccessError]);
 const load=useCallback(async(id=activeRef.current)=>{const n=++turn.current;setTranscriptFresh(false);let next:RuntimeAnalyzerState;try{next=await api<RuntimeAnalyzerState>('/finance/analyzer-state',{...(id?{chatId:id}:{}),search:sanitizeText(searchRef.current)});}catch(e){if(e instanceof ApiError&&e.code==='NOT_FOUND'){next=await api<RuntimeAnalyzerState>('/finance/analyzer-state',{search:sanitizeText(searchRef.current)});id=null;}else throw e;}if(!mounted.current||n!==turn.current)return;if(!next||!Array.isArray(next.chats)||!next.quota||next.chats.some(c=>!c||!Array.isArray(c.messages)))throw new ApiError('INVALID_ANALYZER_REPLY','Не удалось проверить ответ сервера. Повторите загрузку диалогов.');if(next.assistantProtocol&&!next.assistantProfile?.timezone){const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;if(!zone)throw new Error('Укажите часовой пояс для финансовых расчётов.');next={...next,assistantProfile:await api<{timezone:string}>('/finance/assistant-profile',{timezone:zone,initialize:true})};if(!mounted.current||n!==turn.current)return;}if(pending.current&&!next.chats.some(c=>c.id===pending.current!.chatId&&(!('chatEpoch'in pending.current!)||c.chatEpoch===pending.current!.chatEpoch))){pending.current=null;setRetry(false);setBusy(false);executing.current=false;++execution.current;}if(pending.current&&next.chats.some(c=>c.id===pending.current!.chatId&&c.messages.some(m=>m.id===pending.current!.id))){pending.current=null;setRetry(false);}for(const [key,cached]of chatCache.current)if(!next.chats.some(c=>c.id===key&&c.chatEpoch===cached.chatEpoch))chatCache.current.delete(key);for(const c of next.chats)if(c.messages.length||c.id===(id??next.chats[0]?.id)){chatCache.current.delete(c.id);chatCache.current.set(c.id,{...c,messages:c.messages.filter(m=>!hasRecognitionTranscriptDisplay(m))});}while(chatCache.current.size>5)chatCache.current.delete(chatCache.current.keys().next().value!);setFirstDraft(null);if(next.customerBudget?.exhausted===false)setRejectedByAllowance(false);setBook(next);setTranscriptFresh(true);const chosen=id??next.chats[0]?.id??null;activeRef.current=chosen;setActive(chosen);const unfinished=next.pendingTasks?.find(p=>p.chatId===chosen);if(!pending.current&&unfinished){pending.current=unfinished;setRetry(true);}return next;},[]);
 useEffect(()=>{mounted.current=true;void load().catch(report);return()=>{mounted.current=false;++turn.current;++execution.current;pending.current=null;mutation.current=null;executing.current=false;preparing.current=false;};},[load,report,state.generation]);
 useEffect(()=>{chatCache.current.clear();if(visible&&!disabled&&book)void load().catch(report);},[visible,disabled,state.revision]);
 useEffect(()=>{const body=log.current,last=body?.querySelector<HTMLElement>('article:last-child');if(body)body.scrollTop=last&&last.offsetHeight>body.clientHeight?last.getBoundingClientRect().top-body.getBoundingClientRect().top+body.scrollTop:body.scrollHeight;},[chat?.id,chat?.messages.at(-1)?.id,pendingMessage?.id]);
 useEffect(()=>{searchRef.current=search;if(!visible||previousSearch.current===search)return;previousSearch.current=search;const timer=setTimeout(()=>void load().catch(report),250);return()=>clearTimeout(timer);},[search,visible,load,report]);
 useEffect(()=>{if(!visible){setHistoryOpen(false);setManage(null);setDetails(null);setInfoOpen(false);setTopup(false);setDeviceAction(null);setRuleDraft(null);}},[visible]);
 const locked=disabled||busy||cancelling||!book;
 const noAllowance=rejectedByAllowance||book?.customerBudget?.exhausted===true;
 useEffect(()=>{if(!visible||!noAllowance)return;const refresh=()=>{if(document.visibilityState==='visible')void load().catch(report);};window.addEventListener('focus',refresh);
  const at=book?.customerBudget?.resetAt?Date.parse(book.customerBudget.resetAt):NaN,ms=at-Date.now(),timer=Number.isFinite(ms)&&ms>0&&ms<2147482000?setTimeout(refresh,ms+1000):undefined;
  return()=>{window.removeEventListener('focus',refresh);if(timer)clearTimeout(timer);};},[visible,noAllowance,book?.customerBudget?.resetAt,load,report]);

 async function select(id:string){if(locked||preparing.current||executing.current||cancelInFlight.current)return;setBusy(true);activeRef.current=id;const saved=chatCache.current.get(id),cached=saved&&saved.chatEpoch===book?.chats.find(c=>c.id===id)?.chatEpoch?saved:undefined;if(cached){setActive(id);setBook(b=>b?{...b,chats:b.chats.map(c=>c.id===id?{...c,messages:cached.messages}:c)}:b);setHistoryOpen(false);}setError('');try{await load(id);setHistoryOpen(false);}catch(e){report(e);}finally{if(mounted.current)setBusy(false);}}
 async function add(){if(locked)return;setBusy(true);setCreatingChat(true);setError('');const id=crypto.randomUUID();try{await api('/finance/analyzer-chat',{id,create:true});activeRef.current=id;await load(id);setHistoryOpen(false);}catch(e){report(e);}finally{if(mounted.current){setBusy(false);setCreatingChat(false);}}}
 async function execute(body:Pending,submittedAt=edits.current){
  if(executing.current||cancelInFlight.current)return;
  executing.current=true;
  setSubmittedQuestion(body);setBusy(true);setError('');setRetry(false);
  const n=++execution.current,readTurn=turn.current;
  try{
   const reply=await api<TaskReply>('chatEpoch'in body?'/finance/analyzer-task':'/finance/analyzer-query',body);
   if(!mounted.current||n!==execution.current)return;
   setDrafts(d=>{const draft=d[body.chatId]??'';return {...d,[body.chatId]:sanitizeText(draft).slice(0,2000)===body.text?'':draft};});
   const historical='chatEpoch'in body&&claimsHistoricalRecognitionReplay(reply?.result);
   const sameView=visible&&!disabled&&activeRef.current===body.chatId&&readTurn===turn.current;
   activeRef.current=body.chatId;
   const ready='chatEpoch'in body&&book&&(!historical||sameView)?applyAnalyzerTaskReply(book,body,reply,state):null;
   if(ready&&'chatEpoch'in body){
    pending.current=null;
    setBook(current=>current===book?ready:current&&!historical?applyAnalyzerTaskReply(current,body,reply,state)??current:current);
    setActive(body.chatId);
    // This replay did not write or recalculate. The next actual refresh or
    // workspace change is authoritative; never overlay it with a saved copy.
    if(!historical)void load(body.chatId).catch(error=>{if(n===execution.current&&activeRef.current===body.chatId)report(error);});
   }else{
    let refreshed:RuntimeAnalyzerState|undefined;
    try{refreshed=await load(body.chatId);}catch(refreshError){if(mounted.current&&n===execution.current){setRetry(true);report(refreshError);}return;}
    if(!mounted.current||n!==execution.current)return;
    if(pending.current?.id===body.id){
     if(refreshed?.chats.some(c=>c.id===body.chatId&&c.messages.some(m=>m.id===body.id))){pending.current=null;setRetry(false);}
     else {setRetry(true);setError('Сервер не подтвердил сохранение ответа. Повторите тот же вопрос, не создавая новый запрос.');}
    }
   }
   composer.current?.focus({preventScroll:true});
  }catch(e){
   if(!mounted.current||n!==execution.current)return;
   const code=e instanceof ApiError?e.code:'';
   if(cancelInFlight.current){setRetry(true);return;}
   if(code==='AI_CUSTOMER_ALLOWANCE_EMPTY')setRejectedByAllowance(true);
   if(analyzerRetryableCodes.has(code)){setRetry(true);}
   else if('chatEpoch'in body&&analyzerStaleCodes.has(code)){
    if(code==='AI_CONTEXT_CHANGED')filterQueue.invalidateRevision();
    try{
     await api('/finance/analyzer-task-cancel',{id:body.id,chatId:body.chatId,chatEpoch:body.chatEpoch});
     if(!mounted.current||n!==execution.current)return;
     pending.current=null;setRetry(false);
     setDrafts(d=>({...d,[body.chatId]:d[body.chatId]||body.text}));
    }catch(cancelError){if(mounted.current&&n===execution.current){setRetry(true);report(cancelError);}return;}
   }else{
    const editable=code==='AI_CUSTOMER_ALLOWANCE_EMPTY'||code==='ANALYZER_PROPOSAL_NOT_VERIFIED'||code==='ANALYZER_SHARE_NAME_ROLE_REQUIRED'||code==='ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE';
    const ownsComposer=pending.current?.id===body.id&&turn.current===readTurn&&(!activeRef.current||activeRef.current===body.chatId);
    pending.current=null;setRetry(false);
    if(editable&&!ownsComposer)return;
    if(editable&&!chat&&'chatEpoch'in body)setFirstDraft({chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation});
    // A newer draft, including an intentional empty string, belongs to its author.
    if(editable&&submittedAt!==edits.current)return;
    if(code!=='AI_REQUEST_CANCELLED')setDrafts(d=>({...d,[body.chatId]:d[body.chatId]||body.text}));
   }
   if(code.startsWith('AI_')&&!analyzerRetryableCodes.has(code)){try{await load(body.chatId);}catch{}}
   if(mounted.current&&n===execution.current&&code!=='AI_CUSTOMER_ALLOWANCE_EMPTY')report(e);
  }finally{if(mounted.current&&n===execution.current){executing.current=false;setBusy(false);}}
 }
 async function send(question=drafts[draftKey]??''){
  if(locked||preparing.current||executing.current||cancelInFlight.current||noAllowance&&!pending.current)return;if(pending.current){await execute(pending.current);return;}if(!question.trim())return;const text=sanitizeText(question).slice(0,2000);if(!text)return;
  const localAction=device&&interfaceAction(text);if(localAction){setDeviceAction(localAction);return;}
  setDeviceAction(null);
  const rule=merchantRuleDraft(text,state.categories);if(rule&&command){setRuleDraft({...rule,id:crypto.randomUUID()});return;}
  const sentAt=edits.current,originalTurn=turn.current;
  preparing.current=true;let started=false;setBusy(true);setError('');
  try{
   let chatId=chat?.id??draftChat?.chatId,chatEpoch=chat?.chatEpoch??draftChat?.chatEpoch;
   if(!chatId){chatId=crypto.randomUUID();const created=await api<{id:string;chatEpoch?:string}>('/finance/analyzer-chat',{id:chatId,create:true});if(created.id!==chatId)throw new Error('Не удалось подтвердить создание диалога.');chatEpoch=created.chatEpoch;}
   let body:Pending;
   if(book?.taskProtocol){
    if(!chatEpoch)throw new Error('Обновите список диалогов перед отправкой.');
    const globalRevision=await filterQueue.synchronize(state.generation,filter,body=>api('/finance/analyzer-context',body));
    body={id:crypto.randomUUID(),chatId,chatEpoch,generation:state.generation,globalRevision,text};
   }else{const context=chat?.messages.findLast(m=>!hasRecognitionTranscriptDisplay(m)&&m.answer.query);body={id:crypto.randomUUID(),chatId,text,filter:structuredClone(filter),...(context?{contextId:context.id}:{})};}
   if(!mounted.current||!chat&&turn.current!==originalTurn)return;
   pending.current=body;
   const editedWhilePreparing=sentAt!==edits.current;
   setDrafts(d=>editedWhilePreparing?(draftKey===chatId?d:{...d,[draftKey]:'',[chatId]:d[draftKey]??''}):{...d,[draftKey]:'',[chatId]:''});
   preparing.current=false;started=true;await execute(body,sentAt);
  }catch(e){report(e);}finally{if(!started){preparing.current=false;if(mounted.current)setBusy(false);}}
 }
 async function cancelPending(){
  const body=pending.current;if(!body||!('chatEpoch'in body)||cancelInFlight.current)return;
  cancelInFlight.current=true;setCancelling(true);
  try{
   await api('/finance/analyzer-task-cancel',{id:body.id,chatId:body.chatId,chatEpoch:body.chatEpoch});
   if(!mounted.current)return;
   if(pending.current?.id===body.id){++execution.current;executing.current=false;pending.current=null;setRetry(false);setBusy(false);}
   await load(body.chatId);if(mounted.current)setError('');
  }catch(e){report(e);}finally{cancelInFlight.current=false;if(mounted.current)setCancelling(false);}
 }

 async function manageChat(patch:Record<string,unknown>){
  if(!manage||locked)return;setManageError('');setBusy(true);if(patch.delete)setCreatingChat(true);
  try{
   await api('/finance/analyzer-chat',{id:manage.id,...patch});
   if(patch.delete&&pending.current?.chatId===manage.id){pending.current=null;setRetry(false);++execution.current;}
   if(patch.delete){setDrafts(d=>{const next={...d};delete next[manage.id];return next;});setSubmittedQuestion(null);setBook(current=>current?{...current,chats:current.chats.filter(c=>c.id!==manage.id),pendingTasks:current.pendingTasks?.filter(p=>p.chatId!==manage.id)}:current);if(activeRef.current===manage.id){activeRef.current=null;setActive(null);setDetails(null);}}
   await load().catch(report);
   if(mounted.current){setManage(null);setDeleting(false);}
  }catch(e){if(!onAccessError(e))setManageError(e instanceof Error?e.message:'Не удалось сохранить изменения.');}finally{if(mounted.current){setBusy(false);setCreatingChat(false);}}
 }
 async function proposeTool(tool:ActionTool,actionId?:string,restoring=false,replacesActionId?:string){if(locked||!command)return;const next=mutation.current??{actionId:actionId??crypto.randomUUID(),tool,...(replacesActionId?{replacesActionId}:{})};if(JSON.stringify(next.tool)!==JSON.stringify(tool))return;mutation.current=next;setBusy(true);setError('');try{const p=await api<(FinancePreview|FinanceReceipt)&{generation:string;requiresConfirmation?:boolean}>('/finance/analyzer-propose',next);if(!mounted.current)return;mutation.current=null;command.adoptPreview(p,p.generation,'Изменение из Анализатора',restoring||p.requiresConfirmation!==false,tool.name==='finance_action'&&['undo','restore_history'].includes(tool.intent.kind));await load();}catch(e){if(!(e instanceof ApiError&&e.code==='NETWORK_ERROR'))mutation.current=null;report(e);}finally{if(mounted.current)setBusy(false);}}
 function history(){const matching=book?.chats.filter(c=>c.matches??(c.title+' '+c.messages.map(m=>m.question).join(' ')).toLocaleLowerCase('ru').includes(search.toLocaleLowerCase('ru')))??[];return <div className={styles.historyBody}><button className={base.primaryButton} disabled={locked||!!pending.current} onClick={()=>void add()}><Plus size={16}/>Новый диалог</button><label className={styles.search}><Search size={16}/><input aria-label="Поиск диалогов" type="search" maxLength={200} placeholder="Поиск диалогов" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className={styles.historyList}>{['Закреплённые','Сегодня','Вчера','Последние 7 дней','Ранее'].map(group=>{const rows=matching.filter(c=>(c.pinned?'Закреплённые':historyGroup(c.createdAt,new Date()))===group);return rows.length?<section key={group}><h3>{group}</h3>{rows.map(c=><div className={`${styles.chatRow} ${c.id===chat?.id?styles.activeChat:''}`} key={c.id}><button className={styles.chatSelect} disabled={locked||!!pending.current} aria-current={c.id===chat?.id?'true':undefined} onClick={()=>void select(c.id)}><span>{c.title}</span></button><button className={styles.chatMenu} disabled={locked} aria-label={`Настроить диалог: ${c.title}`} onClick={()=>{setManage(c);setTitle(c.title);setManageError('');setDeleting(false);setHistoryOpen(false);}}><MoreHorizontal size={18}/></button></div>)}</section>:null;})}</div>{book&&!matching.length&&<p className={styles.historyNote}>{search.trim()?'Диалоги не найдены.':'Диалогов пока нет.'}</p>}</div>;}
 function questionLabel(m:Message){
  if(!m.question.startsWith('Выбираю вариант ')||!messages)return m.question;
  const i=messages.findIndex(x=>x.id===m.id),prev=i>0?messages[i-1]?.answer:undefined;
  const chosen=prev?.notice?.code==='TASK_ENTITY_CHOICE_REQUIRED'&&prev.entityChoices?.find(x=>x.reply===m.question);
  return chosen?'Выбираю: '+chosen.label:m.question;
 }
 function answer(m:Message){
  const transcriptDisplay=analyzerTaskMessageDisplay(m,state,transcriptFresh&&visible&&!disabled);
  if(transcriptDisplay==='waiting_for_state')
   return <div className={styles.answer}><span role="status">Для отображения расчёта нужен актуальный ответ сервера.</span></div>;
  if(Object.hasOwn(m.answer,'operationList'))return <div className={styles.answer}><div className={styles.answerLabel}><Sparkles size={16}/><span>Анализатор</span></div><RecognitionOperationList message={m} workspace={state} verifiedReload={transcriptFresh&&visible&&!disabled}/></div>;
  if(transcriptDisplay==='historical_replay'||transcriptDisplay==='historical_unavailable')
   return <div className={styles.answer}><div className={styles.answerLabel}><Sparkles size={16}/><span>Анализатор · сохранённый расчёт</span></div><p role={transcriptDisplay==='historical_unavailable'?'status':undefined}>{m.answer.text}</p></div>;
  const a=m.answer;
  if(Object.hasOwn(a,'recognitionStructuredPreview'))return <div className={styles.answer}><div className={styles.answerLabel}><Sparkles size={16}/><span>Анализатор</span></div><RecognitionStructuredPreview key={m.id} message={m} workspace={state} verifiedReload={transcriptFresh&&visible&&!disabled} disabled={locked}/></div>;
  if(Object.hasOwn(a,'purchaseExtrema'))return <div className={styles.answer}><div className={styles.answerLabel}><Sparkles size={16}/><span>Анализатор</span></div><RecognitionPurchaseExtrema message={m} workspace={state}/></div>;
  if(Object.hasOwn(a,'purchaseList'))return <div className={styles.answer}><div className={styles.answerLabel}><Sparkles size={16}/><span>Анализатор</span></div><RecognitionPurchaseList message={m} workspace={state}/></div>;
  // This C04 payload is always detached from every legacy chart, drill-down
  // and mutation control, including when its schema needs a text fallback.
  if(Object.hasOwn(a,'categoryGroups')||Object.hasOwn(a,'merchantGroups'))return <div className={styles.answer}><div className={styles.answerLabel}><Sparkles size={16}/><span>Анализатор</span></div><RecognitionCategoryGroups message={m} workspace={state}/></div>;
  const rawLegacy=!hasRecognitionTranscriptDisplay(m),r=rawLegacy?a.result:undefined,q=rawLegacy?a.query:undefined,
   historical=rawLegacy&&historicalAnalyzerAnswer(a,state);
  const comparisonNumber=q&&a.presentation?.format==='number'?a.analysis?.comparison?.difference:undefined;
  const nativeLead=rawLegacy?null:recognitionNativeLead(a);
  const compact=r&&q&&!historical?summarizeLocalResult(a,state):null;
  const depositExplanationText=isCurrentDepositExplanationText(m,state);
  const currentVerifiedSections=!rawLegacy&&transcriptDisplay==='normal'&&!historical&&!a.notice;
  const signedLead=nativeLead?.text??a.text;
  const lead=currentVerifiedSections&&a.report?verifiedReportLead(signedLead,a.report,state):signedLead;
  return <div className={styles.answer}><div className={styles.answerLabel}><Sparkles size={16}/><span>Анализатор</span></div>{historical&&<p className={own.analysisNote} role="status">Сохранённый расчёт: финансовые данные изменились. Для актуальных сумм выполните новый расчёт. Переход в операции покажет текущие данные.</p>}{rawLegacy&&a.advice?.version==='cashneuro-agent/1'?<FinancialAgentAnswer advice={a.advice} options={a.entityChoices} disabled={historical||locked||!!pending.current||m.id!==messages?.at(-1)?.id} onStep={t=>void send(t)}/>:lead&&(!r||!q||!r.operationCount||a.text!=='Расчёт по вашим сохранённым операциям.')&&<p className={a.notice?.kind==='error'?base.error:undefined} role={a.notice?.kind==='error'?'alert':undefined}>{lead}</p>}{rawLegacy&&!historical&&m.id===messages?.at(-1)?.id&&a.notice?.code==='TASK_CLARIFICATION_REQUIRED'&&a.clarificationDraft&&<button type="button" className={base.button} disabled={locked||!!pending.current||!!drafts[draftKey]?.trim()} onClick={()=>{const {question,quote}=a.clarificationDraft!;edits.current++;setDrafts(d=>({...d,[draftKey]:question}));requestAnimationFrame(()=>{const el=composer.current;if(!el)return;el.focus({preventScroll:true});const at=quote?question.indexOf(quote):-1;el.setSelectionRange(at<0?question.length:at,at<0?question.length:at+quote!.length);});}}>Дополнить исходный вопрос</button>}{rawLegacy&&!historical&&m.id===messages?.at(-1)?.id&&a.notice?.code==='TASK_ENTITY_CHOICE_REQUIRED'&&a.entityChoices?.slice(0,3).map(o=><button type="button" className={base.button} disabled={locked||!!pending.current} key={o.reply} onClick={()=>void send(o.reply)}>{o.label}</button>)}{a.report&&<AnalyzerReport verifiedSections={currentVerifiedSections} showCharts={!['number','table'].includes(a.presentation?.format??'auto')} showTables={a.presentation?.format!=='number'} historical={historical} id={m.id} value={a.report} state={state} onOpen={onOpenOperations}/>} {a.sources&&<FinancialSourcesDetails value={a.sources}/>} {a.calculation&&!depositExplanationText&&<CalculatorDetails value={a.calculation} showChart={!['number','table'].includes(a.presentation?.format??'auto')} showSinglePeriodLoanChart={a.presentation?.format==='chart'} showAssumptions={nativeLead?.showAssumptionsInDetails} alreadyVisibleAssumptions={nativeLead?.alreadyVisibleAssumptions} verifiedGoalBudget={nativeLead?.verifiedGoalBudget}/>}{a.proposal&&<section className={own.editor} aria-label="Предложение изменения"><h3>{a.proposal.title}</h3><ul>{a.proposal.description.map((line,i)=><li key={i}>{line}</li>)}</ul>{(!m.actionId||m.outcome?.status==='previewed')&&<button className={base.button} disabled={locked||!command||historical} onClick={()=>void proposeTool({name:'finance_action',answerId:m.id,intent:a.proposal!.intent},m.actionId??undefined,!!m.actionId)}>Проверить последствия предложения</button>}{(m.outcome?.undone||m.outcome?.status==='committed')&&<p role="status">{m.outcome.undone?'Изменение отменено':'Изменение сохранено'}</p>}</section>}{r&&q&&!a.report&&<>{compact?<p className={own.resultLead}><strong>{compact}</strong></p>:<div className={`${styles.total} ${own.total}`}><span>{a.analysis?.analysisMode==='calendar_daily_mean'?'В среднем за календарный день · ':a.analysis?.statistic&&a.analysis.statistic!=='sum'?({mean:'Среднее',median:'Медиана',min:'Минимум',max:'Максимум'}[a.analysis.statistic]+' · '):''}{comparisonNumber===undefined?metricNames[q.metric]:'Разница между периодами'}{q.options?.groupFilter?' · исходная выборка':''}</span><strong>{comparisonNumber!==undefined?(countMetric(q.metric)?comparisonNumber:formatMoney(comparisonNumber)):a.analysis?.value===null?'Нет данных':countMetric(q.metric)?(a.analysis?.value??r.totals[q.metric]??'0'):formatMoney(a.analysis?.value??r.totals[q.metric]??'0')}</strong>{r.comparisonFilter&&comparisonNumber===undefined&&<p>Периоды: {[r.filter.from,r.filter.through].join(" — ")} и {[r.comparisonFilter.from,r.comparisonFilter.through].join(" — ")}. За базовый период: {a.analysis?.previousValue===null?'Нет данных':countMetric(q.metric)?a.analysis?.previousValue??r.previousTotals[q.metric]??'0':formatMoney(a.analysis?.previousValue??r.previousTotals[q.metric]??'0')}</p>}</div>}{a.analysis&&!compact&&comparisonNumber===undefined&&<AnalyzerAnalysis value={a.analysis} onOpen={onOpenOperations}/>} {!['number','table'].includes(a.presentation?.format??'auto')&&a.widget&&r.chart!=='table'&&q.grouping!=='none'&&r.points.length>1&&<Suspense fallback={<p role="status">Загружаем график…</p>}><OverviewChart widget={a.widget} result={r} onPoint={p=>onOpenOperations(p.filter,p.label)}/></Suspense>}{a.presentation?.format!=='number'&&q.grouping!=='none'&&<AnalyzerAnswerRows id={m.id} query={q} result={r} onOpen={onOpenOperations} historical={historical}/>}{r.warning&&<p role="status">{r.warning}</p>}<div className={styles.scope} hidden={!!compact}><p>На основе {r.operationCount} операций · {a.accountCount} счетов</p>{a.periodFromQuestion&&<p>Период взят из вопроса.</p>}{a.followUp&&<p>Условия предыдущего ответа, данные пересчитаны заново.</p>}</div><div className={styles.answerActions}><button className={base.linkButton} onClick={()=>setDetails(m)}>Как рассчитано</button><button className={base.linkButton} disabled={locked} onClick={()=>onOpenOperations({...q.filter,metric:q.metric},metricNames[q.metric])}>{q.options?.groupFilter?'Открыть исходную выборку':'Открыть в Операциях'}</button></div>{(m.outcome?.undone||m.outcome?.status==='committed')&&<p role="status">{m.outcome.undone?'Изменение отменено':'Изменение сохранено'}</p>}</>}</div>;}
 const customerBudget=book?.customerBudget;
 const openTopup=()=>{setInfoOpen(false);setTopup(true);};
 useEffect(()=>{const input=composer.current;if(!input)return;input.style.height='auto';input.style.height=Math.min(input.scrollHeight,144)+'px';},[drafts,draftKey,book?.chats.length]);
 return <>{filtersControl}{topup&&<AnalyzerTopup onClose={()=>setTopup(false)} onCredit={()=>void load().catch(report)}/>}<section className={`${styles.layout} ${own.layout}`} aria-label="Финансовый диалог"><aside className={styles.desktopHistory} aria-label="История диалогов">{history()}</aside><div className={styles.chat}><div className={styles.chatHead}><span className={styles.chatTitle}>{chat?.title??'Новый диалог'}</span><div className={own.chatTools}>{!demo&&<button type="button" className={base.button} disabled={locked||!!pending.current} onClick={onOpenPaymentPlan}>План платежей</button>}{!demo&&<button className={base.iconButton} aria-label="Лимит Анализатора" title="Лимит Анализатора" onClick={()=>setInfoOpen(true)}><Info size={18}/></button>}{demo&&<small>Расчёты без ИИ</small>}<button className={`${base.button} ${styles.historyToggle}`} onClick={()=>setHistoryOpen(true)}><List size={16}/>Диалоги</button></div></div> {deviceAction&&device&&<AnalyzerDeviceAction key={JSON.stringify(deviceAction)} action={deviceAction} device={device} disabled={locked} onApplied={()=>setDrafts(d=>({...d,[draftKey]:''}))} onClose={()=>setDeviceAction(null)}/>} {error&&<><p role="alert" className={base.error}>{error}</p>{!pending.current&&<button className={base.button} disabled={disabled||busy} onClick={()=>void load().then(()=>setError('')).catch(report)}>Повторить загрузку диалогов</button>}</>}{mutation.current&&error&&<button className={base.button} disabled={locked} onClick={()=>mutation.current&&void proposeTool(mutation.current.tool,mutation.current.actionId)}>Повторить то же изменение Анализатора</button>}{retry&&<button className={base.button} disabled={locked} onClick={()=>pending.current&&void execute(pending.current)}>Повторить тот же вопрос</button>}<div ref={log} className={styles.transcript}>{!book?error?null:<p role="status">Загружаем диалоги…</p>:!messages?.length&&!pendingMessage?<div className={styles.welcome}><div className={styles.welcomeIcon}><Sparkles size={26}/></div><h2>О чём хотите спросить?</h2><div className={styles.examples}>{examples.map(text=><button disabled={locked||!!pending.current} key={text} onClick={()=>void send(text)}>{text}</button>)}</div><details className={own.moreExamples}><summary>Ещё примеры вопросов</summary><div className={styles.examples}>{moreExamples.map(text=><button disabled={locked||!!pending.current} key={text} onClick={()=>{setDrafts(d=>({...d,[draftKey]:text}));composer.current?.focus();}}>{text}</button>)}</div></details></div>:<div className={styles.messages} role="log" aria-label="Сообщения диалога" aria-live="polite">{messages?.map(m=><article key={m.id}><div className={styles.question}><span className={styles.speaker}>Вы</span><p>{questionLabel(m)}</p></div>{answer(m)}</article>)}{pendingMessage&&<article data-pending-question={pendingMessage.id}><div className={styles.question}><span className={styles.speaker}>Вы</span><p>{pendingMessage.text}</p></div><div className={styles.answer}><div className={styles.answerLabel}><Sparkles size={16}/>Анализатор</div><p role="status" className={own.waiting}>{busy&&<LoaderCircle size={16} className={own.spinner} aria-hidden="true"/>}{cancelling?"Останавливаем запрос…":busy?(agentProgress?.id===pendingMessage.id?agentProgress.label:"Готовим ответ…"):"Вопрос ожидает продолжения."}</p></div></article>}</div>}</div>{noAllowance&&<section aria-label="Лимит ИИ" className={own.aiBudget}>{customerBudget?.awaitingSettlement?<><strong>Лимит временно зарезервирован</strong><p>Предыдущее обращение ещё не сверено. История доступна; повторно отправлять вопрос не нужно.</p><button className={base.button} type="button" onClick={()=>void load().catch(report)}>Проверить остаток</button></>:<><strong>Лимит ИИ исчерпан</strong><p>История доступна. Для новых вопросов пополните лимит{!customerBudget?.manual&&customerBudget?.resetAt&&Number.isFinite(Date.parse(customerBudget.resetAt))?' или дождитесь обновления '+new Date(customerBudget.resetAt).toLocaleDateString('ru-RU',{timeZone:book?.assistantProfile?.timezone??'Europe/Moscow'}):''}.</p><button className={base.button} type="button" onClick={openTopup}>Докупить лимит</button></>}</section>}{book&&!disabled&&<form className={styles.composer} onSubmit={e=>{e.preventDefault();if(!pending.current)void send();}}><div className={styles.inputBox}><textarea ref={composer} disabled={creatingChat||noAllowance} aria-label="Ваш финансовый вопрос" aria-describedby="analyzer-privacy-hint" id="server-analyzer-query" rows={1} maxLength={2000} placeholder="Задайте вопрос о финансах" value={drafts[draftKey]??''} onChange={e=>{const value=e.currentTarget.value,key=draftKey;edits.current++;setDrafts(d=>({...d,[key]:value}));}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&!matchMedia('(max-width:700px), (pointer:coarse)').matches){e.preventDefault();if(!pending.current)void send(drafts[draftKey]??'');}}}/>{pending.current&&'chatEpoch'in pending.current?<button type="button" className={base.primaryButton} disabled={disabled||cancelling} onClick={()=>void cancelPending()} title="Остановить ответ" aria-label="Остановить ответ"><Square size={16} fill="currentColor"/></button>:<button className={base.primaryButton} disabled={noAllowance||locked||!(drafts[draftKey]??'').trim()} title="Отправить вопрос" aria-label="Отправить вопрос"><ArrowUp size={19}/></button>}</div><small id="analyzer-privacy-hint" className={own.privacyHint}>Перед отправкой проверьте вопрос: не указывайте пароли, номера карт и чужие персональные данные.</small></form>}</div>

 {historyOpen&&<OperationDialog title="Диалоги" compact onClose={()=>setHistoryOpen(false)} footer={<button className={base.button} onClick={()=>setHistoryOpen(false)}>Закрыть</button>}>{history()}</OperationDialog>}
 {manage&&<OperationDialog title="Настройки диалога" compact onClose={()=>{if(!busy){setManage(null);setManageError('');}}} footer={<><button className={base.dangerButton} disabled={locked} onClick={()=>{setManageError('');setDeleting(true);}}>Удалить</button><button type="button" className={base.button} disabled={locked} onClick={()=>void manageChat({pinned:!manage.pinned})}>{manage.pinned?'Открепить':'Закрепить'}</button><button className={base.primaryButton} type="submit" form="rename-analyzer-chat" disabled={locked||title.trim()===manage.title}>Сохранить</button></>}>
  <form id="rename-analyzer-chat" className={own.editor} noValidate onSubmit={e=>{e.preventDefault();const name=sanitizeText(title).trim();if(!name){setManageError('Укажите название диалога.');return;}void manageChat({title:name});}}>
   <OperationField label="Название диалога" error={!deleting?manageError:undefined}><input maxLength={100} value={title} onChange={e=>{setTitle(e.target.value);setManageError('');}}/></OperationField>
  </form>
 </OperationDialog>}
 {manage&&deleting&&<OperationDialog title="Удалить диалог?" compact narrow onClose={()=>{if(!busy){setDeleting(false);setManageError('');}}} footer={<><button className={base.button} disabled={locked} onClick={()=>{setDeleting(false);setManageError('');}}>Отменить</button><button className={base.dangerButton} disabled={locked} onClick={()=>void manageChat({delete:true})}>Удалить диалог</button></>}>
  <p>«{manage.title}»: вопросы и ответы будут удалены. Операции и внесённые в них изменения сохранятся.</p>{manageError&&<p role="alert" className={base.error}>{manageError}</p>}
 </OperationDialog>}
 {details&&<OperationDialog title="Как рассчитан ответ" compact onClose={()=>setDetails(null)} footer={<button className={base.button} onClick={()=>setDetails(null)}>Закрыть</button>}>{details.answer.query&&<FilterContext filter={details.answer.query.filter} state={state}/>}<p>{details.answer.result?.analysis}</p>{details.answer.result&&<p>Учтено операций: {details.answer.result.operationCount}.</p>}{details.answer.computedAt&&<small className={own.note}>Дата расчёта: {new Date(details.answer.computedAt).toLocaleString('ru-RU',{timeZone:details.answer.timezone??book?.assistantProfile?.timezone??'Europe/Moscow'})}</small>}</OperationDialog>}
 {infoOpen&&<OperationDialog title="Лимит Анализатора" narrow onClose={()=>setInfoOpen(false)} footer={<><button className={base.button} onClick={()=>setInfoOpen(false)}>Закрыть</button><button className={base.primaryButton} onClick={openTopup}>Докупить лимит</button></>}><div className={own.aiBudget}>
  {customerBudget?<><strong>Осталось {(customerBudget.remaining+customerBudget.extra).toLocaleString('ru-RU')} из {(customerBudget.totalLimit??customerBudget.limit+customerBudget.extra).toLocaleString('ru-RU')} ед.</strong><meter value={customerBudget.remaining+customerBudget.extra} min={0} max={Math.max(1,customerBudget.totalLimit??customerBudget.limit+customerBudget.extra)} aria-label="Остаток лимита"/>{customerBudget.extra>0&&<small>Из них докупленных — {customerBudget.extra.toLocaleString('ru-RU')} единиц</small>}</>:<p>Не удалось получить остаток лимита. Обновите данные.</p>}
 </div></OperationDialog>}
 {ruleDraft&&<RuleEditor state={state} command={command} commandState={commandState} disabled={disabled} id={null} seed={ruleDraft} allowHistory={false} close={()=>setRuleDraft(null)}/>}
 </section></>;
}
