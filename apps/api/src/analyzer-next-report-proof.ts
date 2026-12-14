import {isDeepStrictEqual} from 'node:util';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {resolveLexeme} from '../../../packages/analyzer/src/next/lexicon.ts';
import {isExactPeriodLiteral} from '../../../packages/analyzer/src/next/period.ts';
import {compileTask,PreparationError} from '../../../packages/analyzer/src/next/tasks.ts';
import type {CompiledTask,Environment,ReportRead,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';

type ReadIntent=Extract<Intent,{action:'read'}>;
const defaultPresentation={format:'auto',detail:'normal'} as const;

/** Evidence for coordinated reports with one explicit shared period. The
 * entire source is consumed before narrowing or allowing a proof-only route. */
export function sharedReportEvidence(question:string,date:string){
 const source=foldSource(question).replace(/[.?!]+$/u,'');
 const header=/^(?:(?:мне )?нужны|покажи|сделай|составь) отдельн(?:ые разделы|ую сводку|ые отчеты) по (.+?) (за .+)$/u.exec(source.split(/[.!?]\s+/u)[0]!);
 if(!header)return null;
 const [,list,period]=header;
 if(!list||!period||!isExactPeriodLiteral(period,date))return null;
 const metrics=list.split(/\s*(?:,\s*(?:и\s+)?|\s+и\s+)\s*/u).map(term=>resolveLexeme('metric',term));
 if(metrics.length<2||metrics.length>5||metrics.some(m=>m.status!=='known'))return null;
 const keys=metrics.flatMap(m=>m.status==='known'?[m.key as ReadIntent['parameters']['metric']]:[]);
 if(new Set(keys).size!==keys.length)return null;
 const suffix=source.slice(header[0].length);
 const groupingEvidence=/^[.!?]\s+(?:покажи|выведи) (по (?:категориям|счетам|банкам|магазинам|контрагентам)) (обе выборки|все выборки|обе части|все разделы)(?: за этот период)?$/u.exec(suffix);
 if(suffix&&!groupingEvidence)return null;
 if(groupingEvidence?.[2]?.startsWith('обе ')&&keys.length!==2)return null;
 const grouping=groupingEvidence?resolveLexeme('grouping',groupingEvidence[1]!):null;
 if(grouping&&grouping.status!=='known')return null;
 const groupingKey=((grouping?.status==='known'?grouping.key:null)??'none') as ReadIntent['parameters']['grouping'];
 return {keys,period,grouping:groupingKey};
}

export function sharedReportVerified(state:State,env:Environment,compiled:CompiledTask|null){
 const candidate=compiled?.preparation;
 if(candidate?.status!=='ready'||candidate.task.kind!=='read_report'||candidate.task.parent!==null||
  state.pending||state.running||state.failure||!isDeepStrictEqual(candidate.task.presentation,defaultPresentation))return false;
 const evidence=sharedReportEvidence(env.question,env.date);
 if(!evidence||evidence.keys.length!==candidate.task.queries.length)return false;
 const independentlyResolved:ReportRead[]=[];
 try{
  for(const metric of evidence.keys){
   const section:Intent={version:intentVersion,action:'read',binding:{mode:'new'},presentation:defaultPresentation,
    parameters:{metric,grouping:evidence.grouping,comparison:'none',conditions:[{field:'period',op:'set',expression:evidence.period}],options:{}}};
   const prepared=compileTask(state,env,section).preparation;
   if(prepared.status!=='ready'||prepared.task.kind!=='read')return false;
   independentlyResolved.push({query:prepared.task.node.query,presentation:prepared.task.presentation});
  }
 }catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return false;
  throw error;
 }
 return isDeepStrictEqual(candidate.task.queries,independentlyResolved);
}

/** A closed, completely specified shared-period report needs no model in
 * the weak-only profile. The original source and every compiled read must
 * pass the same independent proof used to admit model-generated reports.
 * No pending task, replay, mutation, extra clause or inferred scope is
 * admitted by this helper. */
export function proveSharedReadReport(state:State,env:Environment){
 if(state.pending||state.running||state.failure)return null;
 const evidence=sharedReportEvidence(env.question,env.date);
 if(!evidence)return null;
 const intent:Intent={version:intentVersion,action:'report',binding:{mode:'new'},presentation:defaultPresentation,
  parameters:{steps:evidence.keys.map((metric,i)=>{
   const section:ReadIntent={version:intentVersion,action:'read',binding:{mode:'new'},presentation:defaultPresentation,
    parameters:{metric,grouping:evidence.grouping,comparison:'none',conditions:[{field:'period',op:'set',expression:evidence.period}],options:{}}};
   return {key:'s'+(i+1),intent:section,after:[],bindings:[]};
  })}};
 try{
  const compiled=compileTask(state,env,intent);
  return sharedReportVerified(state,env,compiled)?{intent:compiled.intent,compiled}:null;
 }catch(error){
  if(error instanceof PreparationError||error instanceof TypeError)return null;
  throw error;
 }
}
