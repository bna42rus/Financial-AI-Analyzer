import {foldSource} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
export type ClassificationDialogRequest={kind:'status'|'start'}|{kind:'scope';from:string;through:string}|{kind:'scope_unresolved'};
/** A complete local command is read-only. Chat never invokes dispatch. */
export function classificationDialogRequest(question:string,date:string):ClassificationDialogRequest|null{
 const q=foldSource(question).trim().replace(/[.!?]+$/u,'').replace(/\s+/gu,' ');
 if(/^(?:что мешает запустить распределение(?: категорий)?|почему (?:не могу|нельзя) распределить категории|доступно ли распределение категорий|покажи статус распределения категорий|можно ли сейчас распределить категории)$/u.test(q))return {kind:'status'};
 const m=/^(?:(?:сам|самостоятельно|пожалуйста) )?(?:распредели|распределить|классифицируй|назначь) (?:(?:мои )?операции по категориям|категории(?: (?:моих )?операций| для (?:моих )?операций)?)(?: (?:сам|самостоятельно))?(?: (?:только )?((?:за|с|в) .+))?$/u.exec(q);
 if(!m)return null;
 if(!m[1])return {kind:'start'};
 if(!isExactPeriodLiteral(m[1],date))return {kind:'scope_unresolved'};
 try{const p=periodExpression(m[1],q,date);return p.from&&p.through?{kind:'scope',from:p.from,through:p.through}:{kind:'scope_unresolved'};}catch{return {kind:'scope_unresolved'};}
}
