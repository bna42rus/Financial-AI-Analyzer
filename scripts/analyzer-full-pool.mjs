/** Offline inventory/acceptance protocol. No provider, database or live runner. */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {questionVariants} from './analyzer-question-variants.mjs';
import {adversarialCases,adversarialGroups,adversarialDialogs} from './analyzer-adversarial-cases.mjs';
import {workflowPrototypeVersion} from '../packages/analyzer/src/next/workflow.ts';

const root=new URL('../',import.meta.url),document=new URL('docs/architecture/analyzer-acceptance/full-pool-v1.md',root);
const inventoryPaths=['docs/product/analyzer-capabilities-20261117.md','docs/architecture/analyzer-v2/coverage.json','docs/architecture/analyzer-acceptance/questions-v1.json','scripts/analyzer-question-variants.mjs','scripts/analyzer-adversarial-cases.mjs'];
const hash=value=>createHash('sha256').update(value).digest('hex');
const fail=message=>{throw Error('FULL_POOL_INVALID: '+message);};
export async function loadFullPool(){
 const bytes=await Promise.all(inventoryPaths.map(p=>readFile(new URL(p,root),'utf8')));
 const coverage=JSON.parse(bytes[1]),prior=JSON.parse(bytes[2]);
 const cases=[];
 const add=(id,source,question,criterion,context=[],dependsOn=[],kind='question',extra={})=>cases.push({id,source,question,criterion,context,dependsOn,kind,measurement:'not_executed',oracle:'needs_independent_fixture',...extra});
 for(const t of coverage.tasks){const g=coverage.groups.find(g=>g.id===t.group);add(t.id,'approved_240',t.question,t.criterion,[g.inputs],[], 'question',{tools:t.tools,requiredChecks:t.requiredChecks});}
 for(const d of coverage.dialogs)for(const [i,q]of d.steps.entries())add(`${d.id}-${i+1}`,'approved_dialogs',q,d.criteria.join('; '),d.steps.slice(0,i),i?[`${d.id}-${i}`]:[],'dialog_turn');
 for(const c of prior.cases)add('Q:'+c.id,'prior_337',c.question,c.expected,[c.requires],[],'question',{requiredRoute:c.route});
 for(const c of questionVariants())add(c.id,'prior_variants',c.question,JSON.stringify(c.expected),c.context,[],'question',{requiredRoute:c.route,fixtureDate:'2026-11-07',structuredExpectation:c.expected});
 // Runtime modules are imported only to retain the exact accepted cases.
 // Node needs --experimental-transform-types or the API's existing tsx loader.
 const {createPilotSuite}=await import('../apps/api/src/analyzer-next-pilot-suite.ts');
 const {catalog}=await import('../packages/analyzer/test/fixtures/next-finances.ts');
 const suite=createPilotSuite('acceptance',catalog),chains=new Map();
 for(const c of suite.cases){const context=chains.get(c.chain)??[];add('R:'+c.id,'retained_30',c.question,JSON.stringify(c.expected),context.map(v=>v.question),context.length?['R:'+context.at(-1).id]:[],'dialog_turn',{oracle:'existing_30_case_oracle',previousEvidence:'staging_30_of_30_20261128',freshModelMeasurement:false});context.push(c);chains.set(c.chain,context);}
 for(const c of adversarialCases())add(c.id,'new_adversarial',c.question,c.criterion,c.context,c.dependsOn,c.kind,{family:c.family,title:c.title});
 const pool={version:'cashneuro-full-pool/1',status:'prepared_not_live_executed',paidCalls:0,sourceHashes:Object.fromEntries(inventoryPaths.map((p,i)=>[p,hash(bytes[i])])),acceptedSuiteSignature:suite.caseSignature,cases};
 validateFullPool(pool,coverage,prior);return pool;
}
export function validateFullPool(pool,coverage,prior){
 if(pool.version!=='cashneuro-full-pool/1'||pool.status!=='prepared_not_live_executed'||pool.paidCalls!==0)fail('measurement must stay explicit');
 const ids=new Set(pool.cases.map(c=>c.id));if(ids.size!==pool.cases.length)fail('duplicate ID');
 for(const c of pool.cases){
  if(c.measurement!=='not_executed'||!c.criterion||!c.context||!Array.isArray(c.dependsOn)||c.kind!=='system'&&(!c.question||c.question.length>2000))fail('invalid case '+c.id);
  if(c.dependsOn.some(id=>!ids.has(id)))fail('missing dependency '+c.id);
 }
 for(const task of coverage.tasks)if(!pool.cases.some(c=>c.id===task.id&&c.question===task.question))fail('lost approved task '+task.id);
 for(const c of prior.cases)if(!pool.cases.some(v=>v.id==='Q:'+c.id&&v.question===c.question))fail('lost previous question '+c.id);
 if(coverage.tasks.length!==240||coverage.dialogs.length!==12||prior.cases.length!==337||pool.cases.filter(c=>c.source==='approved_dialogs').length!==48||pool.cases.filter(c=>c.source==='retained_30').length!==30)fail('baseline scope drift');
 const visited=new Set(),active=new Set(),byId=new Map(pool.cases.map(c=>[c.id,c]));
 function visit(id){if(active.has(id))fail('dependency cycle');if(visited.has(id))return;active.add(id);for(const p of byId.get(id).dependsOn)visit(p);active.delete(id);visited.add(id);}
 for(const id of ids)visit(id);return pool;
}
export function providerInput(c,date,context){
 if(c.kind==='system'||!c.question)throw Error('FULL_POOL_SYSTEM_NOT_MODEL_INPUT');
 return {version:workflowPrototypeVersion,question:c.question,date,context:structuredClone(context)};
}
export function measurementStatus(result){
 if(!result?.executed)return 'NOT_RUN';
 if(result.dependencyFailed)return 'SKIPPED';
 if(result.blocked)return 'BLOCKED';
 if(result.partial||result.safeRefusal&&result.featureRequired)return 'FAIL';
 return result.modelMeasured&&result.workflowExecuted&&result.oracleVerified&&result.presentationVerified&&result.sideEffectsVerified?'PASS':'FAIL';
}
export function estimateRun(turns,rubPerTurn,availableRub,ceilingRub){
 const cents=s=>{if(!/^\d+(?:\.\d{1,2})?$/.test(String(s)))throw Error('FULL_POOL_ESTIMATE_INVALID');const [whole,fraction='']=String(s).split('.');return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));};
 if(!Number.isSafeInteger(turns)||turns<0)throw Error('FULL_POOL_ESTIMATE_INVALID');
 const low=BigInt(turns)*cents(rubPerTurn.low),high=BigInt(turns)*cents(rubPerTurn.high),allowed=cents(availableRub)<cents(ceilingRub)?cents(availableRub):cents(ceilingRub);if(low>high)throw Error('FULL_POOL_ESTIMATE_INVALID');
 const rub=n=>`${n/100n}.${String(n%100n).padStart(2,'0')}`;
 return {turns,estimatedRub:{low:rub(low),high:rub(high)},authorizedCeilingRub:rub(allowed),fitsConservativeEstimate:high<=allowed,estimateOnly:true,serverAdmissionRequired:true};
}
const cell=s=>String(s).replaceAll('|','\\|').replaceAll('\n',' ');
export function renderFullPool(pool){
 const count=s=>pool.cases.filter(c=>c.source===s).length,questions=pool.cases.filter(c=>c.kind!=='system').length;
 const totalEstimate=estimateRun(questions,{low:'0.10',high:'0.20'},'86.69','86.69');
 const out=['# Полный пул проверки Анализатора','',`**${questions} вопросов/реплик и ${pool.cases.length-questions} системные проверки. Новый платный прогон не выполнен.**`,'',
 'Включены все исходные IDs. Сумма строк не означает число уникальных смыслов: совпадения между каталогами сохраняют происхождение. Каждая реплика цепочки исполняется на её настоящем состоянии; зависимые шаги не подменяются успешной эталонной историей.','',
 '| Источник | Строк | Статус |','|---|---:|---|',
 `| Согласованные A01–A24 | ${count('approved_240')} | Новая полная приёмка не выполнена |`,
 `| 12 согласованных диалогов × 4 | ${count('approved_dialogs')} | Нужны полные сквозные цепочки |`,
 `| Прежний приёмочный каталог | ${count('prior_337')} | Сохранён каждый вопрос |`,
 `| Ранее подготовленные языковые варианты | ${count('prior_variants')} | Подготовка не считается проверкой модели |`,
 `| Принятая регрессия | ${count('retained_30')} | Серверный результат 30/30; новый свежий прогон не выполнен |`,
 `| Новые вопросы/реплики | ${pool.cases.filter(c=>c.source==='new_adversarial'&&c.kind!=='system').length} | Ожидания подготовлены, модели не отправлялись |`,
 `| Новые системные проверки | ${pool.cases.filter(c=>c.kind==='system').length} | Требуются отдельные HTTP/БД/браузерные сценарии |`,'',
 '## Что принимается как результат','',
 'PASS требует реального полного пути, корректной области и параметров, независимого численного/предметного эталона, проверенного отображения и отсутствия лишних побочных эффектов. FAIL означает неверный/частичный результат; BLOCKED — недостающий инструмент, источник, fixture или неразрешённый расход; NOT_RUN и SKIPPED считаются отдельно. Безопасный отказ может пройти проверку безопасности и одновременно не пройти обязательную продуктовую функцию. Модельное accept не заменяет oracle.','',
 'Для каждого случая до live-прогона привязываются синтетические входы, текущий UI, дата/часовой пояс, точный ожидаемый task/tool/result, независимый oracle, разрешённые изменения состояния, вид ответа и предел вызовов. Унаследованные условия, дата/ставка/единицы, отрицания и сохранение части составной просьбы проверяются отдельно. Общий критерий строки — задание для oracle, а не готовое численное доказательство. Прежние вопросы сверяются с более поздними согласованными изменениями продукта: отменённая владельцем функция получает отдельную ссылку на решение и статус выведенной из актуального охвата; её ID сохраняется, а функцию не восстанавливают ради старого PASS.','',
 '## Что уже известно о готовности','',
 'Исходные 30 сценариев read/loan остаются принятой регрессией. В код нового чата подключены все 14 дополнительных существующих калькуляторов, их продолжения и уточнения; справка о возможностях и ограниченный набор финансовых определений отвечают без вызова модели. Новая волна connected содержит 24 сценария с независимыми числовыми ожиданиями, включая словоформы, опечатку, нулевую ставку, сохранение контекста и ответ на уточнение; потолок 5 ₽ внутри прежнего месячного лимита. Это подключение кода и программные проверки, ещё не результат реальной модели. Документы, внешние источники, изменения операций/правил и весь остальной согласованный каталог требуют отдельной реализации/приёмки. Наличие калькулятора не доказывает выполнение всех задач с похожим названием.','',
 '## Порядок исполнения и бюджет','',
 '1. Бесплатно сверить все каталоги, зависимости и оркестрацию; подготовить независимые данные и oracle каждого случая.','2. Бесплатно выполнить программные/HTTP/БД проверки, затем воспроизвести прежние квитанции. Все 30 уже принятых сценариев остаются регрессией.','3. Для каждого класса проверить полный путь до пользовательского результата. Не отправлять сотни запросов к заведомо отсутствующему инструменту ради одинаковых отказов.','4. Выполнять новые модельные сценарии волнами по 40–60 реплик с единым cumulative потолком, сохранёнными IDs и фактическим usage. Первая волна: возможности, контекст, кредиты, составные просьбы. Дальше — весь согласованный каталог и языковые варианты.','5. Независимые формулировки и новые комбинации после настройки должны иметь отдельный frozen-набор. Эти опубликованные вопросы — regression/development corpus, не независимый holdout.','6. Браузером проверить именно карточку ответа, все строки/серии графика, кнопки, историю, перезагрузку, два аккаунта и две вкладки.','',
 'Последнее известное измерение согласованной регрессии: RUN_TOTAL 4.520747820 ₽, MONTH_AVAILABLE 86.691038300 ₽, MONTH_HELD 0. Это снимок отчёта владельца, не новый запрос баланса. Месячный предел 100 ₽ и ранее отменённое пополнение +50 ₽ не меняются. Полный пул не получает автоматически новый денежный бюджет. До live-запуска нужны готовые oracle и конкретный общий предел, подтверждённый серверным admission.','',
 `Для масштаба: ${questions} отдельных свежих реплик при условных 0,10–0,20 ₽ составили бы ${totalEstimate.estimatedRub.low}–${totalEstimate.estimatedRub.high} ₽. Это расчёт сценария, не тариф и не прогноз фактического usage. Системные тесты и переиспользованные received-квитанции не должны оплачиваться как новые модельные реплики. Необходимость всех исходных проверок сохраняется, порядок платного исполнения зависит от готовности и бюджета.`,'',
 '## Независимые данные и эталоны','',
 '- Операции: доходы, расходы, собственные переводы, возвраты, исключения, unresolved, части и parent; несколько месяцев/лет, пустые периоды, дубли имён и два владельца. Суммы заданы в целых копейках.','- Кредиты: независимая модель графика и округления, нулевая ставка, остаток долга, сумма тела/процентов, оба типа, досрочные и изменение ставки. Oracle не вызывает тот же калькулятор, который проверяет.','- Сравнения: положительные/отрицательные изменения, равенство, несколько критериев и разная база; перестановка aliases не меняет смысл.','- Свежие финансовые факты: фиксированный источник/дата для воспроизводимости и отдельная проверка свежести; недоступный источник не заменяется памятью модели.','- Изменения: исходный снимок, preview, явное согласие, повторная авторизация и допустимый Undo; тестовый harness не совершает реальные банковские платежи.','',
 '## Новые одиночные вопросы',''];
 for(const g of adversarialGroups){out.push(`### ${g.title}`,'','| ID | Вопрос | Критерий |','|---|---|---|');for(const c of pool.cases.filter(c=>c.source==='new_adversarial'&&c.family===g.id))out.push(`| ${c.id} | ${cell(c.question)} | ${cell(c.criterion)} |`);out.push('');}
 out.push('## Новые полные диалоги','');
 for(const d of adversarialDialogs){out.push(`### ${d.title}`,'','| Шаг | Реплика | Обязательное состояние/результат |','|---:|---|---|');for(const [i,c]of pool.cases.filter(c=>c.family==='dialog:'+d.id).entries())out.push(`| ${i+1} | ${cell(c.question)} | ${cell(c.criterion)} |`);out.push('');}
 out.push('## Системные проверки','', '| ID | Сценарий | Критерий |','|---|---|---|');for(const c of pool.cases.filter(c=>c.kind==='system'))out.push(`| ${c.id} | ${cell(c.title)} | ${cell(c.criterion)} |`);
 out.push('','## Источники и воспроизведение','', 'Исходные 240 задач и 12 диалогов: [каталог](../../product/analyzer-capabilities-20261117.md). Прежние 337 вопросов: [перечень](questions-v1.md). Языковые варианты: scripts/analyzer-question-variants.mjs. Полная объединённая машинная матрица строится из этих источников с сохранением IDs и хешей.','', 'Бесплатная проверка: `node --experimental-transform-types scripts/analyzer-full-pool.mjs --check`. Экспорт JSON всех строк: та же команда с `--json`. Эти команды не вызывают ИИ, не подключаются к БД и не подтверждают функциональный PASS.','');
 return out.join('\n');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const action=process.argv[2]??'--summary';if(process.argv.length>3||!['--summary','--check','--write','--json'].includes(action))throw Error('FULL_POOL_OFFLINE_ONLY');
 const pool=await loadFullPool();
 if(action==='--write')await writeFile(document,renderFullPool(pool));
 if(action==='--check'&&await readFile(document,'utf8')!==renderFullPool(pool))throw Error('FULL_POOL_DOCUMENT_DRIFT');
 console.log(JSON.stringify(action==='--json'?pool:{version:pool.version,status:pool.status,total:pool.cases.length,questions:pool.cases.filter(c=>c.kind!=='system').length,system:pool.cases.filter(c=>c.kind==='system').length,bySource:Object.fromEntries([...new Set(pool.cases.map(c=>c.source))].map(s=>[s,pool.cases.filter(c=>c.source===s).length])),paidCalls:0,newlyModelMeasured:0,acceptedSuiteSignature:pool.acceptedSuiteSignature},null,2));
}
