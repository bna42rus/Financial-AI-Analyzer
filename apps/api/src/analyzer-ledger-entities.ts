import {hasAdditionalAction} from './analyzer-next-clause.ts';
import {runtimeDependencySignal,independentActionClauses,explicitNewTaskBody} from '../../../packages/analyzer/src/next/independent-composition.ts';
/** Source-grounded, positive single-read scopes. The local catalogue never leaves the server.
 * A fuzzy name can produce a question, never a filter. Unconsumed prose is not proof. */
import type {PoolClient} from 'pg';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {dictionaryMerchant} from '../../../packages/finance-core/src/merchant-dictionary.ts';
import {resolveLexeme} from '../../../packages/analyzer/src/next/lexicon.ts';
import {safeText} from '../../../packages/privacy/src/text.ts';
import {intentVersion,parseIntent,type ConditionEdit,type SimpleIntent} from '../../../packages/analyzer/src/next/intent.ts';
import {analyticalReadSpec,explicitMetric,localReportIntent,namedReportFrame} from '../../../packages/analyzer/src/next/local-report.ts';
import {localAnalysisIntent} from '../../../packages/analyzer/src/next/local-analysis.ts';
import {compileTask,type Environment,type State} from '../../../packages/analyzer/src/next/tasks.ts';
import {literalReadFilter} from '../../../packages/analyzer/src/next/read-filters.ts';
import {foldSource,sourceNameIndex,namedSourceSpans} from '../../../packages/analyzer/src/next/source-literals.ts';
import {isExactPeriodLiteral,historicalReadPeriodExpression as periodExpression,periodFacts} from '../../../packages/analyzer/src/next/period.ts';
import {amountMeaning,equivalentAmountBound} from '../../../packages/analyzer/src/next/amount-bound-evidence.ts';
import {isDeepStrictEqual} from 'node:util';
export type ExtraEntities={banks:string[];merchants:string[];overflow:boolean};
export type Role='bank'|'categories'|'accounts'|'counterparties'|'merchant';
type Ref={field:Role;id:string;name:string;label:string;aliases:string[];value:OperationsFilter};
type Directory={rows:Ref[];extras:ExtraEntities};
type Clause={field:Role|'untyped'|'period'|'kind'|'amount';expression:string;child?:true};
type Entry={clause:Clause;ref:Ref};
export type EntityOffer={label:string;reply:string;field:Role;id:string;literal:string;clause:number};
export type EntityChoice={question:string;options:EntityOffer[];request:string;revision:string;access:string;global:number;date:string;until:number;selected:EntityOffer[]};
type Read=Extract<SimpleIntent,{action:'read'}>;
const roles:Role[]=['bank','categories','accounts','counterparties','merchant'];
const ru:Record<Role,string>={bank:'банк',categories:'категория',accounts:'счёт',counterparties:'контрагент',merchant:'продавец'};
import {bankLabel,ownerBankAliases} from '../../../packages/finance-core/src/bank-directory.ts';
const roleLabel=(ref:Ref)=>(ref.field==='categories'&&ref.value.subcategoryIds?'подкатегория':ru[ref.field])+' «'+ref.label+'»';
const clean=(s:string)=>foldSource(s).replace(/^["'](.+)["']$/u,'$1');
const displayable=(s:string)=>{try{return !!s&&s.length<=100&&safeText(s,100)===s&&!/[\n\r{}<>\[\]@]|[\da-f]{8}-[\da-f]{4}-|\d{5,}|(?:^|\s)(?:пароль|токен|password|token)(?:\s|:|$)/iu.test(s);}catch{return false;}};
// Permit a single adjacent-key transposition in a registered amount verb,
// never in a bank/category label, amount, negation, or another condition.
const sumVerbs=(words:string[])=>[...new Set(words.flatMap(w=>[w,...Array.from({length:w.length-1},(_,i)=>w.slice(0,i)+w[i+1]+w[i]+w.slice(i+2))]))];
const incomeVerbs=sumVerbs(['заработал','заработала','заработали','заработано']);
const expenseVerbs=sumVerbs(['потратил','потратила','потратили','потрачено','израсходовано','истрачено']);
const readHead=(legacy:boolean)=>new RegExp('^(?:(?:(?:покажи|посчитай|выведи|найди)'+(legacy?'':',?')+'\\s+)?(?:(расходы|траты|доходы)|сколько (?:я |мы )?('+[...expenseVerbs,...incomeVerbs,'получено дохода',...(legacy?[]:['ушло'])].join('|')+'))\\s+|(посчитай|покажи|выведи)\\s+)','iu');
const legacyHead=readHead(true),head=readHead(false);
export const explicitLedgerMeasure=(q:string)=>{const h=head.exec(q);return !!(h?.[1]||h?.[2]);};
const incomeHead=(h:RegExpExecArray|null)=>!!h&&(/доход/iu.test(h[0])||incomeVerbs.includes(h[2]?.toLowerCase()??''));
// An initial calendar expression and an AND between positive operands are syntax,
// not evidence: segment() still consumes every token and certifies the original date.
const possibleFront=/^((?:За|В|С) [^,;!?\n]{1,100}?)(?:,\s*|\s+)(?=(?:покажи|посчитай|выведи|найди|расходы|доходы|траты)\s)/iu;
export function maybeEntityRead(q:string){q=readEnvelope(q)?.body??q;return q.length<=520&&!/[;\n]/u.test(q)&&(head.test(q)||possibleFront.test(q));}
// Operator-maintained merchant aliases may suggest a name, but a merchant can
// bind only if that exact canonical label also exists among THIS owner's rows.
function catalogMerchantName(s:string){
 const key=clean(s);if(key.length>100)return null;const entry=dictionaryMerchant(key)?.entry;
 return entry&&[entry.name,...entry.forms].some(v=>clean(v)===key)?entry.name:null;
}
export async function extraEntityNames(db:PoolClient,user:string,question:string):Promise<ExtraEntities>{
 const stop=new Set(['мои','покажи','посчитай','расходы','доходы','траты','только','дороже','дешевле','строго','покупки','магазине','магазину','продавца','счету','счете','контрагенту','категории','подкатегории','банку','рубля','рублей','рубль','октябрь','сентябрь','ноябрь','декабрь']);
 const words=[...new Set((clean(question).match(/[\p{L}\p{N}]+/gu)??[]).filter(w=>w.length>=2&&!stop.has(w)&&!/^\d+$/.test(w)))].slice(0,40);
 // Only distinct, owner-scoped effective classifications are read, never statement rows or descriptions.
 // Two-character stems allow local near-match ranking even for a typo at the start of a name.
 const tokens=clean(question).match(/[\p{L}\p{N}-]+/gu)??[];
 const canonical=[...new Set(tokens.slice(0,40).flatMap((_,i)=>[1,2,3].map(n=>catalogMerchantName(tokens.slice(i,i+n).join(' '))).filter((v):v is string=>!!v)))].slice(0,32).map(clean);
 const stems=[...new Set(words.flatMap(w=>[w.slice(0,2),...(w.length>=4?[w.slice(2,4)]:[])]))];
 const merchants=stems.length?(await db.query<{name:string}>(`SELECT DISTINCT semantics#>>'{merchant,value}' AS name FROM finance.transaction
 WHERE user_id=$1 AND merged_into_id IS NULL AND length(semantics#>>'{merchant,value}') BETWEEN 1 AND 100 AND (replace(lower(semantics#>>'{merchant,value}'),'ё','е')=ANY($3::text[]) OR EXISTS
 (SELECT 1 FROM unnest($2::text[]) x WHERE strpos(replace(lower(semantics#>>'{merchant,value}'),'ё','е'),x)>0))
 ORDER BY name LIMIT 257`,[user,stems,canonical])).rows.map(x=>x.name):[];
 const banks=(await db.query<{bank_id:string}>('SELECT DISTINCT bank_id FROM finance.account WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY bank_id LIMIT 101',[user])).rows.map(x=>x.bank_id);
 return {banks:banks.slice(0,100),merchants:merchants.slice(0,256),overflow:merchants.length>256||banks.length>100};
}
/** Fallback for ordinary ledger reads only. Protected recognition paths retain their whole-
 * catalogue gate. Each SQL query is owner-scoped, bounded; partial roles require explicit
 * selection even for an apparently exact hit. A partial lookup never means "no filter". */
export async function boundedLedgerCatalog(db:PoolClient,user:string,question:string){
 const stems=[...new Set((clean(question).match(/[\p{L}\p{N}]+/gu)??[]).filter(w=>w.length>=2).flatMap(w=>[w.slice(0,2),...(w.length>=4?[w.slice(2,4)]:[])]))].slice(0,80);
 const names={accounts:new Set<string>(),categories:new Set<string>(),counterparties:new Set<string>()};
 type Cat=Environment['catalog'];const catalog:Cat={accounts:[],categories:[],counterparties:[]},partial:(keyof Cat)[]=[];
 for(const [field,table,name,extra,where,max] of [
  ['accounts','account','display_name',',analytics_enabled AS "analyticsEnabled"','merged_into_id IS NULL',100],
  ['categories','category','name',',parent_id AS "parentId",role','hidden=false',250],
  ['counterparties','counterparty','name','',"merged_into_id IS NULL AND state='registered'",100],
 ] as const){
  const base=' FROM finance.'+table+' WHERE user_id=$1 AND '+where;
  let rows=(await db.query('SELECT id,'+name+' AS name'+extra+base+' ORDER BY id LIMIT '+(max+1),[user])).rows;
  if(rows.length>max){
   partial.push(field);
   // Prioritize long tokens over common letter pairs so a known exact name doesn't
   // disappear just because another hundred names share its first letter.
   rows=(await db.query('SELECT id,'+name+' AS name'+extra+base+
    " AND EXISTS(SELECT 1 FROM unnest($2::text[]) x WHERE strpos(replace(lower("+name+"),'ё','е'),x)>0)"+
    " ORDER BY (strpos($3,replace(lower("+name+"),'ё','е'))>0) DESC,"+name+",id LIMIT "+max,[user,stems,clean(question)])).rows;
   if(field==='categories'&&rows.length){const parents=(await db.query('SELECT id,name,parent_id AS "parentId",role FROM finance.category WHERE user_id=$1 AND hidden=false AND id=ANY($2::uuid[])',[user,rows.map(r=>r.parentId).filter(Boolean)])).rows;rows=[...new Map([...rows,...parents].map(r=>[r.id,r])).values()];}
  }
  for(const row of rows){if(!displayable(row.name))continue;names[field].add(row.id);(catalog[field] as {id:string;name:string}[]).push(row as {id:string;name:string});}
 }
 return {catalog,exactNames:names,ledgerPartialRoles:partial};
}
function directory(env:Environment,x:ExtraEntities):Directory{
 const rows:Ref[]=[];const add=(field:Role,id:string,name:string,label:string,value:OperationsFilter,aliases:string[]=[])=>{
  if(displayable(name)&&displayable(label))rows.push({field,id,name,label,aliases:[label,name,...aliases].map(clean),value});
 };
 for(const id of x.banks){if(id==='other')continue;const name=bankLabel(id);if(!displayable(name))continue;add('bank',id,name,name,{bankId:id},ownerBankAliases(id));}
 for(const a of env.catalog.accounts)add('accounts',a.id,a.name,a.name,{accountIds:[a.id]});
 for(const c of env.catalog.categories){const p=c.parentId&&env.catalog.categories.find(p=>p.id===c.parentId);if(c.parentId&&!p)continue;
  add('categories',c.id,c.name,p?p.name+' / '+c.name:c.name,p?{categoryIds:[p.id],subcategoryIds:[c.id]}:{categoryIds:[c.id]});}
 for(const c of env.catalog.counterparties)add('counterparties',c.id,c.name,c.name,{counterpartyIds:[c.id]});
 for(const name of x.merchants)add('merchant',name,name,name,{merchant:name,merchantExact:true});
 return {rows,extras:x};
}
/** Hints are not bindings. Only bounded literal mentions from the current owner's
 * directory; in particular a compound OR does not turn these labels into AND filters. */
export function ledgerContextSignal(q:string){return q.length<=2000&&/(?:расход|доход|трат|покупк|операци|истори[ию] платеж|категори)/iu.test(q);}
export function mentionedLedgerNames(env:Environment,x:ExtraEntities){
 const q=' '+foldSource(env.question).replace(/[^\p{L}\p{N}-]+/gu,' ')+' ',rows=directory(env,x).rows,out:{field:Role;label:string}[]=[];
 const includes=(v:string)=>q.includes(' '+clean(v).replace(/[^\p{L}\p{N}-]+/gu,' ').trim()+' ');
 for(const r of rows){
  if(out.length>=16||out.filter(v=>v.field===r.field).length>=4)continue;
  const bankAlias=r.field==='bank'&&(q.match(/[\p{L}]+(?:[-–][\p{L}]+)?/gu)??[]).some(w=>literalReadFilter('bank',w)?.bankId===r.id);
  if(!bankAlias&&!r.aliases.some(a=>a.length>=2&&includes(a)))continue;
  if(!out.some(o=>o.field===r.field&&o.label===r.label))out.push({field:r.field,label:r.label});
 }
 return out;
}
/** Private adapter only: a literal mention yields a labelled *option*, never
 * an assertion that all mentioned entities should be conjoined. Do not select
 * an ambiguous duplicate visible path or expose its internal ID to the model. */
export function mentionedLedgerScopeOptions(env:Environment,x:ExtraEntities){
 const d=directory(env,x),labels=mentionedLedgerNames(env,x);
 // An unquoted abbreviated name following an exclusive selector is only a
 // candidate if it uniquely names an owned category/leaf in the directory.
 // Duplicate words across branches, merchants and banks remain unresolved.
 const fragment=/(?:посмотр(?:и|еть)|учти|покажи) только ([\p{L}-]{3,30})[?!. ]*$/iu.exec(env.question)?.[1];
 if(!labels.length&&fragment){const token=clean(fragment);
  const hits=d.rows.filter(r=>r.aliases.includes(token)||r.field==='categories'&&clean(r.name).split(/[^\p{L}\p{N}-]+/u).includes(token));
  if(hits.length===1)labels.push({field:hits[0]!.field,label:hits[0]!.label});
 }
 return labels.flatMap(o=>{const matches=d.rows.filter(r=>r.field===o.field&&r.label===o.label);
  return matches.length===1?[{...o,filter:structuredClone(matches[0]!.value)}]:[];});
}
type NameCache=Map<string,string|null>;
function exact(r:Ref,s:string,env:Environment,cache:NameCache){
 if(r.aliases.includes(clean(s)))return true;
 if(r.field==='bank')return literalReadFilter('bank',s)?.bankId===r.id;
 if(r.field==='merchant'){
  const key='merchant\0'+s;if(!cache.has(key))cache.set(key,catalogMerchantName(s));
  return clean(cache.get(key)??'')===clean(r.name);
 }
 if(r.field==='categories'){
  const wanted=resolveLexeme('expense_category',clean(s),false),owned=resolveLexeme('expense_category',clean(r.name),false);
  if(wanted.status==='known'&&owned.status==='known'&&wanted.key===owned.key)return true;
 }
 const key=r.field+'\0'+s;let match=cache.get(key);
 if(match===undefined){try{match=env.catalog[r.field][sourceNameIndex(r.field,s,env.question,env.catalog[r.field].map(i=>i.name))]?.id??null;}catch{match=null;}cache.set(key,match);}
 return match===r.id;
}
const marker=/^(?:(?:в|по)\s+(подкатегории|категории|банку|банке|магазину|магазине|контрагенту|сч[её]ту)|на\s+(сч[её]те|карте)|(?:со|с)\s+(сч[её]та|карты)|у\s+(продавца|контрагента)|(?:магазин|продавец|контрагент|категория|подкатегория|банк|сч[её]т)\s*[:=])(?![\p{L}\p{N}_])\s*/iu;
const reserved=/(?:^|\s)(?:за|по|на|от|до|в|у|со|с|и|или|но|без|кроме|только|не|строго|покупки|дороже|дешевле|свыше|ниже|выше|больше|меньше|руб\p{L}*|\d{4})(?=\s|$)|[<>=≥≤!%;?]/iu;
const typedRole=(s:string):Role=>/категори/iu.test(s)?'categories':/банк/iu.test(s)?'bank':/сч[её]т|карт/iu.test(s)?'accounts':/контрагент/iu.test(s)?'counterparties':'merchant';
// A display request is not a financial operand. Only a separate, fully
// consumed sentence giving one scalar display qualifies; keep the original
// text for binding/authority. Any other suffix remains unconsumed.
export function readEnvelope(q:string){
 const clean=q.trim(),reset=explicitNewTaskBody(clean);
 if(reset&&!/^без ии/iu.test(clean))return {body:reset,mode:'reset' as const};
 const c=/^(?:а теперь|теперь),?\s+(?=(?:посчитай|покажи|выведи|найди|сколько|расходы|траты|доходы)\s)/iu.exec(clean);
 return c?{body:clean.slice(c[0].length),mode:'continue' as const}:null;
}
export function scalarDisplayClause(q:string){
 const m=/^([^!?;.\n]+)[.?!]\s+(?:(?:нужна|покажи(?:те)?|выведи(?:те)?)\s+(?:только|лишь)\s+(?:сумм[ау]|итог)(?:\s+(?:за|по)\s+(эту категорию|этой категории))?|(?:ответь(?:те)?|покажи(?:те)?)\s+одним числом|(?:дай|дайте|покажи(?:те)?|выведи(?:те)?|(?:мне\s+)?нужен)\s+(?:итог|ответ)\s+одной суммой)[.!]?$/iu.exec(q.trim());
 return m?{body:m[1]!,requiresCategory:!!m[2]}:null;
}
function segment(q:string,env:Environment,d:Directory,legacy=false){
 const display=legacy?null:scalarDisplayClause(q);
 const raw=(display?.body??q).trim().replace(/[.!?]+$/u,''),front=legacy?null:possibleFront.exec(raw);
 if(front&&!isExactPeriodLiteral(front[1]!,env.date))return null;
 const input=front?raw.slice(front[0].length):raw,h=(legacy?legacyHead:head).exec(input);if(!h)return null;
 const bare=!!h[3],metric=incomeHead(h)?'income':'expenses';
 const words=[...input.slice(h[0].length).matchAll(/«[^»\n]{1,100}»|"[^"\n]{1,100}"|[^\s]+/gu)];
 if(!words.length||words.length>38)return null;
 const sequence:Clause[][]=[];let work=0;
 function walk(i:number,clauses:Clause[],afterAnd=false){
  if(++work>4096||sequence.length>1)return;
  if(i===words.length){if(clauses.some(c=>roles.includes(c.field as Role)||c.field==='untyped'))sequence.push(clauses);return;}
  if(clauses.length>=8)return;
  // A standalone «и» can introduce the next positive role. Never absorb an OR,
  // negation, trailing action, duplicate role or an unrecognised continuation.
  if(!legacy&&/^и$/iu.test(words[i]![0])){
   if(!afterAnd&&clauses.length&&i+1<words.length&&/^(?:в|по|на|у|со|с)$/iu.test(words[i+1]![0]))walk(i+1,clauses,true);
   return;
  }
  for(let j=i;j<Math.min(words.length,i+12);j++){
   const expr=input.slice(h![0].length+words[i]!.index!,h![0].length+words[j]!.index!+words[j]![0].length).replace(/,$/u,'');
   const f=foldSource(expr);let clause:Clause|undefined;
   if(/^(за|в|с) /u.test(f)&&isExactPeriodLiteral(expr,env.date))clause={field:'period',expression:expr};
   else if(amountMeaning(expr,true))clause={field:'amount',expression:expr};
   else if(/^(только )?покупки$/iu.test(expr))clause={field:'kind',expression:expr.match(/покупки$/iu)![0]};
   else{
    const role=marker.exec(expr),prep=/^(?:по|на)\s+/iu.exec(expr),start=role?.[0]??prep?.[0]??(bare&&i===0?'':null);
    if(start===null)continue;const name=expr.slice(start.length).trim();if(!name||name.length>100)continue;
    // A bare registered measure is not an implicit expense category. Explicit role markers
    // and quoted names remain eligible (including a category named after that measure).
    if(!legacy&&bare&&i===0&&!start&&explicitMetric(foldSource(h![0]+name))?.tail==='')continue;
    const field=role?typedRole(start):'untyped';
    if(!role&&/^(?:средним|каждому|периодам|сравнению|времени|категориям|счетам|банкам|дням|месяцам|неделям|магазинам|контрагентам)$/u.test(clean(name)))continue;
    // Unquoted unknown labels never swallow joins, exclusions or qualifiers. An exact owned
    // multiword name containing one of these words needs quotation or an explicit role.
    if(!/^«[^»]+»$|^"[^"]+"$/u.test(name)&&(!/^[\p{L}\p{N} /._–-]+$/u.test(name)||reserved.test(name)||marker.test(name)))continue;
    // Bare opening subjects without a second financial clue must not capture calculator/goal tasks.
    if(!role&&!prep&&!d.rows.some(r=>r.aliases.includes(clean(name)))&&!/\sпо\s+(?:банку|сч[её]ту|категории|контрагенту|магазину|т[ -]?банку|сбербанку|ozon банк)/iu.test(input)&&!d.rows.some(r=>r.aliases.some(a=>distance(clean(name),a)<=1)))continue;
    clause={field,expression:name,...(role&&/подкатегори/iu.test(start)?{child:true as const}:{})};
   }
   if(clause.field!=='untyped'&&clauses.some(c=>c.field===clause!.field))continue;
   walk(j+1,[...clauses,clause]);
  }
 }
 walk(0,front?[{field:'period',expression:front[1]!}]:[]);
 return work<=4096&&sequence.length===1?{bare,clauses:sequence[0]!,display,metric:metric as 'income'|'expenses'}:null;
}
// Outside the closed grammar we do NOT replace the whole interpretation. A separately
// bound, explicitly role-labelled positive operand may still veto a broader fresh read.
// Leave logical alternatives, exclusions and transactions with other actions to their
// existing specialised protocol, rather than flattening them into an intersection.
const rolesPrefix=/(?:^|[\s,])((?:по|в)\s+(?:подкатегории|категории|банку|банке|магазину|магазине|контрагенту|сч[её]ту)|на\s+(?:сч[её]те|карте)|(?:со|с)\s+(?:сч[её]та|карты)|у\s+(?:продавца|контрагента))(?=\s)/giu;
export function ledgerNamedEvidenceSignal(q:string){
 return q.length<=720&&!hasAdditionalAction(foldSource(q))&&!independentActionClauses(q)&&!runtimeDependencySignal(q)&&/(?:сколько|покаж|найди|выведи|потрат|расход|доход|покупк|посчитай)/iu.test(q)&&
  !/(?:^|[^\p{L}])(?:или|вместо|исключи|кроме|без|не|добавь|перенеси|исправь|создай|переименуй|удали|назначь|передай|переведи|перечисли деньги|отправь деньги|сравни|сопоставь)(?=$|[^\p{L}])/iu.test(q)&&
  new RegExp(rolesPrefix.source,'iu').test(q);
}
function declaredEntities(q:string):Clause[]{
 if(!ledgerNamedEvidenceSignal(q))return [];
 const found:Clause[]=[];
 for(const a of q.matchAll(rolesPrefix)){
  if((q.slice(0,a.index!).match(/[«»"“”]/gu)?.length??0)%2)continue;
  const after=q.slice(a.index!+a[0].length).trimStart(),quoted=/^(«[^»\n]{1,100}»|"[^"\n]{1,100}")/u.exec(after);
  const name=quoted?.[0]??after.split(/[,;!?]|[.]$|\s+(?:за|с|в|у|на|по|только|сумм\p{L}*|дороже|дешевле|больше|меньше|выше|ниже|строго|и|от|до)(?=\s|$)/iu)[0]?.trim();
  if(name&&name.length<=100&&(quoted||/^[\p{L}\p{N} -]+$/u.test(name)&&!reserved.test(name)))found.push({field:typedRole(a[1]!),expression:name,...(/подкатегори/iu.test(a[1]!)?{child:true as const}:{})});
 }
 return found;
}
function distance(a:string,b:string){ // bounded edit distance is only a suggestion rank
 if(Math.abs(a.length-b.length)>4||Math.min(a.length,b.length)<3)return 99;
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=0;i<a.length;i++){const next=[i+1];for(let j=0;j<b.length;j++)next.push(Math.min(row[j+1]!+1,next[j]!+1,row[j]!+Number(a[i]!==b[j])));row=next;}
 return row[b.length]!;
}
export type LedgerFact={field:string;quote:string;value?:unknown};
/** Only terminal positive period/amount operands on an explicitly labelled isolated ledger read.
 * No windows inferred inside a quoted label, or inside OR/negative/comparison clauses. */
function partialLiterals(q:string,date:string):Clause[]{
 if(!ledgerNamedEvidenceSignal(q)||/[;\n]/u.test(q))return [];
 const source=q.trim().replace(/[.!?]+$/u,''),masked=source.replace(/«[^»]*»|"[^"]*"|“[^”]*”/gu,v=>' '.repeat(v.length));
 // A date of posting or one side of a comparison is not the global operation period.
 if(/проводк|зачислен|прошл.*нынеш|нынеш.*прошл|кажд\p{L}* (?:период|месяц)|разниц|динамик|сравн|сопостав/iu.test(masked))return [];
 const facts:Clause[]=[];
 const prefix=/^((?:За|В) [^,;]+?)\s+(?=(?:покажи|посчитай|выведи|найди|расходы|доходы)\s)/iu.exec(masked)?.[1];
 const suffix=/(?:^|\s)(за [^,;]+)$/iu.exec(masked)?.[1];
 const periods=[...new Set([prefix,suffix].filter((v):v is string=>!!v&&isExactPeriodLiteral(v,date)))];
 if(periods.length===1){try{const proven=periodFacts(masked,date);if(proven.length===1)facts.push({field:'period',expression:periods[0]!});}catch{/* Multiple incompatible spans are not proof. */}}
 // The price of a single purchase is not a threshold on the sum of a group.
 // Only bind a terminal, explicitly per-operation operand in this partial grammar.
 const operation=/(?:^|[,;]\s*|\sтолько\s+)(покупки|операции|сумма (?:покупки|операции))\s+([^,;]+)$/iu.exec(masked);
 if(operation&&amountMeaning(operation[2]!,true)){
  facts.push({field:'amount',expression:operation[2]!});
  if(/^покупки$/iu.test(operation[1]!))facts.push({field:'kind',expression:operation[1]!});
 }
 return facts;
}
export type ScopePlan={ownMeasure?:true;envelope?:{body:string;mode:'continue'|'reset'};status:'ready';complete:boolean;intent:Read;entries:Entry[];directory:Directory;locked:LedgerFact[];hints:Record<string,unknown>;bindings:NonNullable<Environment['readEntityBindings']>};
export type LookupReason='prior_scope_not_bound'|'no_exact_visible_match'|'multiple_visible_matches'|'incomplete_catalog'|'unclear_combination'|'metric_missing'|'period_year_unresolved';
export type ScopeQuestion={status:'ask';reason:LookupReason;text:string;options:EntityOffer[]};
// An operation owns the grammatical space outside its typed operands. Do not invent
// a global single-read scope for a report or feed a numerator to its denominator.
type OperationBindings={status:'operands';bindings:ScopePlan['bindings']};
export function ledgerOperationFrame(q:string,date:string){
 if(q.length>720||/[\n]/u.test(q))return null;
 const phrase=foldSource(q).replace(/[?!.]+$/u,'').trimEnd(),metric=explicitMetric(phrase);
 // These closed grammars own the WHOLE request and consume no catalogue operands.
 // In particular a quantified ranking is an operation, not a literal category name.
 // A partial/negated/compound question does not gain execution authority here.
 if(analyticalReadSpec(phrase,date)||metric&&(!metric.tail||isExactPeriodLiteral(metric.tail,date)))return 'no_entity_operands' as const;
 return namedReportFrame(phrase,date);
}
export function planLedgerEntities(env:Environment,x:ExtraEntities,selected:EntityOffer[]=[],legacy=false,
 task=legacy?null:ledgerOperationFrame(env.question,env.date)):ScopePlan|ScopeQuestion|OperationBindings|null{
 const frame=!legacy&&!selected.length?readEnvelope(env.question):null;
 if(frame&&!readEnvelope(frame.body)){
  // No arbitrary prefix/suffix removal: the complete inner clause still has to
  // account for all financial conditions, and the original question stays sealed.
  const inner=planLedgerEntities({...env,question:frame.body},x,[],false);
  if(inner?.status==='ready'&&inner.complete)return {...inner,envelope:frame,bindings:{...inner.bindings,question:env.question}};
 }
 if(task==='no_entity_operands')return null;
 const candidate=maybeEntityRead(env.question)&&(!legacy||legacyHead.test(env.question));
 if(!task&&!candidate&&!ledgerNamedEvidenceSignal(env.question))return null;
 const d=directory(env,x),full=candidate&&!task?segment(env.question,env,d,legacy):null,complete=!!full;
 const spans=task?namedSourceSpans(env.question):[];
 const operands=task?.operands.filter((c,i,all)=>all.findIndex(v=>v.field===c.field&&v.expression===c.expression)===i)
  .map(({field,expression})=>({field,expression:spans.find(s=>foldSource(s.text)===expression)?.text??expression}));
 const declared=full||task?[]:declaredEntities(env.question);
 const s:{metric:'income'|'expenses';clauses:Clause[]}=full??{metric:(incomeHead(head.exec(env.question))?'income':'expenses') as 'income'|'expenses',clauses:operands??(declared.length?[...declared,...partialLiterals(env.question,env.date)]:[])};
 if(!s.clauses.length)return null;
 const cache:NameCache=new Map(),entries:Entry[]=[],conditions:ConditionEdit[]=[];
 for(const [index,c] of s.clauses.entries()){
  if(c.field==='amount'||c.field==='period'||c.field==='kind'){conditions.push({field:c.field,op:'set',expression:c.expression});continue;}
  const typed=c.field==='untyped'?null:c.field;
  const pool=d.rows.filter(r=>(!typed||typed===r.field)&&(!c.child||!!r.value.subcategoryIds));
  // Within each candidate role, a literal owner label outranks a dictionary alias.
  // Never use that preference to disambiguate *between* roles (e.g. bank vs store),
  // truncate an incomplete directory, or auto-select an approximate spelling.
  const key=clean(c.expression),literal=legacy?[]:pool.filter(r=>clean(r.name)===key||clean(r.label)===key);
  const preferred=new Set(literal.map(r=>r.field));
  let hits=[...literal,...pool.filter(r=>!preferred.has(r.field)&&exact(r,c.expression,env,cache))];
  const affirmed=selected.find(o=>o.clause===index&&o.literal===c.expression);
  if(affirmed)hits=pool.filter(r=>r.id===affirmed.id&&r.field===affirmed.field&&roleLabel(r)===affirmed.label);
  const partial=x.overflow&&(!typed||typed==='merchant'||typed==='bank')||!!env.ledgerPartialRoles?.some(r=>!typed||typed===r);
  if(hits.length!==1||partial&&!affirmed){
   const ranked=hits.length?hits:pool.map(r=>({r,n:Math.min(...r.aliases.map(a=>distance(clean(c.expression),a)))}))
    .filter(x=>x.n<=Math.min(3,Math.max(1,Math.floor(clean(c.expression).length/3)))).sort((a,b)=>a.n-b.n||a.r.label.localeCompare(b.r.label,'ru')).map(x=>x.r);
   // Never present two indistinguishable labels as if the owner could resolve their IDs.
   // Stable request selector using letters only: browser privacy redaction may mask UUID digit runs.
   const ticket=env.requestId.replaceAll('-','').replace(/[0-9a-f]/gu,c=>String.fromCharCode(97+parseInt(c,16)));
   const options=ranked.filter(r=>ranked.filter(other=>other.field===r.field&&clean(other.label)===clean(r.label)).length===1).slice(0,3).map((r,i)=>({clause:index,literal:c.expression,field:r.field,id:r.id,label:roleLabel(r),reply:'Выбираю вариант '+(i+1)+' · '+ticket}));
   return {status:'ask',reason:partial?'incomplete_catalog':hits.length?'multiple_visible_matches':'no_exact_visible_match',text:(partial?'Не удалось однозначно проверить все совпадения':hits.length?'Подходит несколько записей':'Точного совпадения нет')+' для «'+c.expression.replace(/^(?:«(.+)»|"(.+)")$/u,(_m,a:string|undefined,b:string|undefined)=>a??b??'')+'». '+(options.length?(ranked.length>options.length?'Показаны ближайшие варианты. Выберите запись или укажите точное название в новом вопросе.':'Какую запись использовать?'):'Уточните тип и точное название записи.')+' Без подтверждения условия не изменены.',options};
  }
  const ref=hits[0]!;if(!task&&entries.some(e=>e.ref.field===ref.field))return {status:'ask',reason:'unclear_combination',text:'В запросе несколько значений одной роли. Уточните, как их объединить.',options:[]};
  entries.push({clause:c,ref});conditions.push({field:ref.field,op:'set',expression:c.expression});
 }
 // «Эту категорию» must refer to an actual resolved category. Never let
 // presentation change an account, merchant, group, period or metric.
 if(full?.display?.requiresCategory&&!entries.some(e=>e.ref.field==='categories'))return null;
 let verifiedMetric=s.metric;
 if(full?.bare){
  const first=entries[0]?.ref,category=first?.field==='categories'?env.catalog.categories.find(c=>c.id===first.id):null;
  if(!category||!['income','expense'].includes(category.role))return {status:'ask',reason:'metric_missing',text:'Что нужно посчитать: расходы или доходы? Укажите показатель в запросе.',options:[]};
  verifiedMetric=category.role==='income'?'income':'expenses';
 }
 const bindings={question:env.question,items:entries.map(e=>({field:e.ref.field,expression:e.clause.expression,value:e.ref.value}))};
 if(task)return {status:'operands',bindings};
 const hints:Record<string,unknown>={scope:complete?'complete':'partial',matched:entries.map(e=>({field:e.ref.field,quote:e.clause.expression}))};
 // Optional small dictionaries; private parties and merchants are never bulk exported.
 for(const field of ['categories','bank','accounts'] as const){const xs=d.rows.filter(r=>r.field===field);
  if(xs.length&&xs.length<=8&&!env.ledgerPartialRoles?.some(r=>r===field)&&xs.every(r=>r.label.length<=40&&!/\d/u.test(r.label)))hints[field]=xs.map(r=>r.label);}
 const locked:LedgerFact[]=entries.map(e=>({field:e.ref.field,quote:e.clause.expression,value:e.ref.label}));
 for(const c of s.clauses)if(c.field==='amount'||c.field==='period'||c.field==='kind'){
  let value;try{value=c.field==='amount'?amountMeaning(c.expression,true):c.field==='period'?periodExpression(c.expression,env.question,env.date,env.global.filter):'purchase';}
  catch(err){if(err instanceof TypeError&&err.message==='TASK_PERIOD_YEAR_AMBIGUOUS')return {status:'ask',reason:'period_year_unresolved',text:'Уточните год для периода расчёта.',options:[]};throw err;}
  locked.push({field:c.field,quote:c.expression,value});
 }
 const metricQuote=(full?.bare?entries[0]?.clause.expression:head.exec(env.question)?.[0]?.trim())??'';
 if(metricQuote&&(complete||/^(?:(?:покажи|посчитай|выведи|найди) )?(?:расходы|траты|доходы)$/iu.test(metricQuote))&&
   (complete||!/(?:количеств|сколько раз|число|средн|максим|миним|возврат|поступлен|доход.*расход|расход.*доход)/iu.test(env.question)))locked.push({field:'metric',quote:metricQuote,value:verifiedMetric});
 return {status:'ready',...(complete&&full&&!full.bare?{ownMeasure:true as const}:{}),complete,locked,intent:{version:intentVersion,action:'read',binding:{mode:'new'},presentation:{format:'auto',detail:full?.display?'short':'normal'},parameters:{metric:verifiedMetric,grouping:'none',comparison:'none',conditions,options:{}}},
  entries,directory:d,hints,bindings};
}
/** No inference, no financial read. Compare the entire locally prepared plan with every
 * independent material source operand before selecting the free execution lane. */
export function proveCompleteLedger(plan:ScopePlan,env:Environment,state:State){
 if(!plan.complete||state.pending||state.running||state.failure)return null;
 try{
  // The exact suffix has already been consumed and represented by 'short'.
  // Compile only the attested financial operands so an imperative display
  // instruction is not a second transaction. Keep the original in storage.
  if(plan.bindings.question!==env.question)return null;
  const text=plan.envelope?.body??env.question,display=plan.intent.presentation.detail==='short'&&scalarDisplayClause(text);
  const core=display?display.body:text;
  const compiledEnv={...env,question:core,readEntityBindings:{...plan.bindings,question:core}};
  const c=compileTask(state,compiledEnv,plan.intent),p=c.preparation;
  if(p.status!=='ready'||p.task.kind!=='read')return null;
  const q=p.task.node.query;
  if(q.metric!==plan.intent.parameters.metric||q.grouping!=='none'||q.comparison!=='none')return null;
  const prior=plan.envelope?.mode==='continue'?priorReadFilter(state,env):undefined;
  if(prior===null)return null;
  if(prior){
   // Families are explicit: an upper limit replaces the former lower limit;
   // an omitted bank/leaf/period is never removed just by saying "теперь".
   const has=(k:string)=>k==='amountFrom'||k==='amountThrough'?q.filter.amountThrough!==undefined||q.filter.amountFrom!==undefined:Object.hasOwn(q.filter,k);
   if(Object.keys(prior).some(k=>!has(k)))return null;
  }
  return matchesLockedRead(plan,q)?c:null;
 }catch{return null;}
}
export function priorReadFilter(state:State,env:Environment):OperationsFilter|null|undefined{
 const a=state.agentLast,l=state.localUserTopic,topic=a??l;
 if(!topic)return;
 const old=a?.selection?.filter??(!a&&l?(()=>{const t=state.history.find(v=>v.handle===state.active&&v.requestId===l.requestId);return t?.kind==='read'?t.node.query.filter:undefined;})():undefined);
 if(!old)return;
 if(topic.privateReadsDeclined||topic.dataRevision!==env.dataRevision||topic.accessRevision!==env.accessRevision||topic.globalRevision!==env.global.revision||topic.date!==env.date)return null;
 return structuredClone(old);
}
function matchesLockedRead(plan:ScopePlan,q:Extract<import('../../../packages/analyzer/src/next/tasks.ts').Prepared,{kind:'read'}>['node']['query']){
  const f=q.filter as Record<string,unknown>;
  if(plan.locked.some(fact=>fact.field==='metric'&&q.metric!==fact.value))return false;
  for(const entry of plan.entries)if(!Object.entries(entry.ref.value).every(([k,v])=>isDeepStrictEqual(f[k],v)))return false;
  for(const fact of plan.locked){
   if(fact.field==='period'&&!Object.entries(fact.value as Record<string,string>).every(([k,v])=>f[k]===v))return false;
   if(fact.field==='kind'&&f.kind!==fact.value)return false;
   if(fact.field==='amount'){
    const a=amountMeaning(fact.quote,true);if(!a||f.amountBasis!=='absolute_operation')return false;
    const min=a.kind==='gt'?String(BigInt(a.low)+1n):['gte','eq','range'].includes(a.kind)?a.low:null;
    const max=a.kind==='lt'?String(BigInt(a.low)-1n):['lte','eq'].includes(a.kind)?a.low:a.kind==='range'?a.high:null;
    if(min!=null&&f.amountFrom!==min||max!=null&&f.amountThrough!==max)return false;
   }
  }
  return true;
}
/** Only an independent grammar covering the WHOLE original question can supply
 * the terms absent from a partial entity proof. Recompile it with the owner's
 * bindings; sharing labels alone never licenses broader or invented calculations. */
export function proveSpecializedLedger(plan:ScopePlan,env:Environment,state:State){
 if(plan.complete||state.pending||state.running||state.failure||env.ledgerPartialRoles?.length||
    env.question!==plan.bindings.question||!isDeepStrictEqual(env.readEntityBindings,plan.bindings))return null;
 const analysis=localAnalysisIntent(env.question,state,env.date);
 const metric=explicitMetric(foldSource(env.question).replace(/[?!.]+$/u,'').trimEnd())?.metric;
 const other=!analysis&&metric?localReportIntent(env,state):null;
 // A literal metric can have named scope. Certify the same metric and all of the
 // explicitly bound entity filters; never silently substitute the entity's role.
 const source=analysis??(other?.action==='read'&&other.parameters.metric===metric?other:null);
 if(!source||source.action!=='read'||source.binding.mode!=='new')return null;
 try{
  const verified=bindLedgerRead({relevance:'financial',intent:source},plan,env,state);
  if(!verified)return null;
  const compiled=compileTask(state,env,verified.intent),p=compiled.preparation;
  if(p.status!=='ready'||p.task.kind!=='read'||p.task.parent!==null||!matchesLockedRead(plan,p.task.node.query))return null;
  return {source,intent:verified.intent,compiled,proof:p.task};
 }catch{return null;}
}
/** A received model can use another grammatical case / role, or omit a constraint.
 * Every positive model claim must agree with one and only one *proven* source slot;
 * execution always uses the complete source plan, never the incomplete model plan. */
export function bindLedgerRead(raw:unknown,plan:ScopePlan,env:Environment,state:State,delta=false){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==2||!('relevance'in raw)||raw.relevance!=='financial'||!('intent'in raw))return null;
 let m;try{m=parseIntent(raw.intent);}catch{return null;}
 if(m.action!=='read')return null;
 if(!plan.complete){
  if(m.binding.mode!=='new')throw Error('TASK_READ_SCOPE_CONFLICT');
  if(m.parameters.rowSelection||m.parameters.groupFilter)throw Error('TASK_READ_SCOPE_CONFLICT');
  const lockedMetric=delta?plan.locked.find(f=>f.field==='metric'):null;
  if(lockedMetric&&m.parameters.metric!==null&&m.parameters.metric!==lockedMetric.value)throw Error('TASK_READ_SCOPE_CONFLICT');
  const conditions=m.parameters.conditions.map(c=>({...c})),cache:NameCache=new Map();
  for(const entry of plan.entries){
   const matched=conditions.filter(c=>c.field===entry.ref.field&&c.op==='set'&&(clean(c.expression)===clean(entry.clause.expression)||exact(entry.ref,c.expression,env,cache)));
   if(delta&&matched.length===0&&!conditions.some(c=>c.field===entry.ref.field||c.op==='set'&&clean(c.expression)===clean(entry.clause.expression))){conditions.push({field:entry.ref.field,op:'set',expression:entry.clause.expression});continue;}
   if(matched.length!==1||conditions.filter(c=>c.field===entry.ref.field).length!==1||matched[0]!.op!=='set')throw Error('TASK_READ_SCOPE_CONFLICT');
   matched[0]!.expression=entry.clause.expression;
  }
  if(delta)for(const fact of plan.locked){
   if(fact.field!=='period'&&fact.field!=='amount'&&fact.field!=='kind')continue;
   const supplied=conditions.filter(c=>c.field===fact.field);
   if(supplied.length&&(supplied.length!==1||supplied[0]!.op!=='set'||!(supplied[0]!.expression===fact.quote||fact.field==='amount'&&equivalentAmountBound(supplied[0]!.expression,fact.quote))))throw Error('TASK_READ_SCOPE_CONFLICT');
   if(supplied.length&&supplied[0]!.op==='set')supplied[0]!.expression=fact.quote;
   else conditions.push({field:fact.field,op:'set',expression:fact.quote});
  }
  // The ordinary engine still owns period, numeric, logical and presentation checks.
  return {relevance:'financial' as const,intent:{...m,parameters:{...m.parameters,...(lockedMetric?{metric:plan.intent.parameters.metric}:{}),conditions}}};
 }
 if(m.binding.mode!=='new'||m.parameters.rowSelection||m.parameters.groupFilter||Object.keys(m.parameters.options).length||
   m.parameters.metric!==plan.intent.parameters.metric||m.parameters.comparison!==null&&m.parameters.comparison!=='none'||m.parameters.grouping!==null&&m.parameters.grouping!=='none'||
   m.presentation.format!=='auto'||!['normal','short'].includes(m.presentation.detail))throw Error('TASK_READ_SCOPE_CONFLICT');
 const cache:NameCache=new Map(),seen=new Set<string>();
 for(const e of m.parameters.conditions){
  if(e.op!=='set')throw Error('TASK_READ_SCOPE_CONFLICT');
  if(roles.includes(e.field as Role)){
   const targets=plan.entries.filter(x=>exact(x.ref,e.expression,env,cache)||clean(e.expression)===clean(x.clause.expression));
   if(targets.length!==1||seen.has(targets[0]!.ref.field))throw Error('TASK_READ_SCOPE_CONFLICT');
   if(e.field!==targets[0]!.ref.field&&plan.directory.rows.some(r=>r.field===e.field&&exact(r,e.expression,env,cache)))throw Error('TASK_READ_SCOPE_CONFLICT');
   seen.add(targets[0]!.ref.field);continue;
  }
  const source=plan.intent.parameters.conditions.find(c=>c.field===e.field);
  if(!source||source.op!=='set')throw Error('TASK_READ_SCOPE_CONFLICT');
  if(e.field==='amount'){if(!equivalentAmountBound(e.expression,source.expression))throw Error('TASK_AMOUNT_LITERAL_REQUIRED');}
  else if(e.field==='period'){
   const clone=(expression:string)=>({...plan.intent,parameters:{...plan.intent.parameters,conditions:[{field:'period',op:'set',expression}]}});
   const q=(expression:string)=>{const p=compileTask(state,env,clone(expression)).preparation;return p.status==='ready'&&p.task.kind==='read'?p.task.node.query:null;};
   const actual=q(e.expression);if(!actual||!isDeepStrictEqual(actual,q(source.expression)))throw Error('TASK_READ_SCOPE_CONFLICT');
  }else if(clean(e.expression)!==clean(source.expression))throw Error('TASK_READ_SCOPE_CONFLICT');
 }
 return {relevance:'financial' as const,intent:plan.intent};
}


// Negative evidence ONLY. A positive display name never becomes a read grant;
// partial or ambiguous directories never prove absence. No IDs, other names,
// or permissions are sent. Used only when the existing personal path already
// looked up owner-scoped names and rejected a broader read.
export function blockedLiteralReason(env:Environment):LookupReason|'scope_not_bound'|undefined{
 const q=env.question;
 const matches=[...q.matchAll(/(?:^|[\s,])(?:по|в|на|у)\s+(карте|сч[её]ту|сч[её]те|категории|подкатегории|контрагенту|контрагента)\s+(?:«([^«»"\n]{1,100})»|"([^«»"\n]{1,100})")/giu)];
 if(matches.length!==1||[...q.matchAll(/«[^»\n]*»|"[^"\n]*"/gu)].length!==1)return;
 const [m]=matches,role=typedRole(m![1]!) as 'accounts'|'categories'|'counterparties',lit=m![2]??m![3]!;
 if(!displayable(lit))return 'scope_not_bound';
 if(env.ledgerPartialRoles?.includes(role))return 'incomplete_catalog';
 const valid=env.catalog[role].filter(r=>displayable(r.name)&&(!('analyticsEnabled' in r)||r.analyticsEnabled!==false));
 const hits=valid.filter(r=>clean(r.name)===clean(lit));
 return hits.length>1?'multiple_visible_matches':hits.length?undefined:'no_exact_visible_match';
}
