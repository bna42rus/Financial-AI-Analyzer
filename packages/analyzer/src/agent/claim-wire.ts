// The model selects a financial predicate. Its subject, quantifier, unit and
// numerical value all come from the same authorized fact, not adjacent prose.
import {provenRelation} from './scenarios.ts';
import {meaning,reserveCoverage,scenarioFact,type AgentFact} from './facts.ts';
import {agentVersion,validateAgentNarrative,type AgentAction,type AgentActionScope} from './contracts.ts';
import {assertedGuarantee,isIntakeForm,personalIntake,unsupportedFormula,scenarioOverclaim,type SpeechRole} from './writer-policy.ts';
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
 for(const k of ['mean','minimum','maximum'] as const)if(f.method===k&&f.scenarioMonths===undefined)result.push(k);
 if((m==='stock'||m==='reserve_stock')&&f.unit==='money'&&f.coverage==='exact'&&['ledger','user'].includes(f.sourceKind)&&!!date&&(f.reserveBasis?.asOf===date||f.period?.from===date&&f.period.through===date))result.push('available');
 if(m==='reserve_target'||m==='goal')result.push('target');
 if(scenarioFact(f))result.push('scenario');
 if(f.sourceKind==='calculation'&&f.method==='ratio'&&f.unit==='percent'&&f.dependencies.length===2&&get&&get(f.dependencies[0]!).wholeRef===f.dependencies[1]&&get(f.dependencies[1]!).method==='sum')result.push('share');
 if(f.sourceKind==='public'&&f.sourceRefs.length&&f.sourceRefs.every(dated))result.push('source');
 return result;
}
const fold=(s:string)=>s.toLocaleLowerCase('ru').replace(/ё/gu,'е').replace(/[\s\u202f]+/gu,' ').replace(/[«»"]/gu,'').replace(/[.!]$/u,'').trim();
function frameText(f:AgentFact,frame:Frame){
 const prefix=f.statisticInLabel&&frame===f.method?f.label+': ':frame==='mean'?'Среднее ('+f.label+'): ':frame==='minimum'?'Наблюдаемый минимум ('+f.label+'): ':frame==='maximum'?'Наблюдаемый максимум ('+f.label+'): ':frame==='spending'?(f.scopeLabel?.includes(' · ')?'В выбранных операциях сумма по группе «'+f.label+'»: ':'По учтённым операциям на «'+f.label+'» ушло '):frame==='available'?'Подтверждённый остаток ('+f.label+'): ':frame==='target'?'Целевой ориентир ('+f.label+'): ':frame==='scenario'?f.label+': ':frame==='share'?f.label+': ':frame==='source'?'По проверенному источнику, '+f.label+': ':f.label+': ';
 return {prefix,token:'{'+f.ref+'}',suffix:'.'};
}
const boundaries={
 period_not_position:'Движение денег за период само по себе не показывает остаток на дату. Для этого нужен исходный остаток и все движения или сверенный баланс.',
 partial_not_complete:'Вывод относится к учтённым операциям. Полнота личных данных не подтверждена.',
 scenario_not_actual:'Расчёт по заданным условиям.'
} as const;
export type Boundary=keyof typeof boundaries;
export function claimBoundaries(facts:readonly AgentFact[],concept:boolean){
 const b:Boundary[]=[];
 if(concept||facts.some(f=>meaning(f)==='reserve_target')&&facts.some(f=>meaning(f)==='flow'))b.push('period_not_position');
 if(facts.some(f=>f.coverage==='partial'||f.coverage==='unknown'))b.push('partial_not_complete');
 if(facts.some(f=>f.coverage==='conditional'&&f.sourceKind!=='public'))b.push('scenario_not_actual');return b;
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
const str={type:'string',minLength:1,maxLength:2400};
export function claimsSchema(refs:readonly string[],missing:readonly string[],consultation:boolean,prepared:readonly string[]=[],frames?:ReadonlyMap<string,readonly string[]>,relations:readonly ClaimRelation[]=[],limits:readonly Boundary[]=[],scenarioOptions:readonly string[]=[],subjectRefs:readonly string[]=[],citableUserRefs:readonly string[]=[],sourceRefs:readonly string[]=[]){
 const obj=(p:O,required:string[])=>({type:'object',properties:p,required,additionalProperties:false});
 const after={type:'array',items:{type:'integer',minimum:1,maximum:12},uniqueItems:true,maxItems:8},r=en(...refs);
 const factForms=refs.length?[obj({type:en('fact'),ref:r,after},['type','ref']),...frameNames.flatMap(type=>{
  const available=frames?refs.filter(r=>frames.get(r)?.includes(type)):refs;return available.length?[obj({type:en('fact'),ref:en(...available),as:en(type),after},['type','ref','as'])]:[];
 })]:[];
 const options=scenarioOptions.filter(r=>refs.includes(r)&&frames?.get(r)?.includes('scenario'));
 const quantity={type:'integer',minimum:1,maximum:366};
 const procedure=obj({type:en('procedure'),text:str,measure:en('sample_count','days_of_observation','months_of_observation'),from:quantity,through:quantity,after},['type','text','measure','from']);
 const kinds=[procedure,...factForms,...(options.length?[obj({type:en('option'),ref:en(...options),after},['type','ref'])]:[]),...(limits.length?[obj({type:en('boundary'),id:en(...limits),after},['type','id'])]:[]),...(relations.length?[obj({type:en('relation'),id:en(...relations.map(r=>r.id)),after},['type','id'])]:[]),
 obj({type:en('answer','recommendation','assumption','limit'),text:str,after,...(refs.length?{evidence:obj({ref:r},['ref'])}:{})},['type','text'])];
 const props={kind:en('finish'),...(sourceRefs.length?{sourceRefs:{type:'array',maxItems:Math.min(8,sourceRefs.length),uniqueItems:true,items:en(...sourceRefs)}}:{}),parts:{type:'array',minItems:1,maxItems:12,items:{anyOf:kinds}},
 ...(prepared.length&&prepared.every(r=>refs.includes(r))?{show:en('prepared')}:{}),next:{...str,maxLength:200}};
 const ordinary=obj(props,['kind','parts']);
 if(!missing.length)return ordinary;
 const {next:_,...others}=props;
 const literal=obj({field:en(...missing),question:{...str,maxLength:200}},['field','question']);
 // A handle identifies the subject, not a user-facing amount to retype.
 const accepted:unknown[]=[literal];
 if(missing.includes('amount_role')&&subjectRefs.length===1&&refs.includes(subjectRefs[0]!))accepted.push(obj({field:en('amount_role'),subjectRef:en(...subjectRefs)},['field','subjectRef']));
 const other=missing.filter(v=>v!=='amount_role'),citable=citableUserRefs.filter(ref=>refs.includes(ref));
 if(other.length&&citable.length)accepted.push(obj({field:en(...other),subjectRef:en(...citable),question:{...str,maxLength:160}},['field','subjectRef','question']));
 const subjects=accepted.length===1?literal:{anyOf:accepted};
 return {anyOf:[ordinary,obj({...others,ask:subjects},['kind','parts','ask'])]};
}
export type ClaimScope={agency?:boolean;noIntake?:boolean;limits?:readonly Boundary[];relations?:readonly ClaimRelation[];date?:string;getFact:(ref:string)=>AgentFact;dated:(ref:string)=>boolean;incompatible:(s:string)=>string|undefined;required:readonly string[]};
// Never discard an authored clause when attaching evidence. Inline handles are
// mechanically checked and rendered with their authoritative label, not as a bare number.
function segmentsFor(t:string,scope:AgentActionScope,c:ClaimScope):TrustedSegments {
 validateAgentNarrative([t],scope);
 const out:TrustedSegments=[];
 for(const piece of t.split(/(\{f[1-9]\d{0,3}\})/u).filter(Boolean)){
  if(/^\{f[1-9]\d{0,3}\}$/u.test(piece)){
   const r=piece.slice(1,-1);scope.fact(r);const f=c.getFact(r);
   const spend=permittedFrames(f,c.dated,c.getFact,c.date).includes('spending');
   const exact=[f.label+': '+piece,...(spend?['На '+f.label+' ушло '+piece,'По учтённым операциям на '+f.label+' ушло '+piece]:[])].some(v=>fold(v)===fold(t));
   // Named templates may omit a duplicate label; ALL other contexts keep the
   // full issued label. Word choice never invalidates an issued reference.
   if(!exact)out.push({text:'«'+f.label+'» — '});out.push({factRef:r});
  }else for(const text of piece.match(/[\s\S]{1,400}/gu)??[])out.push({text});
 }
 return out;
}
function textIssue(t:string,c:ClaimScope,role:SpeechRole='answer'){
 if(/(?:\{?f[1-9]\d*\}?|ledger\.|calculator\.|analytics\.|scenario\.|sources\.|src[1-9]\d*)/iu.test(t))return 'AGENT_USE_TYPED_CLAIM';
 if(unsupportedFormula(t)&&/[\p{N}%₽]/u.test(t))return 'AGENT_UNVERIFIED_FORMULA';
 // Explicitly asking a person to disclose an input the current task cannot accept
 // is a collection boundary; wording and generic checklists are NOT.
 if(c.noIntake&&personalIntake(t,role))return 'AGENT_OPTIONAL_INTAKE_REMOVED';
 if(assertedGuarantee(t))return 'AGENT_EXTERNAL_CLAIM_UNPROVEN';
 const issue=c.incompatible(t);return issue==='AGENT_CONCEPT_NEEDS_NO_BALANCE'?undefined:issue;
}
// Read a bounded set of complete statements, never delete an offending
// numeral from within a statement. Retained statements cannot depend on a
// rejected one, including through another surviving statement.
export function decodeClaims(raw:O,scope:AgentActionScope,c:ClaimScope){
 check(only(raw,['kind','parts','show','next','ask','sourceRefs'])&&raw.kind==='finish'&&Array.isArray(raw.parts)&&raw.parts.length>0&&raw.parts.length<=12,'AGENT_CLAIM_ENVELOPE');
 check((raw.parts as unknown[]).reduce<number>((n,p)=>n+(object(p)&&typeof p.text==='string'?p.text.length:0),0)<=8000,'AGENT_CLAIM_ENVELOPE');

 const review=new Set<string>();
 const reviewNotes:ClaimIssue[]=[];
 const observe=(t:string,role:SpeechRole,path:string)=>{
  // No result of these diagnostics controls publication, correction or dispatch.
  const possible=[...t.split(/(?<=[.!?;])\s+/u).slice(0,24).map(sentence=>textIssue(sentence,c,role)), /\p{N}/u.test(t)&&'REVIEW_AUTHORED_NUMBER',
   (isIntakeForm(t)||c.noIntake&&personalIntake(t,role))&&'REVIEW_OPTIONAL_INTAKE',unsupportedFormula(t)&&'REVIEW_METHOD_EXPLANATION'];
  for(const v of possible)if(typeof v==='string'&&reviewNotes.length<48&&!reviewNotes.some(n=>n.code===v&&n.path===path)){review.add(v);reviewNotes.push({code:v,path});}
 };
const usedBoundaries:Boundary[]=[],parts=raw.parts as unknown[],issues:ClaimIssue[]=[],ok=new Set<number>(),dropped=new Set<number>(),decoded:{i:number;b:Block;after:number[];rawText?:string}[]=[];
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
   }else if(p.type==='option'){
    check(only(p,['type','ref','after'])&&typeof p.ref==='string','AGENT_CLAIM_SHAPE');const f=c.getFact(p.ref as string);
    check(scenarioFact(f),'AGENT_CLAIM_MEANING_MISMATCH');scope.fact(f.ref);
    b={kind:'recommendation',segments:[{text:'Как один из вариантов: '+f.label+' — '},{factRef:f.ref},{text:'.'}]};
   }else if(p.type==='fact'){
    check(only(p,['type','ref','as','after'])&&typeof p.ref==='string','AGENT_CLAIM_SHAPE');
    const f=c.getFact(p.ref as string),frame=(p.as??'reported') as Frame;
    check(permittedFrames(f,c.dated,c.getFact,c.date).includes(frame),'AGENT_CLAIM_MEANING_MISMATCH');
    if(frame==='reported')b={kind:'explanation',segments:[{factRef:f.ref}]};
    else{const x=frameText(f,frame);b={kind:'explanation',segments:[{text:x.prefix},{factRef:f.ref},{text:x.suffix}]};}
    // Text in a fact block is generated here and never supplied by the model.
    scope.fact(f.ref);
   }else if(p.type==='procedure'){
    check(only(p,['type','text','after','measure','from','through'])&&typeof p.text==='string'&&p.text.trim()&&p.text.length<=2400&&['sample_count','days_of_observation','months_of_observation'].includes(String(p.measure)),'AGENT_CLAIM_SHAPE');
    const lo=p.from,hi=p.through??lo;check(typeof lo==='number'&&typeof hi==='number'&&Number.isInteger(lo)&&Number.isInteger(hi)&&lo>=1&&lo<=hi&&hi<=366,'AGENT_PROCEDURE_RANGE');
    const t=(p.text as string).trim();observe(t,'recommendation','parts['+i+'].text');validateAgentNarrative([t],scope);
    const name=p.measure==='sample_count'?'Число примеров для проверки':p.measure==='days_of_observation'?'Период для сбора данных, дней':'Период для сбора данных, месяцев';
    // The integer cannot be attached to a financial noun, used in a
    // calculation, restored as a user input, or confused with observed history.
    const range=String(lo)+(hi===lo?'':'–'+hi);
    // Free prose is never parsed as a calculator operand. If it already
    // supplies a measure, preserve it without appending a competing number.
    // An uncertain dual representation goes to review, not a paid repair.
    const measureWords=p.measure==='sample_count'?/пример|вариант|способ|выборк/iu:/дн[ея]|день|сут[ко]|недел|месяц|квартал|год|лет/iu;
    const quant=/[0-9]|(?:^|[^а-яё])(?:один|одн[оуа]|дв[ае]|тр[иеё]х?|четыр[её]|пят[ьи]|шест[ьи]|сем[ьи]|восем[ьи]|девят[ьи]|десят[ьи]|несколько)/iu;
    const hasMeasure=measureWords.test(t)&&quant.test(t);
    if(hasMeasure&&reviewNotes.length<48){review.add('REVIEW_PROCEDURE_MEASURE_IN_TEXT');reviewNotes.push({code:'REVIEW_PROCEDURE_MEASURE_IN_TEXT',path:'parts['+i+'].text'});}
    const body=hasMeasure?t:t+(t.match(/[.!?]$/u)?' ':'. ')+name+': '+range+'.';
    b={kind:'recommendation',segments:(body.match(/[\s\S]{1,400}/gu)??[]).map(text=>({text}))};rawText=t;
   }else{
    check(only(p,['type','text','after','evidence'])&&['answer','recommendation','assumption','limit'].includes(String(p.type))&&typeof p.text==='string'&&p.text.trim()&&p.text.length<=2400,'AGENT_CLAIM_SHAPE');
    const role=p.type==='answer'?'conclusion':p.type==='recommendation'?'recommendation':'limitation';
    const reliesOnScenario=[...(object(p.evidence)?[p.evidence]:[]),...after.map((n:number)=>parts[n-1]).filter(x=>object(x)&&['fact','option'].includes(String(x.type)))].some(e=>object(e)&&typeof e.ref==='string'&&scenarioFact(c.getFact(e.ref)));
    const t=(p.text as string).trim();
    observe(t,p.type as SpeechRole,'parts['+i+'].text');
    if(reliesOnScenario&&scenarioOverclaim(t,true))reviewNotes.push({code:'REVIEW_SCENARIO_INTERPRETATION',path:'parts['+i+'].text'});
    const segments=segmentsFor(t,scope,c);if(p.type==='assumption')segments.unshift({text:'Допущение: '});
    if(Object.hasOwn(p,'evidence')){
     const e=p.evidence;check(object(e)&&only(e,['ref'])&&typeof e.ref==='string','AGENT_CLAIM_SHAPE');
     const f=c.getFact((e as O).ref as string);scope.fact(f.ref);
     // A source note, not a licence to reinterpret it. The model never supplies
     // the predicate beside a naked amount, category label, currency or sign.
     if(segments.length)segments.push({text:'\n'});
     segments.push({text:f.label+': '},{factRef:f.ref},{text:'.'});
    }
    check(segments.length<=32,'AGENT_CLAIM_SHAPE');
    rawText=t;b={kind:role,segments};

   }
   if(!dropped.has(i+1))ok.add(i+1);decoded.push({i:i+1,b,after,rawText});
  }catch(e){dropped.add(i+1);issues.push({code:e instanceof Error&&/^[A-Z_0-9]+$/u.test(e.message)?e.message:'AGENT_INVALID_CLAIM',path:'parts['+i+']'});}
 }
 const refs=new Set<string>(),cards=new Set<string>(),notes=new Set<string>(),blocks:Block[]=[];
  const key=(ref:string)=>{const f=c.getFact(ref);return f.observationKey??ref;};let authored=0,prose=0,factual=0;
 for(const x of decoded){
  // If a premise failed, disconnect even undeclared textual dependence.
  // An unrelated independently validated evidence fact may still be shown.
  if(x.after.some(d=>dropped.has(d))){
   dropped.add(x.i);issues.push({code:'AGENT_CLAIM_DEPENDENCY_UNPROVEN',path:'parts['+(x.i-1)+']'});continue;
  }
  const item=parts[x.i-1] as O;
  if(item.type==='fact'){const ref=String(item.ref),id=key(ref)+'/'+String(item.as??'reported');refs.add(ref);if(cards.has(id))continue;cards.add(id);notes.add(key(ref));}
  if(object(item.evidence)&&typeof item.evidence.ref==='string'){const k=key(item.evidence.ref);if(notes.has(k)&&x.b.segments.length>=4)x.b.segments=x.b.segments.slice(0,-3);notes.add(k);}
  blocks.push(x.b);authored++;if(x.rawText)prose++;else factual++;
  if(item.type==='boundary')usedBoundaries.push(item.id as Boundary);
  for(const s of x.b.segments)if('factRef'in s)refs.add(s.factRef);
 }
 if(Object.hasOwn(raw,'show')&&(raw.show!=='prepared'||!c.required.length))issues.push({code:'AGENT_PREPARED_NOT_AVAILABLE',path:'show'});
 // The server provides required evidence even if it wasn't explicitly
 // repeated. This is marked separately and never upgrades the model grade.
 let appended=0;for(const ref of (!c.agency||raw.show==='prepared'?c.required:[]))if(!refs.has(ref)){scope.fact(ref);blocks.push({kind:'explanation',segments:[{factRef:ref}]});appended++;}
 check(authored>0,'AGENT_NO_SUPPORTED_CLAIMS');
 if(!blocks.some(b=>b.kind==='conclusion')){
  const first=blocks.find(b=>b.kind==='explanation');
  if(first){first.kind='conclusion';if(first.segments.length===1&&'factRef'in first.segments[0]!)first.segments.unshift({text:c.getFact(first.segments[0].factRef).label+': '});}
  else if(issues.length){blocks.unshift({kind:'conclusion',segments:[{text:'Основной вывод не подтверждён; ниже только независимые шаги для проверки.'}]});appended++;}
  else if(blocks[0])blocks[0].kind='conclusion';
 }
 // Share the narrative evidence gate with the published body. Bare figures,
 // URLs and placeholders remain invalid; authorized calendar dates survive.
 const validFollow=(t:unknown,role:'ask'|'next'):t is string=>{
  if(typeof t!=='string'||!t.trim()||t.length>200)return false;observe(t,role,role);
  try{validateAgentNarrative([t],scope);return true;}catch{return false;}
 };
 let next:string[]=[];let pending:{field:string;question:string}|undefined;
 if(Object.hasOwn(raw,'ask')){
  const a=raw.ask;
   let anchored:string|undefined;
   if(!Object.hasOwn(raw,'next')&&object(a)&&typeof a.field==='string'&&scope.missingField(a.field)){
    if(only(a,['field','question'])&&typeof a.question==='string'&&a.question.length<=200)anchored=scope.roleQuestion?.(a.field,a.question);
    else if(only(a,['field','subjectRef','question'])&&typeof a.subjectRef==='string'){
     if(!Object.hasOwn(a,'question'))anchored=scope.roleQuestion?.(a.field,'',a.subjectRef);
     else if(a.field!=='amount_role'&&validFollow(a.question,'ask')&&a.question.length<=160)anchored=scope.roleQuestion?.(a.field,a.question,a.subjectRef);
    }
   }
   if(anchored&&object(a)&&typeof a.field==='string'){pending={field:a.field,question:anchored};next=[anchored];}else if(!Object.hasOwn(raw,'next')&&object(a)&&typeof a.field==='string'&&scope.missingField(a.field)&&only(a,['field','question'])&&validFollow(a.question,'ask')){pending=a as {field:string;question:string};next=[pending.question];}else issues.push({code:'AGENT_INVALID_PENDING',path:'ask'});
 }else if(!pending&&Object.hasOwn(raw,'next')&&raw.next!==''&&raw.next!=='end'){
  if(validFollow(raw.next,'next'))next=[raw.next.trim()];
  else issues.push({code:'AGENT_OPTIONAL_NEXT_REMOVED',path:'next'});
 }
 if(!c.agency&&!pending&&scope.missingField('ledger_scope')){
  pending={field:'ledger_scope',question:'Какую категорию, карту или банк выбрать для этой выборки?'};next=[pending.question];
 }
 if(!c.agency&&!pending&&scope.missingField('amount_role')){
  pending={field:'amount_role',question:'Указанная сумма уже накоплена или её ещё предстоит собрать?'};next=[pending.question];
  blocks.unshift({kind:'conclusion',segments:[{text:'Если сумма уже есть, она уменьшает остаток цели; если её ещё предстоит собрать, это будущий взнос, а не имеющиеся деньги.'}]});appended++;
 }
 if(!c.agency&&pending&&!blocks.some(b=>b.kind==='limitation'))blocks.push({kind:'limitation',segments:[{text:'Точный расчёт зависит от ответа на уточнение.'}]});
 const sources=raw.sourceRefs??[];check(Array.isArray(sources)&&sources.length<=8&&new Set(sources).size===sources.length&&sources.every(x=>typeof x==='string'),'AGENT_SOURCE_INVALID');
 const validSources:string[]=[];for(const [i,r] of (sources as string[]).entries()){try{scope.source(r);validSources.push(r);}catch{issues.push({code:'AGENT_SOURCE_UNKNOWN',path:'sourceRefs['+i+']'});}}
 const action:Extract<AgentAction,{kind:'finish'}>={kind:'finish',version:agentVersion,blocks,sourceRefs:validSources,unresolved:[],nextSteps:next};
 return {action,errors:[] as ClaimIssue[],pending,claimMeta:{issues,authored,prose,factual,appended,usedBoundaries,review:[...review],reviewNotes}};
}
