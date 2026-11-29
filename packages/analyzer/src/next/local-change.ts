import {intentVersion} from './intent.ts';
import type {Binding,SimpleIntent} from './intent.ts';
import type {AssistantChange} from '../assistant-changes.ts';
import type {State} from './tasks.ts';
import {foldSource} from './source-literals.ts';

function propose(parameters:AssistantChange,binding:Binding={mode:'new'}):SimpleIntent{
 return {version:intentVersion,action:'propose',binding,parameters,presentation:{format:'auto',detail:'normal'}};
}
/** Only explicit, single proposals. Names and comments retain their spelling.
 * The ordinary proposal adapter still validates scope and requires confirmation. */
export function localChangeIntent(question:string,state:State):SimpleIntent|null{
 if(state.running||state.pending||state.failure)return null;
 const source=question.trim().replace(/[.!?]+$/u,'').trimEnd();
 const party=/^создай контрагента «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(party)return propose({kind:'create_counterparty',name:party[1]!});
 const category=/^создай (расходную|доходную) категорию «([^«»\r\n]{1,160})»$/iu.exec(source);
 if(category)return propose({kind:'create_category',name:category[2]!,role:foldSource(category[1]!)==='расходную'?'expense':'income'});
 const active=state.history.find(task=>task.handle===state.active);
 if(active?.kind!=='read')return null;
 const binding={mode:'reference',handle:active.handle,conditions:'pin'} as const;
 const comment=/^добавь этим операциям комментарий «([^«»\r\n]{1,1000})»$/iu.exec(source);
 if(comment)return propose({kind:'answer_operations',patch:{comment:comment[1]!}},binding);
 const phrase=foldSource(source);
 if(phrase==='исключи эти операции из аналитики')return propose({kind:'answer_operations',patch:{inclusion:'exclude'}},binding);
 if(phrase==='включи эти операции в аналитику')return propose({kind:'answer_operations',patch:{inclusion:'include'}},binding);
 if(phrase==='сними исключение с этих операций')return propose({kind:'answer_operations',patch:{inclusion:'default'}},binding);
 return null;
}
