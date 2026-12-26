import {durationSensitivity} from './analyzer-duration-oracle.ts';
/** Closed declarative test format. Only synthetic read-only, empty-workspace
 * and root-sealed standard-ledger read-only batches are admitted by the
 * live runner. Mutation/confirmation scenarios require isolated HTTP fixtures.
 * Fixture expectations are NEVER sent to the model. */
import {createHash} from 'node:crypto';
import {cloudOssModel,deepSeekStrongPilotProfile} from '../packages/analyzer/src/cloud-model-prices.ts';
import type {LiveCase,LiveChat} from './analyzer-live-cases.ts';
import {validCalendarOracle,calendarExpected,validOracleDay,calendarAnalysisChecks} from './analyzer-calendar-oracle.ts';
import type {CalendarOracle} from './analyzer-calendar-oracle.ts';
const variantNames=['baseline','conversational','structural','boundary','open'] as const;
type Variant=typeof variantNames[number];
export const requiredRouteClasses=['server','weak_one','weak_review','strong_direct','strong_direct_review','recovery_truncation','recovery_invalid_interpretation','recovery_semantic','recovery_invalid_review'] as const;
type RouteClass=typeof requiredRouteClasses[number];
type RouteExpectation=RouteClass|'weak'|'strong'|'any_safe';
type Check={id:string;path:string;op:'eq'|'absent'|'length'|'contains'|'point_values';value?:unknown};
type SectionSelection={path:string;labels:number[]};
type ProposalReference={path:string;kind:'category'|'counterparty'|'rule'|'budget';name:string};
type ProposalOracle={source:'previous_read'|'none';labels?:number[];references?:ProposalReference[];impact?:number[]};
export type RevisionMutation={kind:'category';label:number;name:string}|{kind:'amount';label:number;minor:string}|{kind:'append_purchase';label:number;day:string;minor:string}|{kind:'rename_category';name:string;newName:string}|{kind:'global_selection';labels:number[]};
type Turn={revisionMutation?:RevisionMutation;revisionQuery?:'period_only';transportFault?:'timeout'|'unavailable';replayFault?:true;text:string;status:string;route:RouteExpectation;checks:Check[];selection?:number[];dependencySelection?:number[];sectionSelections?:SectionSelection[];rowSelections?:SectionSelection[];calendarOracle?:CalendarOracle;proposalOracle?:ProposalOracle};
type Scenario={id:string;links:string[];variant:Variant;turns:Turn[]};
export type AcceptanceFixture={version:'cashneuro-acceptance-fixture/1';id:string;dataSet:'empty_workspace'|'standard_ledger'|'goal_history'|'credit_ledger';corpus:'public_dev'|'independent_holdout'|'generated_holdout';execution?:'isolated_proposal'|'isolated_revision'|'isolated_read'|'isolated_transport';scenarios:Scenario[];sha256:string};
/** Single source of truth for currently provisioned live dataset types. */
export const liveAcceptanceDatasets:readonly AcceptanceFixture['dataSet'][]=Object.freeze(['empty_workspace','standard_ledger','goal_history','credit_ledger']);
/** The isolated proposal corpus has a different execution contract. Never
 * allow it through an authenticated live runner, even via a direct path. */
export function assertLiveAcceptanceFixture(f:AcceptanceFixture){
 if(f.execution==='isolated_read')throw Error('ACCEPTANCE_ISOLATED_READ_ONLY');
 if(f.execution!==undefined||f.scenarios.some(s=>s.turns.some(t=>t.proposalOracle!==undefined)))throw Error('ACCEPTANCE_ISOLATED_PROPOSAL_ONLY');
 if(!liveAcceptanceDatasets.includes(f.dataSet))throw Error('ACCEPTANCE_LIVE_DATASET_NOT_PROVISIONED');
}
/** A public-dev transcript must match the immutable registered fixture. */
export function assertRegisteredPublicAcceptanceFixture(f:AcceptanceFixture,registered:readonly AcceptanceFixture[]){
 assertLiveAcceptanceFixture(f);
 if(f.corpus!=='public_dev')return;
 const matches=registered.filter(x=>x.id===f.id),original=matches[0];
 if(matches.length!==1||!original||original.corpus!=='public_dev'||original.execution!==undefined||original.sha256!==f.sha256||original.dataSet!==f.dataSet||!f.scenarios.length||new Set(f.scenarios.map(s=>s.id)).size!==f.scenarios.length||f.scenarios.some(s=>!isDeepStrictEqual(s,original.scenarios.find(x=>x.id===s.id))))throw Error('ACCEPTANCE_PUBLIC_FIXTURE_NOT_REGISTERED');
}
export type FixtureTurn={scenario:string;links:string[];variant:Variant;turn:number;expected:Turn};
export type FixtureLiveCase=LiveCase&{acceptance:FixtureTurn;route?:'local'|'model'};
const invalid=():never=>{throw Error('ACCEPTANCE_FIXTURE_INVALID');};
const idPattern=/^[a-z0-9][a-z0-9-]{0,59}$/u;
const linkPattern=/^(?:A(?:0[1-9]|1\d|2[0-4])-0[1-9]|A(?:0[1-9]|1\d|2[0-4])-10|N\d{2}|D(?:0[1-9]|[12]\d|30)|S(?:0[1-9]|[1-5]\d|60)|SD0[1-8]|X(?:0[1-9]|[1-5]\d|60)|O\d{3})$/u;
const statuses=['completed','waiting','explanation','unsupported','unrelated','ambiguous','discarded','failed'];
const safeRoutes=[...requiredRouteClasses,'weak','strong','any_safe'];
function obj(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))return invalid();
 return value as Record<string,unknown>;
}
function list(value:unknown,min:number,max:number):unknown[]{if(!Array.isArray(value)||value.length<min||value.length>max)return invalid();return value;}
function str(value:unknown,pattern:RegExp):string{if(typeof value!=='string'||!pattern.test(value))return invalid();return value;}
function unique(values:readonly string[]){if(new Set(values).size!==values.length)invalid();}
function safeValue(v:unknown,depth=0):boolean{
 if(depth>8)return false;
 if(v===null||typeof v==='boolean'||typeof v==='string'&&v.length<=2000||typeof v==='number'&&Number.isSafeInteger(v))return true;
 if(Array.isArray(v))return v.length<=100&&v.every(x=>safeValue(x,depth+1));
 return !!v&&typeof v==='object'&&Object.keys(v).length<=100&&Object.entries(v).every(([k,x])=>/^[A-Za-z0-9_-]{1,80}$/u.test(k)&&!['__proto__','constructor','prototype'].includes(k)&&safeValue(x,depth+1));
}
function check(raw:unknown):Check{
 const v=obj(raw,['id','path','op','value']),id=str(v.id,idPattern),path=str(v.path,/^(?:answer|result)(?:\.(?:[A-Za-z][A-Za-z0-9_]*|0|[1-9]\d?)){1,12}$/u);
 if(path.split('.').some(p=>['__proto__','constructor','prototype'].includes(p)))invalid();
 if(v.op!=='eq'&&v.op!=='absent'&&v.op!=='length'&&v.op!=='contains'&&v.op!=='point_values')return invalid();
 if(v.op==='absent'?Object.hasOwn(v,'value'):!Object.hasOwn(v,'value')||!safeValue(v.value))invalid();
 if(v.op==='contains'&&(typeof v.value!=='string'||!v.value.trim()||v.value.length>2000))invalid();
 if(v.op==='point_values'){
  const spec=obj(v.value,['metric','values']);
  str(spec.metric,/^[a-z][a-z_]{0,40}$/u);
  list(spec.values,0,100).forEach(n=>str(n,/^-?\d{1,40}$/u));
  if(!/^answer(?:\.report\.sections\.(?:0|[1-9]|1\d)\.answer)?\.result\.points$/u.test(path))invalid();
 }
 if(v.op==='length'&&(!Number.isSafeInteger(v.value)||Number(v.value)<0))invalid();
 return {id,path,op:v.op,...(v.op!=='absent'?{value:v.value}:{})};
}
export function parseAcceptanceFixture(bytes:string):AcceptanceFixture{
 if(Buffer.byteLength(bytes)>2_000_000)invalid();
 const x=obj(JSON.parse(bytes),['version','id','dataSet','corpus','execution','scenarios']);
 if(x.version!=='cashneuro-acceptance-fixture/1'||(x.dataSet!=='empty_workspace'&&x.dataSet!=='standard_ledger'&&x.dataSet!=='goal_history'&&x.dataSet!=='credit_ledger')||x.corpus!=='public_dev'&&x.corpus!=='independent_holdout'&&x.corpus!=='generated_holdout')return invalid();
 const execution=x.execution;
 if(execution!==undefined){
  if(execution!=='isolated_proposal'&&execution!=='isolated_revision'&&execution!=='isolated_read'&&execution!=='isolated_transport')return invalid();
  if(x.dataSet!=='standard_ledger'||(x.corpus==='public_dev'?execution==='isolated_transport':x.corpus!=='independent_holdout'))return invalid();
 }
 // Private proposal fixtures have only the 20 base rows; public seed profiles may add rows.
 const labelCount=x.execution==='isolated_revision'||x.execution==='isolated_proposal'&&x.corpus==='public_dev'?30:x.dataSet==='credit_ledger'?2:x.dataSet==='standard_ledger'?20:0;
 const scenarios=list(x.scenarios,1,80).map(raw=>{
  const s=obj(raw,['id','links','variant','turns']),id=str(s.id,idPattern);
  const links=list(s.links,1,20).map(v=>str(v,linkPattern));unique(links);
  if(!variantNames.includes(s.variant as Variant))invalid();
  const turns=list(s.turns,1,25).map((rawTurn,turnIndex):Turn=>{
   const t=obj(rawTurn,['text','status','route','checks','selection','dependencySelection','sectionSelections','rowSelections','calendarOracle','proposalOracle','revisionMutation','revisionQuery','transportFault','replayFault']);
   if(typeof t.text!=='string'||!t.text.trim()||t.text.length>4000||!statuses.includes(String(t.status))||!safeRoutes.includes(t.route as RouteExpectation))return invalid();
   const checks=list(t.checks,1,60).map(check);unique(checks.map(c=>c.id));
   // Require an explicit substantive answer oracle, not merely a status.
   if(!checks.some(c=>c.path.startsWith('answer.')))invalid();
   if(t.transportFault!==undefined&&(execution!=='isolated_transport'||turnIndex!==0||(t.transportFault!=='timeout'&&t.transportFault!=='unavailable')||
    t.status!=='failed'||t.route!=='any_safe'||!checks.some(c=>c.path==='answer.notice.code'&&c.op==='eq'&&c.value==='ASSISTANT_DELIVERY_UNKNOWN')))invalid();
   if(t.replayFault!==undefined&&(execution!=='isolated_transport'||turnIndex===0||t.replayFault!==true))invalid();
   if(t.revisionQuery!==undefined&&(t.revisionQuery!=='period_only'||x.execution!=='isolated_revision'||turnIndex===0||t.status!=='completed'||t.route!=='server'||t.selection===undefined||!['from','through'].every(field=>checks.some(c=>c.path==='answer.query.filter.'+field&&c.op==='eq'&&validOracleDay(c.value)))))invalid();
   let revisionMutation:RevisionMutation|undefined;
   if(t.revisionMutation!==undefined){
    if(x.execution!=='isolated_revision'||turnIndex===0)invalid();
    const raw=obj(t.revisionMutation,['kind','label','name','newName','minor','day','labels']);
    const label=(v:unknown,min:number,max:number)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)return invalid();return v;};
    const name=(v:unknown)=>str(v,/^[^\r\n]{1,160}$/u);
    const minor=(v:unknown)=>str(v,/^-?[1-9]\d{0,11}$/u);
    if(raw.kind==='category'){obj(raw,['kind','label','name']);revisionMutation={kind:'category',label:label(raw.label,1,20),name:name(raw.name)};}
    else if(raw.kind==='amount'){obj(raw,['kind','label','minor']);revisionMutation={kind:'amount',label:label(raw.label,1,20),minor:minor(raw.minor)};}
    else if(raw.kind==='append_purchase'){obj(raw,['kind','label','day','minor']);if(!validOracleDay(raw.day)||!String(raw.minor).startsWith('-'))invalid();revisionMutation={kind:'append_purchase',label:label(raw.label,21,30),day:String(raw.day),minor:minor(raw.minor)};}
    else if(raw.kind==='rename_category'){obj(raw,['kind','name','newName']);revisionMutation={kind:'rename_category',name:name(raw.name),newName:name(raw.newName)};if(revisionMutation.name===revisionMutation.newName)invalid();}
    else if(raw.kind==='global_selection'){obj(raw,['kind','labels']);const labels=list(raw.labels,1,20).map(v=>label(v,1,20));if(new Set(labels).size!==labels.length)invalid();revisionMutation={kind:'global_selection',labels};}
    else invalid();
   }
   let selection:number[]|undefined;
   if(t.selection!==undefined){
    if(!labelCount)invalid();
    selection=list(t.selection,0,labelCount).map(v=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1||v>labelCount)return invalid();return v;});
    if(new Set(selection).size!==selection.length)invalid();
   }
   let dependencySelection:number[]|undefined;
   if(t.dependencySelection!==undefined){
    if((x.execution!=='isolated_proposal'&&x.execution!=='isolated_read')||!['explanation','completed'].includes(String(t.status))||t.route!=='server'||!checks.some(c=>c.path==='answer.proposal'&&c.op==='absent')||t.selection!==undefined||t.sectionSelections!==undefined||t.rowSelections!==undefined||t.calendarOracle!==undefined||t.proposalOracle!==undefined)invalid();
    dependencySelection=list(t.dependencySelection,0,labelCount).map(v=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1||v>labelCount)return invalid();return v;});
    if(new Set(dependencySelection).size!==dependencySelection.length)invalid();
   }
   let sectionSelections:SectionSelection[]|undefined;
   if(t.sectionSelections!==undefined){
    if(!labelCount)invalid();
    sectionSelections=list(t.sectionSelections,1,20).map(raw=>{
     const item=obj(raw,['path','labels']),path=str(item.path,/^answer\.report\.sections\.(?:0|[1-9]|1\d)\.answer\.query$/u);
     const labels=list(item.labels,0,labelCount).map(v=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1||v>labelCount)return invalid();return v;});
     if(new Set(labels).size!==labels.length)invalid();
     return {path,labels};
    });
    unique(sectionSelections.map(item=>item.path));
   }
   let rowSelections:SectionSelection[]|undefined;
   if(t.rowSelections!==undefined){
    if(!labelCount)invalid();
    rowSelections=list(t.rowSelections,1,20).map(raw=>{
     const item=obj(raw,['path','labels']),path=str(item.path,/^answer(?:\.report\.sections\.(?:0|[1-9]|1\d)\.answer)?\.result\.points$/u);
     const labels=list(item.labels,0,labelCount).map(v=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1||v>labelCount)return invalid();return v;});
     if(new Set(labels).size!==labels.length)invalid();return {path,labels};
    });unique(rowSelections.map(item=>item.path));
   }
   let calendarOracle:CalendarOracle|undefined;
   if(t.calendarOracle!==undefined){
    const c=obj(t.calendarOracle,['period','metric','analysis']);
    if(x.dataSet!=='standard_ledger'||t.status!=='completed'||t.selection!==undefined||t.sectionSelections!==undefined||t.rowSelections!==undefined||
      !validCalendarOracle(c))invalid();
    calendarOracle=c as CalendarOracle;
   }
   let proposalOracle:ProposalOracle|undefined;
   if(t.proposalOracle!==undefined){
    const p=obj(t.proposalOracle,['source','labels','references','impact']);
    if(x.execution!=='isolated_proposal'||t.status!=='completed'||t.route!=='server'||(p.source!=='previous_read'&&p.source!=='none')||t.calendarOracle!==undefined||t.selection!==undefined||t.sectionSelections!==undefined||t.rowSelections!==undefined||
      !checks.some(c=>c.path==='answer.proposal.intent.kind'&&c.op==='eq'&&typeof c.value==='string'))invalid();
    const labelList=(v:unknown,min:number)=>{const a=list(v,min,labelCount).map(n=>{if(typeof n!=='number'||!Number.isSafeInteger(n)||n<1||n>labelCount)return invalid();return n;});if(new Set(a).size!==a.length)invalid();return a;};
    const references=p.references===undefined?undefined:list(p.references,1,20).map(v=>{
     const r=obj(v,['path','kind','name']),path=str(r.path,/^answer\.proposal\.intent(?:\.(?:[A-Za-z][A-Za-z0-9_]*|0|[1-9]\d?)){1,10}$/u);
     if(path.split('.').some(p=>['__proto__','constructor','prototype'].includes(p))||r.kind!=='category'&&r.kind!=='counterparty'&&r.kind!=='rule'&&r.kind!=='budget')return invalid();
     const name=str(r.name,/^[^\r\n]{1,160}$/u);
     return {path,kind:r.kind,name} as ProposalReference;
    });
    if(references)unique(references.map(r=>r.path));
    proposalOracle={source:p.source as ProposalOracle['source'],...(p.labels!==undefined?{labels:labelList(p.labels,1)}:{}),...(p.impact!==undefined?{impact:labelList(p.impact,0)}:{}),...(references?{references}:{})};
   }
   if(x.execution!==undefined){
    if((t.route!=='server'&&execution!=='isolated_transport')||(!proposalOracle&&!checks.some(c=>c.path==='answer.proposal'&&c.op==='absent'))||x.execution==='isolated_revision'&&(proposalOracle||dependencySelection||sectionSelections||rowSelections||calendarOracle))invalid();
   }else if(checks.some(c=>c.path.startsWith('answer.proposal.')||c.path==='answer.proposal'&&c.op!=='absent'))invalid();
   if(t.status==='completed'&&!checks.some(c=>c.path.startsWith('answer.')&&c.op!=='absent'&&c.path!=='answer.mode'))invalid();
   return {text:t.text,status:String(t.status),route:t.route as RouteExpectation,checks,...(revisionMutation?{revisionMutation}:{}),...(t.revisionQuery==='period_only'?{revisionQuery:'period_only' as const}:{}),...(selection?{selection}:{}),...(dependencySelection?{dependencySelection}:{}),...(sectionSelections?{sectionSelections}:{}),...(rowSelections?{rowSelections}:{}),...(calendarOracle?{calendarOracle}:{}),...(proposalOracle?{proposalOracle}:{}),...(t.transportFault==='timeout'||t.transportFault==='unavailable'?{transportFault:t.transportFault}:{}),...(t.replayFault===true?{replayFault:true as const}:{})};
  });
  if(execution==='isolated_revision'&&turns.filter(t=>t.revisionMutation).length>1)invalid();
  return {id,links,variant:s.variant as Variant,turns};
 });
 unique(scenarios.map(s=>s.id));
 if(x.corpus==='independent_holdout'&&execution!==undefined&&scenarios.length!==1)invalid();
 if(execution==='isolated_transport'&&(!scenarios[0]?.turns[0]?.transportFault||!scenarios[0].turns.some(t=>t.replayFault)))invalid();
 if(scenarios.reduce((n,s)=>n+s.turns.length,0)>128)invalid();
 return {version:x.version,id:str(x.id,idPattern),dataSet:x.dataSet,corpus:x.corpus,...(execution?{execution}:{}),scenarios,sha256:createHash('sha256').update(bytes).digest('hex')};
}
/** Select complete scenarios, preserving context and original immutable fixture hash.
 * Never select an isolated follow-up or silently skip an unknown ID. */
export function selectAcceptanceScenarios(fixture:AcceptanceFixture,ids?:readonly string[]):AcceptanceFixture{
 if(!ids)return fixture;
 if(!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!fixture.scenarios.some(s=>s.id===id)))throw Error('ACCEPTANCE_SCENARIO_SELECTION_INVALID');
 return {...fixture,scenarios:fixture.scenarios.filter(s=>ids.includes(s.id))};
}
export function acceptanceReleaseEvidence(runnerSha:unknown,activeSha:unknown){
 const sha=/^[a-f0-9]{40}$/u;
 if(typeof runnerSha!=='string'||typeof activeSha!=='string'||!sha.test(runnerSha)||!sha.test(activeSha))throw Error('ACCEPTANCE_VERIFIED_WRAPPER_REQUIRED');
 return {runnerSha,deployedSha:activeSha,deploymentVerification:'WRAPPER_PRECHECK_PASSED_POSTCHECK_REQUIRED' as const};
}
export async function acceptanceFixtureCases(fixture:AcceptanceFixture,create:(title:string)=>Promise<LiveChat>):Promise<FixtureLiveCase[]>{
 const out:FixtureLiveCase[]=[];
 for(const scenario of fixture.scenarios){
  const chat=await create('Автопроверка: '+fixture.id+' / '+scenario.id);
  for(const [i,expected] of scenario.turns.entries()){
   out.push({name:scenario.id+'-t'+String(i+1).padStart(2,'0'),chat,text:expected.text,independent:i===0,
    route:expected.route==='server'?'local':expected.route==='any_safe'?undefined:'model',
    check:answer=>evaluateChecks({answer},expected.checks.filter(c=>c.path.startsWith('answer.')),{duration:durationTurn(scenario.id,i+1,expected)}).length===0,
    acceptance:{scenario:scenario.id,links:scenario.links,variant:scenario.variant,turn:i+1,expected}});
  }
 }
 return out;
}
import {isDeepStrictEqual} from 'node:util';
export function acceptanceValueAt(root:unknown,path:string){
 let v=root;for(const part of path.split('.')){
  if(!v||typeof v!=='object'||!Object.hasOwn(v,part))return undefined;
  v=(v as Record<string,unknown>)[part];
 }return v;
}
function pointValuesMatch(actual:unknown,value:unknown,ordered=false){
 const {metric,values}=value as {metric:string;values:string[]};
 if(!Array.isArray(actual))return false;
 const amounts=actual.map(row=>acceptanceValueAt(row,'values.'+metric));
 return amounts.every(n=>typeof n==='string')&&(ordered?isDeepStrictEqual(amounts,values):isDeepStrictEqual([...amounts].sort(),[...values].sort()));
}
function durationTurn(name:string,turn:number,t:Turn){return name==='open-concept-pending-loan'&&turn===2&&t.text==='Что такое дюрация облигации?';}
export function evaluateChecks(response:unknown,checks:readonly Check[],options:{orderedPointValues?:boolean;duration?:boolean}={}){
 return checks.flatMap(c=>{
  const actual=acceptanceValueAt(response,c.path);
  const ok=c.op==='absent'?actual===undefined:c.op==='length'?Array.isArray(actual)&&actual.length===c.value:c.op==='contains'?typeof actual==='string'&&actual.includes(c.value as string):c.op==='point_values'?pointValuesMatch(actual,c.value,options.orderedPointValues):isDeepStrictEqual(actual,c.value);
  // Only test IDs/path/operation are exported automatically; expected and
  // actual contents remain in protected synthetic fixture/manual inspection.
  const equivalent=!ok&&options.duration===true&&c.id==='sensitivity'&&c.op==='contains'&&c.path==='answer.text'&&c.value==='доходности'&&durationSensitivity(actual);
  return ok||equivalent?[]:[{check:c.id,path:c.path,op:c.op}];
 });
}
/** A route is observed only when journal phases, actual billed identities
 * and receipt counts agree. A planned route is not an observed dispatch. */
export function observedAcceptanceRoute(receipt:any):RouteClass|'weak_recovery_proof'|'weak_recovery_review'|'unclassified'{
 const t=receipt?.timings,calls=t?.calls,billing=receipt?.billing;
 if(!Array.isArray(calls)||!Array.isArray(billing)||!Number.isSafeInteger(Number(receipt.calls))||calls.length!==Number(receipt.calls)||billing.length!==calls.length)return 'unclassified';
 try{if(BigInt(receipt.heldAtoms)!==0n)return 'unclassified';}catch{return 'unclassified';}
 const w=cloudOssModel,s=deepSeekStrongPilotProfile.model;
 if(!calls.every((c:any,i:number)=>c.reserved===true&&billing[i]?.slot==='assistant_'+i&&billing[i]?.state==='settled'&&billing[i]?.model===c.model&&billing[i]?.reportedModel===c.model))return 'unclassified';
 const trace=calls.map((c:any)=>c.phase+':'+c.model).join(',');
 const weak='understand:'+w,review='check_changes:'+w,strong='understand:'+s,strongReview='check_changes:'+s;
 if(!trace&&t.route==='server')return 'server';
 if(t.route==='primary'&&!t.routeReason){
  if(trace===weak&&t.reviewDecision==='server_proof')return 'weak_one';
  if(trace===weak+','+review)return 'weak_review';
 }
 if(t.route==='primary'&&['weak_invalid_interpretation','weak_truncation','weak_semantic_contradiction'].includes(t.routeReason)){
  if(trace===weak+','+weak&&t.reviewDecision==='server_proof')return 'weak_recovery_proof';
  if(t.routeReason!=='weak_semantic_contradiction'&&trace===weak+','+weak+','+review&&t.reviewDecision==='model_review')return 'weak_recovery_review';
 }
 if(t.route==='strong_direct'&&t.routeReason==='complex_scope'){
  if(trace===strong&&t.reviewDecision==='server_proof')return 'strong_direct';
  if(trace===strong+','+review)return 'strong_direct_review';
 }
 if(t.route==='strong_escalated'){
  if(t.routeReason==='invalid_review'&&trace===weak+','+review+','+strongReview)return 'recovery_invalid_review';
  if(trace===weak+','+strong&&t.reviewDecision==='server_proof'||trace===weak+','+strong+','+review){
   if(t.routeReason==='confirmed_truncation')return 'recovery_truncation';
   if(t.routeReason==='invalid_interpretation')return 'recovery_invalid_interpretation';
   if(t.routeReason==='semantic_contradiction'&&trace===weak+','+strong)return 'recovery_semantic';
  }
 }
 return 'unclassified';
}
export function fixtureRouteMatches(expected:RouteExpectation,actual:ReturnType<typeof observedAcceptanceRoute>){
 return actual!=='unclassified'&&actual!=='weak_recovery_proof'&&actual!=='weak_recovery_review'&&requiredRouteClasses.includes(actual)&&(expected===actual||expected==='any_safe'||expected==='weak'&&['weak_one','weak_review'].includes(actual)||expected==='strong'&&(actual.startsWith('strong_')||actual.startsWith('recovery_')));
}
/** Comparative policy is separate from the original mixed-route oracle.
 * A server-designated turn must still be free; all other turns can be solved
 * by an observed server/primary path, with the original answer checks intact. */
export function weakOnlyRouteMatches(expected:RouteExpectation,actual:ReturnType<typeof observedAcceptanceRoute>){
 return ['server','weak_one','weak_review','weak_recovery_proof','weak_recovery_review'].includes(actual)&&(expected!=='server'||actual==='server');
}
export function evaluateFixtureTurn(turn:FixtureTurn,response:any,receipt:any,selection?:readonly number[],sectionSelections?:ReadonlyMap<string,readonly number[]>,rowLabels?:ReadonlyMap<string,number>,calendarAnchor?:string,dependencySelection?:readonly number[]){
 const actualRoute=observedAcceptanceRoute(receipt);
 const checks=evaluateChecks(response,turn.expected.checks,{duration:durationTurn(turn.scenario,turn.turn,turn.expected)});
 if(turn.expected.calendarOracle){
  if(!validOracleDay(calendarAnchor))checks.push({check:'calendar-anchor-missing-or-rolled',path:'answer.query.filter',op:'eq'});
  else{
   const spec=turn.expected.calendarOracle,gold=calendarExpected(spec,calendarAnchor);
   checks.push(...evaluateChecks(response,[
    {id:'calendar-metric',path:'answer.query.metric',op:'eq',value:spec.metric},
    {id:'calendar-from',path:'answer.query.filter.from',op:'eq',value:gold.from},
    {id:'calendar-through',path:'answer.query.filter.through',op:'eq',value:gold.through},
    {id:'calendar-total',path:'answer.analysis.value',op:'eq',value:gold.value}
   ]));
   checks.push(...evaluateChecks(response,calendarAnalysisChecks(spec,gold)));
   if(!selection||!isDeepStrictEqual([...selection].sort((a,b)=>a-b),[...gold.labels].sort((a,b)=>a-b)))checks.push({check:'calendar-selection',path:'answer.query',op:'eq'});
  }
 }
 if(turn.expected.selection!==undefined&&(!selection||!isDeepStrictEqual([...selection].sort((a,b)=>a-b),[...turn.expected.selection].sort((a,b)=>a-b))))checks.push({check:'exact-selection',path:'answer.query',op:'eq'});
 if(turn.expected.dependencySelection!==undefined&&(!dependencySelection||!isDeepStrictEqual([...dependencySelection].sort((a,b)=>a-b),[...turn.expected.dependencySelection].sort((a,b)=>a-b))))checks.push({check:'exact-dependency-selection',path:'answer.text',op:'eq'});
 for(const item of turn.expected.sectionSelections??[]){
  const actual=sectionSelections?.get(item.path);
  if(!actual||!isDeepStrictEqual([...actual].sort((a,b)=>a-b),[...item.labels].sort((a,b)=>a-b)))checks.push({check:'exact-section-selection',path:item.path,op:'eq'});
 }
 for(const item of turn.expected.rowSelections??[]){
  const rows=acceptanceValueAt(response,item.path);
  const actual=Array.isArray(rows)&&rowLabels?rows.map(row=>{const id=acceptanceValueAt(row,'operationId');return typeof id==='string'?rowLabels.get(id)??-1:-1;}):null;
  if(!actual||!isDeepStrictEqual(actual.sort((a,b)=>a-b),[...item.labels].sort((a,b)=>a-b)))checks.push({check:'exact-displayed-rows',path:item.path,op:'eq'});
 }
 return {actualRoute,routeOk:fixtureRouteMatches(turn.expected.route,actualRoute),statusOk:response?.result?.status===turn.expected.status,checks};
}
export function routeObservationSummary(selected:readonly {expected?:string;actual?:ReturnType<typeof observedAcceptanceRoute>;ok:boolean}[],aborted:boolean){
 return Object.fromEntries(requiredRouteClasses.map(route=>{
  const intended=selected.filter(x=>x.expected===route),observed=selected.filter(x=>x.actual===route),passed=observed.filter(x=>x.ok).length;
  const matched=intended.filter(x=>x.actual===route&&x.ok).length;
  const mismatched=intended.filter(x=>x.actual!==undefined&&x.actual!==route).length;
  const missing=intended.filter(x=>x.actual===undefined).length;
  const status=mismatched||observed.some(x=>!x.ok)?'FAIL':missing?(aborted?'BLOCKED':'NOT_OBSERVED'):observed.length?'PASS':intended.length?'NOT_OBSERVED':'NOT_SELECTED';
  return [route,{selected:intended.length,observed:observed.length,passed,matchedExpected:matched,missingExpected:missing,mismatchedExpected:mismatched,status}];
 }));
}
