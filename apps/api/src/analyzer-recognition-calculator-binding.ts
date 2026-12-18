import { isDeepStrictEqual } from 'node:util';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-next-store.ts';
import { parseCalculatorInput } from '../../../packages/analyzer/src/calculators.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionCalculatorDescriptors, recognitionExecutionKey, recognitionFamilyForOwner, recognitionLeafSignature } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { proposeRecognitionScalarAt } from './analyzer-recognition-literal.ts';
import type { VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { recognitionSlotLayout } from './analyzer-recognition-slots.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue, RecognitionSemantic } from './analyzer-recognition-wire.ts';

type Coverage = Parameters<typeof compareRecognitionCoverage>[0];
type Atom = Coverage['claims'][number]['atom'];
type Obligation = Coverage['obligations'][number];
type Span = Readonly<{ start: number; end: number }>;
type Segment = Span & Readonly<{id: string}>;
type Proven = Readonly<{status:'proven'; mode:'standalone'; frame:RecognitionSourceFrame; expectedTask:JsonObject;
  semantic:RecognitionSemantic; node:VerifiedRecognitionNode; obligations:readonly Obligation[]}>;
const issued = new WeakMap<Proven,RecognitionExtractionSource>();
const active = new Set(['deposit','loan','percentage']);
const owners = new Map(recognitionCalculatorDescriptors().filter(([owner]) => active.has(owner)).map(([owner,leaf]) => {
  const shape = leaf.variants.find(x=>x.variant==='registered')!.input;
  return [owner,{leaf:recognitionLeafSignature(owner),surface:recognitionFamilyForOwner(owner)?.signature ?? recognitionLeafSignature(owner),
    roles:new Map(recognitionSlotLayout(shape).map(g=>[g.key,g])), key:recognitionExecutionKey(leaf.semanticDispatch)}] as const;
}));
const unresolved = (reason:string) => ({status:'unresolved' as const,reason});
const ws = /[ \t\r\n\u00a0\u202f]/u;
const trim = (t:string, a:number,b:number) => {
  while(a<b && ws.test(t[a]!))a++;
  while(a<b && ws.test(t[b-1]!))b--;
  return {start:a,end:b};
};
const overlap = (a:Span,b:Span)=>a.start<b.end && a.end>b.start;
const fold = (s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е');
const hard = {schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
// v4 'compute' also includes "compare", "analyze" and "show"; those verbs
// do not establish the elementary calculation intent. Same for interpreting
// "place on deposit" as a hypothetical product name or "payment schedule" as a summary.
const arithmetic = new Set(['рассчитай','посчитай','вычисли','подсчитай','рассчитайте','посчитайте','рассчитать','посчитать','вычислить','подсчитать']);
const nominal = new Map([['вклад','deposit'],['депозит','deposit'],['срочный вклад','deposit'],
  ['кредит','loan'],['заем','loan'],['займ','loan'],['потребительский кредит','loan']]);
const generalOperations = new Set(['расчет вклада','расчет кредита','процент от суммы','доля от суммы']);
function pieces(t:string, s:Span,budget:RecognitionWorkBudget) {
  // "," can be a decimal separator. A bare comma between digits never
  // terminates a parameter. Empty clauses, including trailing punctuation
  // pretending to be a missing task, cannot establish complete coverage.
  const ranges:Span[]=[]; let a=s.start;
  for(let i=s.start;i<s.end;i++){
    budget.tick();
    const c=t[i];
    if(c!==';' && c!=='\n' && !(c===',' && !(/[0-9]/u.test(t[i-1]??'') && /[0-9]/u.test(t[i+1]??''))))continue;
    ranges.push(trim(t,a,i)); a=i+1;
    if(ranges.length>=12)return [];
  }
  ranges.push(trim(t,a,s.end));
  return ranges.every(x=>x.end>x.start)?ranges:[];
}
const validId = (id:string)=>typeof id==='string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$(?![\s\S])/u.test(id) &&
  !/^h[0-9]+$|^_ctx/u.test(id) && !['__proto__','constructor','prototype'].includes(id);

type Slot = Readonly<{key:string; normalized:JsonValue; native:JsonValue; sourceUnit:string|null; roleSpan:Span; valueSpan:Span}>;
type Lex=RecognitionExtractionSource['evidence']['lexical'][number];
type Owner=NonNullable<ReturnType<typeof owners.get>>;
function enumSlot(meta:Owner, key:string, hit:Lex, t:string) {
  const shape=meta.roles.get(key)?.members[0]?.schema;
  if(!shape || hit.kind!=='enum'|| !hit.key.startsWith(key+'.'))return;
  const candidate=hit.key.slice(key.length+1);
  // “Equal regular payments” is explicitly a candidate, not proof of an annuity.
  if(key==='loan.payment'&&candidate==='annuity'&&!/^ан+уит/iu.test(t.slice(hit.start,hit.end)))return;
  if(shape.type==='enum'&&shape.values?.includes(candidate))return candidate;
  if(shape.type==='boolean'&&key==='deposit.capitalization'&&['monthly','none'].includes(candidate))
    return candidate==='monthly'; // This specific native algorithm never compounds daily.
}

// Product X RUB, "под" Y annual rate, "на" Z months, named payment model.
// Units, enum and scalar spans must all be present in the issued original.
// Terms may be reordered where the preposition disambiguates the role; no
// unbound number, alternative owner, payment schedule or bank offer is inferred.
function nominalTerms(source:RecognitionExtractionSource, owner:string, meta:Owner, lex:readonly Lex[],
  h:Span,end:number,budget:RecognitionWorkBudget):Slot[]|null {
  const t=source.evidence.text, seen=new Set<string>(), slots:Slot[]=[];
  let at=trim(t,h.end,end).start;
  if(at===h.end||at>=end)return null;
  const marker=(word:string)=>t.slice(at,at+word.length).toLocaleLowerCase('ru')===word && ws.test(t[at+word.length]??'');
  while(at<end){
    budget.tick(lex.length+1);
    const start=at, monetary=owner+'.principal', rate=owner+'.annualRate', months=owner+'.months';
    const enumeration=owner==='loan'?'loan.payment':'deposit.capitalization';
    if(marker('под')||marker('на')||(!slots.length&&(!lex.some(l=>l.start===at&&l.kind==='enum')))){
      const under=marker('под'), forTerm=marker('на');
      if(under||forTerm)at=trim(t,at+(under?3:2),end).start;
      const n=[...source.evidence.wordNumbers,...source.evidence.numbers.filter(x=>!x.wordNumberSpan)].filter(x=>x.start===at && x.end<end);
      if(n.length!==1)return null;
      const us=trim(t,n[0]!.end,end).start;
      const units=lex.filter(l=>l.kind==='unit'&&l.start===us&&l.end<=end);
      const endpoints=new Set(units.map(u=>u.end));
      for(const u of units.filter(x=>x.key==='percent')){
        const next=trim(t,u.end,end).start;
        if(next>u.end)for(const l of lex)if(l.kind==='unit'&&l.key==='percent_per_year'&&l.start===next&&l.end<=end)endpoints.add(l.end);
      }
      const keys=under?[rate]:forTerm?(slots.length?[months]:[months,monetary]):[monetary];
      const choices:Slot[]=[];
      for(const key of keys)for(const stop of endpoints){
        const r={start:at,end:stop};
        const proposal=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:meta.key,variant:'registered',path:[key],mode:'hypothesis'},budget,r);
        if(proposal.status!=='scalar_proposal')continue;
        choices.push({key,normalized:proposal.normalizedValue,native:proposal.legacyValue,sourceUnit:proposal.sourceUnit,
          roleSpan:{start,end:stop},valueSpan:r});
      }
      if(choices.length!==1)return null;
      const result=choices[0]!;if(seen.has(result.key))return null;
      slots.push(result); seen.add(result.key);at=result.valueSpan.end;
    }else{
      const hits=lex.filter(x=>x.start===at&&x.kind==='enum'&&x.end<=end)
        .map(hit=>({span:{start:hit.start,end:hit.end},value:enumSlot(meta,enumeration,hit,t)})).filter(c=>c.value!==undefined);
      if(owner==='deposit'){
        // Russian instrumental form for the already registered monthly option.
        // Match the explicit cadence plus the tracked capitalization concept;
        // merely 'с капитализацией' does not specify the native cadence.
        const monthly=/^с[ \t\u00a0\u202f]+ежемесячной[ \t\u00a0\u202f]+/iu.exec(t.slice(at,end));
        const startOfSubject=monthly?at+monthly[0].length:-1;
        const subjects=lex.filter(x=>x.kind==='subject'&&x.key==='capitalization'&&x.start===startOfSubject&&
          fold(t.slice(x.start,x.end))==='капитализацией');
        if(subjects.length===1)hits.push({span:{start:at,end:subjects[0]!.end},value:true});
      }else if(hits.length===1){
        // A lexical subtype can qualify the adjacent payment noun. No other
        // text like schedule, fees, alternatives or actual obligations is absorbed.
        const h=hits[0]!,nounStart=trim(t,h.span.end,end).start;
        if(nounStart>h.span.end&&/(?:ный|ные)$/iu.test(t.slice(at,h.span.end))){
          const nouns=lex.filter(x=>x.kind==='role'&&x.key==='payment'&&x.start===nounStart&&
            /^плат(?:еж|ежи)$/u.test(fold(t.slice(x.start,x.end))));
          if(nouns.length===1)h.span={start:at,end:nouns[0]!.end};
        }
      }
      if(hits.length!==1||seen.has(enumeration))return null;
      const {span,value}=hits[0]!;
      slots.push({key:enumeration,normalized:value!,native:value!,sourceUnit:null,roleSpan:span,valueSpan:span});
      seen.add(enumeration);at=span.end;
    }
    const last=at;
    at=trim(t,at,end).start;
    if(at===end)break;
    if(t[at]===','){at=trim(t,at+1,end).start;if(at===end)return null;}
    else if(last===at)return null;
    if(slots.length>=4)return null;
  }
  return slots;
}
/** A conservative closed grammar for the basic native calculators. Set-valued
 * field declarations prove roles independently of order. An unlabelled scalar
 * is accepted only in the two different grammatical roles of "x % of y RUB".
 * The optional extent identifies a clause, NOT evidence that it is independent.
 * A caller may publish more than one such clause only after proving how the entire
 * original source is partitioned. This does not read accounts or perform actions. */
export function bindRecognitionCalculatorQuery(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,segment?:Segment) {
  if(!isIssuedRecognitionExtractionSource(source) || source.frame.basisDigest!==recognitionDigest(basis) ||
     basis.registryVersion!==recognitionWire.registry.version || basis.registryHash!==recognitionWire.registryHash ||
     !recognitionHasUnfilteredLedgerScope(basis))return unresolved('unavailable_calculator_basis');
  try {
    const {evidence:e}=source,t=e.text;
    const extent=segment??{start:0,end:t.length,id:'calculator'};
    if(!Number.isSafeInteger(extent.start)||!Number.isSafeInteger(extent.end)||extent.start<0||extent.end>t.length||
      extent.start>=extent.end||!validId(extent.id))return unresolved('invalid_calculator_extent');
    let body=trim(t,extent.start,extent.end); budget.tick(body.end-body.start);
    if(e.syntax.some(x=>overlap(body,x)) || e.lexical.some(x=>x.kind==='entity'&&overlap(body,x)))return unresolved('ambiguous_source');
    // Keep unit abbreviations that own a full stop. Only one closing punctuation is grammar.
    if(/[?!]/u.test(t[body.end-1]!) || (t[body.end-1]==='.' && !e.lexical.some(x=>x.kind==='unit'&&x.end===body.end)))
      body=trim(t,body.start,body.end-1);
    const lex=e.lexical.filter(x=>!x.quoted&&x.start>=body.start&&x.end<=body.end);
    const first=lex.find(x=>x.start===body.start&&x.kind==='action'&&x.key==='compute'&&arithmetic.has(fold(t.slice(x.start,x.end))));
    const after=first?trim(t,first.end,body.end):body;
    if(first&&after.start===first.end)return unresolved('unseparated_calculator_intent');
    const heads=lex.filter(x=>x.start===after.start&&((x.kind==='subject'&&nominal.get(fold(t.slice(x.start,x.end)))===x.key)||
      (first&&x.kind==='operation'&&generalOperations.has(fold(t.slice(x.start,x.end))))));
    // A standalone fully specified named product is conventional calculator
    // input. It never gives implicit intent to effects, free percentages or
    // parts of a larger request. Every parameter is still independently bound.
    if(!first&&(segment||heads.length!==1||!['loan','deposit'].includes(heads[0]!.key)))
      return unresolved('unproved_calculator_intent');
    const named=heads.filter(x=>owners.has(x.key)&& /^\s*[:;\n,]/u.test(t.slice(x.end,after.end)));
    let owner:string,head:Span,fields:Span[]=[];
    const bound:Slot[]=[];
    if(named.length===1){
      const h=named[0]!; owner=h.key; head=h;
      let at=h.end;while(at<after.end&&/[ \t\u00a0\u202f]/u.test(t[at]!))at++;
      const rest=trim(t,at+1,after.end);fields=pieces(t,rest,budget);
      if(!fields.length)return unresolved('incomplete_calculator_fields');
    }else if(!named.length&&heads.length===1&&heads[0]!.kind==='subject'&&['loan','deposit'].includes(heads[0]!.key)){
      const h=heads[0]!;owner=h.key;head=h;
      const natural=nominalTerms(source,owner,owners.get(owner)!,lex,h,after.end,budget);
      if(!natural)return unresolved('unproved_product_terms');bound.push(...natural);
    }else{
      if(named.length)return unresolved('ambiguous_calculator_owner');
      const of=[...t.slice(after.start,after.end).matchAll(/(?:^|\s)(от)(?=\s)/giu)];
      if(of.length!==1)return unresolved('unproved_calculator_owner');
      const at=after.start+of[0]!.index!+of[0]![0].length-2;
      const left=trim(t,after.start,at), right=trim(t,at+2,after.end);
      if(left.end<=left.start||right.end<=right.start)return unresolved('incomplete_percentage');
      owner='percentage';head={start:left.start,end:right.end};
      const meta=owners.get(owner)!;
      for(const [key,r] of [['scenario.percent',left],['scenario.base',right]] as const) {
        const val=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:meta.key,variant:'registered',path:[key],mode:'hypothesis'},budget,r);
        if(val.status!=='scalar_proposal')return unresolved(val.reason);
        bound.push({key,normalized:val.normalizedValue,native:val.legacyValue,sourceUnit:val.sourceUnit,roleSpan:val.spans.unit,valueSpan:r});
      }
    }
    const meta=owners.get(owner)!;
    for(const f of fields){
      budget.tick(lex.length+1);
      const explicit=t.slice(f.start,f.end).indexOf(':');
      const label=explicit<0?undefined:trim(t,f.start,f.start+explicit);
      const matches=lex.filter(x=>x.kind==='parameter'&&x.start===f.start&&x.end<f.end&&
        (label?x.end===label.end:ws.test(t[x.end]!))&&meta.roles.has(x.key));
      // A label can also name different domains. Only one slot of the
      // independently fixed owner may fit, and even that slot must consume
      // the entire right-hand side. Prefer nothing merely by dictionary rank.
      const options:Slot[]=[];
      for(const m of matches){
        const role=meta.roles.get(m.key)!; if(role.indexed||role.members.length!==1)continue;
        const slot=role.members[0]!.schema;
        const rhs=trim(t,label?f.start+explicit+1:m.end,f.end);
        if(rhs.end<=rhs.start)continue;
        if(slot.type==='enum'||slot.type==='boolean'){
          const enumHits=lex.filter(x=>x.kind==='enum'&&x.start===rhs.start&&x.end===rhs.end);
          for(const hit of enumHits){
            const value=enumSlot(meta,m.key,hit,t);
            if(value===undefined)continue;
            options.push({key:m.key,normalized:value,native:value,sourceUnit:null,roleSpan:m,valueSpan:rhs});
          }
        }else{
          const val=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:meta.key,variant:'registered',path:[m.key],mode:'hypothesis'},budget,rhs);
          if(val.status==='scalar_proposal') options.push({key:m.key,normalized:val.normalizedValue,native:val.legacyValue,sourceUnit:val.sourceUnit,roleSpan:m,valueSpan:rhs});
        }
      }
      if(options.length!==1||bound.some(x=>x.key===options[0]!.key))return unresolved('unproved_calculator_assignment');
      bound.push(options[0]!);
    }
    if([...meta.roles].some(([key,role])=>role.required&&!bound.some(x=>x.key===key)))return unresolved('missing_calculator_role');
    const parameters=Object.fromEntries(bound.map(x=>[x.key,x.normalized]));
    const native=Object.fromEntries(bound.map(x=>[meta.roles.get(x.key)!.members[0]!.name,x.native]));
    // Reuse the native validation, not its computation. No duplicated amount
    // limits, domain default insertion, schedule materialization or calculator execution.
    parseCalculatorInput({kind:owner,...native});
    const task={...meta.surface,...(segment?{id:extent.id}:{}),parameters},semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]}));
    const node:VerifiedRecognitionNode={id:extent.id,...meta.leaf,visible:true,variant:'registered',proof:'true',parameters};
    const obligations:Obligation[]=[];
    const add=(id:string,kind:Atom['kind'],path:string[],value:JsonValue,role:string,unit:string|null,s:Span)=>{
      obligations.push({id:extent.id+':'+id,atom:{branch:extent.id,owner,kind,path,normalized:value,role,unit,polarity:'positive',scope:'hypothetical'},start:s.start,end:s.end});
    };
    add('intent','intent',['action'],meta.surface.action,first?'arithmetic_calculation':'complete_hypothetical_product',null,first??head);
    add('subject','subject',['subject'],meta.surface.subject,'typed_subject',null,head);
    add('operation','operation',['operation'],meta.surface.operation!,'registry_operation',null,head);
    for(const x of bound){
      const path=['parameters',x.key];add(x.key+':role','parameter',path,x.normalized,x.key,x.sourceUnit,x.roleSpan);
      add(x.key+':value','parameter',path,x.normalized,x.key,x.sourceUnit,x.valueSpan);
    }
    const p:Proven=freezeRecognitionValue({status:'proven',mode:'standalone',frame:source.frame,expectedTask:semantic.tasks[0]!,semantic,node,obligations});
    issued.set(p,source);
    if(!verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget)){issued.delete(p);return unresolved('calculator_coverage_unknown');}
    return p;
  }catch(error){
    if(error instanceof RecognitionWorkLimit)return unresolved('work_limit');
    if(error instanceof TypeError && ['CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','ANALYZER_SEMANTIC_SCHEMA_INVALID'].includes(error.message))return unresolved('invalid_calculator_input');
    throw error;
  }
}
export function verifyRecognitionCalculatorCandidate(p:Proven, candidate:JsonObject,budget:RecognitionWorkBudget):boolean {
  const source=issued.get(p);if(!source||!isIssuedRecognitionExtractionSource(source))return false;
  try{
    const wire=JSON.stringify({tasks:[candidate]});budget.tick(wire.length);
    const actual=decodeRecognitionSemantic(wire).tasks[0]!;
    if(!isDeepStrictEqual(actual,p.expectedTask))return false;
    const claims=p.obligations.map(o=>{
      const path=o.atom.path;
      const value=path.length===1?actual[String(path[0])]: (actual.parameters as JsonObject)[String(path[1])];
      return {occurrence:o.id,atom:{...o.atom,normalized:value!},sourceObligations:[o.id]};
    });
    return compareRecognitionCoverage({original:source.evidence.text,obligations:p.obligations,claims,origins:[],issues:[],hard,
      grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof==='true';
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return false;throw error;}
}
