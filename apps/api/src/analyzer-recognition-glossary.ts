import { isDeepStrictEqual } from 'node:util';
import { financialGlossaryVersion, findFinancialGlossaryTerm, parseFoldedFinancialConceptQuestion } from '../../../packages/analyzer/src/financial-concepts.ts';
import { recognitionExecutionDescriptors, recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExecution, SealedRecognitionPlan, VerifiedRecognitionNode, compileRecognitionPlan } from './analyzer-recognition-plan.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, RecognitionSemantic } from './analyzer-recognition-wire.ts';

// This binds the existing /11 slot and the reserved non-reference result.display
// output. It does not amend the pinned registry /11 or introduce another wire.
export const financialGlossaryAdapterVersion='cashneuro-glossary-explanation/1';
const signature=Object.freeze({action:'explain',subject:'financial_concept'});
const owner='explanation';
const questionSlot='financial_question';
export const recognitionGlossaryExecutionKey=recognitionExecutionKey(signature);
export const recognitionGlossaryProjectionCandidate='family:'+owner;
const family=recognitionWire.registry.canonicalFamilies as Record<string,{slots?:Record<string,{type?:string;required?:boolean}>}>|undefined;
const registered=recognitionExecutionDescriptors().some(d=>d.owner===owner&&d.adapter===owner&&!d.internal&&
  isDeepStrictEqual(d.signature,signature))&&family?.[owner]?.slots?.[questionSlot]?.type==='source_literal'&&
  family?.[owner]?.slots?.[questionSlot]?.required===true;
type Span=Readonly<{start:number;end:number}>;
type Concept=NonNullable<ReturnType<typeof findFinancialGlossaryTerm>>;
type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Atom=Coverage['claims'][number]['atom'];
type Obligation=Coverage['obligations'][number];
type Scope=Readonly<{source:RecognitionExtractionSource;concept:Concept;term:Span;inquiry:Span;route:'local'|'interpret'}>;
export type RecognitionGlossaryOffer=Readonly<{frame:RecognitionSourceFrame;route:Scope['route'];concept:string}>;
export type RecognitionGlossaryProof=Readonly<{mode:'glossary_definition';frame:RecognitionSourceFrame;expectedTask:JsonObject;
  semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[]}>;
const offered=new WeakMap<RecognitionGlossaryOffer,Scope>();
const proved=new WeakMap<RecognitionGlossaryProof,Scope>();
const sameFrame=(a:RecognitionSourceFrame,b:RecognitionSourceFrame)=>
  a.requestId===b.requestId&&a.sourceDigest===b.sourceDigest&&a.basisDigest===b.basisDigest;
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
// Vocabulary of information-seeking language, not entire accepted sentences
// and not a second map of financial terms. Every non-term word in the optional
// model lane must belong to this narrow public lexicon; no free text or names.
const queryWords=new Set('а и ну о об в у к на для по с под за чем чём как что такое работает какой какая какое какие какую это этот этим эта тут здесь вообще просто обычно вкратце простыми словами словом слова слово термин термина термином термине понятие понятия понятием выражение выражением формулировкой смысл смысла значением значение речь идею идеей стоит скрывается кроется подразумевают понимают имеют виду называют передают обозначают значит означает понимать понять толковать трактовать разобраться скажи поясни расскажи пожалуйста'.replaceAll('ё','е').split(' '));
const questionWords=new Set('чем как что какой какая какое какие какую'.split(' '));
const vocabularyAnchors=new Set('смысл смысла значением значение речь идею идеей скрывается кроется подразумевают понимают имеют виду называют передают обозначают значит означает понимать понять толковать трактовать разобраться'.split(' '));
const directFramedInquiry=/^(?:(?:что (?:это такое|означает этот термин|значит этот термин))|(?:как работает это понятие))$/u;
const framed=/^(?:(?:термин|понятие) *: *(.+?) *[.;] *|([^:;.!?]+?) [—–] )([а-я ,]+)\?$/du;
const allowedSurface=/^[А-Яа-яЁёA-Za-z \u00a0\u202f.,:;?!—–‑-]+$/u;
const descriptor=(d:RecognitionExecution)=>d.key===recognitionGlossaryExecutionKey&&d.owner===owner&&d.adapter===owner&&!d.internal&&
  d.outputs.length===1&&d.outputs[0]?.key===recognitionResultKey&&d.outputs[0].reference===false&&d.outputs[0].type==='display_result';

function sourceExtent(folded:ReturnType<typeof foldRecognitionText>,start:number,end:number):Span|null {
  const a=folded.spans[start], b=folded.spans[end-1];
  return a&&b&&b.end>a.start?{start:a.start,end:b.end}:null;
}
function wholeInquiry(scope:Scope,budget:RecognitionWorkBudget) {
  const {source,term,inquiry,route}=scope;
  for(const token of source.evidence.lexical) {
    budget.tick();
    if(token.quoted)return false;
    const withinTerm=token.start>=term.start&&token.end<=term.end;
    if(token.kind==='entity'){
      // An exact, already proved local glossary phrase can contain a shorter
      // account/category alias lexeme without requesting that entity. Example:
      // the term «сложные проценты» and the category «Проценты». The dynamic
      // match cannot authorize any read, widen a boundary or go to a model.
      if(route==='local'&&withinTerm&&(token.start>term.start||token.end<term.end))continue;
      return false;
    }
    if(withinTerm)continue;
    if(token.start<term.end&&token.end>term.start) return false;
    // Some dictionary markers, such as "это", refer to the current term in
    // this closed informational clause, never to an account or historic fact.
    if(token.kind==='action'&&token.key==='explain') continue;
    if(route==='local'&&token.kind==='enum'&&token.key==='presentation.format.text'&&
        /(?:^|[ ,])простыми[ \u00a0\u202f]+словами(?:[ ,.?!]|$)/iu.test(source.evidence.text)&&
        /^(?:простыми словами|словами)$/iu.test(source.evidence.text.slice(token.start,token.end)))continue;
    if(token.start>=inquiry.start&&token.end<=inquiry.end&&token.kind==='marker'&&
      ['current','ref'].includes(token.key)&&/^(?:это|этот|этим|эта)$/iu.test(source.evidence.text.slice(token.start,token.end)))continue;
    // Function words may collide with range/sequence dictionary forms; in
    // a closed inquiry their operands cannot exist. No substantive token
    // (other owner/metric/effect/entity/presentation) is suppressed.
    const word=source.evidence.text.slice(token.start,token.end).toLocaleLowerCase('ru').replaceAll('ё','е');
    if(token.kind==='marker'&&['range','sequence','partial'].includes(token.key)&&/^(?:в|о|об|под|за|по|а|и|на|для|с)$/u.test(word))continue;
    if(token.end<=term.start&&token.kind==='subject'&&token.key==='financial_concept'&&/^(?:термин|понятие)$/u.test(word))continue;
    return false;
  }
  return true;
}

/** One source-owned exact glossary concept. No user/assigned finance data is
 * required. Local complete grammar wins over any configured synthetic model. */
export function bindRecognitionGlossary(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionGlossaryOffer|null {
  if(!registered||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
      basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash)return null;
  const {text,syntax,incomplete,numbers,wordNumbers}=source.evidence;
  if(text.length<5||text.length>220||!allowedSurface.test(text)||syntax.length||incomplete.length||numbers.length||wordNumbers.length)return null;
  budget.tick(text.length);
  const folded=foldRecognitionText(text);
  const direct=parseFoldedFinancialConceptQuestion(folded.value.replace(/[?!.]$/u,'').trimEnd());
  let term:Span|null,inquiry:Span|null, concept:Concept|null, route:Scope['route'];
  if(direct) {
    term=sourceExtent(folded,direct.start,direct.end);
    inquiry=sourceExtent(folded,0,direct.intentEnd);
    concept=findFinancialGlossaryTerm(direct.term);route='local';
  } else {
    const m=framed.exec(folded.value);
    const index=m?.indices?.[1]??m?.indices?.[2], query=m?.indices?.[3];
    if(!index||!query||!m?.[3])return null;
    const tail=m[3].trim(), words=tail.split(/[, ]+/u);
    if(words.length<3||words.length>14||!words.every(w=>queryWords.has(w))||
        !words.some(w=>questionWords.has(w))||!words.some(w=>vocabularyAnchors.has(w))&&!directFramedInquiry.test(tail))return null;
    const raw=folded.value.slice(...index), lead=raw.length-raw.trimStart().length;
    const end=index[0]+raw.trimEnd().length;
    term=sourceExtent(folded,index[0]+lead,end);inquiry=sourceExtent(folded,query[0],query[1]);
    concept=findFinancialGlossaryTerm(raw);route=directFramedInquiry.test(tail)?'local':'interpret';
  }
  if(!term||!inquiry||!concept||[term,inquiry].some(s=>s.start>=s.end)||!wholeInquiry({source,term,inquiry,concept,route},budget))return null;
  const offer=Object.freeze({frame:source.frame,concept:concept.term,route});
  offered.set(offer,Object.freeze({source,term,inquiry,concept,route}));
  return offer;
}
export function isLiveRecognitionGlossaryOffer(offer:RecognitionGlossaryOffer,source:RecognitionExtractionSource) {
  return offered.get(offer)?.source===source&&isIssuedRecognitionExtractionSource(source)&&sameFrame(offer.frame,source.frame);
}
/** Only public term ID/version; no term definition, account or other fixture. */
export function recognitionGlossaryProjection(offer:RecognitionGlossaryOffer):JsonObject {
  return {kind:'public_glossary_term',term:offer.concept,glossaryVersion:financialGlossaryVersion,
    allowedIntent:'explain_one_known_concept_or_abstain'};
}
/** Narrowing is earned by one live whole-source offer, never inferred from
 * a registry family name. The original source itself is retained by C07. */
export function projectRecognitionGlossaryOffer(offer:RecognitionGlossaryOffer,source:RecognitionExtractionSource,
 needs:readonly Readonly<{id:string}>[]) {
 if(needs.length!==1||needs[0]?.id!=='request'||offer.route!=='interpret'||!isLiveRecognitionGlossaryOffer(offer,source))return null;
 return {candidates:[recognitionGlossaryProjectionCandidate],complete:true,canValidate:true,fullSource:true,
   context:[recognitionGlossaryProjection(offer)],requiredFeatures:[]};
}
export function verifyRecognitionGlossary(offer:RecognitionGlossaryOffer,source:RecognitionExtractionSource,
  candidate:JsonObject|null,budget:RecognitionWorkBudget):RecognitionGlossaryProof|null{
  const scope=offered.get(offer), model=offer.route==='interpret';
  if(!scope||!isLiveRecognitionGlossaryOffer(offer,source)||model!==(candidate!==null))return null;
  const {text}=source.evidence;
  const task={...signature,parameters:{[questionSlot]:text}};
  if(candidate) {
    const {id, ...fields}=candidate;
    if(id!==undefined&&id!=='t1'||!isDeepStrictEqual(fields,task))return null;
  }
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]}));
  const atom=(kind:Atom['kind'],path:readonly string[],normalized:Atom['normalized'],role:string):Atom=>{
    return {branch:'definition',owner,kind,path,normalized,role,unit:null,scope:'public_glossary',polarity:'positive'};
  };
  const make=(id:string,a:Atom,s:Span):Obligation=>({id,atom:a,start:s.start,end:s.end});
  const intent=atom('intent',['action'],signature.action,'explain_one_public_concept');
  const obligations=[
    make('definition-subject',atom('subject',['subject'],signature.subject,'one_public_glossary_term'),scope.term),
    make('definition-question',atom('parameter',['parameters',questionSlot],text,questionSlot),{start:0,end:text.length}),
    ...(!model?[make('definition-intent',intent,scope.inquiry)]:[]),
  ];
  const checked=compareRecognitionCoverage({original:text,obligations,claims:[
    ...obligations.map(o=>({occurrence:o.id,atom:o.atom,sourceObligations:[o.id]})),
    ...(model?[{occurrence:'definition-intent',atom:intent}]:[]),
  ],origins:[],issues:[],hard,grammarComplete:!model,model,readOnlyInterpretation:true,materialAlternative:false},budget);
  if(checked.proof!==(model?'model_only':'true'))return null;
  const proof:RecognitionGlossaryProof=freezeRecognitionValue({mode:'glossary_definition',frame:source.frame,
    expectedTask:semantic.tasks[0]!,semantic,obligations,
    node:{id:'definition',...signature,visible:true,proof:checked.proof,parameters:task.parameters,requestedOutputs:[recognitionResultKey]}});
  proved.set(proof,scope);
  return proof;
}

type PlanProof=Parameters<typeof compileRecognitionPlan>[1];
type StepResult=Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Fact=Parameters<RecognitionPlanPorts['verifyOutput']>[0];
type Combined=Pick<PlanProof,'verifyNode'|'verifyBinding'>&Pick<RecognitionPlanPorts,'invoke'|'verifyResult'|'verifyOutput'|
 'verifyIndependentOutput'|'verifyResultBinding'|'materialize'|'validateMaterialized'>;
const blocked=()=>{throw new TypeError('ANALYZER_GLOSSARY_PROOF_REQUIRED');};
/** No transaction/read/provider ports at all. Return the existing immutable
 * public definition, not output of the parser and not hypothetical money. */
export function recognitionGlossaryPorts(witness:RecognitionGlossaryProof):Combined {
  const scope=proved.get(witness);
  if(!scope)return blocked();
  const issued=new WeakMap<SealedRecognitionPlan,StepResult>(), verified=new WeakMap<StepResult,SealedRecognitionPlan>();
  const live=(frame:RecognitionSourceFrame)=>isIssuedRecognitionExtractionSource(scope.source)&&sameFrame(witness.frame,frame);
  function validStep(step:JsonObject,d:RecognitionExecution,plan:SealedRecognitionPlan){
    return live(plan)&&descriptor(d)&&plan.bindings.length===0&&isDeepStrictEqual(plan.nodes,[witness.node])&&
      isDeepStrictEqual(plan.visibleRoots,[witness.node.id])&&plan.plan.steps.length===1&&
      isDeepStrictEqual(step,plan.plan.steps[0])&&isDeepStrictEqual(step,{id:witness.node.id,action:signature.action,
        subject:d.key,inputs:witness.node.parameters});
  }
  return {
    async verifyNode(node,d,frame,budget){budget.tick();return live(frame)&&descriptor(d)&&isDeepStrictEqual(node,witness.node);},
    async verifyBinding(){return false;},async verifyResultBinding(){return false;},async materialize(){return blocked();},
    async verifyIndependentOutput(){return false;},
    async validateMaterialized(step,d,links,plan,budget){budget.tick();return !links.length&&validStep(step,d,plan);},
    async invoke(step,d,links,plan,budget){
      budget.tick();if(links.length||issued.has(plan)||!validStep(step,d,plan))return blocked();
      const value=scope.concept.definition;
      const receipt:StepResult=freezeRecognitionValue({stepId:witness.node.id,executionKey:d.key,basisDigest:plan.basisDigest,status:'ok',
        outputs:{[recognitionResultKey]:{quality:'exact',type:'display_result',role:'public_financial_definition',
          referenceEligible:false,value,provenance:{adapterVersion:financialGlossaryAdapterVersion,glossaryVersion:financialGlossaryVersion,
            owner,source:'public_glossary',term:scope.concept.term,definitionDigest:recognitionDigest(value),inputDigest:recognitionDigest(step),
            planDigest:plan.planDigest,basisDigest:plan.basisDigest,registryHash:plan.registryHash}}}});
      issued.set(plan,receipt);
      return receipt;
    },
    async verifyResult(result,step,d,plan,budget){
      budget.tick();if(!validStep(step,d,plan)||!isDeepStrictEqual(result,issued.get(plan)))return false;
      verified.set(result,plan);return true;
    },
    async verifyOutput(fact,output,result,d,plan,budget){
      budget.tick();return live(plan)&&descriptor(d)&&verified.get(result)===plan&&output.key===recognitionResultKey&&
        output.type==='display_result'&&output.reference===false&&isDeepStrictEqual(fact,issued.get(plan)?.outputs[recognitionResultKey]);
    },
  };
}

export function recognitionGlossaryDefinitionText(witness:RecognitionGlossaryProof,output:{key:string;fact:Fact}) {
  const scope=proved.get(witness), f=output.fact;
  return scope&&isIssuedRecognitionExtractionSource(scope.source)&&output.key===recognitionResultKey&&f.quality==='exact'&&
    f.type==='display_result'&&f.role==='public_financial_definition'&&!f.referenceEligible&&f.value===scope.concept.definition&&
    f.provenance.owner===owner&&f.provenance.source==='public_glossary'&&f.provenance.term===scope.concept.term&&
    f.provenance.adapterVersion===financialGlossaryAdapterVersion&&f.provenance.glossaryVersion===financialGlossaryVersion&&
    f.provenance.definitionDigest===recognitionDigest(scope.concept.definition)?scope.concept.definition:null;
}
