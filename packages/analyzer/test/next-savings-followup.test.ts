import {test} from 'node:test';
import assert from 'node:assert/strict';
import {savingsFollowup,nextComparableSavingsMonth} from '../src/next/savings-followup.ts';
test('savings review requires exactly one complete baseline and a later completed month',()=>{
 assert.deepEqual(nextComparableSavingsMonth('2026-10-01','2026-10-31','2026-12-01'),{from:'2026-11-01',through:'2026-11-30',complete:true});
 assert.equal(nextComparableSavingsMonth('2026-10-01','2026-10-15','2026-12-01'),null);
 assert.equal(nextComparableSavingsMonth('2026-11-01','2026-11-30','2026-12-10')?.complete,false);
 assert.equal(nextComparableSavingsMonth('2026-11-01','2026-11-30','2026-12-31')?.complete,false);
 assert.equal(savingsFollowup('Проверь, сработал ли прошлый план экономии через месяц и измени бюджет'),null);
 assert.deepEqual(savingsFollowup('Объясни основание экономии по категории «Продукты»'),{kind:'explain',category:'продукты'});
});


import {localSavingsReviewPlan,validateSavingsReviewResult} from '../src/next/savings-followup.ts';
import {compileTask,emptyState} from '../src/next/tasks.ts';
import {scope,catalog,id} from './fixtures/next-finances.ts';
test('savings review compiles the original request but cannot select a foreign or fabricated plan',()=>{
 const state=emptyState(scope),env={scope,catalog,requestId:id(8960),date:'2026-12-10',question:'Проверь, сработал ли прошлый план экономии через месяц',global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1'};
 const plan=localSavingsReviewPlan(env,state);assert.ok(plan);assert.equal(plan.prior,null);
 const p=compileTask(state,env,plan.intent).preparation;assert.equal(p.status,'ready');if(p.status!=='ready'||p.task.kind!=='savings_review')assert.fail();
 assert.equal(p.task.prior,null);
 assert.throws(()=>compileTask(state,env,{...plan.intent,binding:{mode:'reference',handle:'t1',conditions:'pin'}}),/TASK_EVIDENCE_MISSING/);
 assert.equal(validateSavingsReviewResult({text:'Нужен сохранённый план',dependencyIds:[],clarification:true},plan.request,null,env.date),true);
 assert.equal(validateSavingsReviewResult({text:'Экономия 1000',dependencyIds:[],clarification:false},plan.request,null,env.date),false);
});


import {validateSavingsPlanSnapshot} from '../src/next/savings-followup.ts';
import type {SavingsReviewBaseline} from '../src/next/savings-followup.ts';
import type {Query} from '../src/registry.ts';
import type {ReadTask} from '../src/next/tasks.ts';
import type {WidgetResult} from '../../finance-core/src/overview.ts';
test('hidden plan categories survive the chart limit without admitting a substituted amount, scope or fake observed zero',()=>{
 const filter={from:'2026-10-01',through:'2026-10-31'},query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{purpose:'savings',reductionPercent:20}};
 const baseline:SavingsReviewBaseline={label:'Продукты',filter:{...filter,categoryIds:[id(8961)],metric:'expenses'},baseMinor:'100000',plannedMinor:'20000',reductionPercent:20,operationCount:2};
 const result={filter,points:[],groupCount:12,operationCount:30} as unknown as WidgetResult;
 assert.equal(validateSavingsPlanSnapshot([baseline],query,result),true);
 assert.equal(validateSavingsPlanSnapshot([{...baseline,filter:{...baseline.filter,through:'2026-11-30'}}],query,result),false);
 const prior={node:{query},result,savingsPlan:[baseline]} as unknown as ReadTask;
 const review={text:'Сравнение',clarification:false,dependencyIds:[],evidence:{kind:'comparison' as const,baseline,from:'2026-11-01',through:'2026-11-30',currentBaseMinor:'100000',actualCount:0,actualMinor:null,achievedMinor:null,varianceMinor:null}};
 assert.equal(validateSavingsReviewResult(review,{kind:'compare'},prior,'2026-12-10'),true);
 assert.equal(validateSavingsReviewResult({...review,evidence:{...review.evidence,actualMinor:'0',achievedMinor:'100000',varianceMinor:'80000'}},{kind:'compare'},prior,'2026-12-10'),false);
 assert.equal(validateSavingsReviewResult({...review,evidence:{...review.evidence,baseline:{...baseline,baseMinor:'200000',plannedMinor:'40000'}}},{kind:'compare'},prior,'2026-12-10'),false);
 assert.equal(validateSavingsReviewResult(review,{kind:'compare'},{...prior,savingsPlan:undefined},'2026-12-10'),false);
});


import {specialReportFacts} from '../src/next/special-report-facts.ts';
test('savings typed facts distinguish planned and observed savings and never synthesize zero actuals',()=>{
 const baseline={label:'Продукты',filter:{from:'2026-10-01',through:'2026-10-31'},baseMinor:'100000',plannedMinor:'20000',reductionPercent:20,operationCount:2};
 const result={key:'s1',kind:'savings_review' as const,review:{text:'comparison',clarification:false,dependencyIds:[],evidence:{kind:'comparison' as const,baseline,from:'2026-11-01',through:'2026-11-30',currentBaseMinor:'100000',actualCount:0,actualMinor:null,achievedMinor:null,varianceMinor:null}}};
 assert.deepEqual(specialReportFacts(result,1).map(f=>[f.ref,f.value,f.flowRole]),[['s1.saved_plan_base','100000','period_total'],['s1.planned_saving','20000','period_total']]);
 const observed={...result,review:{...result.review,evidence:{...result.review.evidence,actualCount:2,actualMinor:'120000',achievedMinor:'-20000',varianceMinor:'-40000'}}};
 assert.equal(specialReportFacts(observed,1).find(f=>f.ref==='s1.observed_saving')?.value,'-20000');
});

test('legacy hidden category can be restored from authenticated adapter plan evidence without recalculation',()=>{
 const filter={from:'2026-10-01',through:'2026-10-31'},query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{purpose:'savings',reductionPercent:20}};
 const baseline:SavingsReviewBaseline={label:'Продукты',filter:{...filter,categoryIds:[id(8961)],metric:'expenses'},baseMinor:'100000',plannedMinor:'20000',reductionPercent:20,operationCount:2};
 const prior={node:{query},result:{filter,points:[],groupCount:12,operationCount:30}} as unknown as ReadTask;
 const review={text:'Сравнение',clarification:false,dependencyIds:[],legacyPlan:[baseline],evidence:{kind:'rationale' as const,baseline}};
 assert.equal(validateSavingsReviewResult(review,{kind:'explain'},prior,'2026-12-10'),true);
 assert.equal(validateSavingsReviewResult({...review,legacyPlan:[]},{kind:'explain'},prior,'2026-12-10'),false);
 assert.equal(validateSavingsReviewResult(review,{kind:'explain'},{...prior,savingsPlan:[baseline]},'2026-12-10'),false);
});

import {freshSavingsFollowup,freshSavingsGraphClauses,freshSavingsSource} from '../src/next/savings-followup.ts';
import {affectedCompositionSections} from '../src/next/composition-revision.ts';
import {compositionResultsValid} from '../src/next/composition-errors.ts';
test('fresh plan review preserves exact source spans and distinguishes old plans',()=>{
 const first='За октябрь 2026 посчитай экономию, если сократить расходы по категории «Еда вне дома» на 20%';
 const review='Проверь этот план экономии через месяц';
 const explain='Объясни основание этого плана экономии';
 assert.deepEqual(freshSavingsGraphClauses(first+'; '+review+'; '+explain),{parts:[first,review,explain],quoted:false});
 assert.deepEqual(freshSavingsGraphClauses(first+' и затем '+review),{parts:[first,review],quoted:true});
 assert.equal(freshSavingsFollowup('Проверь прошлый план экономии через месяц'),null);
 assert.equal(freshSavingsFollowup(review+' и измени бюджет'),null);
});
test('fresh plan source is taken only from the actual earlier savings node, and revision follows its edge',()=>{
 const filter={from:'2026-10-01',through:'2026-10-31'},query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{purpose:'savings',reductionPercent:20}};
 const baseline:SavingsReviewBaseline={label:'Продукты',filter:{...filter,categoryIds:[id(8961)],metric:'expenses'},baseMinor:'100000',plannedMinor:'20000',reductionPercent:20,operationCount:2};
 const result={filter,points:[],groupCount:12,operationCount:30} as unknown as WidgetResult;
 const presentation={format:'auto',detail:'normal'} as const;
 const source={key:'s1',kind:'read' as const,query,presentation};
 const section={key:'s2',kind:'savings_review' as const,request:{kind:'explain' as const},prior:null,sourceStep:'s1',date:'2026-12-10',presentation};
 const read={key:'s1',kind:'read' as const,result,savingsPlan:[baseline]};
 assert.deepEqual(freshSavingsSource('s1',[source],[read])?.savingsPlan,[baseline]);
 assert.equal(freshSavingsSource('other',[source],[read]),null);
 assert.deepEqual(affectedCompositionSections([source,section],['s1']),[1,2]);
 const review={key:'s2',kind:'savings_review' as const,review:{text:'Explanation',clarification:false,dependencyIds:[],evidence:{kind:'rationale' as const,baseline}}};
 assert.equal(compositionResultsValid([source,section],[read,review]),true);
 assert.equal(compositionResultsValid([source,section],[{...read,savingsPlan:[]},review]),false);
 assert.equal(compositionResultsValid([source,section],[read,{...review,review:{...review.review,evidence:{kind:'rationale',baseline:{...baseline,plannedMinor:'30000'}}}}]),false);
});

import {savedGraphSavingsPrior,freshSavingsPlanSection} from '../src/next/savings-followup.ts';
import type {StoredTask,Environment} from '../src/next/tasks.ts';
test('saved graph plan source cannot substitute a category, section or access epoch',()=>{
 const filter={from:'2026-10-01',through:'2026-10-31'},query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{purpose:'savings',reductionPercent:20}};
 const baseline:SavingsReviewBaseline={label:'Продукты',filter:{...filter,categoryIds:[id(8961)],metric:'expenses'},baseMinor:'100000',plannedMinor:'20000',reductionPercent:20,operationCount:2};
 const result={filter,points:[],groupCount:12,operationCount:30} as unknown as WidgetResult;
 const presentation={format:'auto',detail:'normal'} as const,section={key:'s1',kind:'read' as const,query,presentation};
 const env={scope,catalog,requestId:id(8962),date:'2026-12-10',question:'Проверь этот план экономии через месяц',global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1'} satisfies Environment;
 const source={step:'s1',displayIndex:1,query,result,savingsPlan:[baseline]};
 const task:Extract<StoredTask,{kind:'composed_report'}>={kind:'composed_report',handle:'t1',requestId:id(8963),dataRevision:env.dataRevision,count:2,graph:{sections:[section],presentation,date:env.date,timezone:null,generation:scope.generation,global:env.global,accessRevision:env.accessRevision,errors:[],savingsSources:[source]}};
 assert.equal(savedGraphSavingsPrior(task,env,{kind:'compare'})?.kind,'graph_savings_plan');
 assert.equal(savedGraphSavingsPrior(task,env,{kind:'compare',category:'Такси'}),null);
 assert.equal(savedGraphSavingsPrior(task,{...env,accessRevision:'changed'},{kind:'compare'}),null);
 assert.equal(savedGraphSavingsPrior({...task,graph:{...task.graph!,savingsSources:[{...source,step:'unknown'}]}},env,{kind:'compare'}),null);
 assert.equal(freshSavingsPlanSection([section,{...section,key:'s2'}]),null);
 const state=emptyState(scope);state.history=[task];state.active='t1';
 const plan=localSavingsReviewPlan(env,state);assert.equal(plan?.prior?.kind,'graph_savings_plan');assert.equal(plan?.parent,'t1');
});

import {freshSavingsReviewSteps,resolveFreshSavingsReviewSource} from '../src/next/savings-followup.ts';
test('multiple fresh plans resolve by explicit ordinal or unique category, never by order of successful reads',()=>{
 const filter={from:'2026-10-01',through:'2026-10-31'},query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{purpose:'savings',reductionPercent:20}};
 const baseline:SavingsReviewBaseline={label:'Продукты',filter:{...filter,categoryIds:[id(8961)],metric:'expenses'},baseMinor:'100000',plannedMinor:'20000',reductionPercent:20,operationCount:2};
 const taxiPlan:SavingsReviewBaseline={...baseline,label:'Такси',filter:{...baseline.filter,categoryIds:[id(8962)]}};
 const result={filter,points:[],groupCount:12,operationCount:30} as unknown as WidgetResult;
 const presentation={format:'auto',detail:'normal'} as const;
 const a={key:'s1',kind:'read' as const,query,presentation},b={...a,key:'s2'},plans=[a,b];
 const r1={key:'s1',kind:'read' as const,result,savingsPlan:[baseline]},r2={...r1,key:'s2',savingsPlan:[taxiPlan]};
 assert.deepEqual(freshSavingsFollowup('Проверь план экономии №2 через месяц'),{kind:'compare',planNumber:2});
 assert.deepEqual(freshSavingsFollowup('Объясни расчёт плана экономии номер 1 по категории «Продукты»'),{kind:'explain',planNumber:1,category:'продукты'});
 assert.equal(freshSavingsFollowup('Проверь план экономии №2 через месяц и измени бюджет'),null);
 assert.deepEqual(freshSavingsReviewSteps(plans,{kind:'compare',planNumber:2}),['s2']);
 assert.deepEqual(freshSavingsReviewSteps(plans,{kind:'compare',planNumber:3}),[]);
 assert.equal(resolveFreshSavingsReviewSource(['s1','s2'],{kind:'compare'},plans,[r1,r2]),null);
 assert.deepEqual(resolveFreshSavingsReviewSource(['s1','s2'],{kind:'compare',category:'такси'},plans,[r1,r2])?.savingsPlan,[taxiPlan]);
 assert.equal(resolveFreshSavingsReviewSource(['s1','s2'],{kind:'compare',category:'продукты'},plans,[r1,{...r2,savingsPlan:[baseline]}]),null);
 assert.equal(resolveFreshSavingsReviewSource(['s1','s2'],{kind:'compare',category:'продукты'},plans,[r1]),null);
 const review={key:'s3',kind:'savings_review' as const,request:{kind:'explain' as const},prior:null,sourceSteps:['s1','s2'],date:'2026-12-10',presentation};
 assert.deepEqual(affectedCompositionSections([...plans,review],['s2']),[2,3]);
 assert.equal(compositionResultsValid([...plans,review],[r1,r2,{key:'s3',kind:'error',code:'TASK_SAVINGS_PLAN_SELECTION_REQUIRED'}]),true);
 assert.equal(compositionResultsValid([...plans,review],[r1,r2,{key:'s3',kind:'savings_review',review:{text:'wrong',clarification:false,dependencyIds:[],evidence:{kind:'rationale',baseline}}}]),false);
});
test('fresh plan review rejects a forged selection from an ambiguous set of categories',()=>{
 const filter={from:'2026-10-01',through:'2026-10-31'},query:Query={name:'query_finances',metric:'expenses',grouping:'category',comparison:'none',filter,options:{purpose:'savings',reductionPercent:20}};
 const baseline:SavingsReviewBaseline={label:'Продукты',filter:{...filter,categoryIds:[id(8961)],metric:'expenses'},baseMinor:'100000',plannedMinor:'20000',reductionPercent:20,operationCount:2};
 const prior={node:{query},result:{filter,points:[],groupCount:12,operationCount:30} as unknown as WidgetResult,savingsPlan:[baseline,{...baseline,label:'Такси',filter:{...baseline.filter,categoryIds:[id(8962)]}}]};
 const review={text:'Explanation',clarification:false,dependencyIds:[],evidence:{kind:'rationale' as const,baseline}};
 assert.equal(validateSavingsReviewResult(review,{kind:'explain'},prior,'2026-12-10'),false);
 assert.equal(validateSavingsReviewResult(review,{kind:'explain',category:'продукты'},prior,'2026-12-10'),true);
});
