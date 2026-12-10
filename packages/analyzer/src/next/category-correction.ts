/** Correction is a change of one read condition, not a catalog mutation.
 * A short duplicate name cannot select a different ID by order. */
import {foldSource,sourceNameIndex} from './source-literals.ts';
import {canonicalGlobal} from './financial-equality.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {Environment,State} from './tasks.ts';
import {sanitizeText} from '../../../privacy/src/text.ts';
type Correction={intent:SimpleIntent}|{clarification:string};
export function categoryCorrection(question:string,state:State,env:Environment):Correction|null{
 if(state.running||state.pending||state.failure)return null;
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const m=/^(?:(?:я )?говорил(?:а)? про другую категорию|(?:я )?имел(?:а)? в виду (?:другую )?категорию|выбери другую категорию|не та категория,? нужна категория) (?:"([^"\r\n]{1,160})"|([^"\r\n]{1,160}))$/u.exec(q);
 if(!m)return null;
 const name=(m[1]??m[2]!).trim();
 const previous=state.history.find(t=>t.handle===state.active);
 if(previous?.kind!=='read'||previous.dataRevision!==env.dataRevision||canonicalGlobal(previous.node.global)!==canonicalGlobal(env.global))
  return {clarification:'Предыдущая выборка недоступна или её условия изменились. Повторите исходный отчёт и укажите полный путь категории.'};
 const cats=env.catalog.categories;
 const path=(c:typeof cats[number])=>c.parentId?(cats.find(p=>p.id===c.parentId)?.name??'')+' / '+c.name:c.name;
 const matches=cats.filter(c=>foldSource(name.includes('/')?path(c):c.name)===name);
 if(matches.length!==1)return {clarification:matches.length?'Есть несколько категорий с таким названием: '+matches.slice(0,12).map(c=>sanitizeText(path(c))).join('; ')+'. Укажите полный путь категории. Другую категорию автоматически не выбираю.':'Категория не найдена. Укажите её точное название или полный путь. Новую категорию не создаю.'};
 const names=cats.map(c=>name.includes('/')?path(c):c.name);
 try{sourceNameIndex('categories',name,question,names);}catch{return {clarification:'Не удалось однозначно связать название с существующей категорией. Укажите полный путь категории.'};}
 return {intent:{version:intentVersion,action:'read',binding:{mode:'continue',conditions:'pin'},presentation:{format:'auto',detail:'normal'},parameters:{metric:null,grouping:null,comparison:null,conditions:[{field:'categories',op:'set',expression:name}],options:{}}}};
}
