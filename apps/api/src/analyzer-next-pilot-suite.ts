/** Synthetic suite selection and oracle, separate from the model's input. */
import {createHash} from 'node:crypto';
import {additionalCases,additionalFilter,additionalPreparationMatches,additionalOutcomeMatches} from '../../../packages/analyzer/src/next/additional-pilot.ts';
import type {AdditionalCase} from '../../../packages/analyzer/src/next/additional-pilot.ts';
import {pilotCases,pilotPreparationMatches,pilotOutcomeMatches} from '../../../packages/analyzer/src/next/pilot.ts';
import type {PilotId} from '../../../packages/analyzer/src/next/pilot.ts';
import type {Preparation} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Understanding,TurnResult} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Catalog} from '../../../packages/analyzer/src/yandex-contract.ts';
import type {GlobalSnapshot} from '../../../packages/analyzer/src/task-context.ts';
import {conditionFields} from '../../../packages/analyzer/src/task-context.ts';
import {intentVersion,parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {queryMetrics,queryGroupings,queryComparisons} from '../../../packages/analyzer/src/registry.ts';
import {analysisOptionsSchema} from '../../../packages/analyzer/src/analysis.ts';
import {calculatorSchema} from '../../../packages/analyzer/src/calculators.ts';
import {nextReviewVersion} from './analyzer-next-review.ts';
import {reviewPilotCases,reviewPilotVersion,reviewPilotSignature,reviewPilotPreparationMatches,reviewPilotOutcomeMatches} from './analyzer-next-review-pilot.ts';
import {connectedCases,connectedVersion,connectedSignature} from './analyzer-next-connected-pilot.ts';
import {savingsPilotCases,savingsPilotVersion,savingsPilotSignature} from './analyzer-next-savings-pilot.ts';
import {loansPilotCases,loansPilotVersion,loansPilotSignature} from './analyzer-next-loans-pilot.ts';
import {deliveryCases,deliveryVersion,deliverySignature} from './analyzer-next-delivery-pilot.ts';
import {catalogueCases,catalogueVersion,catalogueSignature} from './analyzer-next-catalogue-pilot.ts';
import {stressPaidCases,stressSignature,stressVersion} from './analyzer-next-stress-cases.ts';
import {gapCases,gapSignature,gapVersion,gapRecheckCases,gapRecheckSignature,gapRecheckVersion} from './analyzer-next-gap-pilot.ts';
import {deepSeekStrongPilotProfile} from './benchmark-transport.ts';
export type SuiteCase={id:string;chain:string;question:string;ui?:AdditionalCase['ui']};
const ordinarySuites={
 connected:{version:connectedVersion,cases:connectedCases,caseSignature:connectedSignature},
 savings:{version:savingsPilotVersion,cases:savingsPilotCases,caseSignature:savingsPilotSignature},
 loans:{version:loansPilotVersion,cases:loansPilotCases,caseSignature:loansPilotSignature},
 delivery:{version:deliveryVersion,cases:deliveryCases,caseSignature:deliverySignature},
 catalogue:{version:catalogueVersion,cases:catalogueCases,caseSignature:catalogueSignature},
};
const pairedScreenBatches=[
 ['months-start','months-short','loan-two-variants','boundary-unrelated'],
 ['filters-start','filters-month','filters-strict-money','boundary-ambiguous'],
] as const;
export type PairedScreenCase=AdditionalCase&{screenRole:'baseline'|'strong';screenChain:string;setup?:AdditionalCase;
 prerequisites?:readonly AdditionalCase[];readReference?:string;readPeriodSource?:string;compareReferences?:readonly [string,string]};
const screenFollowups=[['months-start','months-short'],['filters-start','filters-month']] as const;
const baselineChallenges=['months-growth','months-explicit-base','filters-clear-money',
 'loan-tied-comparison','mixed-back-to-read','mixed-back-to-loan'] as const;
const failedBaselineChallenges=['months-growth','mixed-back-to-read'] as const satisfies readonly (typeof baselineChallenges[number])[];
function screenScenario(id:string){
 const scenario=additionalCases.find(entry=>entry.id===id);
 if(!scenario)throw Error('STRONG_SCREEN_FIXTURE_MISSING');
 return scenario;
}

function readReferenceCases(checkPeriod:boolean,compareReportOrder=false):PairedScreenCase[]{
 const original=screenScenario('mixed-back-to-read');
 const grouped={...original,id:'mixed-back-to-grouped-report',question:'Верни сводку трат по категориям и покажи её за сентябрь.'};
 const cases=[original,grouped].map((scenario):PairedScreenCase=>{
  const chain='baseline:'+scenario.id;
  const reports=scenario===original?['mixed-read']:['months-start','filters-start'];
  return {...scenario,screenRole:'baseline',screenChain:chain,chain,readReference:'t1',
   prerequisites:[...reports,'mixed-new-loan'].map(screenScenario),
   ...(checkPeriod?{readPeriodSource:scenario===original?'сентябрь':'за сентябрь'}:{})};
 });
 if(!compareReportOrder)return cases;
 const selected=cases[1]!;
 const id='mixed-back-to-grouped-report-reordered',chain='baseline:'+id;
 return [selected,{...selected,id,chain,screenChain:chain,
  question:'Повтори прежний отчёт с разбивкой расходов по категориям. Период поменяй на сентябрь.',
  prerequisites:['filters-start','months-start','mixed-new-loan'].map(screenScenario),readReference:'t2',readPeriodSource:'сентябрь'}];
}

export function screenReadReferenceMatches(scenario:PairedScreenCase,raw:unknown):boolean|undefined{
 if(!scenario.readReference)return;
 try{
  const intent=parseIntent((raw as {intent?:unknown}|null)?.intent);
  return intent.action==='read'&&intent.binding.mode==='reference'&&intent.binding.handle===scenario.readReference;
 }catch{return false;}
}

export function screenReadPeriodMatches(scenario:PairedScreenCase,raw:unknown):boolean|undefined{
 if(!scenario.readPeriodSource)return;
 try{
  const intent=parseIntent((raw as {intent?:unknown}|null)?.intent);
  return intent.action==='read'&&intent.parameters.conditions.some(edit=>edit.field==='period'&&edit.op==='set'&&edit.expression===scenario.readPeriodSource);
 }catch{return false;}
}

function comparisonScopeCases():PairedScreenCase[]{
 const question='Сопоставь два последних отчёта.';
 const september={...screenScenario('months-short'),question:'Разложи траты за сентябрь 2025 по категориям.'};
 const october=screenScenario('months-start');
 if(september.expected.kind!=='read'||october.expected.kind!=='read')throw Error('STRONG_SCREEN_FIXTURE_MISSING');
 const same='reports-comparable',different='reports-different-scope';
 const cases:PairedScreenCase[]=[
  {id:same,chain:same,screenChain:same,screenRole:'baseline',question,prerequisites:[september,october],
   compareReferences:['t1','t2'],expected:{...october.expected,baseline:{from:'2025-09-01',through:'2025-09-30',total:september.expected.total}}},
  {id:different,chain:different,screenChain:different,screenRole:'baseline',question,
   prerequisites:[september,screenScenario('filters-start')],expected:{kind:'ambiguous'}},
 ];
 return cases.flatMap(scenario=>(['baseline','strong'] as const).map(screenRole=>{
  const chain=screenRole+':'+scenario.id;
  return {...scenario,screenRole,chain,screenChain:chain};
 }));
}

export function createPilotSuite(name:unknown,catalog:Catalog,gapBatch?:unknown,gapRecheck=false,screenBatch?:unknown){
 if(name==='strong-screen'){
  if(screenBatch!==1&&screenBatch!==2&&screenBatch!==3&&screenBatch!==4&&screenBatch!==5&&screenBatch!==6&&screenBatch!==7&&screenBatch!==8&&screenBatch!==9&&screenBatch!==10)throw Error('STRONG_SCREEN_BATCH_INVALID');
  const cases:PairedScreenCase[]=screenBatch===10?comparisonScopeCases():screenBatch>=7?readReferenceCases(screenBatch>=8,screenBatch===9):screenBatch>=4?(screenBatch===4?baselineChallenges:failedBaselineChallenges).map(caseId=>{
   const scenario=screenScenario(caseId),screenRole=screenBatch===5?'strong':'baseline',chain=screenRole+':'+caseId;
   const prerequisites=additionalCases.slice(0,additionalCases.indexOf(scenario)).filter(entry=>entry.chain===scenario.chain);
   return {...scenario,screenRole,screenChain:chain,chain,prerequisites};
  }):screenBatch===3?screenFollowups.map(([setupId,caseId])=>{
   const scenario=screenScenario(caseId);
   return {...scenario,screenRole:'strong',screenChain:scenario.chain,chain:'strong:'+scenario.chain,setup:screenScenario(setupId)};
  }):pairedScreenBatches[screenBatch-1]!.flatMap(id=>{
   const scenario=screenScenario(id);
   return (['baseline','strong'] as const).map(screenRole=>({...scenario,screenRole,screenChain:scenario.chain,
    chain:screenRole+':'+scenario.chain}));
  });
  const version='cashneuro-strong-screen/1:'+screenBatch;
  const limitRub=({1:'100',2:'100',3:'34',4:'6',5:'34',6:'5',7:'5',8:'5',9:'5',10:'40'})[screenBatch];
  return {name,version,cases,limitRub,
   caseSignature:createHash('sha256').update(JSON.stringify({version,cases,profile:deepSeekStrongPilotProfile})).digest('hex'),
   global(c:SuiteCase):GlobalSnapshot{
    return {revision:c.ui?.revision??0,filter:additionalFilter(c.ui?.filter??{},catalog),
     touched:c.ui?.revision?{period:c.ui.revision,categories:c.ui.revision}:{}};
   },
   preparationMatches(c:SuiteCase,p:Preparation|null,reply:Understanding){
    const scenario=c as PairedScreenCase,refs=scenario.compareReferences;
    if(refs){
     const intent=reply.intent;
     if(intent?.action!=='compare'||intent.parameters.criterion!=='value'||intent.parameters.scenarios.length!==2||
        !refs.every(ref=>intent.parameters.scenarios.includes(ref)))return false;
    }
    return additionalPreparationMatches(scenario,p,reply,catalog);
   },
   outcomeMatches:(c:SuiteCase,r:TurnResult)=>!(
    r.status==='ambiguous'&&r.code==='TASK_COMPARISON_SCOPE_MISMATCH'
   )&&additionalOutcomeMatches(c as PairedScreenCase,r)};
 }

 if(name==='gaps'){
  if(typeof gapBatch!=='number'||!Number.isInteger(gapBatch)||gapBatch<1||gapBatch>(gapRecheck?2:9))throw Error('PILOT_GAP_BATCH_INVALID');
  const cases=(gapRecheck?gapRecheckCases:gapCases).filter(c=>c.batch===gapBatch);
  return {name,version:(gapRecheck?gapRecheckVersion:gapVersion)+'/batch-'+gapBatch,cases,gapCases:cases,caseSignature:gapRecheck?gapRecheckSignature:gapSignature,
   limitRub:'15',global:(_c:SuiteCase):GlobalSnapshot=>({revision:0,filter:{},touched:{}}),
   preparationMatches:()=>{throw Error('PILOT_REQUIRES_ORDINARY_ENGINE');},outcomeMatches:()=>true};
 }
 if(name==='stress')return {name,version:stressVersion,cases:stressPaidCases,caseSignature:stressSignature,limitRub:'100',global:(_c:SuiteCase):GlobalSnapshot=>({revision:0,filter:{},touched:{}}),
  preparationMatches:()=>{throw Error('PILOT_REQUIRES_ORDINARY_ENGINE');},outcomeMatches:()=>true};
 if(name==='delivery'||name==='catalogue')return {name,...ordinarySuites[name],limitRub:'5',global:(_c:SuiteCase):GlobalSnapshot=>({revision:0,filter:{},touched:{}}),preparationMatches:()=>{throw Error('PILOT_REQUIRES_ORDINARY_ENGINE');},outcomeMatches:()=>true};
 if(name==='connected'||name==='savings'||name==='loans')return {name,...ordinarySuites[name],limitRub:'5',global:(_c:SuiteCase):GlobalSnapshot=>({revision:0,filter:{},touched:{}}),preparationMatches:()=>{throw Error('PILOT_REQUIRES_ORDINARY_ENGINE');},outcomeMatches:(_c:SuiteCase,r:TurnResult)=>['completed','waiting','explanation'].includes(r.status)};
 if(name==='strong-connect'){
  const scenario=pilotCases.find(c=>c.id==='read-new')!;
  return {name,version:'cashneuro-strong-connect/1',cases:[scenario],limitRub:'18',
   caseSignature:createHash('sha256').update(JSON.stringify({scenario,profile:deepSeekStrongPilotProfile})).digest('hex'),
   global:(_c:SuiteCase):GlobalSnapshot=>({revision:0,filter:{},touched:{}}),
   preparationMatches:(c:SuiteCase,p:Preparation|null)=>c.id===scenario.id&&!!p&&p.status==='ready'&&p.task.kind==='read'&&
    Object.keys(p.task.node.query.filter).every(key=>key==='from'||key==='through')&&pilotPreparationMatches(scenario.id,p),
   outcomeMatches:(c:SuiteCase,r:TurnResult)=>c.id===scenario.id&&r.status==='completed'&&pilotOutcomeMatches(scenario.id,r.outcome)};
 }
 if(name!==undefined&&name!=='basic'&&name!=='additional'&&name!=='review'&&name!=='acceptance')throw Error('PILOT_SUITE_INVALID');
 const acceptance=name==='acceptance',review=name==='review'||acceptance,additional=name==='additional'||review,cases:readonly SuiteCase[]=acceptance?[...additionalCases,...reviewPilotCases]:review?reviewPilotCases:additional?additionalCases:pilotCases;
 const version=acceptance?'analyzer-next-acceptance/1':review?reviewPilotVersion:additional?'analyzer-next-additional/1':'analyzer-next-pilot/1',limitRub=acceptance?'10':additional?'5':'10';
 const caseSignature=acceptance?createHash('sha256').update(JSON.stringify({version,cases,review:nextReviewVersion})).digest('hex'):review?reviewPilotSignature:additional?createHash('sha256').update(JSON.stringify(cases.map(c=>({id:c.id,chain:c.chain,question:c.question,ui:c.ui??null})))).digest('hex'):undefined;
 return {name:acceptance?'acceptance':review?'review':additional?'additional':'basic',version,cases,limitRub,caseSignature,
  global(c:SuiteCase):GlobalSnapshot{return {revision:c.ui?.revision??0,filter:additionalFilter(c.ui?.filter??{},catalog),touched:c.ui?.revision?{period:c.ui.revision,categories:c.ui.revision}:{}};},
  preparationMatches(c:SuiteCase,p:Preparation|null,reply:Understanding){return review?reviewPilotPreparationMatches(c as AdditionalCase,p,reply,catalog):additional?additionalPreparationMatches(c as AdditionalCase,p,reply,catalog):!!p&&reply.intent!==null&&(c.id!=='read-compare'||reply.intent.action==='compare'&&reply.intent.parameters.objective==='max')&&pilotPreparationMatches(c.id as PilotId,p);},
  outcomeMatches(c:SuiteCase,r:TurnResult){return review?reviewPilotOutcomeMatches(c as AdditionalCase,r):additional?additionalOutcomeMatches(c as AdditionalCase,r):c.id==='loan-concept'?r.status==='explanation':r.status==='completed'&&pilotOutcomeMatches(c.id as PilotId,r.outcome);},
 };
}
/** Invalid replies expose finite shape facts, never arbitrary values/key names. */
export function pilotIntentDiagnostic(raw:unknown):unknown{
 try{const p=parseIntent(raw);return {action:p.action,binding:p.binding,parameters:p.parameters};}catch{}
 const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
 const r=record(raw),p=record(r.parameters),options=record(p.options),b=record(r.binding),presentation=record(r.presentation);
 const finite=(value:unknown,allowed:readonly string[])=>typeof value==='string'&&allowed.includes(value)?value:'unsupported';
 const nullable=(value:unknown,allowed:readonly string[])=>value===undefined?'missing':value===null?null:finite(value,allowed);
 const common=['version','action','binding','parameters','presentation'];
 const optionNames=Object.keys(analysisOptionsSchema.properties);
 const calculatorKinds=calculatorSchema.anyOf.map(s=>(s.properties.kind as {enum:string[]}).enum[0]!),calculatorFields=[...new Set(calculatorSchema.anyOf.flatMap(s=>Object.keys(s.properties)))];
 const edits=Array.isArray(p.edits)?p.edits.slice(0,32).map(value=>{const e=record(value);return {field:finite(e.field,calculatorFields),op:finite(e.op,['set','clear']),valueKind:e.value===null?'null':Array.isArray(e.value)?'array':typeof e.value,valueChoice:finite(e.value,['annuity','differentiated','both','reduce_term','reduce_payment']),hasQuote:Object.hasOwn(e,'quote'),extraFieldCount:Object.keys(e).filter(k=>!['field','op','value','quote'].includes(k)).length};}):null;
 const readParameters=['metric','grouping','comparison','conditions','options'];
 return {invalid:true,versionMatches:r.version===intentVersion,action:finite(r.action,['read','calculate','compare','explain','report','budgets','source','propose']),bindingMode:finite(b.mode,['new','continue','reference','answer']),
  missing:common.filter(k=>!Object.hasOwn(r,k)),unknownCommonCount:Object.keys(r).filter(k=>!common.includes(k)).length,
  metric:nullable(p.metric,queryMetrics),grouping:nullable(p.grouping,queryGroupings),calculator:finite(p.calculator,calculatorKinds),edits,
  ...(r.action==='read'?{comparison:nullable(p.comparison,queryComparisons),missingReadFields:readParameters.filter(k=>!Object.hasOwn(p,k)),
   unknownParameterCount:Object.keys(p).filter(k=>!readParameters.includes(k)).length,
   conditions:Array.isArray(p.conditions)?p.conditions.slice(0,32).map(item=>{const e=record(item);return {
    field:finite(e.field,Object.keys(conditionFields)),op:finite(e.op,['set','clear','use_current']),
    hasExpression:typeof e.expression==='string'&&!!e.expression.trim(),extraFields:Object.keys(e).filter(k=>!['field','op','expression'].includes(k)).length,
   };}):null}:{}),
  ...(r.action==='compare'?{scenarioCount:Array.isArray(p.scenarios)?p.scenarios.length:null,scenarioAliases:Array.isArray(p.scenarios)?p.scenarios.slice(0,100).map(v=>typeof v==='string'&&/^t[1-9][0-9]*(?:_v[1-9][0-9]*)?$/.test(v)&&v.length<=32?v:'unsupported'):null,criterion:finite(p.criterion,['interest','total_paid','payment','net_return','value']),objective:finite(p.objective,['min','max']),unknownParameterCount:Object.keys(p).filter(k=>!['scenarios','criterion','objective'].includes(k)).length}:{}),
  presentationFormat:finite(presentation.format,['auto','number','table','chart','operations']),
  invalidPresentationOptionNames:['format','detail'].filter(k=>Object.hasOwn(options,k)),unknownOptionCount:Object.keys(options).filter(k=>!optionNames.includes(k)).length};
}
