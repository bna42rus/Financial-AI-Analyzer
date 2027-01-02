/** Synthetic M23 diagnostics only. Export the observable public tool choice
 * and operand form, NOT model prose, reasoning, arbitrary strings, raw IDs,
 * original provider envelopes, account data, session state or credentials. */
import {publicToolDirectory} from '../../../packages/analyzer/src/agent/step-menu.ts';
import {calculatorCapabilities} from '../../../packages/analyzer/src/calculators.ts';
const tools=new Set(Object.entries(publicToolDirectory).flatMap(([name,verbs])=>verbs.split(' ').map(verb=>name+'.'+verb)));
const keys=new Set('kind scopeRef quote literal value through from unit period metric category bank merchant account amount op reportClause grouping changes field conditional scenario part section page order window purpose topic product date names view filter sourceEvidence ref left right'.split(' '));
function declared(s:unknown){if(!s||typeof s!=='object')return;const schema=s as {properties?:Record<string,unknown>;items?:unknown;anyOf?:unknown[]};for(const [k,p] of Object.entries(schema.properties??{})){keys.add(k);declared(p);}if(schema.items)declared(schema.items);for(const x of schema.anyOf??[])declared(x);}
for(const c of calculatorCapabilities)declared(c.schema);
const field=/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/u;
const forbidden=/password|secret|token|authoriz|digest|cookie|system|prompt|reasoning|analysis|thought|rationale|content|trace|^text$|email|url|(?:request|user|chat|session|account|owner)id$/iu;
const reserved=new Set('true false deposit loan annuity differentiated fee_tariff_bounded real_return savings_schedule savings_goal goal_term loan_payments expenses income loan_costs loan_principal fees category sum time none month deposit_insurance official_guidance market_reference gt lt gte lte eq range RUB kopecks percent months year money partial compare_own_monthly_capacity three_closed_months end_month start_month summary details native'.split(' '));
function safe(value:unknown,q:string,depth:number):unknown{
 if(depth>4)return '[вложенное поле]';
 if(value===null||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return value;
 if(typeof value==='string'){if(!value||value.length>240||/[\u0000-\u001f\u007f]|https?:\/\/|@/iu.test(value))return '[строка]';
  if(/^(?:f[1-9]\d{0,2}|m[a-f0-9]{16}|s[1-9]\d{0,2}|-?\d{1,14}(?:[.,]\d{1,5})?|\d{4}-\d{2}-\d{2})$/u.test(value)||reserved.has(value))return value;
  if(q.includes(value)&&value.length<=160)return value;return '[строка]';
 }
 if(Array.isArray(value))return value.slice(0,8).map(v=>safe(v,q,depth+1));
 if(value&&typeof value==='object'){const o:Record<string,unknown>={};for(const [k,v] of Object.entries(value).slice(0,20))if(keys.has(k)&&field.test(k)&&!forbidden.test(k)&&k!=='constructor'&&k!=='prototype')o[k]=safe(v,q,depth+1);return o;}
 return '[поле]';
}
export function matrixActionSummary(calls:unknown,question:string){
 return (Array.isArray(calls)?calls:[]).slice(0,3).map((c,i)=>{const v=c?.value;const action=['tools','finish','clarify','derive'].includes(v?.kind)?v.kind:'unavailable_or_other';
  return {step:i,action,...(v?.topicLink==='continue'?{topicLink:'continue'}:{}),...(action==='tools'?{calls:(Array.isArray(v.calls)?v.calls:[]).slice(0,12).map((x:any)=>{const tool=tools.has(x?.tool)?x.tool:'unknown';const args=tool==='unknown'?{}:safe(x.args,question,0);return {tool,args:JSON.stringify(args).length<=1200?args:'[крупные аргументы]'};})}:{}),...(action==='finish'?{parts:(Array.isArray(v.parts)?v.parts:[]).slice(0,12).map((p:any)=>({type:['fact','answer','recommendation','option','assumption','question','boundary'].includes(p?.type)?p.type:'other',...(/^f[1-9]\d{0,2}$/u.test(p?.ref)?{ref:p.ref}:{})}))}:{})};
 });
}
