import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {recognitionExecutionDescriptors,recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionLedgerComparisonPeriod} from './analyzer-recognition-ledger-binding.ts';
import {proveRecognitionDailyCalendarDays} from './analyzer-recognition-ledger-daily.ts';
import type {RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {isIssuedRecognitionQuarterHead,type NextRecognitionStaged} from './analyzer-next-store.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope,recognitionLedgerBankLabel} from './analyzer-recognition-read-contract.ts';
import {applyQuarterScope,decodeQuarterScope,quarterScopeDepthLimit,quarterScopeRows,readQuarterScopeEdit,type QuarterScope} from './analyzer-recognition-quarter-scope.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject,type JsonValue,type RecognitionSemantic} from './analyzer-recognition-wire.ts';

export const quarterCoverageSignature={action:'compute',subject:'report',operation:'quarter_coverage'} as const;
export const quarterCoverageKey=recognitionExecutionKey(quarterCoverageSignature);
export const quarterCoverageOwner='quarter_coverage',quarterCoverageId='quarter-coverage-ledger',
 quarterCoverageLocator='ledger.quarter_coverage/1',quarterCoverageScope='known_workspace_accounts';
const periodKey='analysis.periods',targetKey='analysis.target';
const day=86_400_000,maxQuarters=40;
const registered=recognitionExecutionDescriptors().some(d=>d.owner===quarterCoverageOwner&&d.adapter==='purchase_analysis'&&recognitionExecutionKey(d.signature)===quarterCoverageKey);
export type QuarterPeriod=Readonly<{start:string;end:string}>;
export type QuarterWindow=Readonly<{key:string;period:QuarterPeriod;complete:boolean}>;
export type QuarterRow=Readonly<{key:string;status:'verified'|'observed'|'unknown';minor:string|null}>;
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
export type QuarterCoverageProof=Readonly<{status:'proven';mode:'quarter_coverage';frame:RecognitionExtractionSource['frame'];
 expectedTask:JsonObject;semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[];
 period:QuarterPeriod;quarters:readonly QuarterWindow[];recipe:QuarterRecipe}>;
export type QuarterRecipe=Readonly<{period:QuarterPeriod;literal:string;scope:QuarterScope;depth:number}>;
const issued=new WeakMap<QuarterCoverageProof,{source:RecognitionExtractionSource;parent?:QuarterRecipe}>();

const object=(x:JsonValue|undefined):x is JsonObject=>!!x&&typeof x==='object'&&!Array.isArray(x);
const digest=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(v);
const money=(v:unknown):v is string=>typeof v==='string'&&v.length<=64&&/^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u.test(v);
const closed=(x:JsonValue|undefined):x is JsonObject&QuarterPeriod=>object(x)&&Object.keys(x).length===2&&
 typeof x.start==='string'&&typeof x.end==='string'&&x.start<x.end&&!x.start.startsWith('0000-');
const iso=(d:Date)=>d.toISOString().slice(0,10);
export const quarterCoverageKeyForDay=(date:string)=>date.slice(0,4)+' Q'+(Math.floor((Number(date.slice(5,7))-1)/3)+1);
export const quarterCoverageInclusive=(p:QuarterPeriod)=>({from:p.start,through:iso(new Date(Date.parse(p.end)-day))});
const current=(source:RecognitionExtractionSource,basis:JsonObject)=>registered&&isIssuedRecognitionExtractionSource(source)&&
 source.frame.basisDigest===recognitionDigest(basis)&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&typeof basis.timezone==='string';
export function sameQuarterReadBasis(parent:JsonObject,child:JsonObject){
 return [parent,child].every(b=>b.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(b)&&
  typeof b.erasureRevision==='string'&&b.certificate===recognitionDigest(null)&&typeof b.asOf==='string'&&Number.isFinite(Date.parse(b.asOf)))&&
  ['ownerId','generation','chatId','chatEpoch','dataRevision','accessRevision','globalRevision','globalSnapshotDigest',
   'erasureRevision','timezone','anchorAt','periodStart','registryHash','registryVersion'].every(k=>parent[k]===child[k])&&
  Date.parse(parent.asOf as string)<=Date.parse(child.asOf as string);
}
export const quarterCoverageParentPin=(basis:JsonObject)=>{
 const p={version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac};
 return isRecognitionCheckpoint(p)?p:null;
};

export function isIssuedRecognitionQuarterCoverage(proof:QuarterCoverageProof,source:RecognitionExtractionSource){
 const grant=issued.get(proof);
 return grant?.source===source&&proof.frame===source.frame&&isIssuedRecognitionExtractionSource(source)&&
  (!grant.parent||isIssuedRecognitionQuarterHead(grant.parent,source.frame));
}
export function quarterWindows(period:QuarterPeriod):readonly QuarterWindow[]|null{
 try{
  for(const date of [period.start,period.end])dateFact({precision:'day',date});
  if(period.start>=period.end||period.start.startsWith('0000-'))return null;
  const cursor=new Date(period.start+'T00:00:00Z');
  cursor.setUTCMonth(Math.floor(cursor.getUTCMonth()/3)*3,1);
  const rows:QuarterWindow[]=[];
  while(iso(cursor)<period.end){
   if(rows.length===maxQuarters)return null;
   const start=iso(cursor),key=quarterCoverageKeyForDay(start);
   cursor.setUTCMonth(cursor.getUTCMonth()+3,1);
   const end=iso(cursor);if(end<=start)return null;
   rows.push({key,complete:period.start<=start&&end<=period.end,
    period:{start:period.start>start?period.start:start,end:period.end<end?period.end:end}});
  }
  return rows.length?freezeRecognitionValue(rows):null;
 }catch{return null;}
}
const qNode=(literal:string,scope:QuarterScope={}):VerifiedRecognitionNode=>{
 const conditions=quarterScopeRows(scope);
 return {id:quarterCoverageId,...quarterCoverageSignature,parameters:{[periodKey]:[literal],[targetKey]:'auto'},
  ...(Object.keys(conditions).length?{conditions}:{}),visible:true,proof:'true',requestedOutputs:[recognitionResultKey]};
};
const qInput=(node:VerifiedRecognitionNode)=>({...node.parameters,...node.conditions});

const ws='[ \\t\\u00a0\\u202f]+';
const byQuarter=String.raw`по[ \t\u00a0\u202f]+кварталам`;
const coverage=String.raw`(?:с[ \t\u00a0\u202f]+покрытием[ \t\u00a0\u202f]+выписками|с[ \t\u00a0\u202f]+уч[её]том[ \t\u00a0\u202f]+полноты[ \t\u00a0\u202f]+данных|с[ \t\u00a0\u202f]+проверкой[ \t\u00a0\u202f]+покрытия|и[ \t\u00a0\u202f]+укажи(?:те)?[ \t\u00a0\u202f]+пробелы)`;
const action='(?:покажи(?:те)?|разбей(?:те)?|посчитай(?:те)?|рассчитай(?:те)?)';
const grammars=[
 new RegExp('^'+ws.replace('+','*')+'(?<action>'+action+')'+ws+'(?<metric>расходы|траты)'+ws+'(?<q>'+byQuarter+')'+ws+'(?<coverage>'+coverage+')'+ws,'diu'),
 new RegExp('^'+ws.replace('+','*')+'(?<action>сравни(?:те)?|сопоставь(?:те)?)'+ws+'(?<q>квартальные)'+ws+'(?<metric>расходы|траты)'+ws+'(?<coverage>'+coverage+')'+ws,'diu'),
];
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
 presentation:'pass',effects:'pass'} as const;
/** Initial, unquestionably independent query. Gap evidence and a quarter
 * breakdown are both explicit; a naked request to compare is not a match. */
export function bindRecognitionQuarterCoverage(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!current(source,basis)||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>512||syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 try{
  budget.tick(text.length+lexical.length);
  for(const grammar of grammars){
   const match=grammar.exec(text),g=match?.indices?.groups;if(!match||!g||!g.metric||!g.action||!g.q||!g.coverage)continue;
   if(!lexical.some(x=>x.kind==='metric'&&x.key==='expenses'&&x.start===g.metric![0]&&x.end===g.metric![1]))continue;
   const extent=readRecognitionLedgerComparisonPeriod(source,basis,{id:quarterCoverageId,start:match[0].length,end:text.length},budget);
   if(extent.status!=='proved_period'||extent.span.start!==match[0].length)continue;
   const {period}=extent,quarters=quarterWindows(period);
   if(!quarters||proveRecognitionDailyCalendarDays(period,basis.timezone as string,budget)===null)continue;
   const literal=text.slice(extent.span.start,extent.span.end);
   const node=qNode(literal),task={...quarterCoverageSignature,parameters:node.parameters};
   const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]})),decoded=semantic.tasks[0]!;
   if(!same(decoded,task))continue;
   const make=(id:string,[start,end]:[number,number],kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation=>
    ({id,start,end,atom:{branch:quarterCoverageId,owner:quarterCoverageOwner,kind,path,normalized:v,role:id,
     unit:null,polarity:'positive',scope:quarterCoverageScope}});
   const obligations=[make('read_only',g.action,'intent',['action'],'compute'),
    make('net_expenses',g.metric,'subject',['subject'],'report'),
    make('calendar_quarters',g.q,'operation',['operation'],quarterCoverageSignature.operation),
    make('with_statement_coverage',g.coverage,'parameter',['parameters',targetKey],'auto'),
    make('period_literal',[extent.span.start,extent.span.end],'parameter',['parameters',periodKey],[literal])];
   const claims=obligations.map(o=>({occurrence:o.id,
    atom:{...o.atom,normalized:o.atom.path.reduce<JsonValue>((v,k)=>(v as JsonObject)[String(k)]!,decoded)},sourceObligations:[o.id]}));
   if(compareRecognitionCoverage({original:text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,
    model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')continue;
   const p:QuarterCoverageProof=freezeRecognitionValue({status:'proven',mode:'quarter_coverage',frame:source.frame,node,
    semantic,expectedTask:decoded,obligations,period,quarters,recipe:{period,literal,scope:{},depth:0}});
   issued.set(p,{source});return p;
  }
  return null;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

function scopeEditRecipe(source:RecognitionExtractionSource,basis:JsonObject,parent:QuarterRecipe,budget:RecognitionWorkBudget){
 if(!current(source,basis)||!quarterCoverageParentPin(basis)||parent.depth>=quarterScopeDepthLimit)return null;
 const edit=readQuarterScopeEdit(source,budget);
 if(!edit)return null;
 const scope=applyQuarterScope(parent.scope,edit);
 if(!scope)return null;
 const recipe:QuarterRecipe={period:parent.period,literal:parent.literal,scope,depth:parent.depth+1};
 return {recipe,edit};
}
/** The immediate, store-issued recipe provides context, not a financial Ref.
 * The only newly sourced proposition is one closed scope edit. */
export function bindRecognitionQuarterCoverageScopeEdit(source:RecognitionExtractionSource,basis:JsonObject,parent:QuarterRecipe,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionQuarterHead(parent,source.frame))return null;
 try{
  const result=scopeEditRecipe(source,basis,parent,budget);if(!result)return null;
  const {recipe,edit}=result,{period,scope,literal}=recipe,quarters=quarterWindows(period);
  if(!quarters||proveRecognitionDailyCalendarDays(period,basis.timezone as string,budget)===null)return null;
  const node=qNode(literal,scope),task={...quarterCoverageSignature,parameters:node.parameters!,conditions:node.conditions!};
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]})),decoded=semantic.tasks[0]!;
  if(!same(decoded,task))return null;
  const leafScope=(field:'bank'|'category')=>scope.bankId&&scope.category?['conditions','rows','and',field==='bank'?0:1,'value'] as const:
   ['conditions','rows','value'] as const;
  const atom=(role:string,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation['atom']=>
   ({branch:quarterCoverageId,owner:quarterCoverageOwner,kind,path,normalized:v,role,unit:null,polarity:'positive',scope:quarterCoverageScope});
  const changed=edit.field==='bank'?scope.bankId!:scope.category!.id;
  const obligations:Obligation[]=[
   {id:'quarter_scope_refinement',...edit.intent,atom:atom('read_only','intent',['action'],'compute')},
   {id:'quarter_scope_target',...edit.span,atom:atom('scope_target','condition',leafScope(edit.field),changed)},
  ];
  const origins:Parameters<typeof compareRecognitionCoverage>[0]['origins'][number][]=[
   {kind:'authorized_context',occurrence:'quarter_subject',atom:atom('parent_report','subject',['subject'],'report')},
   {kind:'authorized_context',occurrence:'quarter_coverage',atom:atom('parent_quarter_partition','operation',['operation'],quarterCoverageSignature.operation)},
   {kind:'authorized_context',occurrence:'quarter_dates',atom:atom('parent_closed_period','parameter',['parameters',periodKey],[literal])},
   {kind:'authorized_context',occurrence:'quarter_target',atom:atom('parent_coverage_only','parameter',['parameters',targetKey],'auto')},
  ];
  if(edit.field==='bank'&&scope.category)origins.push({kind:'authorized_context',occurrence:'quarter_category',atom:atom('retained_scope','condition',leafScope('category'),scope.category.id)});
  if(edit.field==='category'&&scope.bankId)origins.push({kind:'authorized_context',occurrence:'quarter_bank',atom:atom('retained_scope','condition',leafScope('bank'),scope.bankId)});
  const normalized=(o:Obligation['atom'])=>({...o,normalized:o.path.reduce<JsonValue>((v,k)=>(v as JsonObject)[String(k)]!,decoded)});
  const claims=[...obligations.map(o=>({occurrence:o.id,atom:normalized(o.atom),sourceObligations:[o.id]})),
   ...origins.map(o=>({occurrence:o.occurrence,atom:normalized(o.atom)}))];
  if(compareRecognitionCoverage({original:source.evidence.text,obligations,claims,origins,issues:[],hard,grammarComplete:true,
   model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
  const proof:QuarterCoverageProof=freezeRecognitionValue({status:'proven',mode:'quarter_coverage',frame:source.frame,node,
   semantic,expectedTask:decoded,obligations,period,quarters,recipe});
  issued.set(proof,{source,parent});return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function quarterScopeReplyFromCurrentParent(staged:NextRecognitionStaged,source:RecognitionExtractionSource,
 basis:JsonObject,parent:QuarterRecipe,budget:RecognitionWorkBudget){
 const result=scopeEditRecipe(source,basis,parent,budget);
 if(!result)return null;
 return validatesScopedQuarterCoveragePublication(staged,result.recipe)?result.recipe:null;
}

type Execution=NonNullable<NextRecognitionStaged['execution']>;
type Fact=Parameters<RecognitionPlanPorts['verifyOutput']>[0]|Readonly<{quality:'unavailable';reason:string}>;
export const isQuarterCoverageExecution=(execution:NextRecognitionStaged['execution'])=>
 !!execution?.outputs.some(row=>row.id===quarterCoverageId||row.outputs.some(o=>o.fact.quality!=='unavailable'&&
  (o.fact.provenance.owner===quarterCoverageOwner||o.fact.provenance.locator===quarterCoverageLocator)));
/** Extract each verified window even when a sibling is unknown and the
 * enclosing display receipt is partial. Quarter labels/boundaries derive
 * from the independently proved civil interval, not from response text. */
export function inspectQuarterCoverageFact(fact:Fact){
 if(fact.quality==='unavailable'||fact.type!=='display_result'||fact.role!=='display'||fact.referenceEligible||
  !object(fact.value)||Object.keys(fact.value).length!==1||!Array.isArray(fact.value.rows))return null;
 const p=fact.provenance;
 if(p.locator!==quarterCoverageLocator||p.owner!==quarterCoverageOwner||p.scope!==quarterCoverageScope||
  p.metric!=='expenses'||p.unit!=='RUB'||p.source!=='workspace_ledger'||p.stepId!==quarterCoverageId||!closed(p.period)||
  !digest(p.dependencyDigest)||!digest(p.fileDigest)||!digest(p.planDigest)||!digest(p.basisDigest)||!digest(p.inputDigest)||
  p.registryHash!==recognitionWire.registryHash||typeof p.sourcePeriod!=='string'||p.sourcePeriod.length>256||!p.sourcePeriod.length)return null;
 const scope=p.quarterScope===undefined?{}:decodeQuarterScope(p.quarterScope);
 const depth=p.scopeDepth===undefined?0:p.scopeDepth;
 if(!scope||typeof depth!=='number'||!Number.isSafeInteger(depth)||depth<0||depth>quarterScopeDepthLimit||
   (depth>0)!==(Object.keys(scope).length>0)||(p.quarterScope===undefined)!==(p.scopeDepth===undefined))return null;
 const {period}=p,quarters=quarterWindows(period);
 if(!quarters||fact.value.rows.length!==quarters.length)return null;
 const rows:QuarterRow[]=[];const verified:QuarterPeriod[]=[];
 for(const [i,entry] of fact.value.rows.entries()){
  const q=quarters[i]!;
  if(!object(entry)||Object.keys(entry).length!==3||entry.key!==q.key)return null;
  const {status,minor}=entry;
  if(status==='verified'){
   if(!q.complete||!money(minor))return null;
   verified.push(q.period);
  }else if(status==='observed'){
   if(!money(minor)||minor==='0')return null;
  }else if(status!=='unknown'||minor!==null)return null;
  rows.push({key:q.key,status,minor:minor as string|null});
 }
 if((fact.quality==='exact')!==(verified.length===quarters.length))return null;
 return {period,quarters,rows,verified,provenance:p,recipe:{period,literal:p.sourcePeriod,scope,depth} satisfies QuarterRecipe};
}
export function inspectQuarterCoverageExecution(execution:NextRecognitionStaged['execution']){
 if(!execution||execution.outputs.length!==1||execution.metrics.invocations!==1||execution.metrics.materializations!==0)return null;
 const root=execution.outputs[0];
 if(!root||root.id!==quarterCoverageId||root.outputs.length!==1||root.outputs[0]!.key!==recognitionResultKey||
  !same(execution.nodeStates,[[quarterCoverageId,root.status]])||execution.status!==root.status)return null;
 const fact=root.outputs[0]!.fact;
 const receipt=inspectQuarterCoverageFact(fact);
 return receipt&&(fact.quality==='exact'?'ok':'partial')===root.status?receipt:null;
}
const unavailableReasons=new Set(['ledger_quarter_work_limit','ledger_quarter_calendar_unverified',
 'ledger_quarter_selection_unverified','ledger_quarter_lineage_unverified','ledger_quarter_window_unverified','ledger_quarter_scope_unavailable']);
export function quarterCoverageUnavailable(execution:NextRecognitionStaged['execution']){
 if(!execution||execution.status!=='unavailable'||execution.outputs.length!==1||execution.metrics.invocations!==1||
  execution.metrics.materializations!==0||!same(execution.nodeStates,[[quarterCoverageId,'unavailable']]))return false;
 const root=execution.outputs[0];
 return root?.id===quarterCoverageId&&root.status==='unavailable'&&root.outputs.length===1&&root.outputs[0]?.key===recognitionResultKey&&
  root.outputs[0].fact.quality==='unavailable'&&unavailableReasons.has(root.outputs[0].fact.reason);
}
export function quarterCoverageAnswer(execution:NextRecognitionStaged['execution']):Answer|null{
 if(quarterCoverageUnavailable(execution))return {registryVersion,mode:'unavailable',
  text:'Не удалось подтвердить календарь или источники отчёта. Квартальные суммы не рассчитаны.'};
 const receipt=inspectQuarterCoverageExecution(execution);if(!receipt)return null;
 const range=quarterCoverageInclusive(receipt.period),lines=receipt.rows.map(({key,status,minor},i)=>{
  const q=receipt.quarters[i]!,{from,through}=quarterCoverageInclusive(q.period);
  const amount=minor===null?null:factDisplay(minor,'money');
  const label=status==='verified'?'Расходы по сверенным выпискам '+amount:
   (status==='observed'?'Сохранённые расходы '+amount:'Подтверждённой суммы нет')+'; полный квартальный итог неизвестен';
  return key+' ('+from+' — '+through+'): '+label+'; '+(status==='verified'?'выписки известных счетов подтверждены':
   'покрытие не подтверждено')+(!q.complete?'; неполный календарный квартал':'')+'.';
 });
 const note=receipt.verified.length<receipt.quarters.length?
  ' Нулевой сохранённый итог не означает нулевые расходы. Неподтверждённые суммы не заменены нулями.':'';
 const {bankId,category}=receipt.recipe.scope;
 const header=(bankId?'Банк: '+recognitionLedgerBankLabel(bankId)+'. ':'')+(category?'Категория: «'+category.label+'». ':'');
 return {registryVersion,mode:'deterministic',...(receipt.recipe.depth?{followUp:true}:{}),
  text:header+range.from+' — '+range.through+'. Кварталов: '+lines.length+'.\n'+lines.join('\n')+
  note+' Сверка выписок известных счетов не подтверждает полноту всех личных финансов.'};
}
const quarterNode=(staged:NextRecognitionStaged)=>{
 const branch=staged.outcomes[0],node=branch?.nodes?.[0];
 return staged.planDigest&&staged.outcomes.length===1&&branch?.status==='semantic_ready'&&branch.nodes?.length===1?node:null;
};
export function validatesScopedQuarterCoveragePublication(staged:NextRecognitionStaged,recipe:QuarterRecipe){
 const node=quarterNode(staged),receipt=inspectQuarterCoverageExecution(staged.execution);
 return !!node&&recipe.depth>0&&same(node,qNode(recipe.literal,recipe.scope))&&
  (quarterCoverageUnavailable(staged.execution)||!!receipt&&same(receipt.recipe,recipe));
}
export function validatesQuarterCoveragePublication(staged:NextRecognitionStaged,basis:JsonObject,sourceText:string,
 dependencies:readonly string[],files:readonly string[],editRecipe?:QuarterRecipe){
 const node=quarterNode(staged);
 if(!node||!recognitionHasUnfilteredLedgerScope(basis))return false;
 const source=node.parameters?.[periodKey],literal=Array.isArray(source)&&source.length===1?source[0]:null;
 if(typeof literal!=='string'||!literal.length||literal.length>256)return false;
 const pin=quarterCoverageParentPin(basis);
 if(pin){
  if(editRecipe&&!validatesScopedQuarterCoveragePublication(staged,editRecipe))return false;
  const decoded=inspectQuarterCoverageExecution(staged.execution);
  if(!quarterCoverageUnavailable(staged.execution)&&(!decoded?.recipe.depth||!same(node,qNode(literal,decoded.recipe.scope))))return false;
 }else{
  const head=grammars.map(g=>g.exec(sourceText)).find(Boolean);
  if(basis.checkpointHead!==null||basis.checkpointMac!==null||editRecipe||!head||!sourceText.slice(head[0].length).startsWith(literal)||
   !/^[.!?]?[ \t\u00a0\u202f]*$/u.test(sourceText.slice(head[0].length+literal.length))||!same(node,qNode(literal)))return false;
  const decoded=inspectQuarterCoverageExecution(staged.execution);
  if(decoded&&decoded.recipe.depth!==0)return false;
 }
 if(quarterCoverageUnavailable(staged.execution))return dependencies.length===0&&files.length===0;
 const receipt=inspectQuarterCoverageExecution(staged.execution);if(!receipt)return false;
 const p=receipt.provenance;
 return p.sourcePeriod===literal&&p.planDigest===staged.planDigest&&p.basisDigest===recognitionDigest(basis)&&
  p.inputDigest===recognitionDigest({id:quarterCoverageId,action:'compute',operation:quarterCoverageKey,inputs:qInput(node)})&&
  p.dataRevision===basis.dataRevision&&p.accessRevision===basis.accessRevision&&p.dependencyDigest===recognitionDigest(dependencies)&&
  p.fileDigest===recognitionDigest(files)&&(receipt.verified.length===0||files.length>0)&&typeof basis.timezone==='string'&&
  proveRecognitionDailyCalendarDays(receipt.period,basis.timezone)!==null;
}
