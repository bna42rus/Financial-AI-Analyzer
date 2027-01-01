import {foldSource,sourceNameIndex} from './source-literals.ts';
import {isExactPeriodLiteral,historicalReadPeriodExpression as periodExpression} from './period.ts';
import type {Environment} from './tasks.ts';
type Period={from?:string;through?:string};
export type CatalogAnalysis=
 |{mode:'party_rename_history';partyId:string;period:Period}
 |{mode:'category_structure';period:Period};
export type ParsedCatalogAnalysis=
 |{mode:'party_rename_history';party:string;period?:string}
 |{mode:'category_structure';period?:string};
export function parseCatalogAnalysis(question:string):ParsedCatalogAnalysis|null{
 const q=foldSource(question).trim().replace(/[.!?]+$/u,'');
 const rename=/^(?:сколько (?:я )?переводил(?:а)?|сравни исходящие переводы|покажи исходящие переводы) контрагенту "([^"\r\n]{1,160})" до и после (?:переименования|изменения (?:его )?имени)(?: ((?:за|с|в) .+))?$/u.exec(q);
 if(rename)return {mode:'party_rename_history',party:rename[1]!,period:rename[2]};
 const structure=/^(?:предложи (?:новую |более удобную )?структуру (?:моих )?категорий|предложи дерево категорий с учетом истории|покажи проект новой структуры категорий|как улучшить мою структуру категорий)(?: ((?:за|с|в) .+))?$/u.exec(q);
 return structure?{mode:'category_structure',period:structure[1]}:null;
}
export function resolveCatalogAnalysis(p:ParsedCatalogAnalysis,env:Environment):CatalogAnalysis{
 let period:Period={};
 if(p.period){if(!isExactPeriodLiteral(p.period,env.date))throw new TypeError('TASK_PERIOD_UNSUPPORTED');period=periodExpression(p.period,p.period,env.date);}
 if(p.mode==='category_structure')return {mode:p.mode,period};
 const party=env.catalog.counterparties[sourceNameIndex('counterparties',p.party,env.question,env.catalog.counterparties.map(c=>c.name))];
 if(!party)throw new TypeError('TASK_ENTITY_MISSING');
 return {mode:p.mode,partyId:party.id,period};
}
