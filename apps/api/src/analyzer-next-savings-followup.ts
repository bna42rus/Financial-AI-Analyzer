/** Read a saved, server-produced scenario, not a reconstruction from model
 * prose. Preserve its exact category and scope; compare only complete months. */
import type {PoolClient} from 'pg';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {SavingsFollowup,SavingsReviewBaseline,SavingsReviewEvidence,SavingsReviewResult,SavingsPlanSource,SavingsReviewPrior} from '../../../packages/analyzer/src/next/savings-followup.ts';
import {nextComparableSavingsMonth,savingsPlanSnapshot,validateSavingsPlanSnapshot} from '../../../packages/analyzer/src/next/savings-followup.ts';
import {canonicalFinancial,canonicalQuery} from '../../../packages/analyzer/src/next/financial-equality.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {factDisplay} from '../../../packages/analyzer/src/report.ts';
import {sanitizeText} from '../../../packages/privacy/src/text.ts';
import {operationsDataset,assertReferences} from './operations.ts';
import {queryOperations} from '../../../packages/finance-core/src/operations.ts';
const money=(n:bigint|string)=>factDisplay(n.toString(),'money');
const say=(text:string,dependencyIds:string[]=[],clarification=false,evidence?:SavingsReviewEvidence):SavingsReviewResult=>({text,dependencyIds:[...new Set(dependencyIds)],clarification,...(evidence?{evidence}:{})});
export async function inspectSavingsFollowup(db:PoolClient,userId:string,env:Environment,request:SavingsFollowup,prior:SavingsReviewPrior|null){
 if(!prior||prior.node.query.options?.purpose!=='savings')
  return say('Нужен сохранённый план экономии из текущего чата. Если планов несколько, укажите номер плана (в порядке расчёта) и при необходимости категорию. Иначе сначала рассчитайте экономию; условия старой выборки не расширяю.',[],true);
 const row=(await db.query('SELECT answer FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2 AND id=$3',[userId,env.scope.chatId,prior.requestId])).rows[0];
 const outer=row?.answer as Answer|undefined;
 const section=prior.kind==='graph_savings_plan'?outer?.report?.sections[prior.displayIndex-1]:undefined;
 const answer=prior.kind==='graph_savings_plan'&&section?.index===prior.displayIndex?section.answer:prior.kind==='read'?outer:undefined;
 if(!outer||outer.generation!==env.scope.generation||outer.revision!==prior.dataRevision||!answer?.query||canonicalQuery(answer.query)!==canonicalQuery(prior.node.query)||!answer.result||canonicalFinancial(answer.result)!==canonicalFinancial(prior.result))
  return say('Сохранённые условия плана не подтверждены. Повторите исходный расчёт экономии.',[],true);
 const savings=answer.analysis?.savings??[];
 if(prior.kind==='graph_savings_plan'&&canonicalFinancial(savingsPlanSnapshot(savings))!==canonicalFinancial(prior.savingsPlan))return say('Сохранённые условия плана не подтверждены. Повторите исходный расчёт экономии.',[],true);
 // The persisted answer is authenticated by owner, chat, request, generation,
 // original revision, query and exact widget result. Recover the historical
 // plan without reading current transactions or inventing a missing category.
 const legacyPlan=prior.savingsPlan===undefined?savingsPlanSnapshot(savings):undefined;
 if(legacyPlan&&!validateSavingsPlanSnapshot(legacyPlan,prior.node.query,prior.result))return say('Сохранённые условия плана не подтверждены. Повторите исходный расчёт экономии.',[],true);
 return inspectSavingsEvidence(db,userId,env,request,prior,savingsPlanSnapshot(savings),legacyPlan);
}
/** Called only after the actual source read, inside its graph snapshot. */
export async function inspectFreshSavingsFollowup(db:PoolClient,userId:string,env:Environment,request:SavingsFollowup,source:SavingsPlanSource,dataset:()=>Promise<Awaited<ReturnType<typeof operationsDataset>>>){
 if(!source.savingsPlan||!validateSavingsPlanSnapshot(source.savingsPlan,source.node.query,source.result))throw new TypeError('TASK_RESULT_KIND_MISMATCH');
 return inspectSavingsEvidence(db,userId,env,request,source,source.savingsPlan,undefined,dataset);
}
async function inspectSavingsEvidence(db:PoolClient,userId:string,env:Environment,request:SavingsFollowup,prior:SavingsPlanSource,savings:SavingsReviewBaseline[],legacyPlan?:SavingsReviewBaseline[],dataset?:()=>Promise<Awaited<ReturnType<typeof operationsDataset>>>){
 const recovered=(result:SavingsReviewResult):SavingsReviewResult=>legacyPlan&&!result.clarification?{...result,legacyPlan}:result;
 const matches=request.category?savings.filter(s=>foldSource(s.label)===foldSource(request.category!)):savings;
 if(matches.length!==1)return say(matches.length?'В сохранённом плане несколько статей: '+matches.map(s=>sanitizeText(s.label)).join('; ')+'. Укажите одну для проверки или объяснения.':'В сохранённом плане нет подходящей статьи экономии; другую статью не подставляю.',[],true);
 const s=matches[0]!,base=BigInt(s.baseMinor),planned=BigInt(s.plannedMinor);
 if(base<=0n||planned<0n||planned>base||!Number.isInteger(s.reductionPercent)||s.reductionPercent<0||s.reductionPercent>100)return say('Параметры сохранённого сценария не подтверждены.',[],true);
 const label=sanitizeText(s.label),baseline:SavingsReviewBaseline={label:s.label,filter:s.filter,baseMinor:base.toString(),plannedMinor:planned.toString(),reductionPercent:s.reductionPercent,operationCount:s.operationCount??null},header='Сохранённая статья «'+label+'»: база '+money(base)+', операций '+(s.operationCount??'не сохранено')+', условное сокращение '+s.reductionPercent+'%, план экономии '+money(planned)+'. Используется исходная область плана, независимо от текущих фильтров интерфейса. ';
 if(prior.savingsPlan&&prior.savingsPlan.filter(p=>canonicalFinancial(p)===canonicalFinancial(baseline)).length!==1)return say('Сохранённые условия плана не подтверждены. Повторите исходный расчёт экономии.',[],true);
 if(request.kind==='explain')return recovered(say(header+
  (prior.node.query.options?.reductionPercent!==undefined?'Категория и процент заданы в исходном запросе. ':'Статья входит в сохранённую подборку категорий для проверки по наблюдаемой сумме расходов. ')+
  'Количество операций — наблюдаемая частота за период, не доказательство регулярности или ненужности покупки. Необходимость отдельных платежей определяется вами. Указанная экономия условна; полнота выписок не подтверждена. Никаких изменений не сделано.',[],false,{kind:'rationale',baseline}));
 const f=s.filter;
 if(f.operationIds||f.postedFrom||f.postedThrough||f.calendarBasis==='posted'||!f.categoryIds?.length&&!f.subcategoryIds?.length)
  return say(header+'Нельзя автоматически перенести эту фиксированную или несовместимую выборку в следующий месяц. Уточните сопоставимые условия.',[],true);
 const next=nextComparableSavingsMonth(f.from,f.through,env.date);
 if(!next)return say(header+'Исходный план не охватывает ровно один полный календарный месяц. Для сопоставления нужен месячный план; неполный период не экстраполирую.',[],true);
 if(!next.complete)return say(header+'Следующий месяц '+next.from+' — '+next.through+' ещё не завершён. Не сравниваю его с полным месяцем и не объявляю достижение цели.',[],true);
 const data=await (dataset?dataset():operationsDataset(db,userId));
 if(dataset&&(data.state.generation!==env.scope.generation||data.state.revision!==env.dataRevision))throw new TypeError('TASK_RESULT_STALE');
 const oldFilter={...f,metric:'expenses' as const},nextFilter={...oldFilter,from:next.from,through:next.through};
 await assertReferences(db,userId,oldFilter);await assertReferences(db,userId,nextFilter);
 const read=(filter:typeof oldFilter)=>queryOperations(data.operations,data.state,{filter,sort:'date',direction:'asc',group:'none'});
 const old=read(oldFilter),actual=read(nextFilter),currentBase=BigInt(old.summary.netExpensesMinor),actualMinor=BigInt(actual.summary.netExpensesMinor);
 if(dataset&&currentBase!==base)throw new TypeError('TASK_RESULT_KIND_MISMATCH');
 const ids=[...old.operations,...actual.operations].map(o=>o.id);
 const prefix=header+'Следующий полный месяц: '+next.from+' — '+next.through+'. Целевые расходы: '+money(base-planned)+'. ';
 if(!actual.total)return recovered(say(prefix+'В следующем месяце нет сохранённых наблюдений по этой статье. Это не доказывает нулевые расходы или выполнение плана. Никаких изменений не сделано.',ids,false,{kind:'comparison',baseline,from:next.from,through:next.through,currentBaseMinor:currentBase.toString(),actualCount:0,actualMinor:null,achievedMinor:null,varianceMinor:null}));
 const achieved=base-actualMinor,variance=achieved-planned;
 return recovered(say(prefix+'Сохранённые фактические расходы: '+money(actualMinor)+', операций '+actual.total+'. Наблюдаемая экономия относительно исходного плана: '+money(achieved)+'. Отклонение от плановой экономии: '+money(variance)+'. '+
  (variance>=0n?'Арифметически цель достигается по имеющимся записям. ':'По имеющимся записям целевое сокращение не достигнуто. ')+
  (currentBase!==base?'Историческая база после последующих изменений составляет '+money(currentBase)+'; исходный план сохранён отдельно. ':'Историческая база в текущей выборке совпадает с исходным планом. ')+
  'Полнота выписок не подтверждена; это не доказывает изменение привычек или причину экономии. Автоматическую проверку по расписанию не создаю. Никаких изменений не сделано.',ids,false,{kind:'comparison',baseline,from:next.from,through:next.through,currentBaseMinor:currentBase.toString(),actualCount:actual.total,actualMinor:actualMinor.toString(),achievedMinor:achieved.toString(),varianceMinor:variance.toString()}));
}
