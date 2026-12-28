import {localChangeIntent,sourceDraftProposal} from '../../../packages/analyzer/src/next/local-change.ts';
import {compileTask,type Environment,type State} from '../../../packages/analyzer/src/next/tasks.ts';
import {consultationIntent} from '../../../packages/analyzer/src/agent/context.ts';
/** A standalone mutation belongs to the existing deterministic path. For a
 * consultation plus a separate explicit command, use only a complete clause
 * accepted by the same native resolver. No model-chosen IDs, generic mutation
 * API, quoted commands, conditional examples or implicit write capabilities. */
export function explicitAdvisoryProposal(env:Environment,state:State){
 const q=env.question.trim();if(q.length>2000||/[“”"\x60]/u.test(q)||/(?:если|гипотетически|в случае|не (?:создавай|изменяй|предлагай|делай|трогай)|пример(?:но|а)?[: ]|допустим|предположим|цитирую)/iu.test(q))return null;
 const clauses=q.split(/[;\n]+|[.!?]\s+/u).map(v=>v.trim()).filter(Boolean);
 if(clauses.length!==2||!consultationIntent(clauses[0]!)||/[«»]/u.test(clauses[0]!))return null;
 const cmd=clauses[1]!;if(!/^(?:создай|переименуй|подготовь|добавь|перенеси|отключи|включи|отмени|объедини)\s/iu.test(cmd))return null;
 const intent=sourceDraftProposal(cmd,state)??localChangeIntent(cmd,state,env.catalog);
 if(!intent||intent.action!=='propose')return null;
 const p=compileTask(state,{...env,question:cmd},intent).preparation;
 return p.status==='ready'&&p.task.kind==='proposal'?{change:p.task.change,sourceAnswerId:p.task.sourceAnswerId}:null;
}
