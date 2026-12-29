// The model selects a financial predicate. Its subject, quantifier, unit and
// numerical value all come from the same authorized fact, not adjacent prose.
import {provenRelation} from './scenarios.ts';
import {meaning,reserveCoverage,scenarioFact,type AgentFact} from './facts.ts';
import {agentVersion,parseAgentAction,validateAgentNarrative,type AgentAction,type AgentActionScope} from './contracts.ts';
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
 const prefix=frame==='mean'?'Среднее ('+f.label+'): ':frame==='minimum'?'Наблюдаемый минимум ('+f.label+'): ':frame==='maximum'?'Наблюдаемый максимум ('+f.label+'): ':frame==='spending'?(f.scopeLabel?.includes(' · ')?'В выбранных операциях сумма по группе «'+f.label+'»: ':'По учтённым операциям на «'+f.label+'» ушло '):frame==='available'?'Подтверждённый остаток ('+f.label+'): ':frame==='target'?'Целевой ориентир ('+f.label+'): ':frame==='scenario'?'При указанных условиях, '+f.label+': ':frame==='share'?f.label+': ':frame==='source'?'По проверенному источнику, '+f.label+': ':f.label+': ';
 return {prefix,token:'{'+f.ref+'}',suffix:'.'};
}
const boundaries={
 period_not_position:'Движение денег за период само по себе не показывает остаток на дату. Для этого нужен исходный остаток и все движения или сверенный баланс.',
 partial_not_complete:'Вывод относится к учтённым операциям. Полнота личных данных не подтверждена.',
 scenario_not_actual:'Это условный сценарий, а не наблюдаемый или гарантированный результат.'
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
export function claimsSchema(refs:readonly string[],missing:readonly string[],consultation:boolean,prepared:readonly string[]=[],frames?:ReadonlyMap<string,readonly string[]>,relations:readonly ClaimRelation[]=[],limits:readonly Boundary[]=[],scenarioOptions:readonly string[]=[],subjectRefs:readonly string[]=[],citableUserRefs:readonly string[]=[]){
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
 const role=(...v:string[])=>({required:['type'],properties:{type:en(...v)}});
 const must=[{contains:role('fact','relation','boundary','answer')}]; // recommendation is a communicative role, not a financial invariant
 const props={kind:en('finish'),parts:{type:'array',minItems:1,maxItems:12,items:{anyOf:kinds},allOf:must},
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
export type ClaimScope={noIntake?:boolean;limits?:readonly Boundary[];relations?:readonly ClaimRelation[];date?:string;getFact:(ref:string)=>AgentFact;dated:(ref:string)=>boolean;incompatible:(s:string)=>string|undefined;required:readonly string[]};
// True dependence, not the first verb, decides whether a surviving claim
// can stand alone. For unstructured legacy recovery keep a narrower policy.
const dependent=(s:string)=>/(?:поэтому|следовательно|исходя из этого|в результате этого|при таком раскладе|эту сумму|этот остаток|эту разницу|за сч[её]т этого|значит[, ]|таким образом|тогда вы|эти данные позволят|это достижимо)/iu.test(s);
const intervention=(s:string)=>/(?:^|[^а-яё])(?:возьмите кредит|оформите|инвестируйте|переведите|погасите|внесите|отправьте|вложите|направьте|закройте долг|распределите остаток|обязательно получите|без риска|точно получите)/iu.test(s);
export const independentlyUseful=(s:string)=>!dependent(s)&&!intervention(s)&&!assertedGuarantee(s);
export const legacyIndependentStep=(s:string)=>independentlyUseful(s)&&/^(?:проверьте|сравните|сопоставьте|сверьте|уточните у|изучите|попросите|обратите внимание|разделите|отделите|посмотрите|планируйте|составьте|начните с проверки|проверить|сравнить|сопоставить)(?:\s|,)/iu.test(s.trim());
// Only layout may be stripped. A numeral inside a sentence remains a claim.
// Never split a conditional or negative lead-in away from the list it governs.
function statements(s:string):string[]{
 // Only a consecutive enumeration starting at a clause boundary; never
 // treat a decimal, quantity, percentage or signed amount as a list mark.
 const marks=[...s.matchAll(/(?:^|[\s:;])([1-9]\d?)[)]\s+(?=[\p{L}])/gu)];
 if(marks.length>=2&&marks.every((m,i)=>Number(m[1])===i+1&&!/^(?:рубл|копей|евро|доллар|процент|тысяч|млн|миллион|годов|месяц|дн[еия])/iu.test(s.slice(m.index!+m[0].length)))&&(marks[0]!.index===0||/[:;\n]\s*$/u.test(s.slice(0,marks[0]!.index!+1))))s=s.replace(/(^|[\s:;])([1-9]\d?)[)]\s+(?=[\p{L}])/gu,'$1• ');
 const lines=s.replace(/\r\n?/gu,'\n').split(/\n+/u),trimmed=lines.map(l=>l.trim()).filter(Boolean);
 const nums=trimmed.map(l=>/^(\d{1,2})[.)]\s+(?=[\p{L}«(])/u.exec(l)).filter(x=>x!==null);
 const numbered=nums.length>=2&&nums.every((m,i)=>Number(m[1])===i+1);
 if(trimmed.some(l=>/:$/u.test(l)&&/(?:если|при условии|не |нельзя|кроме|исключ|только)/iu.test(l)))return [s];
 return trimmed.map(l=>numbered?l.replace(/^\d{1,2}[.)]\s+(?=[\p{L}«(])/u,''):l)
  .flatMap(l=>l.split(/(?<=[.!?;])\s+(?=[А-ЯЁ«])/u)).map(t=>t.trim()).filter(Boolean);
}
// An inline reference is always a whole attributed observation. An open
// numeric slot after an arbitrary noun would allow a flow to become a balance.
function inlineStatement(t:string,scope:AgentActionScope,c:ClaimScope):TrustedSegments|undefined{
 const matches=[...t.matchAll(/\{(f[1-9]\d{0,3})\}/gu)];if(!matches.length)return;
 check(matches.length===1,'AGENT_CLAIM_MEANING_MISMATCH');
 const ref=matches[0]![1]!,f=c.getFact(ref),tok='{'+ref+'}',at=t.indexOf(tok);
 scope.fact(ref);
 const lhs=t.slice(0,at),rhs=t.slice(at+tok.length);
 // A neutral usage of the entire labelled fact. No label copying, agreement
 // about a financial role, new implication or numerical comparison required.
 if(/^(?:(?:учтите|учитывайте|ориентир для сравнения|для сравнения|по имеющимся данным|по доступным данным|по расч[её]ту|подтверждено|ориентир)(?:\s*[:—–,]\s*|\s+)|)$/iu.test(lhs)&&/^[.!]?$/u.test(rhs)){
  return [...(lhs?[{text:lhs}]:[]),{text:'«'+f.label+'» — '},{factRef:ref},{text:rhs||'.'}];
 }
 const spend=permittedFrames(f,c.dated,c.getFact,c.date).includes('spending');
 const valid=[f.label+': '+tok,...(spend?['На '+f.label+' ушло '+tok,'По учтённым операциям на '+f.label+' ушло '+tok]:[])];
 check(valid.some(v=>fold(v)===fold(t)),'AGENT_CLAIM_MEANING_MISMATCH');
 return [{text:lhs},{factRef:ref},...(rhs?[{text:rhs}]:[])];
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
 check(only(raw,['kind','parts','show','next','ask'])&&raw.kind==='finish'&&Array.isArray(raw.parts)&&raw.parts.length>0&&raw.parts.length<=12,'AGENT_CLAIM_ENVELOPE');
 check((raw.parts as unknown[]).reduce<number>((n,p)=>n+(object(p)&&typeof p.text==='string'?p.text.length:0),0)<=8000,'AGENT_CLAIM_ENVELOPE');
 let normalizedAsk:{field:string;question:string}|undefined;
 const review=new Set<string>();const usedBoundaries:Boundary[]=[],parts=raw.parts as unknown[],issues:ClaimIssue[]=[],ok=new Set<number>(),dropped=new Set<number>(),decoded:{i:number;b:Block;after:number[];rawText?:string}[]=[];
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
    const t=(p.text as string).trim();const code=textIssue(t,c,'recommendation');if(code)throw new TypeError(code);validateAgentNarrative([t],scope);
    const name=p.measure==='sample_count'?'Число примеров для проверки':p.measure==='days_of_observation'?'Период для сбора данных, дней':'Период для сбора данных, месяцев';
    // The integer cannot be attached to a financial noun, used in a
    // calculation, restored as a user input, or confused with observed history.
    const body=t+(t.match(/[.!?]$/u)?' ':'. ')+name+': '+lo+(hi===lo?'':'–'+hi)+'.';
    b={kind:'recommendation',segments:(body.match(/[\s\S]{1,400}/gu)??[]).map(text=>({text}))};rawText=t;
   }else{
    check(only(p,['type','text','after','evidence'])&&['answer','recommendation','assumption','limit'].includes(String(p.type))&&typeof p.text==='string'&&p.text.trim()&&p.text.length<=2400,'AGENT_CLAIM_SHAPE');
    const role=p.type==='answer'?'conclusion':p.type==='recommendation'?'recommendation':'limitation';
    const reliesOnScenario=[...(object(p.evidence)?[p.evidence]:[]),...after.map((n:number)=>parts[n-1]).filter(x=>object(x)&&['fact','option'].includes(String(x.type)))].some(e=>object(e)&&typeof e.ref==='string'&&scenarioFact(c.getFact(e.ref)));
    const rows=statements((p.text as string).trim());
    check(rows.length>0&&rows.length<=24,'AGENT_CLAIM_SHAPE');
    const good:{segments:TrustedSegments;t:string}[]=[];
    for(const [k,t] of rows.entries()){
     try{
      if(t.endsWith('?')&&!Object.hasOwn(raw,'ask')&&!normalizedAsk&&t.length<=200){
       const candidates=[['amount_role',/уже|накоп|еще нужно|часть взноса/iu],['horizon',/срок|месяц|лет|дат/iu],['initial_savings',/накоп|отлож|стартов|начальн/iu],['net_income',/доход|зарплат/iu],['living_expenses',/траты|расход/iu]] as const;
       const match=candidates.filter(([key,re])=>scope.missingField(key)&&re.test(t));
       if(match.length===1){const field=match[0]![0],question=field==='amount_role'?'Указанная сумма уже накоплена или её ещё предстоит собрать?':t;
        if(!textIssue(question,c,'ask')){validateAgentNarrative([question],scope);normalizedAsk={field,question};continue;}}
      }
      if(isIntakeForm(t)||c.noIntake&&personalIntake(t,p.type as SpeechRole))review.add('REVIEW_OPTIONAL_INTAKE');
       if(unsupportedFormula(t))review.add('REVIEW_METHOD_EXPLANATION');
       const inline=inlineStatement(t,scope,c);
      const code=inline?undefined:reliesOnScenario&&scenarioOverclaim(t,true)?'AGENT_SCENARIO_NOT_NORM':textIssue(t,c,p.type as SpeechRole);if(code)throw new TypeError(code);
      check(p.type!=='answer'||!t.endsWith('?'),'AGENT_ANSWER_BEFORE_QUESTION');
      if(dropped.size&&!independentlyUseful(t))throw new TypeError('AGENT_CLAIM_DEPENDENCY_UNPROVEN');
      if(!inline)validateAgentNarrative([t],scope);
      // Validate the WHOLE statement above. Chunk only storage segments; no splitting
      // or dropping words to pass validation (including numbers written in words).
      const segments=inline??(t.match(/[\s\S]{1,400}/gu)??[]).map(text=>({text}));
      good.push({segments,t});
     }catch(e){dropped.add(i+1);issues.push({code:e instanceof Error&&/^[A-Z_0-9]+$/u.test(e.message)?e.message:'AGENT_INVALID_CLAIM',path:'parts['+i+'].statements['+k+']'});}
    }
    const kept=good.filter(({t})=>!(dropped.has(i+1)&&!independentlyUseful(t)));
    if(!kept.some(v=>!v.t.endsWith(':'))){if(normalizedAsk&&!dropped.has(i+1))continue;if(!dropped.has(i+1))throw new TypeError('AGENT_NO_SUPPORTED_CLAIMS');continue;}
    const segments=kept.flatMap(({segments},n)=>[...(n?[{text:' '}]:[]),...segments]);if(p.type==='assumption')segments.unshift({text:'Допущение: '});
    if(Object.hasOwn(p,'evidence')){
     const e=p.evidence;check(object(e)&&only(e,['ref'])&&typeof e.ref==='string','AGENT_CLAIM_SHAPE');
     const f=c.getFact((e as O).ref as string);scope.fact(f.ref);
     // A source note, not a licence to reinterpret it. The model never supplies
     // the predicate beside a naked amount, category label, currency or sign.
     segments.push({text:' По данным: «'+f.label+'» — '},{factRef:f.ref},{text:'.'});
    }
    check(segments.length<=32,'AGENT_CLAIM_SHAPE');
    rawText=kept.map(x=>x.t).join(' ');b={kind:role,segments};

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
 let appended=0;for(const ref of c.required)if(!refs.has(ref)){scope.fact(ref);blocks.push({kind:'explanation',segments:[{factRef:ref}]});appended++;}
 check(authored>0,'AGENT_NO_SUPPORTED_CLAIMS');
 if(!blocks.some(b=>b.kind==='conclusion')){
  const first=blocks.find(b=>b.kind==='explanation');
  if(first){first.kind='conclusion';if(first.segments.length===1&&'factRef'in first.segments[0]!)first.segments.unshift({text:c.getFact(first.segments[0].factRef).label+': '});}
  else if(issues.length){blocks.unshift({kind:'conclusion',segments:[{text:'Основной вывод не подтверждён; ниже только независимые шаги для проверки.'}]});appended++;}
  else throw new TypeError('AGENT_CONCLUSION_MISSING');
 }
 // Share the narrative evidence gate with the published body. Bare figures,
 // URLs and placeholders remain invalid; authorized calendar dates survive.
 const validFollow=(t:unknown,role:'ask'|'next'):t is string=>{
  if(typeof t!=='string'||!t.trim()||t.length>200||textIssue(t,c,role))return false;
  try{validateAgentNarrative([t],scope);return true;}catch{return false;}
 };
 let next:string[]=normalizedAsk?[normalizedAsk.question]:[];let pending:{field:string;question:string}|undefined=normalizedAsk;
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
  if(validFollow(raw.next,'next')&&(!issues.length||independentlyUseful(raw.next)))next=[raw.next.trim()];
  else issues.push({code:'AGENT_OPTIONAL_NEXT_REMOVED',path:'next'});
 }
 if(!pending&&scope.missingField('ledger_scope')){
  pending={field:'ledger_scope',question:'Какую категорию, карту или банк выбрать для этой выборки?'};next=[pending.question];
 }
 if(!pending&&scope.missingField('amount_role')){
  pending={field:'amount_role',question:'Указанная сумма уже накоплена или её ещё предстоит собрать?'};next=[pending.question];
  blocks.unshift({kind:'conclusion',segments:[{text:'Если сумма уже есть, она уменьшает остаток цели; если её ещё предстоит собрать, это будущий взнос, а не имеющиеся деньги.'}]});appended++;
 }
 if(pending&&!blocks.some(b=>b.kind==='limitation'))blocks.push({kind:'limitation',segments:[{text:'Точный расчёт зависит от ответа на уточнение.'}]});
 const action:Extract<AgentAction,{kind:'finish'}>={kind:'finish',version:agentVersion,blocks,sourceRefs:[],unresolved:[],nextSteps:next};
 return {action,errors:[] as ClaimIssue[],pending,claimMeta:{issues,authored,prose,factual,appended,usedBoundaries,review:[...review]}};
}
