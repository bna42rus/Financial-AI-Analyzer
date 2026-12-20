/** Actual React, Chromium, loopback HTTP and disposable PG. The supported
 * queries here are authored synthetic probes, not frozen public-10A turns. */
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createServer as createListener} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {chromium,devices,expect} from '@playwright/test';
import type {Locator,Page,Response,Route} from '@playwright/test';
import {inspectAcceptanceSeal} from '../src/analyzer-acceptance-seal.ts';
import {prepareStandardAcceptance} from '../src/analyzer-acceptance-provision.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {readExactRecognitionCalendarWindow,recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionPurchaseStatisticMetadata} from '../src/analyzer-recognition-purchase-statistics.ts';
import {inspectSyntheticCandidateArtifact} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {deterministicRecognitionOperations} from '../src/analyzer-next-store.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {seedAnalyzerStandardLedger} from '../src/analyzer-standard-ledger.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,commitFinance,editFinance,financeView,importEpoch,prepareFinance,previewFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {operationsDataset} from '../src/operations.ts';
import {postgresFixture} from './postgres.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {comparePublicCategoryPresentation,independentOwnedExpenseGroups,independentPublicExpenseGroups,loadPublicCategoryOpenings,verifyCurrentCategoryPresentation} from './recognition-public-category-browser-facts.ts';
import {browserLatencyRange,installLedgerBrowserMonitor,observeLedgerBrowserLatency,observedLedgerStageLatency,warmLedgerSamples} from './recognition-ledger-browser-latency.ts';
import {guardPublicCandidateSignedHead,readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {gradePublic10aReadEffects,installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import {seedSyntheticMetricStatementWindow,seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const loopback='127.0.0.1',base='LEDGER_XV_BROWSER_',task='/finance/analyzer-task',state='/finance/analyzer-state';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const exactSha=/^[a-f0-9]{40}$/u;
const normalize=(v:string)=>v.replace(/\s+/gu,' ').trim();
const money=(minor:string)=>normalize(new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(minor)/100)+' ₽');
const noStore=(headers:Record<string,string>)=>/\bno-store\b/u.test(headers['cache-control']??'');
const replyAt=(origin:string,path:string)=>(r:Response)=>r.request().method()==='POST'&&new URL(r.url()).origin===origin&&new URL(r.url()).pathname===path;
const legacyPaths=new Set(['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/preview','/finance/commit']);
type Payload=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Answer=NextRecognitionPublicationReply['answer'];
const caption=['Базовый период','Сравниваемый период'] as const;
const limits='Только по сохранённым покупкам; полнота выписок не подтверждена.';
const noDelta='Без подтверждённых значений за оба периода разница недоступна.';
const saved='Сохранённый расчёт недоступен. Для актуальных сумм выполните новый расчёт.';
const merchant=[['Магазин A','260000'],['Магазин B','200000'],['Кафе D','120000'],['Такси C','90000'],['Связь E','50000'],['Учебная покупка','20000']] as const;
const windows={jan:['2024-01-01','2024-01-31'],oct:['2026-10-01','2026-10-31'],nov:['2026-11-01','2026-11-30'],march:['2024-03-01','2024-03-31'],may:['2024-05-01','2024-05-31']} as const;
type Case=Readonly<{text:string;kind:'mean'|'median';pairs:readonly [keyof typeof windows,keyof typeof windows];values:readonly [string,string];exact:readonly [boolean,boolean]}>;
// Base population: October [2400,600,1600,1000,500], November
// [3000,900,2000,500,1200,200] RUB. Refund excluded from gross purchase statistic.
const cases:readonly Case[]=[
 {text:'Сравни среднюю сумму покупки за октябрь 2026 и за ноябрь 2026',kind:'mean',pairs:['oct','nov'],values:['122000','130000'],exact:[false,false]},
 {text:'Сопоставь медианную сумму покупки за октябрь 2026 относительно ноября 2026',kind:'median',pairs:['nov','oct'],values:['105000','100000'],exact:[false,false]},
 {text:'Сравни среднюю сумму покупок за март 2024 года и за май 2024 года',kind:'mean',pairs:['march','may'],values:['120001','240004'],exact:[false,true]},
];
// D22 numbers are independent authored expectations. March includes
// [100000,20001,30001], not the full first physical 120001 contribution;
// May includes [240004,80003,20007], not the fourth excluded 4444.
const contributionTitle={sum:'Суммарный вклад покупок',mean:'Средний вклад одной покупки',median:'Медианный вклад одной покупки'} as const;
const contributionCases=[
 {text:'Сравни суммарный вклад покупок в расходы до возвратов за март 2024 и за май 2024',kind:'sum',periods:['march','may'],values:['150002','340014'],delta:'190012'},
 {text:'Сравни средний вклад покупки в расходы до возвратов за март 2024 и за май 2024',kind:'mean',periods:['march','may'],values:['50001','113338'],delta:'63337'},
 {text:'Сравни медианный вклад покупки в расходы до возвратов за март 2024 и за май 2024',kind:'median',periods:['march','may'],values:['30001','80003'],delta:'50002'},
 {text:'Сравни общий вклад покупок в расходы до возвратов за январь 2024 и за март 2024',kind:'sum',periods:['jan','march'],values:['0','150002'],delta:'150002'},
 {text:'Сопоставь суммарный вклад покупок в расходы до возвратов за ноябрь 2026 относительно октября 2026',kind:'sum',periods:['oct','nov'],values:['610000','780000'],delta:null},
] as const;
const groupedMonths={
 '01':{expenses:[['Канцелярские мелочи','107003'],['Форма для выпечки','21102']],
       income:[['Северная мастерская','532004'],['Павильон Липа','193001']],totals:{expenses:'128105',income:'725005'}},
 '03':{expenses:[['Транспорт для выставки','43021'],['Гончарные материалы','12012']],
       income:[['Книжная ярмарка','146309'],['Театр Парус','67402']],totals:{expenses:'55033',income:'213711'}},
 '05':{expenses:[['Учебная мастерская','8766']],income:[],totals:{expenses:'8766',income:'0'}},
} as const;
const groupedCases=[
 {metric:'expenses',dimension:'category',caption:'Расходы по категориям',column:'Категория',month:'05',exact:false,
  parent:'Расходы по категориям за январь 2024 года',target:'А теперь за май 2024 года'},
 {metric:'expenses',dimension:'category',caption:'Расходы по категориям',column:'Категория',month:'03',exact:true,
  parent:'Расходы по категориям за январь 2024 года',target:'А теперь за март 2024 года'},
 {metric:'income',dimension:'merchant',caption:'Доходы по продавцам',column:'Продавец',month:'03',exact:true,
  parent:'Покажи доходы по магазинам за январь 2024 года',target:'А теперь пересчитай с 2024-03-01 по 2024-03-31'},
] as const;
type Grouping=Pick<(typeof groupedCases)[number],'metric'|'dimension'|'caption'|'column'>;
type ExpectedGroups=Readonly<{expenses:readonly (readonly [string,string])[];income:readonly (readonly [string,string])[];
 totals:Readonly<{expenses:string;income:string}>}>;
type CalendarWindow=Readonly<{from:string;through:string;day:string}>;
type GroupedFixture=Readonly<{expected:ExpectedGroups;data:Awaited<ReturnType<typeof seedSyntheticMetricStatementWindow>>}>;
const civilMonthWords=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'] as const;
const civilZone='Europe/Moscow';
function observedCivilMonth(at:Date){
 // Independent expectation from the PostgreSQL clock and ICU, not the C04 resolver.
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:civilZone,calendar:'gregory',year:'numeric',month:'2-digit'}).formatToParts(at);
 return {y:Number(parts.find(p=>p.type==='year')?.value),m:Number(parts.find(p=>p.type==='month')?.value)-1};
}
function civilProbeMonth(y:number,m:number){
 const first=new Date(Date.UTC(y,m,1)),day=(d:number)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
 return {from:day(1),through:new Date(Date.UTC(y,m+1,0)).toISOString().slice(0,10),day:day(15),
  year:first.getUTCFullYear(),word:civilMonthWords[first.getUTCMonth()]!};
}
const contributionBoundary='Учитываются покупки с включённым расходом, а не полная сумма операции';
let phase='ARGUMENTS';
function need(v:unknown,code:string):asserts v{if(!v)throw Error(base+code);}
async function noLegacyDom(article:Locator,table=false){
 await expect(article).toBeVisible();await expect(article.getByRole('button')).toHaveCount(0);
 await expect(article.getByRole('link')).toHaveCount(0);await expect(article.locator('summary')).toHaveCount(0);
 await expect(article.getByRole('img')).toHaveCount(0);await expect(article.getByRole('table')).toHaveCount(table?1:0);
}
function noLegacyAnswer(answer:Answer,extra:readonly string[]=[]){
 return !['result','widget','proposal','calculation','sources',...extra].some(k=>Object.hasOwn(answer,k));
}
async function assertStatDom(article:Locator,c:Case){
 await noLegacyDom(article);const report=article.getByRole('region',{name:'Связанный финансовый ответ',exact:true});
 const title=c.kind==='mean'?'Средняя сумма покупки':'Медианная сумма покупки';
 for(const [i,pair] of c.pairs.entries()){
  const [from,through]=windows[pair],singular=report.getByRole('region',{name:caption[i],exact:true});
  await expect(singular.getByRole('heading',{name:caption[i],exact:true})).toBeVisible();
  const prose=normalize((await singular.innerText())??'');
  need(prose.includes(title+' за '+from+' — '+through+': '+money(c.values[i]!))&&
   prose.includes(c.exact[i]?'Сверено по выпискам известных счетов.':limits),'VISIBLE_SIGNED_SECTION_VALUES_AND_COVERAGE');
 }
 try{await expect(article).toContainText(noDelta);}catch{throw Error(base+'TOP_LEVEL_COVERAGE_QUALIFIER_MISSING');}
 const visible=normalize(await article.innerText());
 need(!/Разница\s*[:(]|(?:^|\s)0(?:,00)?\s+₽/u.test(visible),'NO_VISIBLE_EXACT_DELTA_OR_ZERO');
 need(c.values.every(v=>visible.split(money(v)).length===2)&&visible.split(noDelta).length===2,'NO_DUPLICATED_FINANCIAL_TEXT_OR_QUALIFIER');
}
async function assertMerchantDom(article:Locator){
 await noLegacyDom(article,true);const table=article.getByRole('table',{name:'Расходы по продавцам',exact:true});
 await expect(table).toBeVisible();const rows=table.getByRole('row');await expect(rows).toHaveCount(merchant.length+2);
 for(const [i,[label,value]] of merchant.entries()){
  await expect(rows.nth(i+1).getByRole('rowheader')).toHaveText(label);
  need(normalize(await rows.nth(i+1).getByRole('cell').innerText())===money(value),'MERCHANT_VISIBLE_KOPECKS');
 }
 await expect(rows.last().getByRole('rowheader')).toHaveText('Итог по известным операциям');
 need(normalize(await rows.last().getByRole('cell').innerText())===money('740000'),'MERCHANT_VISIBLE_TOTAL');
 await expect(article).not.toContainText('Итог по сверенным выпискам');
 await expect(article).toContainText('01.11.2026');await expect(article).toContainText('30.11.2026');
}
async function main([rev,view='desktop',profile='all',...rest]:string[]){
 const d31=profile==='d31-public-category',builtLatency=profile==='d33-latency',d33=builtLatency||profile==='d33-latency-dev';
 const d34=profile==='d34-percentage-details',d35=profile==='d35-relative-periods',d36=profile==='d36-category-parity';
 const builtWeb=builtLatency||d34||d35||d36;
 const benchScalar='Расходы за январь 2024',benchGrouped=groupedCases[1];
 const cold={postgresFixtureMs:0,seedOwnersAndFinanceMs:0,localWebBuildMs:0,bindFastifyAndWebServerMs:0,initialBrowserLoginAndWorkspaceMs:0};
 const bookStart=performance.now();
 need(rev&&exactSha.test(rev)&&['desktop','mobile'].includes(view)&&['stat','merchant','all','d22','d27-grouped','d29-civil','d31-public-category','d33-latency','d33-latency-dev','d34-percentage-details','d35-relative-periods','d36-category-parity'].includes(profile)&&
  (d31?rest.length===1&&isAbsolute(rest[0]!):!rest.length),'USAGE');
 const pin=await inspectSyntheticCandidateArtifact();need(pin.revision===rev,'EXACT_TARGET');
 const chrome=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;need(chrome&&isAbsolute(chrome),'LOCAL_CHROMIUM_REQUIRED');
 const publicOpenings=d31?loadPublicCategoryOpenings(rest[0]!):null;
 if(d31)need(publicOpenings?.length===2,'PUBLIC_CATEGORY_TWO_ARCHIVED_OPENINGS');
 phase='POSTGRES';const fixtureStart=performance.now();await isolatedSyntheticCreditPostgres();const pg=await postgresFixture(),close:(()=>Promise<unknown>)[]=[()=>pg.close()];
 cold.postgresFixtureMs=performance.now()-fixtureStart;
 const within=<T>(actor:string,cb:Parameters<typeof withinSyntheticCreditActor<T>>[2])=>withinSyntheticCreditActor(pg,actor,cb);
 try{
  phase='SYNTHETIC_OWNERS';const seedStart=performance.now();
  async function seedActor(){
   const id=(d31?'public-10a-':'synthetic-ledger-browser-')+randomUUID(),email=id+'@example.test',password=token()+'!Aa';
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic ledger browser',$2,true,now(),now())",[id,email]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
   await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[id]);
   await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
   await within(id,async db=>{await prepareFinance(db,id);await financeProfile(db,id,{timezone:'Europe/Moscow',followsDevice:false});});
   return {id,email,password};
  }
  const actor=await seedActor(),other=await seedActor(),d29=profile==='d29-civil';
  const seal=d31?await within(actor.id,db=>prepareStandardAcceptance(db,actor.id,pin.sourceSha256)):null;
  const inspectSeal=()=>within(actor.id,db=>seal?inspectAcceptanceSeal(db,actor.id,pin.sourceSha256,seal):Promise.resolve(null));
  const originalScope=await inspectSeal();
  if(d31)need(originalScope?.dataSet==='standard_ledger'&&originalScope.workspaceTotal===20,'PUBLIC_CATEGORY_S_A_SEAL');
  const seeds=seal?new Map(seal.labels.map((id,i)=>[i+1,id])):d29||d35||d36?await within(actor.id,async db=>{
   const accounts=new Map<string,string>();
   for(const name of ['Синтетический счёт отчёта','Синтетический пустой счёт']){
    const w=await financeView(db,actor.id),id=randomUUID();
    await acceptAccount(db,actor.id,importEpoch(w),{id,bankId:'tbank',systemName:name,type:'bank_account'});accounts.set(name,id);
   }
   return accounts;
  }):await within(actor.id,db=>seedAnalyzerStandardLedger(db,actor.id));
  const workspace=await within(actor.id,db=>financeView(db,actor.id));
  let providerCalls=0,app:Awaited<ReturnType<typeof createServer>>|undefined;
  const provider=createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw Error(base+'PROVIDER_FORBIDDEN');},
   {projectId:'test/ledger-xv-browser',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});
  const authority=syntheticRecognitionCalendar(provider);
  const d22=profile==='d22',d27=profile==='d27-grouped'||d33,grouped=d27||d29,categoryIds:string[]=[];
  const seedGroupedSource=(window:CalendarWindow,expected:ExpectedGroups,signed:'one'|'all')=>within(actor.id,async db=>{
   const {expenses,income}=expected;
   const data=await seedSyntheticMetricStatementWindow(db,actor.id,authority,window,signed,[
    ...expenses.map(([label,minor])=>({kind:'purchase' as const,role:'expense' as const,amountMinor:'-'+minor,merchantText:label})),
    ...income.map(([label,minor])=>({kind:'transfer_in' as const,role:'income' as const,amountMinor:minor,merchantText:label})),
   ]);
   for(const [i,[name]] of expenses.entries()){
    const id=randomUUID();categoryIds.push(id);
    await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[actor.id,id,name]);
    const w=await financeView(db,actor.id);
    await editFinance(db,actor.id,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
     intent:{kind:'operation',id:data.transactionIds[i]!,patch:{categoryId:id,subcategoryId:null}}});
   }
   return data;
  });
  const seedGrouped=(month:keyof typeof groupedMonths)=>seedGroupedSource(
   {from:'2024-'+month+'-01',through:'2024-'+month+'-31',day:'2024-'+month+'-15'},groupedMonths[month],month==='05'?'one':'all');
  const groupedJan=d27?await seedGrouped('01'):null;
  const dbClock=async()=>{
   const {rows:[row]}=await pg.owner.query<{at:Date}>('SELECT clock_timestamp() AS at');
   need(row?.at instanceof Date&&Number.isFinite(+row.at),'D29_LIVE_DB_CLOCK');return row.at;
  };
  async function seedCivilProbe(){
   const started=await dbClock(),{y,m}=observedCivilMonth(started);
   need(Number.isInteger(y)&&m>=0&&m<12,'D29_CIVIL_MONTH');
   const current=civilProbeMonth(y,m),parent=civilProbeMonth(y,m-25),previous=civilProbeMonth(y,m-1),priorYear=civilProbeMonth(y-1,m);
   // In September it is the open-month trap instead of a successful edit.
   const named=m===8?civilProbeMonth(y,m-2):civilProbeMonth(y+(m<8?-1:0),8);
   need(parent.year!==named.year&&parent.year!==previous.year&&
    [parent,previous,priorYear,named].every(w=>w.from>='2020-01-01'&&w.through<='2027-01-01'&&w.through<current.from),
    'D29_CLOCK_OUTSIDE_SYNTHETIC_PROOF_RANGE');
   const root:ExpectedGroups={expenses:[['Архивная касса','90001'],['Архивный склад','21002']],income:[['Старый подрядчик','50001']],
    totals:{expenses:'111003',income:'50001'}};
   const selected:ExpectedGroups={expenses:[['Календарная лаборатория','14003'],['Киноархив','5051']],income:[],totals:{expenses:'19054',income:'0'}};
   const relative:ExpectedGroups={expenses:[],income:[['Северный цех','23009'],['Театр Призма','6081']],totals:{expenses:'0',income:'29090'}};
   const trap:ExpectedGroups={expenses:[['Архивный прошлогодний итог','34007']],income:[],totals:{expenses:'34007',income:'0'}};
   const expected:ExpectedGroups=named.from===previous.from?{expenses:selected.expenses,income:relative.income,
    totals:{expenses:selected.totals.expenses,income:relative.totals.income}}:selected;
   const rootFixture={expected:root,data:await seedGroupedSource(parent,root,'all')};
   const namedFixture={expected,data:await seedGroupedSource(named,expected,'all')};
   const priorFixture=named.from===previous.from?namedFixture:{expected:relative,data:await seedGroupedSource(previous,relative,'all')};
   const trapFixture={expected:trap,data:await seedGroupedSource(priorYear,trap,'all')};
   return {started,current,parent,named,previous,priorYear,rootFixture,namedFixture,priorFixture,trapFixture};
  }
  const civil=d29?await seedCivilProbe():null;
  const march=d31||d34||d35||d36?null:d27?await seedGrouped('03'):await within(actor.id,db=>seedSyntheticPurchaseMonth(db,actor.id,authority,'03',d22?'all':'one','-120001',d22?['-20001','-30001']:[]));
  const may=d31||d34||d35||d36?null:d27?await seedGrouped('05'):await within(actor.id,db=>seedSyntheticPurchaseMonth(db,actor.id,authority,'05','all','-240004',d22?['-80003','-20007','-4444']:[]));
  const january:string[]=[];
  if(d22)await within(actor.id,async db=>{
   need(march&&may,'D22_SOURCE_WINDOWS');
   const w=await financeView(db,actor.id),actionId=randomUUID();
   await previewFinance(db,actor.id,{actionId,generation:w.generation,revision:w.revision,intent:{kind:'components',id:march.transactionId,
    parts:[{type:'other',role:'expense',amountMinor:'-100000'},{type:'other',role:'neutral',amountMinor:'-20001'}]}});
   await commitFinance(db,actor.id,{actionId});
   const now=await financeView(db,actor.id);
   await editFinance(db,actor.id,{actionId:randomUUID(),generation:now.generation,revision:now.revision,
    intent:{kind:'operation',id:may.transactionIds[3]!,patch:{analyticsOverride:'exclude'}}});
   const batch=randomUUID(),[from,through]=windows.jan,declared=[];
   await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('b',64),'{}','completed')",
    [actor.id,batch,w.generation,randomUUID()]);
   for(const [i,account] of w.accounts.entries()){
    const file=randomUUID();january.push(file);
    await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
      statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
      VALUES($1,$2,$3,$4,'tbank',$5,0,false,$6,$7,'operation',0,true,$8)`,
    [actor.id,file,batch,i+1,file.replace(/-/gu,'').repeat(2),from,through,account.id]);
    declared.push({fileId:file,accountId:account.id,from,through,rows:[]});
   }
   need(declared.length===2,'D22_BOTH_EMPTY_SOURCE_ACCOUNTS');
   await authority.record(db,actor.id,w.generation,declared);
  });
  const relative=d35?await within(actor.id,async db=>{
   const oct={from:'2023-10-01',through:'2023-10-31',day:'2023-10-12'},nov={from:'2023-11-01',through:'2023-11-30',day:'2023-11-03'};
   const octProof=await seedSyntheticMetricStatementWindow(db,actor.id,authority,oct,'all',[
    {kind:'transfer_in',role:'income',amountMinor:'30000'},
   ]);
   const novProof=await seedSyntheticMetricStatementWindow(db,actor.id,authority,nov,'one',[
    {kind:'transfer_in',role:'income',amountMinor:'40000'},
   ]);
   const outside={from:'2023-09-01',through:'2023-09-30',day:'2023-09-30'};
   const trap=await seedSyntheticMetricStatementWindow(db,actor.id,authority,outside,'one',[
    {kind:'transfer_in',role:'income',amountMinor:'999999'},
   ]);
   const feb={from:'2023-02-01',through:'2023-02-28'},w=await financeView(db,actor.id),batch=randomUUID();
   const zeroSeeds:Parameters<typeof authority.record>[3][number][]=[];
   await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('b',64),'{}','completed')",
    [actor.id,batch,w.generation,randomUUID()]);
   for(const [i,account] of w.accounts.entries()){
    const file=randomUUID();
    await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
      statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
      VALUES($1,$2,$3,$4,'tbank',$5,0,false,$6,$7,'operation',0,true,$8)`,
      [actor.id,file,batch,i+1,file.replace(/-/gu,'').repeat(2),feb.from,feb.through,account.id]);
    zeroSeeds.push({fileId:file,accountId:account.id,...feb,rows:[]});
   }
   need(zeroSeeds.length===2&&novProof.seeds.length===1,'D35_REAL_EMPTY_AND_PARTIAL_STATEMENT_FIXTURES');
   await authority.record(db,actor.id,w.generation,zeroSeeds);
   return {octProof,novProof,trap,feb,zeroFiles:zeroSeeds.map(s=>s.fileId).sort()};
  }):null;
  const parity=d36?await within(actor.id,async db=>{
   const keys=[randomUUID(),randomUUID(),randomUUID()].sort();categoryIds.push(...keys);
   // Captions deliberately reverse the private key order for tied amounts.
   const captions=['Янтарное ремесло','Береговая экспозиция','Красная глина'];
   for(const [i,id] of keys.entries())await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[actor.id,id,captions[i]]);
   async function seed(scope:CalendarWindow,signed:'one'|'all',minors:readonly string[],assignment:readonly number[]){
    const data=await seedSyntheticMetricStatementWindow(db,actor.id,authority,scope,signed,
     minors.map((amountMinor,i)=>({kind:'purchase' as const,role:'expense' as const,amountMinor:'-'+amountMinor,merchantText:'Учебный взнос '+(i+1)})));
    for(const [i,id] of data.transactionIds.entries()){
     const w=await financeView(db,actor.id);
     await editFinance(db,actor.id,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
      intent:{kind:'operation',id,patch:{categoryId:keys[assignment[i]!]!,subcategoryId:null}}});
    }
    return data;
   }
   const exact=await seed({from:'2024-01-01',through:'2024-01-31',day:'2024-01-12'},'all',['2525','999','1900','625'],[1,2,0,0]);
   const partial=await seed({from:'2024-03-01',through:'2024-03-31',day:'2024-03-07'},'one',['32100','456'],[2,1]);
   const dataset=await operationsDataset(db,actor.id);
   const witness=(source:typeof exact,complete:boolean)=>{
    const window={from:source.from,through:source.through},facts=independentOwnedExpenseGroups(dataset,source.transactionIds,window);
    need(complete?same(facts.exactKeyOrder,keys)&&same(facts.groups.map(g=>g.amountMinor),['2525','2525','999']):
     same(facts.exactKeyOrder,[keys[2],keys[1]])&&same(facts.groups.map(g=>g.amountMinor),['32100','456']),'D36_PRIVATE_CANONICAL_CATEGORIES');
    return {window,source,facts};
   };
   return {exact:witness(exact,true),partial:witness(partial,false)};
  }):null;
  const privateValues=[...seeds.values(),...(march?.files??[]),...(may?.files??[]),...january,...(march?.transactionIds??[]),...(may?.transactionIds??[]),...categoryIds,...(groupedJan?[...groupedJan.files,...groupedJan.transactionIds]:[]),
   ...(civil?[civil.rootFixture,civil.namedFixture,civil.priorFixture,civil.trapFixture].flatMap(f=>[...f.data.files,...f.data.transactionIds]):[]),
   ...(d31?[...workspace.accounts.map(a=>a.id),...workspace.categories.map(c=>c.id)]:[]),
   ...(relative?[...relative.zeroFiles,...[relative.octProof,relative.novProof,relative.trap].flatMap(x=>[...x.files,...x.transactionIds])]:[]),
   ...(parity?[parity.exact,parity.partial].flatMap(x=>[...x.source.files,...x.source.transactionIds,...x.facts.exactKeyOrder,...x.source.seeds.map(s=>s.accountId)]):[]),actor.id,other.id];
  const redacted=(a:Answer)=>{const s=JSON.stringify(a);return privateValues.every(value=>!s.includes(value))&&
   !/windowDigest|transactionId|checkpointMac|Приватный синтетический продавец|Синтетическое содержимое выписки/u.test(s);};
  cold.seedOwnersAndFinanceMs=performance.now()-seedStart;
  phase='ACTUAL_SOCKET_AND_REACT';const serviceStart=performance.now();
  const listener=createListener((req,res)=>{if(!app){res.statusCode=503;res.end();return;}app.fastify.routing(req,res);});
  listener.listen(0,loopback);await once(listener,'listening');close.unshift(()=>new Promise<void>((ok,bad)=>listener.close(e=>e?bad(e):ok())));
  const addr=listener.address();need(addr&&typeof addr==='object'&&addr.address===loopback,'FRONTEND_API_LOOPBACK');
  const api='http://'+loopback+':'+addr.port,webPath=new URL('../../web/package.json',import.meta.url),web=fileURLToPath(new URL('.',webPath));
  const cache=await mkdtemp(join(tmpdir(),'cn-ledger-xv-vite-'));close.unshift(()=>rm(cache,{recursive:true,force:true}));
  type Front={resolvedUrls:{local:string[]}|null;close():Promise<void>};
  phase='LOCAL_VITE_LOAD';
  const vite=await import(pathToFileURL(createRequire(webPath).resolve('vite')).href) as {
   createServer(config:unknown):Promise<Front&{listen():Promise<unknown>}>;
   build(config:unknown):Promise<unknown>;preview(config:unknown):Promise<Front>;
  };
  const webConfig={root:web,configFile:join(web,'vite.config.ts'),envDir:false,cacheDir:cache,logLevel:'silent'};
  const loopbackConfig={host:loopback,port:0,strictPort:true};
  let webServer:Front;
  if(builtWeb){
   phase='LOCAL_PRODUCTION_MODE_BUILD';const started=performance.now();
   // Use the same supported connected Vite entry as the existing builder,
   // with only the local API persisted in these temporary compiled assets.
   const settings={...webConfig,mode:'staging',envPrefix:'VITE_API_ORIGIN',build:{outDir:join(cache,'dist'),emptyOutDir:true}};
   const priorOrigin=process.env.VITE_API_ORIGIN,priorNodeEnv=process.env.NODE_ENV;
   process.env.VITE_API_ORIGIN=api;process.env.NODE_ENV='production';
   try{
    await vite.build(settings);cold.localWebBuildMs=performance.now()-started;
    webServer=await vite.preview({...settings,preview:loopbackConfig});close.unshift(()=>webServer.close());
   }finally{
    if(priorOrigin===undefined)delete process.env.VITE_API_ORIGIN;else process.env.VITE_API_ORIGIN=priorOrigin;
    if(priorNodeEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=priorNodeEnv;
   }
  }else{
   const dev=await vite.createServer({...webConfig,mode:'test',server:{...loopbackConfig,hmr:false},
    define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify(api)}});
   webServer=dev;close.unshift(()=>dev.close());await dev.listen();
  }
  const front=new URL(webServer.resolvedUrls?.local[0]??'');
  need(front.protocol==='http:'&&front.hostname===loopback&&front.port&&front.origin!==api,'VITE_LOOPBACK');
  phase='TEST_RUNTIME_SINGLE_EMAIL_ADMISSION';
  const cfg:Config={profile:'finance',pool:pg.finance,baseURL:api,origin:front.origin,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test',assistantProvider:provider,analyzerNextEmails:[actor.email]};
  const stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
  const stagesObserver=(rows:readonly RecognitionHttpStageObservation[])=>{const key=rows[0]?.requestId;if(key)stages.set(key,rows);};
  const runtime=()=>d35?createRecognitionHttpTestRuntime(undefined,undefined,stagesObserver,{writeExplicitRelativeCivilComparison:true}):
   d33?createRecognitionHttpTestRuntime(undefined,undefined,stagesObserver,{writeGroupedLedgerPeriodEdit:true}):d31||d36?createRecognitionHttpTestRuntime(undefined,undefined,rows=>{
   const key=rows[0]?.requestId;if(key)stages.set(key,rows);
  },deterministicRecognitionOperations):grouped?createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeGroupedLedgerPeriodEdit:true}):
   createRecognitionHttpTestRuntime();
  const running=await createServer(cfg,runtime());app=running;close.unshift(()=>running.close());await app.fastify.ready();
  const otherApp=await createServer({...cfg,analyzerNextEmails:[other.email]},runtime());
  close.unshift(()=>otherApp.close());await otherApp.fastify.ready();
  cold.bindFastifyAndWebServerMs=performance.now()-serviceStart-cold.localWebBuildMs;
  phase='CHROMIUM_REAL_LOGIN';const browserStart=performance.now();
  const browser=await chromium.launch({executablePath:chrome,args:['--disable-dev-shm-usage']});close.unshift(()=>browser.close());
  const {defaultBrowserType:_,...device}=devices[view==='mobile'?'iPhone 13':'Desktop Chrome']!;
  let pageErrors=0,nonLoopback=0,legacyCalls=0,syntheticTasks=0,reloads=0,foreignDenied=0,revokedDenied=0,scopeReloads=0;
  let skippedPreReloadStateReplies=0,reloadsWithOldFirstStateReply=0;
  async function ownPage(a:typeof actor){
   const ctx=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await ctx.route('**/*',r=>{if([api,front.origin].includes(new URL(r.request().url()).origin))return r.fallback();nonLoopback++;return r.abort();});
   const page=await ctx.newPage();page.setDefaultTimeout(25_000);page.on('pageerror',()=>pageErrors++);
   if(d33&&a===actor)await installLedgerBrowserMonitor(page,[
    {question:benchScalar,amount:money(groupedMonths['01'].totals.expenses)},
    {question:benchGrouped.target,amount:money(groupedMonths['03'].totals.expenses),table:benchGrouped.caption},
   ]);
   await page.goto(front.origin+'/#login');
   await page.getByLabel('Почта',{exact:true}).fill(a.email);await page.getByLabel('Пароль',{exact:true}).fill(a.password);
   const [received]=await Promise.all([page.waitForResponse(replyAt(api,'/auth/sign-in/email')),page.getByRole('button',{name:'Войти',exact:true}).click()]);
   need(received.status()===200,'REAL_SIGN_IN');
   await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();return page;
  }
  const page=await ownPage(actor),outsider=await ownPage(other);
  const articles=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article');
  const readEffects=d31?await installPublic10aReadEffectsObserver(pg.owner):null;
  const effects=await syntheticCreditProtectedState(pg,'browser-neutral-context');
  let onlyNeutral=0;
  page.on('request',req=>{
   const url=new URL(req.url());if(url.origin!==api)return;
   if(legacyPaths.has(url.pathname))legacyCalls++;
   if(req.method()!=='POST')return;
   if(url.pathname===task)syntheticTasks++;
   if(url.pathname==='/finance/analyzer-context'){
    const c=req.postDataJSON()?.change;
    if(c&&(!c.filter||typeof c.filter!=='object'||Object.entries(c.filter).some(([k,v])=>k!=='categoryIds'||!Array.isArray(v)||v.length!==0)))onlyNeutral++;
   }
  });
  phase='NEUTRAL_USER_FILTER_PREPARATION';
  await page.getByRole('link',{name:'Настройки',exact:true}).click();
  await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
  await page.getByLabel('Период по умолчанию',{exact:true}).click();const picker=page.locator('[data-choice-picker]');
  await expect(picker).toBeVisible();await picker.locator('[data-choice-option="all"]').click();await expect(picker).toBeHidden();
  await page.getByRole('button',{name:'Применить',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
  if(d33)await page.waitForLoadState('networkidle');
  cold.initialBrowserLoginAndWorkspaceMs=performance.now()-browserStart;
  const setupWallMs=performance.now()-bookStart,known=new Set<string>();
  async function newChat(){
   const plus={has:page.locator('svg.lucide-plus')};
   let control=page.locator('aside[aria-label="История диалогов"]').getByRole('button',{name:'Новый диалог',exact:true}).filter(plus);
   if(!await control.isVisible()){
    await page.locator('section[aria-label="Финансовый диалог"]').getByRole('button',{name:'Диалоги',exact:true}).click();
    control=page.getByRole('dialog',{name:'Диалоги',exact:true}).getByRole('button',{name:'Новый диалог',exact:true}).filter(plus);
   }
   await expect(control).toHaveCount(1);await expect(control).toBeEnabled();
   const [created]=await Promise.all([page.waitForResponse(r=>replyAt(api,'/finance/analyzer-chat')(r)&&r.request().postDataJSON()?.create===true),control.click()]);
   const c=await created.json();need(created.status()===200&&uuid.test(c.id)&&uuid.test(c.chatEpoch)&&!known.has(c.id),'REAL_FRESH_CHAT');
   known.add(c.id);await expect(page.getByRole('heading',{name:'О чём хотите спросить?',exact:true})).toBeVisible();await expect(articles).toHaveCount(0);
   return c as {id:string;chatEpoch:string};
  }
  async function submit(text:string,c:{id:string;chatEpoch:string},count:number){
   const input=page.getByLabel('Ваш финансовый вопрос',{exact:true}),button=page.getByRole('button',{name:'Отправить вопрос',exact:true});
   await input.fill(text);await expect(input).toHaveValue(text);await expect(button).toBeEnabled();
   const [rr]=await Promise.all([page.waitForResponse(replyAt(api,task)),(d22||grouped||d31||d34||d35||d36)&&view==='mobile'?button.tap():button.click()]);
   const b=rr.request().postDataJSON() as Payload,r=await rr.json() as NextRecognitionPublicationReply;
   need(b&&same(Object.keys(b).sort(),['chatEpoch','chatId','generation','globalRevision','id','text'])&&
    b.chatId===c.id&&b.chatEpoch===c.chatEpoch&&uuid.test(b.id)&&b.text===text&&b.generation===workspace.generation&&Number.isSafeInteger(b.globalRevision)&&
    rr.status()===200&&noStore(await rr.allHeaders())&&r.id===b.id&&r.result.understandingCalls===0&&
    !r.result.replayed&&!r.result.historical&&redacted(r.answer),'DIRECT_OWNER_BROWSER_REPLY');
   await expect(page.locator('[data-pending-question]')).toHaveCount(0);await expect(articles).toHaveCount(count);return {b,r};
  }
  async function send(text:string,c:{id:string;chatEpoch:string},count:number,previous?:RecognitionCheckpoint,status:'partial'|'ok'|'unavailable'='partial'){
   const {b,r}=await submit(text,c,count);
   need(r.result.status===status&&r.result.planDigest,'DIRECT_SIGNED_BROWSER_REPLY');
   const scope={ownerId:actor.id,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation};
   const proof=await within(actor.id,async db=>{
    const h=await readCandidateDialogueHead(db,scope);need(h?.head===b.id,'CURRENT_DB_HEAD');
    const trust=recognitionCalendarTrust(provider);
    const reader=grouped||d35?recognitionPublicationReader(scope,cfg.wrappingKey,trust,undefined,undefined,false,false,false,
     undefined,undefined,false,undefined,false,grouped,d35):recognitionPublicationReader(scope,cfg.wrappingKey,trust);
    const p=await reader.readPublicationHead(db,h);
    need(p?.currentLedgerWindowPolicy&&!p.callState&&same(p.stored.reply,r)&&p.recordedSourceDigest===recognitionDigest(text)&&
     (previous?p.expected.checkpointHead===previous.head&&p.expected.checkpointMac===previous.mac:!p.expected.checkpointHead&&!p.expected.checkpointMac),'EXACT_AUTHENTICATED_C10');
    await reader.guardGlobal(db,p.expected,p.inputGlobal);return {p,h};
   });
   return {b,r,...proof};
  }
  async function reload(b:Payload){
   const before=await page.evaluate(()=>performance.timeOrigin);
   let publishDocumentClock!:(now:number)=>void;
   const documentClock=new Promise<number>(resolve=>{publishDocumentClock=resolve;});
   // A submitted answer can already be visible while its background history
   // refresh is still in flight. If it wins the race against reload, its
   // response belongs to the old document and may lose its body on navigation.
   // Filter before reading any body, using the new document's actual clock.
   let stateResponses=0;
   const saved=page.waitForResponse(async rr=>{
    if(!replyAt(api,state)(rr))return false;
    const first=++stateResponses===1,started=rr.request().timing().startTime;
    if(!Number.isFinite(started)||started<=0)return false;
    const now=await documentClock;
    if(Number.isFinite(now)&&started<Math.floor(now)){
     skippedPreReloadStateReplies++;
     if(first)reloadsWithOldFirstStateReply++;
    }
    return started>=Math.floor(now);
   }).catch(()=>{throw Error(base+'RELOAD_CURRENT_DOCUMENT_RESPONSE');});
   const navigation=(async()=>{
    try{
     await page.reload({waitUntil:'domcontentloaded'});
     const now=await page.evaluate(()=>performance.timeOrigin);
     need(Number.isFinite(now)&&now!==before,'RELOAD_NEW_DOCUMENT_CLOCK');
     publishDocumentClock(now);return now;
    }catch(error){
     publishDocumentClock(Infinity);
     if(error instanceof Error&&error.message.startsWith(base))throw error;
     throw Error(base+'RELOAD_NAVIGATION');
    }
   })();
   const [reply,now]=await Promise.all([saved,navigation]);
   const book=await reply.json().catch(()=>{throw Error(base+'RELOAD_CURRENT_DOCUMENT_BODY');});
   const row=book.chats?.find((c:{id:string})=>c.id===b.chatId)?.messages.find((m:{id:string})=>m.id===b.id);
   need(reply.status()===200&&noStore(await reply.allHeaders())&&now!==before&&reply.request().timing().startTime>=Math.floor(now)&&row?.actionId===null,'REAL_NO_STORE_RELOAD');
   reloads++;return row;
  }
  async function confirmReload(b:Payload,a:Answer){
   const row=await reload(b);need(row.recognitionDisplay?.kind==='current_verified'&&same(row.answer,a)&&redacted(row.answer),'CURRENT_RELOAD_NO_LEGACY');scopeReloads++;
  }
  async function probe(page:Page,b:Payload,foreign=false){
   return page.evaluate(async({api,b,foreign})=>{
    // Keep this closure browser-serializable. A named inner TSX-generated
    // function can reference Node-only transpiler helpers after serialization.
    let read=null;
    if(foreign){
     const rr=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({chatId:b.chatId})});
     const book=await rr.json();read={status:rr.status,chats:Object.hasOwn(book,'chats')};
    }
    const rr=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
    const reply=await rr.json();return {read,task:{status:rr.status,answer:Object.hasOwn(reply,'answer')}};
   },{api,b,foreign}).catch(()=>{throw Error(base+'BROWSER_SCOPE_PROBE_RESPONSE_UNAVAILABLE');});
  }
  async function expectForeign(b:Payload){
   // Each app preserves the existing single-email test admission contract.
   // The independently signed-in outsider is actually admitted to its own app.
   app=otherApp;
   const d=await probe(outsider,b,true).finally(()=>{app=running;});need(d.read?.status===404&&!d.read.chats&&[403,404,409].includes(d.task.status)&&!d.task.answer,'FOREIGN_ADMITTED_OWNER_DENIAL');foreignDenied+=2;
  }
  async function expectRevoked(b:Payload,articleIndex:number){
   const row=await reload(b);need(row.recognitionDisplay?.kind==='historical_unavailable'&&row.answer.text===saved&&row.answer.mode==='unavailable'&&
    same(Object.keys(row.answer).sort(),['mode','registryVersion','text']),'WITHDRAWN_RECEIPT_REDACTED');
   const article=articles.nth(articleIndex);await noLegacyDom(article);await expect(article.getByRole('status')).toHaveText(saved);
   const replay=await probe(page,b);need(replay.task.status===409&&!replay.task.answer,'WITHDRAWN_REPLAY_DENIED');revokedDenied++;
  }
  const proofNames:string[]=[];
  let exactOwnerReplays=0,revokedParentDenials=0,planlessDenials=0,unavailableOwnerReplays=0;
  let latency:unknown;
  const ownedCategoryPresentation=[];
  if(parity){
   // Complete and partial reports must keep the same typed renderer while
   // displaying different basis, totals and notices. No oracle input to API.
   const cases=[{tag:'PARTIAL',proof:parity.partial,complete:false,text:'Покажи расходы за март 2024 по категориям'},
    {tag:'EXACT',proof:parity.exact,complete:true,text:'Покажи расходы за январь 2024 по категориям'}] as const;
   let revocable:Payload|undefined;
   for(const c of cases){
    const {window,source,facts}=c.proof;
    phase='D36_'+c.tag+'_SIGNED';const {b,r,h,p}=await send(c.text,await newChat(),1,undefined,c.complete?'ok':'partial');
    const a=r.answer,g=a.categoryGroups,e=p.stored.staged.execution,f=e?.outputs[0]?.outputs[0]?.fact;
    const transactions=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY transaction_id',[actor.id,b.id])).rows.map(row=>row.id);
    const journal=stages.get(b.id);
    need(journal&&isDeliveredRecognitionHttpStages(journal)&&journal.find(s=>s.stage==='compiled_plan')?.planDigest===r.result.planDigest&&
     journal.find(s=>s.stage==='coordinator_trace')?.trace.stages.every(s=>!s.stage.startsWith('dispatch_')),'D36_DELIVERED_LOCAL_PLAN');
    need(a.mode==='deterministic'&&a.query?.metric==='expenses'&&a.query.grouping==='category'&&same(a.query.filter,window)&&
     a.analysis?.value===facts.totalMinor&&a.analysis.count===facts.sourceRows.length&&g?.metric==='expenses'&&
     g.unit==='RUB'&&g.totalMinor===facts.totalMinor&&g.coverageBasis==='declared_source_dates'&&
     (c.complete?g.sourceCoverage==='reconciled':g.sourceCoverage==='unverified')&&same(g.groups,facts.groups),
     'D36_TYPED_BASIS_AND_ORDERED_PRIVATE_GROUP_WITNESS');
    need(f?.quality===(c.complete?'exact':'partial')&&f.referenceEligible===false&&e?.outputs.length===1&&
     e.outputs[0]?.outputs.length===1&&same(e.metrics,{invocations:1,materializations:0})&&h.head===b.id&&
     (c.complete?p.stored.ledgerWindows?.length===1&&same(p.stored.ledgerWindows[0]?.fileIds,source.files):!p.stored.ledgerWindows?.length)&&
     same(transactions,[...source.transactionIds].sort())&&noLegacyAnswer(a,['report','merchantGroups','purchaseList']),
     'D36_EXECUTION_AND_OWNED_WINDOW_DEPENDENCIES');
    if(c.complete)revocable=b;
    const visible=async()=>{
     const article=articles.nth(0);await noLegacyDom(article,true);
     const table=article.getByRole('table',{name:'Расходы по категориям',exact:true});await expect(table).toBeVisible();
     const head=table.locator('caption');await expect(head).toHaveCount(1);
     const rows=table.getByRole('row');await expect(rows).toHaveCount(facts.groups.length+2);
     await expect(rows.first().getByRole('columnheader',{name:'Категория',exact:true})).toBeVisible();
     await expect(rows.first().getByRole('columnheader',{name:'Сумма',exact:true})).toBeVisible();
     const shown=[];
     for(const [i,g] of facts.groups.entries()){
      const row=rows.nth(i+1),label=normalize(await row.getByRole('rowheader').innerText());
      const cell=normalize(await row.getByRole('cell').innerText());
      need(cell===money(g.amountMinor)&&/^[\d ]+,\d{2} ₽$/u.test(cell),'D36_VISIBLE_UNROUNDED_AMOUNT');
      shown.push({label,amountMinor:BigInt(cell.replace(/[^0-9]/gu,'')).toString()});
     }
     const total=c.complete?'Итог по сверенным выпискам':'Итог по известным операциям';
     await expect(rows.last().getByRole('rowheader')).toHaveText(total);
     need(normalize(await rows.last().getByRole('cell').innerText())===money(facts.totalMinor),'D36_VISIBLE_TOTAL');
     const dates=article.locator('time[datetime]');await expect(dates).toHaveCount(2);
     for(const [i,day] of [window.from,window.through].entries())await expect(dates.nth(i)).toHaveAttribute('datetime',day);
     const text=normalize(await article.innerText());
     need(facts.groups.every(g=>text.split(g.label).length===2)&&text.split(total).length===2&&
      !text.includes(c.complete?'Итог по известным операциям':'Итог по сверенным выпискам')&&
      [...privateValues,b.chatId,b.chatEpoch,b.generation,b.id,h.mac].every(id=>!text.includes(id)),'D36_VISIBLE_NO_DUPLICATES_OR_PRIVATE_FIELDS');
     return verifyCurrentCategoryPresentation(facts.groups,shown,{caption:normalize(await head.innerText()),
      reconciledNoticeCount:text.split('Сверено по выпискам известных счетов.').length-1,
      incompleteNoticeCount:text.split('Полнота выписок в часовом поясе профиля не подтверждена.').length-1,
      verification:c.complete?'reconciled':'observed_only'});
    };
    phase='D36_'+c.tag+'_VISIBLE';const first=await visible();await confirmReload(b,a);need(same(await visible(),first),'D36_VISIBLE_SIGNED_RELOAD');
    const response=await page.evaluate(async({api,b})=>{
     const rr=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
     return {status:rr.status,cache:rr.headers.get('cache-control'),body:await rr.json()};
    },{api,b});
    need(response.status===200&&/\bno-store\b/u.test(response.cache??'')&&response.body.result.replayed===true&&
     response.body.result.understandingCalls===0&&same(response.body.answer,a)&&stages.get(b.id)===journal,'D36_IDENTICAL_REPLAY_NO_NEW_COMPILE');
    exactOwnerReplays++;await expectForeign(b);
    ownedCategoryPresentation.push({...first,demo:c.tag,groupCount:facts.groups.length,totalMinor:facts.totalMinor,
     canonicalIdentity:'VERIFIED_PRIVATELY_NOT_EXPOSED',signedCoverage:g.sourceCoverage});
    proofNames.push('current_owned_category_rows_'+c.tag.toLowerCase());
   }
   // The exact receipt is still open when one required attestation is withdrawn.
   phase='D36_REVOKED_EXACT';need(revocable,'D36_REVOCABLE_REPLY');
   await expect(page.getByRole('table',{name:'Расходы по категориям',exact:true}).getByRole('rowheader',{name:'Итог по сверенным выпискам',exact:true})).toBeVisible();
   authority.forget(parity.exact.source.emptyFile);
   await expectRevoked(revocable,0);proofNames.push('revoked_complete_grouped_transcript_redacted');
  }
  if(d35){
   need(relative,'D35_SEALED_SCOPES');
   const {octProof,novProof,feb,zeroFiles}=relative,empty='Процент изменения не определён: база не положительна.';
   const oct={from:octProof.from,through:octProof.through},nov={from:novProof.from,through:novProof.through};
   const direction='На сколько процентов изменились доходы за ноябрь 2023 года относительно октября 2023 года?';
   type SignedTurn=Awaited<ReturnType<typeof send>>;
   const rootId='explicit-relative-civil-periods';
   function stage(t:SignedTurn,status:'ok'|'unavailable'){
    const {b,r,h,p}=t,e=p.stored.staged.execution,output=e?.outputs[0]?.outputs[0];
    const bundle=stages.get(b.id),compiled=bundle?.find(s=>s.stage==='compiled_plan');
    need(bundle&&isDeliveredRecognitionHttpStages(bundle)&&compiled?.planDigest===r.result.planDigest&&
     compiled.bindings.length===0&&same(compiled.plan.outputs,[{ref:rootId,output:'result.display'}])&&
     bundle.find(s=>s.stage==='coordinator_trace')?.trace.stages.every(s=>!s.stage.startsWith('dispatch_'))&&
     e?.status===status&&same(e.metrics,{invocations:1,materializations:0})&&same(e.nodeStates,[[rootId,status]])&&
     output&&(output.fact.quality==='unavailable'||output.fact.referenceEligible===false)&&h.head===b.id&&noLegacyAnswer(r.answer,['report','purchaseList','merchantGroups','categoryGroups']),
     'D35_SIGNED_NO_MODEL_NO_ALTERNATE_ROUTE');
    return output.fact;
   }
   async function sameId(t:SignedTurn){
    const {b,r}=t,bundle=stages.get(b.id),n=stages.size;
    const replay=await page.evaluate(async({api,b})=>{
     const rr=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
     return {status:rr.status,cache:rr.headers.get('cache-control'),reply:await rr.json()};
    },{api,b});
    need(replay.status===200&&/\bno-store\b/u.test(replay.cache??'')&&replay.reply.result.replayed===true&&
     replay.reply.result.planDigest===r.result.planDigest&&replay.reply.result.understandingCalls===0&&same(replay.reply.answer,r.answer)&&
     stages.size===n&&stages.get(b.id)===bundle,'D35_CURRENT_SAME_ID_NO_NEW_EXECUTION');
    if(r.result.status==='ok')exactOwnerReplays++;else unavailableOwnerReplays++;
   }
   async function currentText(){
    const article=articles.nth(0);await noLegacyDom(article).catch(()=>{throw Error(base+'D35_NO_LEGACY_DOM');});
    // The question contains some dates as well. Inspect only the actual rendered answer, never infer any displayed measure from the input bubble.
    const p=article.locator(':scope > div').last().locator(':scope > p');
    await expect(p).toHaveCount(1).catch(()=>{throw Error(base+'D35_ONE_VISIBLE_ANSWER_PARAGRAPH');});
    await expect(p).toBeVisible().catch(()=>{throw Error(base+'D35_ANSWER_PARAGRAPH_NOT_VISIBLE');});
    const fits=await p.evaluate(node=>node.scrollWidth<=node.clientWidth+1);
    need(fits,'D35_MOBILE_AND_DESKTOP_NO_HORIZONTAL_CLIPPING');
    return normalize(await p.innerText());
   }
   async function missing(){
    phase='D35_PARTIAL_WITHOUT_FIGURES';
    const t=await send(direction,await newChat(),1,undefined,'unavailable'),{b,r,p}=t,fact=stage(t,'unavailable');
    need(r.answer.mode==='unavailable'&&!r.answer.analysis&&!r.answer.query&&!p.hasDependencies&&!p.stored.ledgerWindows?.length&&
     fact.quality==='unavailable'&&fact.reason==='ledger_explicit_relative_windows_unverified'&&!Object.hasOwn(fact,'value'),
     'D35_PARTIAL_DOES_NOT_EXPOSE_OBSERVED_AMOUNTS');
    const before=await currentText();
    need(/полнота выписок для обоих сопоставляемых периодов не подтверждена/u.test(before)&&
     !/[0-9][0-9 ,.]*[₽%]/u.test(before)&&!before.includes('Сверено')&&!before.includes('Разница'),
     'D35_PARTIAL_WARNING_NO_MONEY_OR_PERCENT');
    await confirmReload(b,r.answer);need(await currentText()===before,'D35_PARTIAL_RELOAD_STILL_NO_FIGURES');
    await sameId(t);await expectForeign(b);return t;
   }
   const partial=await missing();proofNames.push('partial_owned_coverage_no_amounts_or_percent_before_attestation');
   const emptyAccount=workspace.accounts.find(a=>!novProof.seeds.some(seed=>seed.accountId===a.id));
   need(emptyAccount&&novProof.files.includes(novProof.emptyFile),'D35_EXACT_MISSING_ACCOUNT');
   await within(actor.id,db=>authority.record(db,actor.id,workspace.generation,[{fileId:novProof.emptyFile,accountId:emptyAccount.id,...nov,rows:[]}]));
   // A sealed unavailable answer is not rewritten or expanded as a side effect of new source evidence.
   await sameId(partial);
   const exactCases=[
    {tag:'UP',text:direction,target:nov,base:oct,current:'40000',baseline:'30000',difference:'10000',rate:'33.33',shown:'+33,33%',
     targetFiles:novProof.files,baseFiles:octProof.files,transactions:[...novProof.transactionIds,...octProof.transactionIds]},
    {tag:'DOWN',text:'Процентное изменение доходов за октябрь 2023 года относительно ноября 2023 года.',target:oct,base:nov,current:'30000',baseline:'40000',difference:'-10000',rate:'-25.00',shown:'−25,00%',
     targetFiles:octProof.files,baseFiles:novProof.files,transactions:[...octProof.transactionIds,...novProof.transactionIds]},
    {tag:'ZERO',text:'Каково относительное изменение доходов за ноябрь 2023 года относительно февраля 2023 года?',target:nov,base:feb,current:'40000',baseline:'0',difference:'40000',rate:null,shown:null,
     targetFiles:novProof.files,baseFiles:zeroFiles,transactions:novProof.transactionIds},
    {tag:'DAYS',text:'Процентное изменение доходов с 2023-11-01 по 2023-11-03 относительно 11–13 октября 2023 года',
     target:{from:'2023-11-01',through:'2023-11-03'},base:{from:'2023-10-11',through:'2023-10-13'},current:'40000',baseline:'30000',difference:'10000',rate:'33.33',shown:'+33,33%',
     targetFiles:novProof.files,baseFiles:octProof.files,transactions:[...novProof.transactionIds,...octProof.transactionIds]},
   ] as const;
   let last:SignedTurn|undefined,healthy:SignedTurn|undefined;
   for(const c of exactCases){
    phase='D35_SIGNED_'+c.tag;
    const t=await send(c.text,await newChat(),1,undefined,'ok'),{b,r,p}=t,a=r.answer,fact=stage(t,'ok');last=t;if(c.tag==='ZERO')healthy=t;
    const windows=p.stored.ledgerWindows;
    const transactions=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY transaction_id',[actor.id,b.id])).rows.map(row=>row.id);
    need(a.mode==='deterministic'&&a.query?.metric==='income'&&a.query.grouping==='none'&&a.query.comparison==='custom'&&
     same(a.query.filter,c.target)&&same(a.query.options?.comparisonPeriod,c.base)&&a.analysis?.value===c.current&&
     same(a.analysis.comparison,{previousValue:c.baseline,difference:c.difference,percentageChange:c.rate})&&
     windows?.length===2&&p.hasDependencies&&same(transactions,[...c.transactions].sort())&&
     same(windows.map(w=>w.fileIds).flat().sort(),[...c.targetFiles,...c.baseFiles].sort())&&
     fact.quality==='exact'&&fact.provenance.locator==='ledger.explicit_relative_civil_periods/1',
     'D35_EXACT_SIGNED_DATES_VALUES_AND_SCOPES');
    const visible=async()=>{
     const s=await currentText(),currency=(v:string)=>money(v).replace(/^-/u,'−');
     const target='Сравниваемый период '+c.target.from+' — '+c.target.through;
     const baseLabel='Базовый период '+c.base.from+' — '+c.base.through;
     const delta='Разница (сравниваемый минус базовый): '+currency(c.difference);
     const start=s.indexOf(target),basis=s.indexOf(baseLabel),change=s.indexOf(delta);
     need(0<=start&&start<basis&&basis<change&&s.slice(start,basis).includes(currency(c.current))&&s.slice(basis,change).includes(currency(c.baseline))&&
      s.includes('Доходы по сверенным выпискам известных счетов.')&&!s.includes(currency('999999'))&&
      [target,baseLabel,delta].every(label=>s.split(label).length===2),'D35_VISIBLE_ORDER_LABELS_AND_ABSOLUTE_DIFFERENCE');
     if(c.shown===null)need(s.includes(empty)&&!/%/u.test(s),'D35_ZERO_VISIBLE_ABSOLUTE_ONLY');
     else need(s.includes('Относительное изменение: '+c.shown)&&s.includes('с отсечением к нулю')&&
       !s.includes(empty)&&s.split('%').length===2,'D35_SIGNED_VISIBLE_PERCENT_AND_PRECISION');
     need([...privateValues,b.chatId,b.chatEpoch,b.generation,b.id,t.h.mac].every(id=>!s.includes(id)),
      'D35_NO_INTERNAL_METADATA_OR_LEGACY_PRESENTATION');
     return s;
    };
    phase='D35_VISIBLE_'+c.tag;const first=await visible();
    phase='D35_RELOAD_'+c.tag;await confirmReload(b,a);
    phase='D35_RELOADED_VISIBLE_'+c.tag;need(await visible()===first,'D35_LIVE_RELOAD_SAME_SIGNED_VIEW');
    phase='D35_REPLAY_'+c.tag;await sameId(t);
    phase='D35_FOREIGN_'+c.tag;await expectForeign(b);proofNames.push('compiled_directional_'+c.tag.toLowerCase()+'_relative_periods');
   }
   phase='D35_REVOKE_ONE_ACCOUNT_IN_BASE';need(last&&healthy,'D35_LAST_AND_UNAFFECTED_READY');
   authority.forget(octProof.emptyFile);
   await expectRevoked(last.b,0);
   need(!/[0-9][0-9 ,.]*[₽%]/u.test(await currentText()),'D35_NO_STALE_VALUES_AFTER_RETRACTION');
   await sameId(healthy);
   await missing();proofNames.push('withheld_current_view_and_no_stale_figures_after_attestation_withdrawal');
  }
  if(d34){
   const exactInputs=[
    {kind:'percentage',text:'14,5% от 2 310 рублей. Что это даст в рублях?',
     summary:'Как рассчитано и условия',detail:'Сумма × процент / 100. Результат округлён до копейки. Операции и обязательства не меняются.'},
    {kind:'loan',text:'Рассчитай кредит: сумма кредита: 1200 рублей; ставка кредита: 12 процентов годовых; срок кредита: 2 месяца; тип платежей: дифференцированные',
     summary:'Как рассчитано · условия и график',detail:'годовой ставке / 12'},
    {kind:'goal_budget_gap',text:'Вычисли цель и бюджет: цель накопления: 1000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых; срок накопления: 10 месяцев; зарплата нетто: 6000 рублей в месяц; траты в месяц: 4000 рублей в месяц; прочие обязательства в месяц отдельно от указанных трат: 1000 рублей в месяц',
     summary:'Как рассчитано и условия',detail:'Проценты капитализируются ежемесячно до взноса в конце месяца.'},
   ] as const;
   const inherited='Сценарий по введённым условиям не меняет операции и обязательства. Равные месяцы, годовая ставка / 12, округление до копейки.';
   for(const c of exactInputs){
    phase='D34_SIGNED_'+c.kind.toUpperCase();
    const {b,r,p}=await send(c.text,await newChat(),1,undefined,'ok'),a=r.answer,v=a.calculation;
    need(a.mode==='deterministic'&&v?.kind===c.kind,'D34_SIGNED_NATIVE_KIND');
    need(!a.notice&&!['result','widget','proposal','sources','query','analysis','report'].some(k=>Object.hasOwn(a,k)),
     'D34_NO_ALTERNATE_WIDGET');
    need(same(p.stored.staged.execution?.metrics,{invocations:1,materializations:0}),'D34_ONE_NATIVE_CALCULATOR');
    need(!p.hasDependencies&&!p.stored.ledgerWindows?.length,'D34_NO_LEDGER_DATA');
    if(v.kind==='percentage')need(v.input.kind==='percentage'&&v.assumptions.includes(inherited)&&
     !a.text.includes(inherited)&&v.metrics.find(x=>x.metricId==='share')?.value==='33495'&&v.rows.length===0,'D34_SIGNED_PERCENTAGE_UNCHANGED');
    if(v.kind==='loan')need(v.rows[0]?.annualRateBps===1200&&v.interestMinor==='1800'&&v.totalPaidMinor==='121800'&&
     v.rows.length===2&&v.assumptions.some(x=>x.includes(c.detail)),'D34_SIGNED_LOAN_ANNUAL_AND_TWO_ROWS');
    if(v.kind==='goal_budget_gap')need(v.metrics.find(x=>x.metricId==='monthly_addition')?.value==='10000'&&
     a.text.includes('доходность не гарантирована'),'D34_SIGNED_GOAL_BUDGET_WARNING');
    const rendered=async()=>{
     const article=articles.nth(0),summary=article.locator('summary').filter({hasText:c.summary});await expect(summary).toHaveCount(1);
     if(await summary.locator('..').getAttribute('open')===null){
      if(view==='mobile')await summary.tap();else {await summary.focus();await summary.press('Enter');}
     }
     const details=summary.locator('..');await expect(details).toHaveAttribute('open','');
     const text=normalize(await details.innerText());
     if(c.kind==='percentage'){
      need(text.includes(c.detail)&&!/(?:годов|месяц)/iu.test(text),'D34_PERCENTAGE_FORMULA_WITHOUT_MONTHS_OR_RATE');
      await expect(details.getByText('Сумма, ₽',{exact:true})).toBeVisible();await expect(details.getByText('Процент',{exact:true})).toBeVisible();
      await expect(article).toContainText(/334,95\s+₽/u);await expect(article.getByRole('table')).toHaveCount(0);
     }else{
      need(text.includes(c.detail)&&!text.includes(exactInputs[0].detail),'D34_FINANCIAL_ASSUMPTION_RETAINED');
      if(c.kind==='loan'){
       await expect(details).toContainText('Это не официальный график банка');
       await expect(details.getByRole('table').getByRole('row')).toHaveCount(3);
      }else{
       await expect(article).toContainText('доходность не гарантирована');
       await expect(details).toContainText('Новый взнос на цель не входит в исходные расходы');
      }
     }
     await expect(article.getByRole('button')).toHaveCount(0);await expect(article.getByRole('link')).toHaveCount(0);
    };
    phase='D34_DETAILS_'+c.kind.toUpperCase();
    await rendered();await confirmReload(b,a);await rendered();
    const again=await page.evaluate(async({api,b})=>{
     const rr=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
     return {status:rr.status,reply:await rr.json()};
    },{api,b});
    need(again.status===200&&again.reply.result.replayed===true&&again.reply.result.understandingCalls===0&&same(again.reply.answer,a),'D34_IDENTICAL_CURRENT_REPLAY');
    exactOwnerReplays++;await expectForeign(b);proofNames.push('compiled_signed_'+c.kind+'_details');
   }
  }
  if(grouped){
   const observe=(data:GroupedFixture['data'],expected:ExpectedGroups):GroupedFixture=>({data,expected});
   const examples=civil?[{...groupedCases[1],tag:'NAMED',source:civil.rootFixture,target:civil.namedFixture,
      parent:'Расходы по категориям за '+civil.parent.word+' '+civil.parent.year+' года',targetText:'а теперь за '+civil.named.word},
    {...groupedCases[2],tag:'RELATIVE',source:civil.rootFixture,target:civil.priorFixture,
      parent:'Покажи доходы по магазинам за '+civil.parent.word+' '+civil.parent.year+' года',targetText:'а теперь за прошлый месяц'}]:
    groupedCases.map(c=>{
     need(groupedJan&&march&&may,'D27_SIGNED_JANUARY');
     return {...c,tag:c.dimension.toUpperCase()+'_'+c.month,source:observe(groupedJan,groupedMonths['01']),
      target:observe(c.month==='03'?march:may,groupedMonths[c.month]),targetText:c.target};
    });
   async function visible(c:Grouping,article:Locator,fixture:GroupedFixture,other:ExpectedGroups,exact:boolean){
     await noLegacyDom(article,true);
     const table=article.getByRole('table',{name:c.caption,exact:true}),rows=table.getByRole('row');
     await expect(table).toBeVisible();await expect(table.getByRole('columnheader',{name:c.column,exact:true})).toBeVisible();
     const {data:{from,through},expected}=fixture,list=expected[c.metric],total=expected.totals[c.metric];
     await expect(rows).toHaveCount(list.length+2);
     for(const [i,[label,amount]] of list.entries()){
      await expect(rows.nth(i+1).getByRole('rowheader')).toHaveText(label);
      need(normalize(await rows.nth(i+1).getByRole('cell').innerText())===money(amount),'D27_GROUPED_ROW_EXACT_KOPECKS');
     }
     const totalLabel=exact?'Итог по сверенным выпискам':'Итог по известным операциям';
     await expect(rows.last().getByRole('rowheader')).toHaveText(totalLabel);
     need(normalize(await rows.last().getByRole('cell').innerText())===money(total),'D27_GROUPED_TOTAL_EXACT_KOPECKS');
     const dates=article.locator('time[datetime]');await expect(dates).toHaveCount(2);
     for(const [i,day] of [from,through].entries()){
      await expect(dates.nth(i)).toHaveAttribute('datetime',day);await expect(dates.nth(i)).toHaveText(day.split('-').reverse().join('.'));
     }
     const text=normalize(await article.innerText());
     const coverage=exact?'Сверено по выпискам известных счетов.':'Полнота выписок в часовом поясе профиля не подтверждена.';
     need(list.every(([label])=>text.split(label).length===2)&&text.split(totalLabel).length===2&&
      text.split(coverage).length===2,'D27_DUPLICATED_GROUPED_NARRATIVE');
     need(other[c.metric].every(([label,amount])=>!text.includes(label)&&!text.includes(money(amount)))&&
      !text.includes(money(other.totals[c.metric]))&&!text.includes(exact?'Итог по известным операциям':'Итог по сверенным выпискам')&&
      privateValues.every(value=>!text.includes(value)),'D27_NO_OLD_SCOPE_OR_PRIVATE_IDS');
    }
   async function signedPeriod(c:Grouping,turn:Awaited<ReturnType<typeof send>>,fixture:GroupedFixture,exact:boolean){
    const {b,r:{answer:a},p}=turn,{data:{from,through,files,transactionIds},expected}=fixture;
     const g=c.dimension==='category'?a.categoryGroups:a.merchantGroups,o=c.dimension==='category'?a.merchantGroups:a.categoryGroups;
     const staged=p.stored.staged.execution,output=staged?.outputs[0]?.outputs[0]?.fact;
     const dependency=await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY transaction_id',[actor.id,b.id]);
     need(!o&&g&&(g.sourceCoverage==='reconciled')===exact&&g.metric===c.metric&&g.totalMinor===expected.totals[c.metric]&&
      same(g.groups,expected[c.metric].map(([label,amountMinor])=>({label,amountMinor})))&&
      a.query?.grouping===c.dimension&&a.query.metric===c.metric&&same(a.query.filter,{from,through})&&
      a.analysis?.sum===g.totalMinor&&a.analysis.count===expected[c.metric].length&&noLegacyAnswer(a,['report'])&&
      output?.quality===(exact?'exact':'partial')&&output.referenceEligible===false&&same(staged?.metrics,{invocations:1,materializations:0})&&
      (exact?p.stored.ledgerWindows?.length===1&&same(p.stored.ledgerWindows[0]?.fileIds,files):!p.stored.ledgerWindows?.length)&&
      same(dependency.rows.map(row=>row.id),[...transactionIds].sort()),'D27_CERTIFIED_OWNED_WINDOW_AND_DIMENSION');
    if(civil){
     const signedAsOf=p.recordedBasis.asOf;
     need(typeof signedAsOf==='string'&&p.recordedBasis.timezone===civilZone,'D29_SIGNED_CIVIL_BASIS');
     const at=new Date(signedAsOf),seen=await dbClock();
     need(+at>=+civil.started&&+at<=+seen&&same(observedCivilMonth(at),observedCivilMonth(civil.started)),
      'D29_SIGNED_CIVIL_CLOCK_MISMATCH');
    }
   }
   if(d33){
    const example=examples[1]!;
    function validateMeasurement(sample:Awaited<ReturnType<typeof send>>){
     need(sample.p.stored.staged.execution?.status==='ok'&&same(sample.p.stored.staged.execution.metrics,{invocations:1,materializations:0})&&
      sample.r.result.understandingCalls===0&&sample.r.result.planDigest,'LATENCY_EXACT_ONE_NATIVE_EXECUTION');
    }
    async function measure(sample:Awaited<ReturnType<typeof send>>){
     validateMeasurement(sample);
     const {b,r}=sample,bundle=stages.get(b.id);
     // Wait *outside* both clocks so that the post-answer refresh, if any,
     // is counted. No synthetic sleeps inside a timing window.
     await page.waitForLoadState('networkidle');
     const fresh=await observeLedgerBrowserLatency(page,api,task,b.text,'submit');
     const stage=observedLedgerStageLatency(bundle,b.id,r.result.planDigest!,fresh.apiTransferMs);
     const traceCount=stages.size;
     const replay=await page.evaluate(async({api,b})=>{
      const started=performance.now();
      const res=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
      const body=await res.json();return {status:res.status,noStore:res.headers.get('cache-control'),body,elapsed:performance.now()-started};
     },{api,b});
     need(replay.status===200&&/\bno-store\b/u.test(replay.noStore??'')&&replay.body.result.replayed===true&&
      replay.body.result.understandingCalls===0&&same(replay.body.answer,r.answer)&&stages.size===traceCount&&stages.get(b.id)===bundle,
      'LATENCY_AUTHORITATIVE_REPLAY_NO_NEW_COMPILE_OR_SEND');exactOwnerReplays++;
     // Distinguish same-document post-submit refresh from the real hard
     // navigation. Compare request payloads and authenticated current rows,
     // not just two indistinguishable URLs returned by Resource Timing.
     const reopened:Response[]=[];
     const onRead=(reply:Response)=>{if(replyAt(api,state)(reply))reopened.push(reply);};
     page.on('response',onRead);
     const restored=await (async()=>{
      try{
       await confirmReload(b,r.answer);
       const timing=await observeLedgerBrowserLatency(page,api,state,b.text,'reload');
       await page.waitForLoadState('networkidle');return timing;
      }finally{page.off('response',onRead);}
     })();
     const seen=await Promise.all(reopened.map(async rr=>{
      const snapshot=await rr.json();
      const row=snapshot.chats?.find((c:{id:string})=>c.id===b.chatId)?.messages.find((m:{id:string})=>m.id===b.id);
      return {request:rr.request().postDataJSON(),verified:rr.status()===200&&noStore(await rr.allHeaders())&&
       row?.recognitionDisplay?.kind==='current_verified'&&same(row.answer,r.answer)};
     }));
     need(seen.length>=restored.matchingResponsesBeforeDom&&seen.every(row=>row.verified)&&
      stages.size===traceCount&&stages.get(b.id)===bundle,'LATENCY_RELOAD_NO_FRESH_EXECUTION');
     return {fresh,stage,sameIdDecodedMs:Math.round(replay.elapsed*10)/10,reload:restored,reloadStateReads:seen.length,
      reloadIdenticalRequestBodies:seen.every(row=>same(row.request,seen[0]?.request))};
    }
    type Measurement=Awaited<ReturnType<typeof measure>>;
    const scalar:Measurement[]=[],edits:Measurement[]=[];
    let last:{scalar:Payload;parent:Payload;child:Payload}|undefined;
    for(let i=0;i<=warmLedgerSamples;i++){
     phase='LATENCY_EXACT_SCALAR_'+i;
     const aggregate=await send(benchScalar,await newChat(),1,undefined,'ok'),a=aggregate.r.answer;
     need(a.query?.metric==='expenses'&&a.query.grouping==='none'&&same(a.query.filter,{from:'2024-01-01',through:'2024-01-31'})&&
      a.analysis?.value===groupedMonths['01'].totals.expenses&&aggregate.p.stored.ledgerWindows?.length===1&&
      same(aggregate.p.stored.ledgerWindows[0]?.fileIds,example.source.data.files)&&noLegacyAnswer(a,['categoryGroups','merchantGroups','report']),
      'LATENCY_SCALAR_EXACT_SOURCE');
     await noLegacyDom(articles.nth(0));await expect(articles.nth(0)).toContainText(/1[\s\u00a0]281,05\s+₽/u);
     scalar.push(await measure(aggregate));
     phase='LATENCY_EXACT_GROUPED_EDIT_'+i;
     const chat=await newChat(),parent=await send(benchGrouped.parent,chat,1,undefined,'ok');
     await signedPeriod(benchGrouped,parent,example.source,true);
     const child=await send(benchGrouped.target,chat,2,parent.h,'ok');
     await signedPeriod(benchGrouped,child,example.target,true);
     need(child.r.answer.followUp===true&&child.p.transactionDependencyDigest!==parent.p.transactionDependencyDigest&&
      child.p.statementDependencyDigest!==parent.p.statementDependencyDigest,'LATENCY_EDIT_TARGET_RECOMPUTED');
     await visible(benchGrouped,articles.nth(1),example.target,example.source.expected,true);
     edits.push(await measure(child));
     await visible(benchGrouped,articles.nth(1),example.target,example.source.expected,true);
     last={scalar:aggregate.b,parent:parent.b,child:child.b};
    }
    phase='LATENCY_SCOPE_REFUSALS';need(last,'LATENCY_FINAL_SIGNED_PAIR');
    await expectForeign(last.scalar);await expectForeign(last.child);
    authority.forget(example.source.data.emptyFile);
    await expectRevoked(last.child,1);
    const withdrawn=await probe(page,last.parent);need(withdrawn.task.status===409&&!withdrawn.task.answer,'LATENCY_REVOKED_PARENT');revokedParentDenials++;
    const summarize=(samples:readonly Measurement[])=>{
     const [firstAfterSetup,...warm]=samples;
     const r=(f:(s:Measurement)=>number)=>browserLatencyRange(warm.map(f));
     return {firstAfterSetup,warm:{
      submitToDomMs:r(s=>s.fresh.untilDomCommitMs),submitToApiStartMs:r(s=>s.fresh.untilApiStartMs),
      loopbackTaskMs:r(s=>s.fresh.apiTransferMs),taskBodyToDomCommitMs:r(s=>s.fresh.responseEndToDomCommitMs),
      claimedToCommittedMs:r(s=>s.stage.coordinatorClaimToCommitMs),extractMs:r(s=>s.stage.extractMs),compileMs:r(s=>s.stage.compileMs),
      executeMs:r(s=>s.stage.executeMs),executionEndToCommitMs:r(s=>s.stage.afterExecutionToCommitMs),
      sameIdThroughDecodeMs:r(s=>s.sameIdDecodedMs),reloadToDomMs:r(s=>s.reload.untilDomCommitMs),
      reloadUntilStateApiMs:r(s=>s.reload.untilApiStartMs),reloadStateLoopbackMs:r(s=>s.reload.apiTransferMs),
      reloadBodyToDomCommitMs:r(s=>s.reload.responseEndToDomCommitMs),
      additionalPostSubmitStateReads:warm.map(s=>s.fresh.additionalStateReads),
      qualifyingReloadResponsesBeforeDom:warm.map(s=>s.reload.matchingResponsesBeforeDom),
      totalReloadStateReads:warm.map(s=>s.reloadStateReads),
      reloadIdenticalRequestBodies:warm.map(s=>s.reloadIdenticalRequestBodies),
      observedPlanInvocations:warm.map(s=>s.stage.observedPlanInvocations),providerDispatchStages:warm.map(s=>s.stage.providerDispatchStages),
     }};
    };
    latency={scope:'LOCAL_INSTRUMENTED_SEQUENTIAL_SYNTHETIC_ONLY',webMode:builtLatency?'PRODUCTION_BUNDLE_LOOPBACK_PREVIEW':'DEV_STRICT_MODE',
     warmSampleCountPerRoute:warmLedgerSamples,
     setupWallMs:Math.round(setupWallMs),setupMs:Object.fromEntries(Object.entries(cold).map(([k,v])=>[k,Math.round(v)])),
     exactStandaloneExpense:summarize(scalar),exactGroupedPeriodEdit:summarize(edits)};
    proofNames.push('exact_local_expense_visible_replayed_and_revocable','exact_grouped_period_recalculation_visible_and_revocable');
   }else{
   if(civil){
    phase='D29_CIVIL_PREVIOUS_YEAR_TRAP';
    const certified=await within(actor.id,db=>readExactRecognitionCalendarWindow(db,{
     ownerId:actor.id,generation:workspace.generation,timezone:civilZone,asOf:civil.started.toISOString()},
     {from:civil.priorYear.from,through:civil.priorYear.through},recognitionCalendarTrust(provider)));
    need(same(certified?.manifest.fileIds,civil.trapFixture.data.files),'D29_PREVIOUS_YEAR_IS_CERTIFIED_NOT_A_MISSING_FIXTURE');
    const c=examples[0]!;
    for(const [text,why] of [['а теперь за '+civil.current.word,'current_open_month_no_previous_year_jump'],
      ['а теперь за '+civil.named.word+', сравни с '+(civil.named.from===civil.previous.from?civil.current.word:civil.previous.word),'ambiguous_comparison_has_no_grouped_plan']] as const){
     phase='D29_CIVIL_'+why.toUpperCase();
     const chat=await newChat(),parent=await send(c.parent,chat,1,undefined,'ok');
     await signedPeriod(c,parent,c.source,true);await confirmReload(parent.b,parent.r.answer);
     const {b,r}=await submit(text,chat,2);
     const artifacts=await pg.owner.query(`SELECT
      (SELECT count(*)::int FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2)) AS tx,
      (SELECT count(*)::int FROM finance.analyzer_statement_dependency WHERE (user_id,message_id)=($1,$2)) AS files`,[actor.id,b.id]);
     need(r.result.status==='planless'&&r.result.planDigest===null&&noLegacyAnswer(r.answer,['analysis','query','categoryGroups','merchantGroups','report'])&&
      same(artifacts.rows[0],{tx:0,files:0}),'D29_NO_FINANCIAL_PLAN_OR_DEPENDENCIES');
     const article=articles.nth(1);await noLegacyDom(article);
     const output=normalize(await article.innerText());
     need(!!output&&!/[0-9][0-9 ,]*[₽%]/u.test(output)&&[c.source,civil.trapFixture,civil.namedFixture,civil.priorFixture].every(x=>
      [...x.expected.expenses,...x.expected.income].every(([label])=>!output.includes(label))),'D29_PLANLESS_VISIBILITY_NO_OLD_AMOUNT_OR_ZERO');
     planlessDenials++;proofNames.push(why);
    }
   }
   let lastEdit:Payload|undefined,lastParent:Payload|undefined,lastExample:typeof examples[number]|undefined;
   for(const c of examples){
    const tag=c.tag;
    phase='D27_GROUPED_PARENT_'+tag;
    const chat=await newChat(),parent=await send(c.parent,chat,1,undefined,'ok');
    await signedPeriod(c,parent,c.source,true);await visible(c,articles.nth(0),c.source,c.target.expected,true);
    await confirmReload(parent.b,parent.r.answer);await visible(c,articles.nth(0),c.source,c.target.expected,true);
    phase='D27_GROUPED_CHILD_API_'+tag;
    const edited=await send(c.targetText,chat,2,parent.h,c.exact?'ok':'partial');lastEdit=edited.b;lastParent=parent.b;lastExample=c;
    await signedPeriod(c,edited,c.target,c.exact);
    need(edited.r.answer.followUp===true&&edited.p.transactionDependencyDigest!==parent.p.transactionDependencyDigest&&
     edited.p.statementDependencyDigest!==parent.p.statementDependencyDigest,'D27_NEW_TARGET_NOT_COPIED_POPULATION');
    phase='D27_GROUPED_CHILD_DOM_'+tag;
    await visible(c,articles.nth(1),c.target,c.source.expected,c.exact);await confirmReload(edited.b,edited.r.answer);
    await visible(c,articles.nth(1),c.target,c.source.expected,c.exact);
    await expect(articles.nth(0).getByRole('status')).toHaveText(saved);await noLegacyDom(articles.nth(0));
    const current=await page.evaluate(async({api,b})=>{
     const r=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
     return {status:r.status,cache:r.headers.get('cache-control'),body:await r.json()};
    },{api,b:edited.b});
    need(current.status===200&&/\bno-store\b/u.test(current.cache??'')&&current.body.result.replayed===true&&
     current.body.result.understandingCalls===0&&same(current.body.answer,edited.r.answer),'D27_CURRENT_OWNER_SAME_ID');exactOwnerReplays++;
    await expectForeign(parent.b);await expectForeign(edited.b);
    proofNames.push(civil?'signed_civil_'+tag.toLowerCase()+'_new_'+c.dimension+'_'+c.metric:
     c.dimension+'_'+c.metric+(c.exact?'_new_certified_window_and_source_population':'_new_observed_window_with_coverage_warning'));
   }
   phase='D27_GROUPED_ORIGINAL_SOURCE_WITHDRAWN';
   // The original authorizes only the recipe, not the independently attested target.
   need(lastEdit&&lastParent&&lastExample,'D27_CURRENT_EDIT');authority.forget(lastExample.source.data.emptyFile);
   const asOf=civil?(await dbClock()).toISOString():'2025-01-01T00:00:00.000Z';
   const targetData=lastExample.target.data,target=await within(actor.id,db=>readExactRecognitionCalendarWindow(db,{
    ownerId:actor.id,generation:workspace.generation,timezone:civilZone,asOf},
    {from:targetData.from,through:targetData.through},recognitionCalendarTrust(provider)));
   need(same(target?.manifest.fileIds,targetData.files),'D27_TARGET_REMAINS_INDEPENDENTLY_ATTESTED');
   await expectRevoked(lastEdit,1);await expect(articles.nth(0).getByRole('status')).toHaveText(saved);
   const retired=await probe(page,lastParent);need(retired.task.status===409&&!retired.task.answer,'D27_WITHDRAWN_ORIGINAL_NO_REPLAY');revokedParentDenials++;
   const visibleChat=normalize(await articles.allTextContents().then(parts=>parts.join(' ')));
   need(examples.flatMap(c=>[c.source.expected,c.target.expected]).every(m=>[...m.income,...m.expenses].every(([label])=>!visibleChat.includes(label)))&&
    privateValues.every(id=>!visibleChat.includes(id)),'D27_WITHDRAWAL_NO_STALE_BUCKETS');
   proofNames.push('withdrawn_original_source_withholds_child_despite_intact_target');
   }
  }
  if(d22){
   need(march&&may,'D22_SOURCE_WINDOWS');
   for(const [i,c] of contributionCases.entries()){
    phase='D22_CONTRIBUTION_SIGNED_'+(i+1);
    const {b,r,p}=await send(c.text,await newChat(),1,undefined,c.delta===null?'partial':'ok'),a=r.answer;
    const execution=p.stored.staged.execution;
    need(a.mode==='deterministic'&&noLegacyAnswer(a)&&execution?.outputs.length===2&&same(execution.metrics,{invocations:2,materializations:0}),
     'D22_TWO_INDEPENDENT_EXECUTIONS');
    const observed=c.delta===null;
    if(observed){
     need(!a.query&&!a.analysis&&a.report?.sections.length===2&&!a.report.facts.length&&!a.report.narrative.length&&
      !(p.stored.ledgerWindows?.length),'D22_PARTIAL_NO_DELTA_FIELDS');
    }else{
     const [from,through]=windows[c.periods[1]],[previousFrom,previousThrough]=windows[c.periods[0]];
     need(!a.report&&a.query?.metric==='gross_expenses'&&same(a.query.filter,{from,through,kind:'purchase'})&&
      same(a.query.options?.comparisonPeriod,{from:previousFrom,through:previousThrough})&&a.analysis?.statistic===c.kind&&
      a.analysis.unit==='money'&&a.analysis.value===c.values[1]&&a.analysis.previousValue===c.values[0]&&
      same(a.analysis.comparison,{previousValue:c.values[0],difference:c.delta})&&p.stored.ledgerWindows?.length===2,'D22_EXACT_SCOPED_DELTA');
    }
    for(const [j,key] of c.periods.entries()){
     const output=execution.outputs[j]?.outputs[0],f=output?.fact,[from,through]=windows[key];
     const m=output&&recognitionPurchaseStatisticMetadata(output);
     need(f&&f.quality===(observed?'partial':'exact')&&f.referenceEligible===false&&m?.analysis.value===c.values[j]&&
      f.provenance.unit==='RUB'&&f.provenance.amountBasis==='included_gross_expense_contribution','D22_EXACT_SCOPE_NO_FINANCIAL_REF');
     if(observed){const one=a.report?.sections[j],analysis=one?.answer?.analysis;
      need(one&&one.label===caption[j]&&analysis&&analysis.value===c.values[j]&&!analysis.comparison&&
       same(one.answer?.query?.filter,{from,through,kind:'purchase'}),'D22_SIGNED_PARTIAL_SECTIONS');}
    }
    const DOM=async()=>{
     const article=articles.nth(0);await noLegacyDom(article);
     const answerText=normalize(await article.innerText());
     const title=contributionTitle[c.kind]+' в расходы до возвратов';
     for(const [j,key]of c.periods.entries()){
      const [from,through]=windows[key],measure=title+' за '+from+' — '+through+': '+money(c.values[j]!);
      if(observed){
       const section=article.getByRole('region',{name:caption[j],exact:true});
       await expect(section.getByRole('heading',{name:caption[j],exact:true})).toBeVisible();
       need(normalize(await section.innerText()).includes(measure)&&normalize(await section.innerText()).includes(limits),'D22_PARTIAL_SECTION_DOM');
      }else need(answerText.includes(caption[j]+': '+measure),'D22_EXACT_PERIOD_VISIBLE');
      need(answerText.split(measure).length===2,'D22_DISTINCT_PERIOD_VALUES_NOT_DUPLICATED');
     }
     need(answerText.split(contributionBoundary).length===3&&!answerText.includes('%')&&
      !answerText.includes(money('170003'))&&!answerText.includes(money('344458'))&&
      privateValues.every(value=>!answerText.includes(value)),'D22_USER_LABEL_AND_PRIVATE_FIELDS');
     if(observed)need(answerText.split(noDelta).length===2&&!/Разница\s*[:(]|(?:^|\s)0(?:,00)?\s+₽/u.test(answerText),'D22_PARTIAL_NO_FAKE_DELTA_OR_ZERO');
     else need(answerText.includes('Разница (сравниваемый период минус базовый): '+money(c.delta!))&&!answerText.includes(noDelta),'D22_EXACT_ABSOLUTE_DELTA_NO_PERCENT');
    };
    phase='D22_CONTRIBUTION_VISIBLE_'+(i+1);await DOM();await confirmReload(b,a);await DOM();await expectForeign(b);
    if(c.values[0]==='0'){
     phase='D22_CERTIFIED_EMPTY_WITHDRAWAL';authority.forget(january[0]!);await expectRevoked(b,0);
    }
    proofNames.push(observed?'observed_included_expense_sections_no_delta':c.values[0]==='0'?'certified_empty_baseline_absolute_delta_revoked':`exact_included_expense_${c.kind}`);
   }
   phase='D22_CATEGORY_SIGNED_PARENT';
   const chat=await newChat(),parent=await send('Покажи расходы по категориям за ноябрь 2026',chat,1);
   const a=parent.r.answer;
   need(a.query?.grouping==='category'&&a.categoryGroups?.totalMinor==='740000'&&!a.merchantGroups&&noLegacyAnswer(a),'D22_CATEGORY_POPULATION');
   const categoryDOM=async()=>{
    const article=articles.nth(0);await noLegacyDom(article,true);
    const table=article.getByRole('table',{name:'Расходы по категориям',exact:true});await expect(table).toBeVisible();
    await expect(table.getByRole('rowheader',{name:'Продукты',exact:true})).toBeVisible();
    await expect(table.getByRole('rowheader',{name:'Итог по известным операциям',exact:true})).toBeVisible();
    need(normalize(await table.getByRole('row').last().getByRole('cell').innerText())===money('740000'),'D22_VISIBLE_CATEGORY_TOTAL');
   };
   await categoryDOM();await confirmReload(parent.b,a);await categoryDOM();
   phase='D22_CATEGORY_TO_MERCHANT_CURRENT';
   const child=await send('Сгруппируй этот отчёт по мерчантам?',chat,2,parent.h),answer=child.r.answer;
   need(child.p.transactionDependencyDigest===parent.p.transactionDependencyDigest&&child.p.statementDependencyDigest===parent.p.statementDependencyDigest&&
    answer.query?.grouping==='merchant'&&answer.query.metric==='expenses'&&same(answer.query.filter,{from:'2026-11-01',through:'2026-11-30'})&&
    !answer.categoryGroups&&answer.analysis?.sum==='740000'&&same(answer.merchantGroups?.groups,merchant.map(([label,amountMinor])=>({label,amountMinor})))&&
    noLegacyAnswer(answer,['report']),'D22_SAME_POPULATION_NEW_PARTITION');
   await assertMerchantDom(articles.nth(1));await confirmReload(child.b,answer);await assertMerchantDom(articles.nth(1));
   const merchantText=await articles.nth(1).innerText();need(privateValues.every(value=>!merchantText.includes(value)),'D22_MERCHANT_PRIVACY_DOM');
   await expect(articles.nth(0).getByRole('status')).toHaveText(saved);
   const reopened=await page.evaluate(async({api,b})=>{
    const r=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
    return {status:r.status,body:await r.json()};
   },{api,b:child.b});
   need(reopened.status===200&&reopened.body.result.replayed===true&&same(reopened.body.answer,answer),'D22_EXACT_CURRENT_OWNER_REPLAY');exactOwnerReplays++;
   await expectForeign(child.b);
   phase='D22_CATEGORY_PARENT_REVOKED';
   const withdrawn=await pg.owner.query(`DELETE FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) AND transaction_id=(
    SELECT transaction_id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY transaction_id LIMIT 1)`,[actor.id,parent.b.id]);
   need(withdrawn.rowCount===1,'D22_REVOKED_ONLY_PARENT_DEPENDENCY');await expectRevoked(child.b,1);
   proofNames.push('category_to_merchant_exact_population_replay_and_parent_revocation');
  }
  if(!d22&&!grouped&&!d31&&!d34&&!d35&&!d36&&profile!=='merchant'){
   need(march&&may,'STAT_SOURCE_WINDOWS');
  for(const [i,c] of cases.entries()){
   phase='STAT_C10_'+(i+1);const chat=await newChat(),{b,r,p}=await send(c.text,chat,1),a=r.answer;
   const execution=p.stored.staged.execution;need(a.mode==='deterministic'&&noLegacyAnswer(a,['analysis','query'])&&a.report?.sections.length===2&&
    !a.report.facts.length&&!a.report.narrative.length&&execution?.status==='partial'&&execution.outputs.length===2&&
    same(execution.metrics,{invocations:2,materializations:0}),'PARTIAL_SEPARATE_SIGNED_MEASURES');
   for(const [j,key] of c.pairs.entries()){
    const [from,through]=windows[key],q=a.report.sections[j],fact=execution.outputs[j]?.outputs[0]?.fact;
    need(q&&q.label===caption[j]&&noLegacyAnswer(q.answer!,['report'])&&q.answer?.analysis?.statistic===c.kind&&
     q.answer.analysis.value===c.values[j]&&q.answer.analysis.comparison===undefined&&q.answer.analysis.previousValue===undefined&&
     same(q.answer.query?.filter,{from,through,kind:'purchase'})&&fact?.quality===(c.exact[j]?'exact':'partial')&&
     fact.referenceEligible===false,'SEPARATE_SIGNED_VALUES_NO_DELTA_OR_REF');
   }
   const manifest=p.stored.ledgerWindows??[];need(manifest.length===Number(c.exact[1])&&(!manifest.length||same(manifest[0]?.fileIds,may.files)),
    'ONLY_INDEPENDENTLY_CERTIFIED_WINDOW');
   phase='STAT_FRESH_VISIBLE_SECTIONS_'+(i+1);await assertStatDom(articles.nth(0),c);
   phase='STAT_AUTHORIZED_RELOAD_'+(i+1);await confirmReload(b,a);
   phase='STAT_RELOADED_VISIBLE_SECTIONS_'+(i+1);await assertStatDom(articles.nth(0),c);
   phase='STAT_FOREIGN_'+(i+1);await expectForeign(b);
   if(i===2){phase='STAT_SIGNED_WINDOW_WITHDRAWAL';authority.forget(may.emptyFile);await expectRevoked(b,0);}
   proofNames.push(i===2?'partial_mixed_coverage_withdrawal':i===1?'observed_median_explicit_baseline':'observed_mean_two_windows');
  }
  phase='STAT_MISSING_OPERAND';
  const noWindow=await send('Сопоставь среднюю сумму покупок за январь 2024 относительно марта 2024',await newChat(),1);
  const a=noWindow.r.answer,[present,missing]=a.report?.sections??[],facts=noWindow.p.stored.staged.execution?.outputs;
  need(noLegacyAnswer(a,['analysis','query'])&&present?.answer?.analysis?.value==='120001'&&
   !missing?.answer&&missing?.error?.code==='UNAVAILABLE'&&facts?.[0]?.outputs[0]?.fact.quality==='partial'&&
   facts[1]?.outputs[0]?.fact.quality==='unavailable'&&!Object.hasOwn(facts[1].outputs[0]!.fact,'value'),'MISSING_OPERAND_NOT_CERTIFIED_ZERO');
  async function checkMissing(){
   const article=articles.nth(0);await noLegacyDom(article);
   await expect(article.getByRole('region',{name:'Базовый период',exact:true})).toContainText(limits);
   await expect(article.getByRole('region',{name:'Сравниваемый период',exact:true}).getByRole('alert')).toHaveText('За этот период данных для показателя недостаточно.');
   const text=normalize(await article.innerText());need(text.split(money('120001')).length===2&&text.split(noDelta).length===2&&
    !/(?:^|\s)0(?:,00)?\s+₽/u.test(text),'MISSING_OPERAND_VISIBLE_WITHOUT_DUPLICATION_OR_ZERO');
  }
  phase='STAT_MISSING_FRESH_VISIBLE';await checkMissing();
  phase='STAT_MISSING_RELOAD';await confirmReload(noWindow.b,a);await checkMissing();
  phase='STAT_MISSING_FOREIGN';await expectForeign(noWindow.b);
  proofNames.push('missing_purchase_window_unavailable_not_zero');
  }
  if(!d22&&!grouped&&!d31&&!d34&&!d35&&!d36&&profile!=='stat'){
   phase='MERCHANT_SIGNED_PARENT';const chat=await newChat(),parent=await send('Расходы за ноябрь 2026',chat,1);
   need(parent.r.answer.analysis?.sum==='740000'&&parent.r.answer.query?.metric==='expenses'&&parent.r.answer.query.grouping==='none'&&
    !parent.r.answer.merchantGroups&&noLegacyAnswer(parent.r.answer),'EXPLICIT_AGGREGATE_PARENT');await confirmReload(parent.b,parent.r.answer);
   phase='MERCHANT_REPARTITION';const child=await send('Разложи тот же итог по мерчантам?',chat,2,parent.h),a=child.r.answer;
   const staged=child.p.stored.staged;need(staged.execution&&staged.execution.outputs.length===1&&
    staged.execution.outputs[0]?.outputs[0]?.fact.quality==='partial'&&same(staged.execution.metrics,{invocations:1,materializations:0})&&
    child.p.transactionDependencyDigest===parent.p.transactionDependencyDigest&&child.p.statementDependencyDigest===parent.p.statementDependencyDigest&&
    a.query?.grouping==='merchant'&&a.query.metric==='expenses'&&same(a.query.filter,{from:'2026-11-01',through:'2026-11-30'})&&
    a.analysis?.sum==='740000'&&a.analysis.count===parent.r.answer.analysis?.count&&a.merchantGroups?.sourceCoverage!=='reconciled'&&
    same(a.merchantGroups?.groups,merchant.map(([label,amountMinor])=>({label,amountMinor})))&&noLegacyAnswer(a,['report']),'CURRENT_SIGNED_POPULATION_AND_EXACT_MERCHANT_ROWS');
   phase='MERCHANT_VISIBLE_AND_RELOAD';await assertMerchantDom(articles.nth(1));await confirmReload(child.b,a);await assertMerchantDom(articles.nth(1));await expectForeign(child.b);
   phase='MERCHANT_SIGNED_PARENT_WITHDRAWAL';
   // Revoke one exact parent dependency in the disposable test-only assistant
   // journal, not a financial row or the child. Transcripts must reopen the
   // parent authority, not simply trust the formerly correct child screen.
   const withdrawn=await pg.owner.query(`DELETE FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) AND transaction_id=(
    SELECT transaction_id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY transaction_id LIMIT 1)`,[actor.id,parent.b.id]);
   need(withdrawn.rowCount===1,'WITHDRAWN_EXACT_PREDECESSOR_DEPENDENCY');await expectRevoked(child.b,1);
   proofNames.push('merchant_bound_parent_repartition_and_withdrawal');
  }
  const publicPresentation=[];
  if(publicOpenings){
   need(readEffects&&originalScope?.dataSet==='standard_ledger','PUBLIC_CATEGORY_EFFECT_SCOPE');
   const inspected=()=>within(actor.id,db=>operationsDataset(db,actor.id));
   for(const [i,entry] of publicOpenings.entries()){
    phase='PUBLIC_CATEGORY_ORIGINAL_'+(i+1);
    const chat=await newChat(),dataset=await inspected(),independent=independentPublicExpenseGroups(dataset,originalScope.labels,entry);
    need(dataset.state.generation===workspace.generation&&dataset.state.revision===workspace.revision,'PUBLIC_CATEGORY_CURRENT_OWNED_INPUT');
    type Capture=Awaited<ReturnType<typeof beginLocalRecognitionHttpObservation>>;
    type Effects=Awaited<ReturnType<typeof readEffects.begin>>;
    let pending:{b:Payload;capture:Capture;guard:Effects}|undefined;
    const before=async(route:Route)=>{
     if(route.request().method()!=='POST')return route.fallback();
     try{
      const b=route.request().postDataJSON() as Payload;
      need(!pending&&b.text===entry.expected.text&&b.chatId===chat.id&&b.chatEpoch===chat.chatEpoch&&b.generation===workspace.generation&&
       uuid.test(b.id)&&Number.isSafeInteger(b.globalRevision),'PUBLIC_CATEGORY_ORIGINAL_BROWSER_BYTES');
      const guard=await readEffects.begin(actor.id,b);
      pending={b,capture:await beginLocalRecognitionHttpObservation(pg.owner,actor.id,b),guard};
      // Continue the original browser request with its actual credentials and body.
      await route.continue();
     }catch{await route.abort();}
    };
    await page.route(api+task,before);
    const {b,r,h,p}=await send(entry.expected.text,chat,1).finally(()=>page.unroute(api+task,before));
    need(pending&&same(pending.b,b),'PUBLIC_CATEGORY_ORIGINAL_OBSERVER');
    const observed=await pending.capture({statusCode:200,json:()=>r},stages.get(b.id));stages.delete(b.id);
    const e=observed.evidence,attested=await pending.guard(e),scope={ownerId:actor.id,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation};
    const receipt=await within(actor.id,db=>guardPublicCandidateSignedHead(db,scope,cfg.wrappingKey,observed,null));
    const current=await inspectSeal(),a=r.answer,g=a.categoryGroups;
    need(receipt.prior==='FIRST_TURN'&&same(receipt.head,h)&&e.execution?.status==='partial'&&
     e.execution.outputs.length===1&&e.execution.outputs[0]?.outputs.length===1&&e.execution.outputs[0]?.outputs[0]?.fact.quality==='partial'&&e.execution.outputs[0].outputs[0].fact.referenceEligible===false&&
     gradePublic10aReadEffects({...e.effects,readOnlyAttestation:attested},{...e,
      financialBeforeHash:observed.financialBeforeHash,financialAfterHash:observed.financialAfterHash})==='PASS'&&
     current?.sealSha256===originalScope.sealSha256&&r.answer.computedAt===e.request.clock&&
     a.mode==='deterministic'&&a.query?.metric==='expenses'&&a.query.grouping==='category'&&same(a.query.filter,entry.window)&&
     noLegacyAnswer(a,['report'])&&!a.merchantGroups&&!a.followUp&&g?.sourceCoverage==='unverified'&&g.coverageBasis==='declared_source_dates'&&g.metric==='expenses'&&g.unit==='RUB'&&
     a.analysis?.value===independent.totalMinor&&a.analysis.count===independent.sourceRows.length&&g.totalMinor===independent.totalMinor&&
     same(g.groups,independent.groups)&&!p.stored.ledgerWindows?.length,'PUBLIC_CATEGORY_SIGNED_FACTS_WITHOUT_FABRICATED_COMPLETENESS');
    const visible=async()=>{
     const article=articles.nth(0);await noLegacyDom(article,true);
     await expect(article.getByText(entry.expected.text,{exact:true})).toHaveCount(1);
     const table=article.getByRole('table',{name:'Расходы по категориям',exact:true});await expect(table).toBeVisible();
     await expect(table.getByRole('columnheader',{name:'Категория',exact:true})).toBeVisible();
     const rows=table.getByRole('row');await expect(rows).toHaveCount(independent.groups.length+2);
     const visibleGroups=[];
     for(const [j,g] of independent.groups.entries()){
      const row=rows.nth(j+1);await expect(row.getByRole('rowheader')).toHaveText(g.label);
      const label=normalize(await row.getByRole('rowheader').innerText());
      const text=normalize(await row.getByRole('cell').innerText());
      need(text===money(g.amountMinor)&&/^[\d ]+,\d{2} ₽$/u.test(text),'PUBLIC_CATEGORY_VISIBLE_SIGN_AND_KOPECKS');
      visibleGroups.push({label,amountMinor:BigInt(text.replace(/[^0-9]/gu,'')).toString()});
     }
     await expect(rows.last().getByRole('rowheader')).toHaveText('Итог по известным операциям');
     need(normalize(await rows.last().getByRole('cell').innerText())===money(independent.totalMinor),'PUBLIC_CATEGORY_VISIBLE_TOTAL');
     const dates=article.locator('time[datetime]');await expect(dates).toHaveCount(2);
     for(const [j,day] of [entry.window.from,entry.window.through].entries()){
      await expect(dates.nth(j)).toHaveAttribute('datetime',day);await expect(dates.nth(j)).toHaveText(day.split('-').reverse().join('.'));
     }
     const text=normalize(await article.innerText());
     need(independent.groups.every(({label})=>text.split(label).length===2)&&text.split('Итог по известным операциям').length===2&&
      text.split('Полнота выписок в часовом поясе профиля не подтверждена.').length===2&&
      !text.includes('Итог по сверенным выпискам')&&!text.includes('Сверено по выпискам известных счетов.')&&
      [...privateValues,b.chatId,b.chatEpoch,b.generation,b.id,h.mac].every(id=>!text.includes(id)),
      'PUBLIC_CATEGORY_EXPLICIT_UNCERTAINTY_AND_PRIVATE_FIELDS');
     const presentation=verifyCurrentCategoryPresentation(independent.groups,visibleGroups,{caption:normalize(await table.locator('caption').innerText()),
      reconciledNoticeCount:text.split('Сверено по выпискам известных счетов.').length-1,
      incompleteNoticeCount:text.split('Полнота выписок в часовом поясе профиля не подтверждена.').length-1,verification:'observed_only'});
     return {visibleGroups,presentation};
    };
    phase='PUBLIC_CATEGORY_VISIBLE_'+(i+1);
    const firstView=await visible();await confirmReload(b,a);const secondView=await visible();
    need(same(firstView,secondView)&&(await inspectSeal())?.sealSha256===originalScope.sealSha256,'PUBLIC_CATEGORY_CURRENT_RELOAD_UNCHANGED');
    await expectForeign(b);
    const legacy=comparePublicCategoryPresentation(entry,r,secondView.visibleGroups,independent.sourceOccurrenceGroups);
    need(legacy.matchingCardinality&&legacy.matchingAmountMultiset,'PUBLIC_CATEGORY_LEGACY_CARDINALITY_OR_AMOUNT_MULTISET_DIFFERS');
    publicPresentation.push({caseId:entry.caseId,turn:entry.turn,heldFollowUpTurns:entry.heldFollowUpTurns,
     fixtureSha256:entry.fixtureSha256,visibleTotalMinor:independent.totalMinor,observedContributors:independent.sourceRows.length,
     coverage:'OBSERVED_ONLY_STATEMENT_COMPLETENESS_UNPROVED',canonicalIdentity:'VERIFIED_PRIVATELY_NOT_EXPOSED',
     ...secondView.presentation,...legacy});
    proofNames.push('current_visible_category_table_from_authenticated_opening_'+(i+1));
   }
  }
  phase='EFFECTS_AND_NETWORK';
  for(const name of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   need((await pg.owner.query('SELECT 1 FROM '+name+' LIMIT 1')).rowCount===0,'ZERO_PROVIDER_RESERVATIONS');
  const browserSubmissions=d36?2:d35?6:d34?3:d33?3*(warmLedgerSamples+1):d22?7:d29?8:d27?6:profile==='all'?6:profile==='stat'?4:2,withdrawals=d31||d34?0:d22||profile==='all'?2:1;
  need(syntheticTasks===browserSubmissions+withdrawals+exactOwnerReplays+revokedParentDenials+unavailableOwnerReplays&&scopeReloads===(d33?2*(warmLedgerSamples+1):browserSubmissions-planlessDenials)&&reloads===scopeReloads+withdrawals&&
   revokedDenied===withdrawals&&foreignDenied===2*(d36?2:d35?6:d34?3:d33?2:d29?4:browserSubmissions-Number(!d27&&!d31&&profile!=='stat'))&&
   planlessDenials===(d29?2:0)&&
   legacyCalls===0&&providerCalls===0&&onlyNeutral===0&&pageErrors===0&&nonLoopback===0&&
   await syntheticCreditProtectedState(pg,'browser-neutral-context')===effects&&same(await inspectSyntheticCandidateArtifact(),pin),'NO_SIDE_EFFECTS_OR_NETWORK_ESCAPE');
  return {version:'cashneuro-ledger-xv-browser-diagnostic/1',target:pin,caseSource:d31?'PINNED_PUBLIC_ARCHIVE_ORIGINAL_OPENINGS_ONLY':'AUTHORED_SYNTHETIC_NOT_ORIGINAL_PUBLIC_EXPECTATIONS',
   viewport:view,profile,browser:'CHROMIUM',loopbackHttp:true,disposablePg18:true,browserSubmissions,actualOwnerTaskPosts:syntheticTasks,reloads,scopeReloads,foreignDenied,revokedDenied,...(d22||grouped||d34||d35||d36?{exactOwnerReplays}:{}),...(grouped?{revokedParentDenials}:{}),
   ...(civil?{planlessDenials,civilCalendar:{timezone:civilZone,observedMonth:civil.current.from,original:civil.parent.from,
    named:civil.named.from,previous:civil.previous.from,rejectedPriorYear:civil.priorYear.from,namedQuestion:'а теперь за '+civil.named.word}}:{}),
   ...(d33?{latency}:{}),
   ...(d34||d35||d36?{webMode:'PRODUCTION_BUNDLE_LOOPBACK_PREVIEW'}:{}),
   ...(d35?{unavailableOwnerReplays,skippedPreReloadStateReplies,reloadsWithOldFirstStateReply}:{}),
   ...(d31?{analysisOnly:'NOT_ACCEPTANCE_EVIDENCE',legacyAssertionsCredited:0,publicPresentation}:{}),
   ...(d36?{analysisOnly:'NOT_ACCEPTANCE_EVIDENCE',legacyAssertionsCredited:0,ownedCategoryPresentation}:{}),
   proofNames,providerCalls,paidCalls:0,legacyCalls,protectedCommittedStateUnchanged:true,releaseAdmission:'BLOCKED',formal10A:'NOT_RUN',formalT8:'NOT_RUN',independent10B:'NOT_ACCESSED'};
 }finally{let failed=false;for(const f of close)try{await f();}catch{failed=true;}if(failed)throw Error(base+'CLEANUP');}
}
try{console.log(JSON.stringify(await main(process.argv.slice(2)),null,2));process.exitCode=2;}
catch(e){const code=e instanceof Error?e.message:'';console.error(JSON.stringify({version:'cashneuro-ledger-xv-browser-diagnostic/1',phase,
 releaseAdmission:'BLOCKED',formalT8:'NOT_RUN',reason:/^LEDGER_XV_BROWSER_[A-Z0-9_]{1,60}$/u.test(code)?code:base+'UNAVAILABLE'}));process.exitCode=1;}
