import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profileCalendar} from '../src/assistant-plan.ts';
import {completedCivilMonthWindow} from '../src/civil-day-window.ts';
import {periodExpression,periodFacts,seasonSource} from '../src/next/period.ts';
import {intentVersion} from '../src/next/intent.ts';
import {prepareTask,emptyState} from '../src/next/tasks.ts';
import {pilotPreparationMatches,pilotCases} from '../src/next/pilot.ts';
import {PrototypeSession} from '../src/next/workflow.ts';
import {calculateWidget,parseWidget} from '../../finance-core/src/overview.ts';
import {id,scope,account,catalog,rows} from './fixtures/next-finances.ts';
const date='2026-11-25';
const interval=(from:string,through:string)=>({from,through});
test('canonical month, day and interval are accepted only when actual question evidence resolves identically',()=>{
 for(const [expression,question,from,through] of [
  ['2025-10','Покажи расходы за октябрь 2025 по категориям.','2025-10-01','2025-10-31'],
  ['2024-02','Расходы за февраль 2024 года','2024-02-01','2024-02-29'],
  ['2025-02','Расходы за февраль 2025','2025-02-01','2025-02-28'],
  ['2025-10','Расходы за октябрь (2025)','2025-10-01','2025-10-31'],
  ['2025-10','За октябрь—2025','2025-10-01','2025-10-31'],
  ['2025-10','За октябрь, 2025','2025-10-01','2025-10-31'],
  ['2025-10','Покажи за 2025-10','2025-10-01','2025-10-31'],
  ['2026-11-24','Что было вчера?','2026-11-24','2026-11-24'],
  ['2025-10-03/2025-10-17','С 3 по 17 октября 2025 включительно','2025-10-03','2025-10-17'],
  ['2025-10-01 по 2025-10-31','За октябрь 2025','2025-10-01','2025-10-31'],
  ['2025-10-01 .. 2025-10-31','За октябрь 2025','2025-10-01','2025-10-31'],
  ['2025-10-01/2025-10-31','За октябрь 2025','2025-10-01','2025-10-31'],
  ['на даты 2025-10-11 по 2025-10-12','Одна цифра для сверки: сумму доходов по операциям на даты 2025-10-11 по 2025-10-12.','2025-10-11','2025-10-12'],
  ['2025-10-11/2025-10-12','Покажи операции на даты 2025-10-11 по 2025-10-12 включительно.','2025-10-11','2025-10-12'],
  ['2025-10','Хочу сверить октябрьские расходы на «Продукты» за 2025.','2025-10-01','2025-10-31'],
  ['2025-10-15','Посмотри прогноз на середину 15 октября 2025.','2025-10-15','2025-10-15'],
  ['9, 10 и 11 октября 2025 года','Включи только 9, 10 и 11 октября 2025 года.','2025-10-09','2025-10-11'],
 ])assert.deepEqual(periodExpression(expression!,question!,date),interval(from!,through!));
});
test('format normalization cannot invent a month, omit an explicit year, expand a day or narrow a range',()=>{
 for(const [expression,question] of [
  ['2026-10','октябрь 2025'],['2025-09','октябрь 2025'],['2025-10','октябрь 2024'],
  ['2025-10','2025-10-31'],['2025-10-31','с 2025-10-01 по 2025-10-31'],
  ['2025-10','Покажи мои расходы'],['2025-10','с 3 по 17 октября 2025'],
  ['на даты 2025-10-11 по 2025-10-13','Покажи операции на даты 2025-10-11 по 2025-10-12.'],
  ['2025-10-11','Даты 9 и 11 октября 2025.'],
 ])assert.throws(()=>periodExpression(expression!,question!,date),/TASK_(?:PERIOD|EVIDENCE)/);
});
test('invalid dates and ambiguous periods remain rejected',()=>{
 for(const expression of ['2025-13','2025-02-30','2025-10-31/2025-10-01','на даты 2025-02-28 по 2025-02-30'])assert.throws(()=>periodExpression(expression,expression,date));
 assert.throws(()=>periodExpression('2025-10','Октябрь 2025 или сентябрь 2025',date),/EVIDENCE_AMBIGUOUS/);
 assert.throws(()=>periodExpression('2025-10','x'.repeat(2001),date),/UNSUPPORTED/);
});
test('bare month inherits only an unambiguous previous year; relative dates still use today',()=>{
 const previous=interval('2025-10-01','2025-10-31');
 assert.deepEqual(periodExpression('2025-09','А сентябрь?',date,previous),interval('2025-09-01','2025-09-30'));
 assert.deepEqual(periodExpression('За сентябрь','За сентябрь',date,previous),interval('2025-09-01','2025-09-30'));
 assert.deepEqual(periodExpression('2026-11-24','вчера',date,previous),interval('2026-11-24','2026-11-24'));
 assert.throws(()=>periodExpression('2026-09','сентябрь',date,previous),/EVIDENCE_MISMATCH/);
 assert.throws(()=>periodExpression('2025-09','сентябрь',date,interval('2024-10-01','2025-10-31')));
});
test('contextual year qualifiers use the selected task for every month, spelling and bounded interval',()=>{
 const previous=interval('2024-10-01','2024-10-31');
 for(const [month,index] of ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'].map((m,i)=>[m,i+1] as const)){
  const prefix=`2024-${String(index).padStart(2,'0')}-`,end=new Date(prefix+'01T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1,0);
  for(const expression of [`${month} того же года`,`в том же году ${month}`])assert.deepEqual(periodExpression(expression,expression,date,previous),interval(prefix+'01',end.toISOString().slice(0,10)));
 }
 assert.deepEqual(periodExpression('2024-09','Теперь сентябрь того же года. Прочие условия оставь прежними.',date,previous),interval('2024-09-01','2024-09-30'));
 assert.deepEqual(periodExpression('С 3 по 17 сентября того же года включительно','С 3 по 17 сентября того же года включительно',date,previous),interval('2024-09-03','2024-09-17'));
 assert.deepEqual(periodExpression('за сент. того же года','За сент. того же года',date,previous),interval('2024-09-01','2024-09-30'));
 assert.deepEqual(periodExpression('октябярь того же года','За октябярь того же года',date,previous),interval('2024-10-01','2024-10-31'));
});
test('calendar-relative years use today and do not inherit a historical task year',()=>{
 const previous=interval('2020-10-01','2020-10-31');
 for(const [phrase,year] of [['прошлого',2025],['предыдущего',2025],['текущего',2026],['этого',2026],['следующего',2027],['будущего',2027]] as const){
  const question=`За сентябрь ${phrase} года`;
  assert.deepEqual(periodExpression(`${year}-09`,question,date,previous),interval(`${year}-09-01`,`${year}-09-30`));
 }
});
test('missing, ambiguous, conflicting or unsupported year qualifiers cannot leave a smaller bare-month fallback',()=>{
 const question='Сентябрь того же года';
 for(const previous of [{},{from:'2025-01-01'},{through:'2025-12-31'},interval('2024-12-01','2025-01-31')]){
  assert.throws(()=>periodExpression(question,question,date,previous),/TASK_PERIOD_YEAR_/);
  assert.throws(()=>periodExpression('2026-09',question,date,previous),/TASK_(?:PERIOD|EVIDENCE)/);
 }
 const previous=interval('2025-10-01','2025-10-31');
 for(const [expression,source] of [
  ['2026-09',question],['сентябрь 2024 того же года','сентябрь 2024 того же года'],
  ['2025-09','сентябрь непонятного года'],['2025-09','с 19 по 3 сентября того же года'],
 ] as const)assert.throws(()=>periodExpression(expression,source,date,previous),/TASK_(?:PERIOD|EVIDENCE)/);
});
// Exact synthetic read-new reply retained by the live pilot (no private data).
const retained={relevance:'financial',intent:{version:intentVersion,action:'read',binding:{mode:'new'},parameters:{metric:'expenses',grouping:'category',comparison:null,conditions:[{field:'period',op:'set',expression:'2025-10'}],options:{}},presentation:{format:'auto',detail:'normal'}}};
const env={scope,requestId:id(800),question:pilotCases.find(c=>c.id==='read-new')!.question,date,global:{revision:0,filter:{accountIds:[account]},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog};
test('retained read-new payload now prepares the correct scope and passes the unchanged semantic oracle',()=>{
 const p=prepareTask(emptyState(scope),env,retained.intent);assert.equal(pilotPreparationMatches('read-new',p),true);
 if(p.status!=='ready'||p.task.kind!=='read')throw Error('Expected read');
 assert.deepEqual(p.task.node.query.filter,{accountIds:[account],from:'2025-10-01',through:'2025-10-31'});
 const original=structuredClone(retained);prepareTask(emptyState(scope),env,retained.intent);assert.deepEqual(retained,original);
});
test('retained payload traverses the workflow and calculates real fixture totals without a repair call',async()=>{
 let calls=0;const session=new PrototypeSession(scope);
 const result=await session.run(env,{async understand(){calls++;return retained;}},{current:()=>({scope,dataRevision:env.dataRevision,accessRevision:env.accessRevision}),async authorize(){},async review(_input,reply){return reply.intent!==null&&pilotPreparationMatches('read-new',prepareTask(session.snapshot(),env,reply.intent));},tools:{async guard(){},async read(query){return calculateWidget(parseWidget({id:id(900),name:'Синтетическая выборка',metrics:[query.metric],grouping:query.grouping,filter:query.filter,chart:'table'}),rows,catalog,{},new Date(date+'T12:00:00Z'),'Europe/Moscow',true);}}});
 assert.equal(result.status,'completed');if(result.status!=='completed'||result.outcome.kind!=='read')return;
 assert.equal(result.outcome.result.totals.expenses,'16800');assert.equal(calls,1);
});

test('closed week and natural three-month periods use the shared calendar',()=>{
 for(const [phrase,from,through] of [
  ['за эту неделю','2026-11-23','2026-11-25'],
  ['за прошлую неделю','2026-11-16','2026-11-22'],
  ['за прошлый календарный месяц','2026-10-01','2026-10-31'],
  ['за последние три месяца','2026-08-25','2026-11-25'],
  ['за последние три полных месяца','2026-08-01','2026-10-31'],
 ] as const)assert.deepEqual(periodExpression(phrase,phrase,date),interval(from,through));
});

test('completed civil months share half-open arithmetic and keep the first local day exclusive',()=>{
 const source='за три завершившихся календарных месяца';
 assert.deepEqual(completedCivilMonthWindow('2024-03-01',3),{start:'2023-12-01',end:'2024-03-01'});
 assert.deepEqual(periodExpression(source,source,'2024-03-01'),interval('2023-12-01','2024-02-29'));
 assert.deepEqual(completedCivilMonthWindow('2027-01-01',1),{start:'2026-12-01',end:'2027-01-01'});
 assert.deepEqual(completedCivilMonthWindow('0099-02-05',1),{start:'0099-01-01',end:'0099-02-01'});
 for(const [day,count] of [['0001-02-01',2],['0000-02-01',1],['2024-02-30',1],['2024-01-01',0],['2024-01-01',121],['2024-01-01',1.25]] as const)
  assert.equal(completedCivilMonthWindow(day,count),null);
});
test('calendar boundaries survive wording and partial quotes without accepting conflicting or imagined dates',()=>{
 assert.deepEqual(periodExpression('текущую календарную неделю','Посчитай траты за полную текущую календарную неделю, включая воскресенье.',date),interval('2026-11-23','2026-11-29'));
 assert.deepEqual(periodExpression('месяц до нынешнего','Какой расход за месяц до нынешнего?',date),interval('2026-10-01','2026-10-31'));
 assert.deepEqual(periodExpression('90 календарных дней вместе с сегодняшним днём','За 90 календарных дней вместе с сегодняшним днём',date),interval('2026-08-28','2026-11-25'));
 assert.throws(()=>periodExpression('текущую календарную неделю','Траты за полную текущую календарную неделю или текущую календарную неделю до сегодня?',date),/TASK_PERIOD/);
 assert.throws(()=>periodExpression('2026-11-23/2026-11-29','За текущую неделю',date),/TASK_PERIOD_EVIDENCE_MISMATCH/);
 assert.throws(()=>periodExpression('90 календарных дней','Вклад длительностью 90 календарных дней',date),/TASK_PERIOD_UNSUPPORTED/);
 assert.throws(()=>periodExpression('последние 30 дней','Последние 30 дней, считая сегодня седьмым',date),/TASK_(?:PERIOD|EVIDENCE)/);
 assert.deepEqual(periodExpression('семь дней, считая сегодня седьмым','Траты за семь дней, считая сегодня седьмым',date),interval('2026-11-19','2026-11-25'));
});

test('seasonal dates use explicit calendar years and cannot be replaced with a single month',()=>{
 for(const [text,from,through] of [
  ['за зиму 2023–2024','2023-12-01','2024-02-29'],
  ['с зимы 2024 до конца февраля 2025','2024-12-01','2025-02-28'],
  ['весной 2024','2024-03-01','2024-05-31'],
  ['за лето 2024','2024-06-01','2024-08-31'],
  ['осенью 2024','2024-09-01','2024-11-30']
 ])assert.deepEqual(periodExpression(text!,text!,date),interval(from!,through!));
 for(const text of ['с зимы до конца февраля','зима 2024','зима 2024–2026','лето 2024–2025'])
  assert.throws(()=>periodExpression(text,text,date),/TASK_PERIOD_SEASON_/);
 for(const text of ['с зимы до конца февраля 2026','с зимы 2024 до конца февраля 2026','зимой 2025–2026 до конца февраля 2027'])
  assert.throws(()=>periodExpression('февраль 2026',text,date),/TASK_(?:PERIOD|EVIDENCE)/);
 assert.throws(()=>periodExpression('2024-02','за зиму 2023–2024',date),/TASK_(?:PERIOD|EVIDENCE)/);
});

test('semantic read cannot omit an explicit season or default an ambiguous winter to the UI',()=>{
 const intent={...retained.intent,parameters:{...retained.intent.parameters,conditions:[]}};
 const exact=prepareTask(emptyState(scope),{...env,question:'Сколько расходов за зиму 2023–2024?'},intent);
 assert.equal(exact.status,'ready');
 if(exact.status!=='ready'||exact.task.kind!=='read')assert.fail('Expected a bounded read');
 assert.deepEqual({from:exact.task.node.query.filter.from,through:exact.task.node.query.filter.through},interval('2023-12-01','2024-02-29'));
 assert.throws(()=>prepareTask(emptyState(scope),{...env,question:'Сколько расходов с зимы до конца февраля?'},intent),/TASK_PERIOD_SEASON_YEAR_REQUIRED/);
 assert.deepEqual(seasonSource('Покажи расходы за октябрь 2025 в магазине «Лето»'),[]);
});

test('ambiguous season surfaces as clarification before reading financial rows',async()=>{
 const question='Сколько расходов с зимы до конца февраля?';
 const intent={...retained.intent,parameters:{...retained.intent.parameters,conditions:[]}};
 const session=new PrototypeSession(scope);
 const result=await session.run({...env,question},{understand:async()=>({relevance:'financial',intent})},{
  current:()=>({...env,question}),authorize:async()=>{},
  tools:{guard:async()=>assert.fail('Unexpected authorization of a read task'),read:async()=>assert.fail('Unexpected finance read')}
 });
 assert.equal(result.status,'ambiguous');
 assert.equal('code' in result?result.code:null,'TASK_PERIOD_SEASON_YEAR_REQUIRED');
 assert.equal(session.snapshot().history.length,0);
});

test('same-month civil ranges are inclusive, preserve both endpoints and use only the authorized local day',()=>{
 const date='2026-01-05';
 for(const [text,from,through] of [
  ['Расходы с 4 по 5 октября включительно.','2025-10-04','2025-10-05'],
  ['С 1 по 3 октября включительно: сколько потратил?','2025-10-01','2025-10-03'],
  ['Расходы за 1–3 января','2026-01-01','2026-01-03'],
  ['За 1 - 3 января','2026-01-01','2026-01-03'],
  ['Расходы за 1–3 окт. 2025','2025-10-01','2025-10-03'],
  ['Расходы с 1 по 3 окт. (2025)','2025-10-01','2025-10-03'],
  ['С 28 по 29 февраля (2024).','2024-02-28','2024-02-29'],
  ['С 28 по 29 февраля, 2024.','2024-02-28','2024-02-29'],
  ['За 29–29 февраля 2024 года','2024-02-29','2024-02-29'],
  ['Траты с 1 до 3 мая включительно','2025-05-01','2025-05-03'],
 ] as const){
  const facts=periodFacts(text,date);assert.equal(facts.length,1,text);
  assert.deepEqual(facts[0]!.period,interval(from,through),text);
  assert.equal(facts[0]!.source,text.slice(facts[0]!.start,facts[0]!.end),text);
  assert.deepEqual(periodExpression(from+'/'+through,text,date),interval(from,through),text);
 }
 const clock=new Date('2026-01-01T00:30:00.000Z');
 const moscow=profileCalendar(clock,'Europe/Moscow'),western=profileCalendar(clock,'America/Los_Angeles');
 const phrase='Расходы за 1–3 января';
 assert.deepEqual(periodFacts(phrase,moscow.currentDate)[0]!.period,interval('2026-01-01','2026-01-03'));
 assert.deepEqual(periodFacts(phrase,western.currentDate)[0]!.period,interval('2025-01-01','2025-01-03'));
});

test('invalid, unbounded and ambiguous day range evidence never falls back to a named month or the UI period',()=>{
 const today='2026-12-17';
 for(const question of ['С 5 по 4 октября','За 0–3 октября','За 1–32 октября','Расходы с 1 по 31 ноября',
  'За 28–29 февраля 2025','Расходы с 1 по 3 октября 123','Расходы с 1 по 3 октября 0000',
  'Расходы за 1--3 октября','Расходы за 1−3 октября','Расходы за 1 – – 3 октября',
  'Расходы за 1– октября','Расходы за 1,5–3 октября','Расходы за 1–3,5 октября',
  'Расходы за 1–3 «Магазин» октября','Расходы с 1 до 3 октября','Расходы с 1 по 3 октября не включительно',
  'Расходы за −1–3 октября','Расходы за -1–3 октября','Расходы за 1–+3 октября',
  'Расходы за 1–3 октября 2026x','Расходы за 1–3 октября (2026','Расходы за 1–3 октября 2025 2026',
  'Расходы за 1–3 окятбря','Расходы за 1–3 окт. 2026x','Расходы за 1–3 мая. 2025',
 ]) {
  assert.throws(()=>periodFacts(question,today),/TASK_PERIOD_DAY_RANGE_/,question);
  assert.throws(()=>periodExpression('2026-10',question,today),/TASK_PERIOD_DAY_RANGE_/,question);
 }
 const quoted='Расходы по категории «1–3 октября» за ноябрь 2026';
 assert.deepEqual(periodFacts(quoted,today).map(f=>f.period),[interval('2026-11-01','2026-11-30')]);
 assert.throws(()=>periodFacts('Сравни 1–3 октября и 4–5 октября',today),/TASK_PERIOD_YEAR_AMBIGUOUS/);
 assert.equal(periodFacts('Сравни 1–3 октября 2024 и 4–5 октября 2025',today).length,2);
 assert.throws(()=>periodExpression('2026-10','За 1–3 октября',today),/TASK_PERIOD_EVIDENCE_MISMATCH/);
 const intent={...retained.intent,parameters:{...retained.intent.parameters,conditions:[]}};
 assert.throws(()=>prepareTask(emptyState(scope),{...env,date:today,question:'Сколько расходов за 1–32 октября?'},intent),/TASK_PERIOD_DAY_RANGE_/);
 const good=prepareTask(emptyState(scope),{...env,date:today,question:'Сколько расходов за 1–3 октября?'},intent);
 assert.equal(good.status,'ready');
 if(good.status!=='ready'||good.task.kind!=='read')assert.fail('Expected a bounded read');
 assert.deepEqual(good.task.node.query.filter,{accountIds:[account],from:'2026-10-01',through:'2026-10-03'});
});
test('a previous full month is a completed calendar month, including leap day and a year boundary',()=>{
 for(const [today,from,through] of [
  ['2024-03-01','2024-02-01','2024-02-29'],
  ['2025-03-20','2025-02-01','2025-02-28'],
  ['2026-01-23','2025-12-01','2025-12-31'],
 ]) for(const query of ['Мои расходы за прошлый полный месяц.','Расходы за предыдущий полный календарный месяц','Расходы в прошлом полном месяце']) {
  assert.deepEqual(periodFacts(query,today!).map(f=>f.period),[interval(from!,through!)]);
 }
});
