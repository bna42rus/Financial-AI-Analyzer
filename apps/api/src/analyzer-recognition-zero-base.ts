import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionLeafSignature,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {recognitionFormulaGraphPorts} from './analyzer-recognition-formula.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject,RecognitionSemantic} from './analyzer-recognition-wire.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';

const owner='financial_expression',leaf=recognitionLeafSignature(owner);
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;
export const absoluteZeroBaseNode='relative-change-absolute',relativeZeroBaseNode='relative-change-relative';
type Span=Readonly<{start:number;end:number}>;
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
export type ZeroBaseProof=Readonly<{status:'proven';mode:'zero_base_relative_change';frame:RecognitionSourceFrame;
 node:VerifiedRecognitionNode;expectedTask:JsonObject;semantic:RecognitionSemantic;obligations:readonly Obligation[]}>;
type ZeroBase=Readonly<{proofs:readonly [ZeroBaseProof,ZeroBaseProof];absoluteMinor:string}>;
const issued=new WeakMap<ZeroBase,RecognitionExtractionSource>();
const proofIssued=new WeakMap<ZeroBaseProof,RecognitionExtractionSource>();
const spanOf=(r:readonly [number,number] | undefined):Span|null=>r?{start:r[0],end:r[1]}:null;
const sameSpan=(a:Span,b:Span)=>a.start===b.start&&a.end===b.end;
const sp=String.raw`[ \t\u00a0\u202f]`, rub=String.raw`(?:₽|рубл(?:ь|я|ей)|руб\.?)`;
const money=String.raw`[-−]?(?:0|[1-9][0-9]{0,11}(?:[ \u00a0\u202f][0-9]{3}){0,3})(?:[,.][0-9]{1,2})?`;
const phrase=new RegExp(String.raw`^${sp}*(?<intent>изменение|рост|прирост|снижение|падение)${sp}+с${sp}+(?<start>нул[ья]|0(?:[,.]0{1,2})?)(?:${sp}*(?<startUnit>${rub}))?${sp}+(?<range>до)${sp}+(?<finish>${money})${sp}*(?<finishUnit>${rub})${sp}+(?<relative>в${sp}+(?:процентах|процентном${sp}+выражении))${sp}*[.?!]?${sp}*$(?![\s\S])`,'idu');

function variant(end:string,relative:boolean):VerifiedRecognitionNode {
 // Translator for this established mathematical meaning. Labels and the
 // operation are immutable server policy. Amounts come only from C04 spans.
 const parameters:JsonObject={'formula.name':relative?'Относительное изменение':'Абсолютное изменение',
  'formula.expression':relative?'(b-a)/a':'b-a','formula.variables':[
   {'formula.variables.key':'a','formula.variables.label':'Исходная сумма','formula.variables.unit':'money','formula.variables.value':'0'},
   {'formula.variables.key':'b','formula.variables.label':'Конечная сумма','formula.variables.unit':'money','formula.variables.value':end}],
  ...(relative?{'formula.outputUnit':'percent'}:{})};
 return {id:relative?relativeZeroBaseNode:absoluteZeroBaseNode,...leaf,visible:true,variant:'registered',proof:'true',parameters};
}
function normalizedMoney(value:string){
 if(!/^-?(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/u.test(value))return null;
 const negative=value.startsWith('-'),[whole,fraction='']=value.replace(/^-/u,'').split('.');
 const magnitude=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'));
 if(negative&&magnitude===0n)return null;
 return {minor:String(negative?-magnitude:magnitude),decimal:value.replace(/(\.\d*?[1-9])0+$/u,'$1').replace(/\.0+$/u,'')};
}
/** A closed explicit before/after pair at zero. This does not read or resolve
 * a prior value, convert a unit, accept a nonzero denominator or guess an
 * omitted endpoint. Conditions/negative numbers belong only to their spans. */
export function bindRecognitionZeroBaseChange(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):ZeroBase|null{
 try{
  if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
    !recognitionHasUnfilteredLedgerScope(basis))return null;
  const e=source.evidence;
  if(e.text.length>150||e.syntax.length||e.incomplete.length||e.lexical.some(l=>l.quoted||l.kind==='entity'))return null;
  budget.tick(e.text.length+e.lexical.length);
  const m=phrase.exec(e.text),positions=m?.indices?.groups;
  if(!m?.groups||!positions)return null;
  const intent=spanOf(positions.intent),start=spanOf(positions.start),range=spanOf(positions.range),end=spanOf(positions.finish),
   units=spanOf(positions.finishUnit),relative=spanOf(positions.relative),startUnits=spanOf(positions.startUnit);
  if(!intent||!start||!range||!end||!units||!relative)return null;
  const has=(p:Span,kind:string,key:string)=>e.lexical.some(l=>sameSpan(p,l)&&l.kind===kind&&l.key===key);
  if(!has(intent,'operation','change')||!has(range,'marker','range')||!has(units,'unit','RUB')||startUnits&&!has(startUnits,'unit','RUB'))return null;
  const numeric=e.numbers.filter(n=>!n.quoted&&!n.wordNumberSpan),written=e.wordNumbers;
  const left=numeric.find(n=>sameSpan(n,start)),right=numeric.find(n=>sameSpan(n,end));
  const explicitZero=left?.alternatives.length===1&&left.alternatives[0]?.kind==='decimal'&&normalizedMoney(left.alternatives[0].value??'')?.minor==='0';
  if(explicitZero?numeric.length!==2||written.length!==0:numeric.length!==1||written.length!==1||
    !sameSpan(written[0]!,start)||written[0]!.kind!=='word_number'||written[0]!.quoted||written[0]!.formatAmbiguous||written[0]!.consumedScale||written[0]!.value!=='0')return null;
  const ds=right?.alternatives.filter(x=>x.kind==='decimal');
  if(ds?.length!==1||right!.alternatives.some(x=>x.kind!=='decimal'&&x.kind!=='expression'))return null;
  const endpoint=normalizedMoney(ds[0]!.value??'');
  if(!endpoint)return null;
  const direction=m.groups.intent!.toLowerCase();
  if((['рост','прирост'].includes(direction)&&endpoint.minor.startsWith('-'))||
   (['снижение','падение'].includes(direction)&&BigInt(endpoint.minor)>0n))return null;
  const makeProof=(interpretRelative:boolean):ZeroBaseProof=>{
   const node=variant(endpoint.decimal,interpretRelative),semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id:node.id,...leaf,parameters:node.parameters}]}));
   // An exact whole-source grammar accounts for every byte above. Record the
   // source occurrences, not fictitious text for the derived expression.
   const ob=(name:string,span:Span,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:string,unit:string|null):Obligation=>
    ({id:node.id+':'+name,...span,atom:{branch:node.id,owner,kind,path,normalized:v,role:name,unit,polarity:'positive',scope:'hypothetical'}});
   const obligations=[ob('arithmetic_change',intent,'intent',['action'],'compute',null),
    ob('baseline',start,'parameter',['parameters','formula.variables',0,'formula.variables.value'],'0','RUB'),
    ob('comparison_end',end,'parameter',['parameters','formula.variables',1,'formula.variables.value'],endpoint.decimal,'RUB'),
    ob('money',units,'condition',['parameters','formula.variables',1,'formula.variables.unit'],'money','RUB'),
    ...(startUnits?[ob('money_before',startUnits,'condition',['parameters','formula.variables',0,'formula.variables.unit'],'money','RUB')]:[]),
    ob('relative_change',relative,'condition',['parameters','formula.expression'],String(node.parameters!['formula.expression']),'percent')];
   const task=semantic.tasks[0]!;
   if(!same(task,{id:node.id,...leaf,parameters:node.parameters}))throw new TypeError('ANALYZER_ZERO_BASE_SEMANTIC_MISMATCH');
   const claims=obligations.map(o=>{
    let normalized:unknown=task;
    for(const k of o.atom.path)normalized=normalized&&typeof normalized==='object'&&Object.hasOwn(normalized,k)
     ?Reflect.get(normalized,k):undefined;
    if(!same(normalized,o.atom.normalized))throw new TypeError('ANALYZER_ZERO_BASE_SEMANTIC_MISMATCH');
    return {occurrence:o.id,atom:o.atom,sourceObligations:[o.id]};
   });
   if(compareRecognitionCoverage({original:e.text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,model:false,
    readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')throw new TypeError('ANALYZER_ZERO_BASE_COVERAGE_INVALID');
   return freezeRecognitionValue({status:'proven',mode:'zero_base_relative_change',frame:source.frame,node,semantic,expectedTask:task,obligations});
  };
  const proofs:[ZeroBaseProof,ZeroBaseProof]=[makeProof(false),makeProof(true)];
  const proof=freezeRecognitionValue({proofs,absoluteMinor:endpoint.minor});
  issued.set(proof,source);proofs.forEach(p=>proofIssued.set(p,source));return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
export const isIssuedZeroBaseProof=(p:ZeroBaseProof,source:RecognitionExtractionSource)=>proofIssued.get(p)===source&&isIssuedRecognitionExtractionSource(source);
export function recognitionZeroBasePorts(bound:ZeroBase){
 const source=issued.get(bound);
 if(!source||!isIssuedRecognitionExtractionSource(source))throw new TypeError('ANALYZER_ZERO_BASE_UNISSUED');
 return recognitionFormulaGraphPorts(source,bound.proofs.map(p=>p.node),node=>
  isIssuedRecognitionExtractionSource(source)&&bound.proofs.some(p=>isIssuedZeroBaseProof(p,source)&&same(p.node,node)));
}
export function zeroBaseResultAgrees(bound:ZeroBase,staged:NextRecognitionStaged){
 const source=issued.get(bound);
 if(!source||!isIssuedRecognitionExtractionSource(source))return false;
 const e=staged.execution, [abs,rel]=e?.outputs??[];
 const money=abs?.outputs[0]?.fact,percent=rel?.outputs[0]?.fact;
 if(!e||e.status!=='partial'||!same(e.metrics,{invocations:2,materializations:0})||e.outputs.length!==2||
  !same(staged.outcomes,bound.proofs.map(p=>({id:p.node.id,status:'semantic_ready',nodes:[p.node]})))||
  abs?.id!==absoluteZeroBaseNode||rel?.id!==relativeZeroBaseNode||abs.status!=='ok'||rel.status!=='unavailable'||
  abs.outputs.length!==1||rel.outputs.length!==1||abs.outputs[0]?.key!==recognitionResultKey||rel.outputs[0]?.key!==recognitionResultKey||
  money?.quality!=='exact'||money.referenceEligible||money.type!=='display_result'||
  !same(percent,{quality:'unavailable',reason:'CUSTOM_FORMULA_ZERO_DENOMINATOR'}))return false;
 const value=money.value;
 if(!value||typeof value!=='object'||Array.isArray(value)||value.kind!==owner||!Array.isArray(value.metrics)||value.metrics.length!==1)return false;
 const metric=value.metrics[0];
 return !!metric&&typeof metric==='object'&&!Array.isArray(metric)&&metric.metricId==='formula_money'&&metric.unit==='money'&&metric.value===bound.absoluteMinor;
}
