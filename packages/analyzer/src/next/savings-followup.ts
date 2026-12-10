import {canonicalFilter,canonicalGlobal} from './financial-equality.ts';
import {localOnlyQuestion} from './local-only.ts';
import {explicitNewTaskBody} from './independent-composition.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {State,Environment,ReadTask} from './tasks.ts';
import type {Query} from '../registry.ts';
import {foldSource} from './source-literals.ts';
import {fullCalendarMonths} from '../../../finance-core/src/monthly-flow-evidence.ts';
export type SavingsFollowup={kind:'explain'|'compare';category?:string};
export function savingsFollowup(question:string):SavingsFollowup|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const explain=/^(?:почему (?:ты )?выбрал (?:эту статью|эту категорию) для сокращения|почему (?:ты )?выбрал категорию "([^"\r\n]{1,160})" для сокращения|объясни основание экономии по категории "([^"\r\n]{1,160})")$/u.exec(q);
 if(explain)return {kind:'explain',...((explain[1]??explain[2])?{category:explain[1]??explain[2]}:{})};
 const compare=/^(?:проверь,? сработал ли (?:прошлый|предыдущий) план экономии через месяц|сравни фактическую экономию с прошлым планом через месяц|проверь экономию по категории "([^"\r\n]{1,160})" через месяц)(?: по категории "([^"\r\n]{1,160})")?$/u.exec(q);
 if(compare&&!(compare[1]&&compare[2]))return {kind:'compare',...((compare[1]??compare[2])?{category:compare[1]??compare[2]}:{})};
 return null;
}
export function nextComparableSavingsMonth(from:string|undefined,through:string|undefined,asOf:string){
 if(!from||!through||fullCalendarMonths({from,through})!==1)return null;
 const start=new Date(from+'T00:00:00Z');start.setUTCMonth(start.getUTCMonth()+1,1);
 const end=new Date(start);end.setUTCMonth(end.getUTCMonth()+1,0);
 const range={from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
 return {...range,complete:range.through<asOf};
}


/** Monetary facts are kept distinct from the user-visible explanation.
 * No observations is null, never a zero expense or a achieved saving. */
export type SavingsReviewBaseline={label:string;filter:Query['filter'];baseMinor:string;plannedMinor:string;reductionPercent:number;operationCount:number|null};
export type SavingsReviewEvidence=
 |{kind:'rationale';baseline:SavingsReviewBaseline}
 |{kind:'comparison';baseline:SavingsReviewBaseline;from:string;through:string;currentBaseMinor:string;actualCount:number;actualMinor:string|null;achievedMinor:string|null;varianceMinor:string|null};
export type SavingsReviewResult={text:string;dependencyIds:string[];clarification:boolean;evidence?:SavingsReviewEvidence};
export type StoredSavingsReview={planHandle:string;request:SavingsFollowup;evidence:SavingsReviewEvidence};

export function localSavingsReviewPlan(env:Environment,state:State){
 if(state.running||state.failure||state.pending&&!explicitNewTaskBody(env.question))return null;
 const text=localOnlyQuestion(env.question)??env.question,fresh=explicitNewTaskBody(text),request=savingsFollowup(fresh??text);
 if(!request)return null;
 const active=fresh===null?state.history.find(t=>t.handle===state.active):undefined;
 const prior=active?.kind==='read'&&active.node.query.options?.purpose==='savings'&&canonicalGlobal(active.node.global)===canonicalGlobal(env.global)?active:null;
 const intent:SimpleIntent={version:intentVersion,action:'savings_review',binding:prior?{mode:'continue',conditions:'pin'}:{mode:'new'},parameters:{requestQuote:env.question},presentation:{format:'auto',detail:'normal'}};
 return {intent,request,prior,parent:prior?.handle??null};
}
const minor=(v:unknown):v is string=>typeof v==='string'&&/^-?(?:0|[1-9]\d{0,30})$/u.test(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function validateSavingsReviewResult(result:SavingsReviewResult,request:SavingsFollowup,prior:ReadTask|null,date:string){
 if(typeof result.text!=='string'||!result.text||result.text.length>30000||typeof result.clarification!=='boolean'||!Array.isArray(result.dependencyIds)||result.dependencyIds.some(id=>typeof id!=='string'))return false;
 if(result.clarification)return result.evidence===undefined&&!result.dependencyIds.length;
 const evidence=result.evidence;
 if(!prior||prior.node.query.options?.purpose!=='savings'||!evidence||evidence.kind!==(request.kind==='explain'?'rationale':'comparison'))return false;
 const b=evidence.baseline;
 if(!b||typeof b.label!=='string'||!b.label||request.category&&foldSource(b.label)!==foldSource(request.category)||!minor(b.baseMinor)||!minor(b.plannedMinor)||BigInt(b.baseMinor)<=0n||!count(b.reductionPercent)||b.reductionPercent>100||
 b.reductionPercent!==(prior.node.query.options.reductionPercent??10)||BigInt(b.plannedMinor)!==(BigInt(b.baseMinor)*BigInt(b.reductionPercent)+50n)/100n||b.operationCount!==null&&!count(b.operationCount))return false;
 // The selected category is backed by the exact prior result, not a label
 // from a model or a fresh query with different filters.
 const points=prior.result.tablePoints??prior.result.points;
 if(points.filter(p=>foldSource(p.label)===foldSource(b.label)&&p.values.expenses===b.baseMinor&&canonicalFilter(p.filter)===canonicalFilter(b.filter)).length!==1)return false;
 if(evidence.kind==='rationale')return result.dependencyIds.length===0;
 const next=nextComparableSavingsMonth(b.filter.from,b.filter.through,date);
 if(!next?.complete||next.from!==evidence.from||next.through!==evidence.through||!minor(evidence.currentBaseMinor)||!count(evidence.actualCount))return false;
 if(evidence.actualCount===0)return evidence.actualMinor===null&&evidence.achievedMinor===null&&evidence.varianceMinor===null;
 if(!minor(evidence.actualMinor)||!minor(evidence.achievedMinor)||!minor(evidence.varianceMinor))return false;
 return BigInt(evidence.achievedMinor)===BigInt(b.baseMinor)-BigInt(evidence.actualMinor)&&BigInt(evidence.varianceMinor)===BigInt(evidence.achievedMinor)-BigInt(b.plannedMinor);
}
