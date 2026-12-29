// The model selects a financial predicate. Its subject, quantifier, unit and
// numerical value all come from the same authorized fact, not adjacent prose.
import {provenRelation} from './scenarios.ts';
import {meaning,reserveCoverage,type AgentFact} from './facts.ts';
import {agentVersion,parseAgentAction,type AgentAction,type AgentActionScope} from './contracts.ts';
import {isIntakeForm,unsupportedFormula} from './writer-policy.ts';
type O=Record<string,unknown>;
type Block=Extract<AgentAction,{kind:'finish'}>['blocks'][number];
export type ClaimIssue={code:string;path:string};
const object=(o:unknown):o is O=>!!o&&typeof o==='object'&&!Array.isArray(o)&&[null,Object.prototype].includes(Object.getPrototypeOf(o));
const check=(b:unknown,c:string)=>{if(!b)throw new TypeError(c);};
const only=(o:O,ks:string[])=>Object.keys(o).every(k=>ks.includes(k));
const frameNames=['reported','spending','mean','minimum','maximum','available','target','scenario','share','source'] as const;
type Frame=typeof frameNames[number];
export function permittedFrames(f:AgentFact,dated:(s:string)=>boolean=()=>false,get?:(r:string)=>AgentFact,date?:string):Frame[]{
 const result:Frame[]=['reported'],m=meaning(f);
 if(f.direction==='expense'&&f.sourceKind==='ledger'&&m==='flow'&&f.method==='group_sum'&&f.unit==='money'&&f.period&&f.wholeRef)result.push('spending');
 for(const k of ['mean','minimum','maximum'] as const)if(f.method===k)result.push(k);
 if((m==='stock'||m==='reserve_stock')&&f.unit==='money'&&f.coverage==='exact'&&['ledger','user'].includes(f.sourceKind)&&!!date&&(f.reserveBasis?.asOf===date||f.period?.from===date&&f.period.through===date))result.push('available');
 if(m==='reserve_target'||m==='goal')result.push('target');
 if(f.coverage==='conditional'&&['calculation','assumption','public'].includes(f.sourceKind))result.push('scenario');
 if(f.sourceKind==='calculation'&&f.method==='ratio'&&f.unit==='percent'&&f.dependencies.length===2&&get&&get(f.dependencies[0]!).wholeRef===f.dependencies[1]&&get(f.dependencies[1]!).method==='sum')result.push('share');
 if(f.sourceKind==='public'&&f.sourceRefs.length&&f.sourceRefs.every(dated))result.push('source');
 return result;
}
const fold=(s:string)=>s.toLocaleLowerCase('ru').replace(/ё/gu,'е').replace(/[\s\u202f]+/gu,' ').replace(/[«»"]/gu,'').replace(/[.!]$/u,'').trim();
function frameText(f:AgentFact,frame:Frame){
 const prefix=frame==='mean'?'Среднее ('+f.label+'): ':frame==='minimum'?'Наблюдаемый минимум ('+f.label+'): ':frame==='maximum'?'Наблюдаемый максимум ('+f.label+'): ':frame==='spending'?'По учтённым операциям на «'+f.label+'» ушло ':frame==='available'?'Подтверждённый остаток ('+f.label+'): ':frame==='target'?'Целевой ориентир ('+f.label+'): ':frame==='scenario'?'При указанных условиях, '+f.label+': ':frame==='share'?f.label+': ':frame==='source'?'По проверенному источнику, '+f.label+': ':f.label+': ';
 return {prefix,token:'{'+f.ref+'}',suffix:'.'};
}
const boundaries={
 period_not_position:'Нет: движение денег за период само по себе не показывает остаток на дату. Для этого нужен исходный остаток и все движения или сверенный баланс.',
 partial_not_complete:'Вывод относится к учтённым операциям. Полнота личных данных не подтверждена.',
 scenario_not_actual:'Это условный сценарий, а не наблюдаемый или гарантированный результат.'
} as const;
export type Boundary=keyof typeof boundaries;
export function claimBoundaries(facts:readonly AgentFact[],concept:boolean){
 const b:Boundary[]=[];
 if(concept||facts.some(f=>meaning(f)==='reserve_target')&&facts.some(f=>meaning(f)==='flow'))b.push('period_not_position');
 if(facts.some(f=>f.coverage==='partial'||f.coverage==='unknown'))b.push('partial_not_complete');
 if(facts.some(f=>f.coverage==='conditional'))b.push('scenario_not_actual');return b;
}
export type ClaimRelation={id:string;kind:'part_of'|'compare'|'reserve_coverage'|'applied';left:string;right:string};
// Only server-established edges are selectable. Equality of scalar values or
// coincident dates/currency alone never issues a relation.
export function claimRelations(facts:readonly AgentFact[],date:string,changes:readonly {before:string;current:string}[]=[]):ClaimRelation[]{
 const out:ClaimRelation[]=[];
 const add=(kind:ClaimRelation['kind'],l:string,r:string)=>{if(out.length<24)out.push({id:'rel'+(out.length+1),kind,left:l,right:r});};
 const read=(r:string)=>facts.find(f=>f.ref===r);
 for(const ch of changes){const b=read(ch.before),v=read(ch.current);if(b&&v&&b.unit===v.unit&&meaning(b)===meaning(v))add('applied',b.ref,v.ref);}
 const coverage=reserveCoverage(facts,date);
 if(coverage!=='unknown'){
  const source=facts.find(f=>meaning(f)==='reserve_stock'&&f.reserveBasis?.asOf===date),target=facts.find(f=>meaning(f)==='reserve_target'&&f.reserveBasis?.asOf===date);
  if(source&&target)add('reserve_coverage',source.ref,target.ref);
 }
 for(const f of facts){const total=f.wholeRef&&read(f.wholeRef);if(total&&provenRelation(f,total,'ratio'))add('part_of',f.ref,total.ref);}
 for(let i=0;i<facts.length&&out.length<24;i++)for(let j=i+1;j<facts.length&&out.length<24;j++){
  const l=facts[i]!,r=facts[j]!;if(provenRelation(l,r,'difference'))add('compare',l.ref,r.ref);
 }
 return out;
}
type TrustedSegments=Block['segments'];
const relationText=(r:ClaimRelation,left:AgentFact,right:AgentFact):TrustedSegments=>{
 const L={factRef:left.ref},R={factRef:right.ref},t=(text:string)=>({text});
 if(r.kind==='applied')return [t('Действующее условие: '),R,t('; до изменения было '),L,t('.')];
 if(r.kind==='part_of')return [t('«'+left.label+'» ('),L,t(') входит в «'+right.label+'» ('),R,t(') за тот же период.')];
 if(r.kind==='reserve_coverage')return [t('Подтверждённый запас на дату сравнения ('),L,t(BigInt(left.value)>=BigInt(right.value)?') покрывает цель (':') меньше цели ('),R,t(').')];
 return [t(left.label+' ('),L,t(') '+(BigInt(left.value)>BigInt(right.value)?'больше':BigInt(left.value)<BigInt(right.value)?'меньше':'равно значению')+' «'+right.label+'» ('),R,t(') при сопоставимых условиях.')];
};
const en=(...v:string[])=>({type:'string',enum:v});
const str={type:'string',minLength:1,maxLength:420};
export function claimsSchema(refs:readonly string[],missing:readonly string[],consultation:boolean,prepared:readonly string[]=[],frames?:ReadonlyMap<string,readonly string[]>,relations:readonly ClaimRelation[]=[],limits:readonly Boundary[]=[]){
 const obj=(p:O,required:string[])=>({type:'object',properties:p,required,additionalProperties:false});
 const after={type:'array',items:{type:'integer',minimum:1,maximum:12},uniqueItems:true,maxItems:8},r=en(...refs);
 const factForms=refs.length?[obj({type:en('fact'),ref:r,after},['type','ref']),...frameNames.flatMap(type=>{
  const available=frames?refs.filter(r=>frames.get(r)?.includes(type)):refs;return available.length?[obj({type:en('fact'),ref:en(...available),as:en(type),after},['type','ref','as'])]:[];
 })]:[];
 const kinds=[...factForms,...(limits.length?[obj({type:en('boundary'),id:en(...limits),after},['type','id'])]:[]),...(relations.length?[obj({type:en('relation'),id:en(...relations.map(r=>r.id)),after},['type','id'])]:[]),
 obj({type:en('answer','recommendation','assumption','limit'),text:str,after},['type','text'])];
 const role=(...v:string[])=>({required:['type'],properties:{type:en(...v)}});
 const must=[{contains:role('fact','relation','boundary','answer')},...(consultation?[{contains:role('recommendation')}]:[])];
 const props={kind:en('finish'),parts:{type:'array',minItems:1,maxItems:12,items:{anyOf:kinds},allOf:must},
 ...(prepared.length&&prepared.every(r=>refs.includes(r))?{show:en('prepared')}:{}),next:{...str,maxLength:200}};
 const ordinary=obj(props,['kind','parts']);
 if(!missing.length)return ordinary;
 const {next:_,...others}=props;
 return {anyOf:[ordinary,obj({...others,ask:obj({field:en(...missing),question:{...str,maxLength:200}},['field','question'])},['kind','parts','ask'])]};
}
export type ClaimScope={limits?:readonly Boundary[];relations?:readonly ClaimRelation[];date?:string;getFact:(ref:string)=>AgentFact;dated:(ref:string)=>boolean;incompatible:(s:string)=>string|undefined;required:readonly string[]};
// Conservative salvage policy for prose when a sibling premise was discarded:
// only retain a standalone information-gathering/conditional planning step.
// No imperative to buy, sell, borrow or reallocate on an invalid premise.
export const independentlyUseful=(s:string)=>/^(?:проверьте|сравните|сопоставьте|сверьте|уточните у|изучите|попросите|обратите внимание|разделите|отделите|посмотрите|планируйте|составьте|начните с проверки|проверить|сравнить|сопоставить)(?:\s|,)/iu.test(s.trim())&&!/(?:поэтому|следовательно|исходя из этого|эту сумму|этот остаток|эту разницу|гарантир|обязательно получите|без риска|точно получите|возьмите|оформите|инвестируйте|переведите|погасите|внесите|отправьте)/iu.test(s);
function textIssue(t:string,c:ClaimScope){
 if(/(?:\{?f[1-9]\d*\}?|ledger\.|calculator\.|analytics\.|scenario\.|sources\.|src[1-9]\d*)/iu.test(t))return 'AGENT_USE_TYPED_CLAIM';
 if(unsupportedFormula(t))return 'AGENT_UNVERIFIED_FORMULA';
 if(isIntakeForm(t))return 'AGENT_OPTIONAL_INTAKE_REMOVED';
 if(/(?:гарантиру(?:ет|ют|ется)|полностью защищен|безусловно получите|потери ограничены)/iu.test(t))return 'AGENT_EXTERNAL_CLAIM_UNPROVEN';
 return c.incompatible(t);
}
// Read a bounded set of complete statements, never delete an offending
// numeral from within a statement. Retained statements cannot depend on a
// rejected one, including through another surviving statement.
export function decodeClaims(raw:O,scope:AgentActionScope,c:ClaimScope){
 check(only(raw,['kind','parts','show','next','ask'])&&raw.kind==='finish'&&Array.isArray(raw.parts)&&raw.parts.length>0&&raw.parts.length<=12,'AGENT_CLAIM_ENVELOPE');
 const usedBoundaries:Boundary[]=[],parts=raw.parts as unknown[],issues:ClaimIssue[]=[],ok=new Set<number>(),dropped=new Set<number>(),decoded:{i:number;b:Block;after:number[];rawText?:string}[]=[];
 const block=(b:Block)=>{parseAgentAction({version:agentVersion,kind:'finish',blocks:[b],sourceRefs:[],unresolved:[],nextSteps:[]},scope);return b;};
 for(let i=0;i<parts.length;i++){
  const p=parts[i];try{
   if(!object(p))throw new TypeError('AGENT_CLAIM_SHAPE');
   const after=p.after??[];if(!Array.isArray(after)||after.length>8||new Set(after).size!==after.length||after.some(x=>!Number.isInteger(x)||x<=0||x>i||!ok.has(x)))throw new TypeError('AGENT_CLAIM_DEPENDENCY');
   let b:Block,rawText:string|undefined;
   if(p.type==='boundary'){
    check(only(p,['type','id','after'])&&typeof p.id==='string'&&c.limits?.includes(p.id as Boundary),'AGENT_BOUNDARY_NOT_ESTABLISHED');
    b={kind:'conclusion',segments:[{text:boundaries[p.id as Boundary]}]};
   }else if(p.type==='relation'){
    check(only(p,['type','id','after'])&&typeof p.id==='string','AGENT_CLAIM_SHAPE');
    const r=c.relations?.find(v=>v.id===p.id);if(!r)throw new TypeError('AGENT_RELATION_NOT_ESTABLISHED');
    b={kind:'explanation',segments:relationText(r,c.getFact(r.left),c.getFact(r.right))};
   }else if(p.type==='fact'){
    check(only(p,['type','ref','as','after'])&&typeof p.ref==='string','AGENT_CLAIM_SHAPE');
    const f=c.getFact(p.ref as string),frame=(p.as??'reported') as Frame;
    check(permittedFrames(f,c.dated,c.getFact,c.date).includes(frame),'AGENT_CLAIM_MEANING_MISMATCH');
    if(frame==='reported')b={kind:'explanation',segments:[{factRef:f.ref}]};
    else{const x=frameText(f,frame);b={kind:'explanation',segments:[{text:x.prefix},{factRef:f.ref},{text:x.suffix}]};}
    // Text in a fact block is generated here and never supplied by the model.
    scope.fact(f.ref);
   }else{
    check(only(p,['type','text','after'])&&['answer','recommendation','assumption','limit'].includes(String(p.type))&&typeof p.text==='string'&&p.text.trim()&&p.text.length<=420,'AGENT_CLAIM_SHAPE');
    rawText=(p.text as string).trim();
    // Optional literal inline slot. Accept a complete, verified statement:
    // unknown subject, negation, changed units or extra inference cannot
    // be silently turned into a true claim. A typed fact needs no wording.
    const ms=[...rawText.matchAll(/\{(f[1-9]\d{0,3})\}/gu)];
    if(ms.length===1&&p.type==='answer'){
     const f=c.getFact(ms[0]![1]!),tok='{'+f.ref+'}',hasSpend=permittedFrames(f,c.dated,c.getFact,c.date).includes('spending');
     const expected=[f.label+': '+tok,...(hasSpend?['На '+f.label+' ушло '+tok,'По учтённым операциям на '+f.label+' ушло '+tok]:[])];
     check(expected.some(v=>fold(v)===fold(rawText!)),'AGENT_CLAIM_MEANING_MISMATCH');
     const off=rawText.indexOf(tok);b={kind:'conclusion',segments:[{text:rawText.slice(0,off)},{factRef:f.ref},...(rawText.slice(off+tok.length)?[{text:rawText.slice(off+tok.length)}]:[])]};
     scope.fact(f.ref);ok.add(i+1);decoded.push({i:i+1,b,after});continue;
    }
    const code=textIssue(rawText,c);if(code)throw new TypeError(code);
    check(p.type!=='answer'||!rawText.endsWith('?'),'AGENT_ANSWER_BEFORE_QUESTION');
    b=block({kind:p.type==='answer'?'conclusion':p.type==='recommendation'?'recommendation':'limitation',segments:[{text:(p.type==='assumption'?'Допущение: ':'')+rawText}]});
   }
   ok.add(i+1);decoded.push({i:i+1,b,after,rawText});
  }catch(e){dropped.add(i+1);issues.push({code:e instanceof Error&&/^[A-Z_0-9]+$/u.test(e.message)?e.message:'AGENT_INVALID_CLAIM',path:'parts['+i+']'});}
 }
 const refs=new Set<string>(),blocks:Block[]=[];let authored=0,prose=0,factual=0;
 for(const x of decoded){
  // If a premise failed, disconnect even undeclared textual dependence.
  // An unrelated independently validated evidence fact may still be shown.
  if(x.after.some(d=>dropped.has(d))||issues.length&&x.rawText&&!independentlyUseful(x.rawText)){
   dropped.add(x.i);issues.push({code:'AGENT_CLAIM_DEPENDENCY_UNPROVEN',path:'parts['+(x.i-1)+']'});continue;
  }
  blocks.push(x.b);authored++;if(x.rawText)prose++;else factual++;
  const item=parts[x.i-1] as O;if(item.type==='boundary')usedBoundaries.push(item.id as Boundary);
  for(const s of x.b.segments)if('factRef'in s)refs.add(s.factRef);
 }
 if(Object.hasOwn(raw,'show')&&(raw.show!=='prepared'||!c.required.length))issues.push({code:'AGENT_PREPARED_NOT_AVAILABLE',path:'show'});
 // The server provides required evidence even if it wasn't explicitly
 // repeated. This is marked separately and never upgrades the model grade.
 let appended=0;for(const ref of c.required)if(!refs.has(ref)){scope.fact(ref);blocks.push({kind:'explanation',segments:[{factRef:ref}]});appended++;}
 check(authored>0,'AGENT_NO_SUPPORTED_CLAIMS');
 if(!blocks.some(b=>b.kind==='conclusion')){
  const first=blocks.find(b=>b.kind==='explanation');
  if(first){first.kind='conclusion';if(first.segments.length===1&&'factRef'in first.segments[0]!)first.segments.unshift({text:c.getFact(first.segments[0].factRef).label+': '});}
  else if(issues.length){blocks.unshift({kind:'conclusion',segments:[{text:'Основной вывод не подтверждён; ниже только независимые шаги для проверки.'}]});appended++;}
  else throw new TypeError('AGENT_CONCLUSION_MISSING');
 }
 let next:string[]=[];let pending:{field:string;question:string}|undefined;
 if(Object.hasOwn(raw,'ask')){
  const a=raw.ask;if(!Object.hasOwn(raw,'next')&&object(a)&&typeof a.field==='string'&&scope.missingField(a.field)&&typeof a.question==='string'&&a.question.length<=200&&a.question.trim()&&only(a,['field','question'])&&!textIssue(a.question,c)&&!/[0-9{}<>]/u.test(a.question)){pending=a as {field:string;question:string};next=[pending.question];}else issues.push({code:'AGENT_INVALID_PENDING',path:'ask'});
 }else if(Object.hasOwn(raw,'next')){
  if(typeof raw.next==='string'&&raw.next.trim()&&raw.next.length<=200&&!textIssue(raw.next,c)&&!/[0-9{}<>]/u.test(raw.next)&&(!issues.length||independentlyUseful(raw.next)))next=[raw.next.trim()];
  else issues.push({code:'AGENT_OPTIONAL_NEXT_REMOVED',path:'next'});
 }
 if(pending)block({kind:'limitation',segments:[{text:pending.question}]});
 const action:Extract<AgentAction,{kind:'finish'}>={kind:'finish',version:agentVersion,blocks,sourceRefs:[],unresolved:[],nextSteps:next};
 return {action,errors:[] as ClaimIssue[],pending,claimMeta:{issues,authored,prose,factual,appended,usedBoundaries}};
}
