import {boundEncoding,civilDay,rangeKey} from '../../../packages/analyzer/src/agent/parameter-format.ts';
/** A source-declared scope is separate from the user's purpose. The model can
 * select an exact read even when no local grammar owns the requested answer.
 * No transaction rows, balances, identities from model output, global-filter
 * overrides or amount arithmetic enter this interpreter. */
import type {Environment,State} from '../../../packages/analyzer/src/next/tasks.ts';
import {independentReportClauses} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {conceptDialogue} from '../../../packages/analyzer/src/next/concept-dialogue.ts';
import {localLoanTerms} from '../../../packages/analyzer/src/local-plan.ts';
import {datedMeasureOffer} from './analyzer-dated-measure.ts';
import {periodFacts,periodExpression} from '../../../packages/analyzer/src/next/period.ts';
import {readCapability,type Query} from '../../../packages/analyzer/src/registry.ts';
import {isDeepStrictEqual} from 'node:util';
import {amountMeaning} from '../../../packages/analyzer/src/next/amount-bound-evidence.ts';
import {isExactPeriodLiteral,historicalReadPeriodExpression} from '../../../packages/analyzer/src/next/period.ts';
import {conversationPolicy} from '../../../packages/analyzer/src/agent/conversation-policy.ts';
import {priorReadFilter,readEnvelope,scalarDisplayClause,type ExtraEntities,mentionedLedgerScopeOptions} from './analyzer-ledger-entities.ts';
import {foldSource,sourceOccurrences} from '../../../packages/analyzer/src/next/source-literals.ts';
type Selection={query:Query;label:string;exploratory:false};
export type SelectionResult={kind:'off'}|{kind:'unresolved';reason:string}|{kind:'selected';options:Selection[]};
const off={kind:'off'} as const;
const unresolved=(reason:string):SelectionResult=>({kind:'unresolved',reason});
const norm=(x:string)=>foldSource(x).replace(/^«(.*)»$/u,'$1');
/** Whole standalone frame or an explicitly delimited selection, never extract
 * the convenient positive half of "except/or". Free upstream prose is not
 * evidence: accept only an owner-directed operation without constraints, or
 * use the whole original as the filter. The answer still sees the original. */
export function selectorBody(q:string){
 if(q.length>720||/[\n{}<>]/u.test(q.replace(/(?:<=|>=|<|>)(?=\s*\+?\d)/gu,''))||conversationPolicy(q).deny)return;
 const raw=readEnvelope(q)?.body??q.trim(),m=/^(?:(.{1,100}?)\s*[.!?;]\s*)?(?:моя выборка|выборка|фильтры?|условия отбора)\s*:\s*(.+)$/iu.exec(raw);
 if(m){
  if(m[1]&&!/^(?:разбери|проанализируй|сравни|объясни|оцени|проверь|покажи)(?:те)?\s+(?:мои |эти )?(?:траты|расходы|поступления|доходы|операции|платежи|доли|категории)(?: по категориям)?$/iu.test(m[1]))return;
  return m[2]!.trim().replace(/[.!?]$/u,'');
 }
 // A noun phrase like "Сбер; продукты; за октябрь 2026" does not prescribe
 // an action or metric; it merely names what the model can ask to read.
 return raw.replace(/[.!?]$/u,'');
}
export function selectableRead(e:Environment,state:State,x:ExtraEntities,body:string):SelectionResult{
 if(e.ledgerPartialRoles?.length||x.overflow)return unresolved('incomplete_catalog');
 const declared=/выборка|фильтры?\s*:|условия отбора/iu.test(e.question);const mismatch=()=>declared?unresolved('scope_not_bound'):off;
 const parts=body.split(/\s*(?:;|,(?!\d))\s*/u);
 if(parts.length<2||parts.length>8||parts.some(p=>!p||p.length>125))return mismatch();
 const named=mentionedLedgerScopeOptions(e,x);
 const prior=readEnvelope(e.question)?.mode==='continue'?priorReadFilter(state,e):undefined;
 if(prior===null)return unresolved('prior_context_changed');
 const filter:Record<string,unknown>={},used=new Set<string>(),labels:string[]=[];
 let actors=0,period=false,selector=false;
 for(const part of parts){
  const add=(role:string,delta:Record<string,unknown>)=>{
   selector=true;if(used.has(role)||Object.keys(delta).some(k=>Object.hasOwn(filter,k)))return false;
   used.add(role);Object.assign(filter,delta);return true;
  };
  const p=norm(part);
  const bound=amountMeaning(part,true);
  if(bound){
   const a=bound,low=BigInt(a.low),min=['gt','gte','eq','range'].includes(a.kind)?String(low+(a.kind==='gt'?1n:0n)):null,max=['lt','lte','eq','range'].includes(a.kind)?String(a.kind==='range'?BigInt(a.high!):low-(a.kind==='lt'?1n:0n)):null;
   if(max&&BigInt(max)<0n||!add('amount',{amountBasis:'absolute_operation',...(min?{amountFrom:min}:{}),...(max?{amountThrough:max}:{})}))return unresolved('filter_combination_not_bound');
   labels.push(part);continue;
  }
  if(isExactPeriodLiteral(part,e.date)){
   let d;try{d=historicalReadPeriodExpression(part,e.question,e.date,e.global.filter);}catch{return unresolved('period_year_unresolved');}
   if(!d.from||!d.through||!add('period',{from:d.from,through:d.through}))return unresolved('period_year_unresolved');
   period=true;labels.push(d.from+'…'+d.through);continue;
  }
  if(/^(?:только )?покупки$/u.test(p)){if(!add('kind',{kind:'purchase'}))return unresolved('filter_combination_not_bound');continue;}
  const m=/^(?:(банк|категория|подкатегория|счет|магазин|контрагент)\s*[:=]\s*)?(.+)$/u.exec(part.toLowerCase().replace(/ё/gu,'е'))!;
  const role=m[1]?({банк:'bank',категория:'categories',подкатегория:'categories',счет:'accounts',магазин:'merchant',контрагент:'counterparties'} as Record<string,string>)[m[1]]:null;
  const within={...e,question:m[2]!},candidates=mentionedLedgerScopeOptions(within,x).filter(o=>(!role||o.field===role)&&
   (norm(o.label)===norm(m[2]!)||o.field==='bank'&&/^[\p{L}–-]+(?: банк)?$/iu.test(m[2]!))&&named.some(n=>n.field===o.field&&isDeepStrictEqual(n.filter,o.filter)));
  if(candidates.length!==1){if(role)return unresolved(candidates.length?'multiple_visible_matches':'no_exact_visible_match');return mismatch();}
  const only=candidates[0]!;if(m[1]==='подкатегория'&&!only.filter.subcategoryIds)return unresolved('no_exact_visible_match');
  if(!add(only.field,only.filter))return unresolved('filter_combination_not_bound');actors++;labels.push(only.label);
 }
 if(!actors||!period||!selector)return mismatch();
 const g=e.global.filter,merged:Record<string,unknown>={...prior};
 if(used.has('amount')){delete merged.amountFrom;delete merged.amountThrough;}
 if(used.has('categories')&&Object.hasOwn(filter,'categoryIds')&&!Object.hasOwn(filter,'subcategoryIds'))delete merged.subcategoryIds;
 Object.assign(merged,filter);
 for(const [k,v] of Object.entries(g)){
  if(k==='from'||k==='amountFrom'){if(!Object.hasOwn(merged,k)||(k==='from'?String(merged[k])<String(v):BigInt(String(merged[k]))<BigInt(String(v))))merged[k]=v;continue;}
  if(k==='through'||k==='amountThrough'){if(!Object.hasOwn(merged,k)||(k==='through'?String(merged[k])>String(v):BigInt(String(merged[k]))>BigInt(String(v))))merged[k]=v;continue;}
  if(Object.hasOwn(merged,k)&&!isDeepStrictEqual(merged[k],v))return unresolved('active_filter_conflict');merged[k]=v;
 }
 if(String(merged.from)>String(merged.through)||merged.amountThrough!==undefined&&merged.amountFrom!==undefined&&BigInt(String(merged.amountFrom))>BigInt(String(merged.amountThrough)))return unresolved('active_filter_conflict');
 try{const options=(['expenses','income'] as const).map(metric=>({label:[metric==='expenses'?'Расходы':'Доходы',...labels].join(' · '),exploratory:false,query:readCapability.parse({name:'query_finances',metric,grouping:'none',comparison:'none',filter:merged})})).filter(v=>v.label.length<=160) as Selection[];return options.length?{kind:'selected',options}:unresolved('scope_not_bound');}
 catch{return unresolved('scope_not_bound');}
}

/** Deferred alternative when no proved scope handle is available. The model
 * chooses the financial dimensions from verbatim source spans, not a DB ID,
 * mutable period or arbitrary operator. Every unconsumed token must be
 * punctuation/neutral request syntax. Failure returns a reason, never a
 * broader query. This affordance itself exports no catalog and reads no rows. */
type AtomicReadArgs={metric:'expenses'|'income';period:string;bank?:string;category?:string;merchant?:string;account?:string;amount?:string;kind?:string;grouping?:'none'|'category'};
type EvidenceTerm=string|{literal:string;quote:string};
type DatesTerm=EvidenceTerm|{from:string;through:string;quote?:string};
type AmountPredicate={op:'gt'|'gte'|'lt'|'lte'|'eq'|'range';value:string|number;through?:string|number;unit?:string;quote:string};
export type SourceReadArgs=Omit<AtomicReadArgs,'metric'|'period'|'bank'|'category'|'merchant'|'account'|'amount'|'kind'>&{metric:Query['metric'];reportClause?:string;period:DatesTerm;amount?:EvidenceTerm|AmountPredicate}&Partial<Record<'bank'|'category'|'merchant'|'account'|'kind',EvidenceTerm>>;
const literalTerm={type:'string',minLength:1,maxLength:125};
const sourceTerm={anyOf:[literalTerm,{type:'object',properties:{literal:literalTerm,quote:{type:'string',minLength:1,maxLength:300}},required:['literal','quote'],additionalProperties:false}]};
export const sourceReadSchema={type:'object',additionalProperties:false,required:['metric','period'],properties:{
 metric:{type:'string',enum:[...readCapability.metrics]},reportClause:{type:'string',minLength:1,maxLength:420},grouping:{type:'string',enum:['none','category']},
 period:{anyOf:[...sourceTerm.anyOf,{type:'object',additionalProperties:false,properties:{from:literalTerm,through:literalTerm,quote:{type:'string',minLength:1,maxLength:300}},required:['from','through']}]},
 amount:{anyOf:[...sourceTerm.anyOf,{type:'object',properties:{op:{type:'string',enum:['gt','gte','lt','lte','eq','range']},value:literalTerm,through:literalTerm,unit:{type:'string',enum:['RUB','kopecks']},quote:{type:'string',minLength:1,maxLength:300}},required:['op','value','quote'],additionalProperties:false}]},
 ...Object.fromEntries(['bank','category','merchant','account','kind'].map(k=>[k,sourceTerm]))}};
/** Certified independent user clauses. They propose capabilities, never select the answer.
 * A local glossary/calculator must consume each companion clause; anything else remains unresolved. */
export function independentScopeClauses(q:string){
 if(conversationPolicy(q).deny)return [];
 const cs=independentReportClauses(q)??[];
 return cs.filter((c,i)=>cs.indexOf(c)===cs.lastIndexOf(c)&&cs.every((o,j)=>i===j||!!conceptDialogue(o)||!!localLoanTerms(o)));
}
// The input's representation is not the permission: compare resolved civil
// boundaries against ONE independently established interval. Preserve the
// original source literal for later scope/filter checks. An explicit evidence
// quote must still uniquely overlap/contain that actual period in this clause.
function boundPeriod(e:Environment,term:DatesTerm){
 let ps;try{ps=periodFacts(e.question,e.date,e.global.filter);}catch{return;}
 if(ps.length!==1)return;const src=ps[0]!,target=src.period;
 if(!target.from||!target.through||sourceOccurrences(src.source,e.question).length!==1)return;
 const citation=typeof term==='string'?undefined:term.quote;
 if(citation!==undefined&&(sourceOccurrences(citation,e.question).length!==1||
    !(sourceOccurrences(src.source,citation).length===1||sourceOccurrences(citation,src.source).length===1)))return;
 if(citation!==undefined&&!sourceOccurrences(src.source,citation).length){
  try{if(!isExactPeriodLiteral(citation,e.date,e.global.filter))return;const c=periodExpression(citation,citation,e.date,e.global.filter);if(c.from!==target.from||c.through!==target.through)return;}catch{return;}
 }
 let period:{from?:string;through?:string};
 if(typeof term==='object'&&'from'in term){period={from:civilDay(term.from),through:civilDay(term.through)};}
 else{
  const v=(typeof term==='string'?term:term.literal).trim();
  if(v===src.source)return src;
  const range=rangeKey(v)?.split('/');
  if(range){period={from:range[0],through:range[1]};}
  else if(civilDay(v)){period={from:civilDay(v),through:civilDay(v)};}
  else{try{if(!isExactPeriodLiteral(v,e.date,e.global.filter))return;period=periodExpression(v,v,e.date,e.global.filter);}catch{return;}}
 }
 return period.from===target.from&&period.through===target.through?src:undefined;
}
export function fromSourceSelection(e:Environment,state:State,x:ExtraEntities,modelArgs:SourceReadArgs):SelectionResult{
 // Distinguish the evidence clause from the actual lookup operand. Never
 // delete the whole quote from the scope: e.g. 'Сбер кроме продуктов' must
 // still prove the exclusion even if the model extracts just the bank.
 // A quoted substring is not authority. Accept a subrequest only when it is
 // an entire independent clause and every other clause is an independently
 // closed, non-private glossary or calculation. Unknown exclusions, alternatives,
 // nested quotes, personal scenarios and unexplained prose are never dropped.
 if(conversationPolicy(e.question).deny||e.ledgerPartialRoles?.length||x.overflow)return unresolved('scope_not_bound');
 if(modelArgs.reportClause){
  const strip=(v:string)=>foldSource(v).replace(/[.!?]+$/u,'').trimEnd(),matches=independentScopeClauses(e.question).filter(c=>strip(c)===strip(modelArgs.reportClause!));
  if(matches.length!==1)return unresolved('independent_scope_not_proved');
  e={...e,question:matches[0]!};
 }
 if(!modelArgs.bank&&!modelArgs.category&&!modelArgs.account&&!modelArgs.merchant){
  if(modelArgs.amount||modelArgs.kind)return unresolved('filter_combination_not_bound');
  if(modelArgs.grouping==='category')return unresolved('grouping_not_bound_to_aggregate_grant');
  const actual=boundPeriod(e,modelArgs.period);if(!actual)return unresolved('period_not_bound');
  const offered=datedMeasureOffer(e,[actual]);if(!offered||offered.query.metric!==modelArgs.metric||mentionedLedgerScopeOptions(e,x).length)return unresolved('explicit_metric_and_scope_required');
  return {kind:'selected',options:[{...offered,query:readCapability.parse({...offered.query,grouping:modelArgs.grouping??'none'})}]};
 }
 if(modelArgs.metric!=='expenses'&&modelArgs.metric!=='income')return unresolved('named_metric_not_supported');
 const actual=boundPeriod(e,modelArgs.period);if(!actual)return unresolved('period_not_bound');
 const args:AtomicReadArgs={metric:modelArgs.metric,period:actual.source,...(modelArgs.grouping?{grouping:modelArgs.grouping}:{})};
 for(const k of ['bank','category','merchant','account','amount','kind'] as const){
  const term=modelArgs[k];if(!term)continue;const v=k==='amount'?(boundEncoding(term)??term):term;
  if(typeof v==='string')args[k]=v;
  else if(v&&'literal'in v&&typeof v.literal==='string'&&typeof v.quote==='string'&&sourceOccurrences(v.quote,e.question).length===1){
   if(sourceOccurrences(v.literal,v.quote).length===1)args[k]=v.literal;
   else if(k==='amount'&&amountMeaning(v.quote,true)&&JSON.stringify(amountMeaning(v.literal,true))===JSON.stringify(amountMeaning(v.quote,true)))args[k]=v.quote;
   else return unresolved('source_literal_not_in_quote');
  }
  else return unresolved('source_literal_not_in_quote');
 }
 const full=readEnvelope(e.question)?.body??e.question,display=scalarDisplayClause(full);
 if(display?.requiresCategory&&!args.category)return unresolved('category_not_bound');
 const src=display?.body??full;
 if(src.length>720||conversationPolicy(e.question).deny||/["«»“”{}\n]/u.test(src))return unresolved('scope_not_bound');
 if(!args.bank&&!args.category&&!args.account&&!args.merchant)return unresolved('named_filter_required');
 let clean=foldSource(src);
 if(!isExactPeriodLiteral(args.period,e.date)||args.amount&&!amountMeaning(args.amount,true)||args.kind&&!/^(?:только )?покупки$/iu.test(args.kind))return unresolved('unbound_source_condition');
 const spans:{at:number;end:number}[]=[],parts:string[]=[];
 // Verify placement/separation as well as presence ("банк" inside another
 // word or an amount inside a quoted name is not an independently usable span).
 for(const k of ['category','bank','merchant','account','period','kind','amount'] as const){
  const v=args[k];if(!v)continue;
  const key=foldSource(v),at=clean.indexOf(key);
  if(at<0||clean.indexOf(key,at+1)>=0||/[\p{L}\p{N}]/u.test(clean[at-1]??' ')||/[\p{L}\p{N}]/u.test(clean[at+key.length]??' ')||/[;,!?\n]/u.test(key.replace(/(?<=\d),(?=\d)/gu,'.')))return unresolved('scope_not_bound');
  if(k==='bank'||k==='category'||k==='account'||k==='merchant'){
   const prefix=clean.slice(0,at).trimEnd().replace(/[:=]$/u,'').trimEnd();
   const written=/(?:^|\s)(банк(?:у|е)?|(?:под)?категори(?:я|ю|и)|магазин(?:у|е)?|счет(?:у|е)?|карт(?:е|а)|продавца)$/u.exec(prefix)?.[1];
   if(written){const role=written.startsWith('банк')?'bank':written.includes('категори')?'category':/счет|карт/u.test(written)?'account':'merchant';if(k!==role)return unresolved('role_conflict');}
   const matches=mentionedLedgerScopeOptions({...e,question:v},x);
   if(matches.length>1&&!written)return unresolved('multiple_visible_matches');
  }
  spans.push({at,end:at+key.length});
  parts.push((({category:'категория: ',bank:'банк: ',merchant:'магазин: ',account:'счет: ',period:'',kind:'',amount:''})[k])+v);
 }
 let rest='';let index=0;for(const {at,end} of spans.sort((a,b)=>a.at-b.at)){if(at<index)return unresolved('filter_combination_not_bound');rest+=clean.slice(index,at)+' ';index=end;}rest+=clean.slice(index);
 // Not a text classifier: unknown syntax is a non-executable tool result.
 // In particular never erase an unrecognised name, source, unit, exclusion,
 // alternative, secondary threshold or amount that the model did not bind.
 const neutral=new Set('а и за в на по через у меня мои моим из операций записям сколько какая какой сумма итог суммой одной одним числом только сумма расходов расход доходы доходов расходы траты потрачено ушло потратил потратила получено поступило посчитай покажи выведи дай пожалуйста покупки банк банку карте счету магазине категорию категории категория нужно нужна интересует разбор интересуют всего получилось объём объем новый запрос теперь итоговая общий период за'.split(' '));
 const tokens=rest.replace(/[.,;!?():–—-]/gu,' ').split(/\s+/u).filter(Boolean);
 if(tokens.some(k=>!neutral.has(k))||!args.kind&&tokens.includes('покупки'))return unresolved('unbound_source_condition');
 if(args.metric==='expenses'&&tokens.some(k=>['доходов','доходы','поступило','получено'].includes(k))||args.metric==='income'&&tokens.some(k=>['расход','расходов','траты','покупки','расходы','потрачено','потратил','потратила','ушло'].includes(k)))return unresolved('metric_conflict');
 const res=selectableRead(e,state,x,parts.join('; '));
 if(res.kind!=='selected')return res.kind==='off'?unresolved('scope_not_bound'):res;
 const rows=res.options.filter(r=>r.query.metric===args.metric).map(r=>({...r,query:readCapability.parse({...r.query,grouping:args.grouping??'none'})}));
 return rows.length===1?{kind:'selected',options:rows}:unresolved('scope_not_bound');
}
