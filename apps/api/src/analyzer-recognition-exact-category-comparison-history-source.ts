import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion,recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {recognitionUnsignedWordCardinal} from './analyzer-recognition-word-numbers.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';

export const recognitionExactCategoryComparisonHistorySourceVersion='cashneuro-recognition-exact-category-comparison-history-source/1' as const;
const selector=Object.freeze({
 count:2,recency:'immediately_preceding_same_chat',grain:'calendar_month',metric:'expenses',grouping:'category',
 direction:'earlier_calendar_month_to_later_calendar_month',result:'positive_growth',
} as const);
type Span=Readonly<{start:number;end:number}>;
type Spans=Readonly<{
 command:Span;count:Span;recency:Span;month:Span;chat:Span;category:Span;growth:Span;metric?:Span;
}>;
export type RecognitionExactCategoryComparisonHistorySource=Readonly<{
 version:typeof recognitionExactCategoryComparisonHistorySourceVersion;frame:RecognitionSourceFrame;
 selector:typeof selector;spans:Spans;partitionDigest:string;
}>;
const issued=new WeakMap<RecognitionExactCategoryComparisonHistorySource,RecognitionExtractionSource>();
const h=String.raw`[ \t\u00a0\u202f]`,w=h+'+';
const head=new RegExp('^'+h+'*(?<command>сравни(?:ть)?|сопоставь|сопоставить)'+w+
 '(?:(?<firstCount>два|2)'+w+'(?<afterCount>последних)|(?<beforeCount>последние)'+w+'(?<secondCount>два|2))'+w+
 '(?:календарных'+w+')?(?<month>месяца)'+w+
 '(?<chat>из'+w+'(?:(?:нашего|этого|текущего)'+w+')?(?:разговора|диалога|чата)|в'+w+
 '(?:этом|нашем|текущем)'+w+'(?:разговоре|диалоге|чате))'+h+'*[.:;]'+h+'*','diu');
const condition=new RegExp('^(?:по'+w+'каким'+w+'(?<namedCategory>категориям)'+w+'(?:был'+w+')?(?<nounGrowth>рост)'+
 '(?:'+w+'(?<implicitMetric>расходов|трат))?|в'+w+'каких'+w+'(?<directCategory>категориях)'+w+
 '(?:(?<leadingMetric>расходы|траты)'+w+'(?<postGrowth>выросли|увеличились)|(?<preGrowth>выросли|увеличились)'+w+
 '(?<trailingMetric>расходы|траты)))'+h+'*[.?!]?'+h+'*$(?![\\s\\S])','diu');
type Lexeme=RecognitionExtractionSource['evidence']['lexical'][number];
const extent=([start,end]:[number,number],off=0):Span=>({start:start+off,end:end+off});
const same=(a:Span,b:Span)=>a.start===b.start&&a.end===b.end;
const within=(a:Span,b:Span)=>a.start<=b.start&&a.end>=b.end;
const role=(lexical:readonly Lexeme[],span:Span,kind:Lexeme['kind'],key:string)=>
 lexical.some(t=>t.kind===kind&&t.key===key&&same(t,span));
function admittedBasis(source:RecognitionExtractionSource,basis:JsonObject){
 if(!isIssuedRecognitionCatalogSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.registryHash!==recognitionWire.registryHash||basis.registryVersion!==recognitionWire.registry.version||
    basis.certificate!==recognitionDigest(null)||basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
    ![basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation].every(x=>typeof x==='string'&&x.length>0)||
    ![basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision))return false;
 // This is only the structurally pinned *starting* checkpoint selected by the
 // request's authenticated basis. It is not proof of any persisted row or MAC.
 return basis.checkpointHead!==source.frame.requestId&&isRecognitionCheckpoint({version:recognitionCheckpointVersion,
  head:basis.checkpointHead,mac:basis.checkpointMac});
}

function surfaceSpans(text:string):Readonly<{spans:Spans;nounGrowth:boolean}>|null{
 if(text.length>320||/[\p{Cc}\p{Cf}]/u.test(text.replaceAll('\t','')))return null;
 const first=head.exec(text),firstGroups=first?.indices?.groups;
 if(!first||!firstGroups?.command||!firstGroups.month||!firstGroups.chat)return null;
 const count=firstGroups.firstCount??firstGroups.secondCount,recency=firstGroups.afterCount??firstGroups.beforeCount;
 if(!count||!recency)return null;
 const off=first[0].length,second=condition.exec(text.slice(off))?.indices?.groups;
 if(!second)return null;
 const category=second.namedCategory??second.directCategory,growth=second.nounGrowth??second.postGrowth??second.preGrowth;
 const metric=second.implicitMetric??second.leadingMetric??second.trailingMetric;
 if(!category||!growth)return null;
 const spans={command:extent(firstGroups.command),count:extent(count),recency:extent(recency),month:extent(firstGroups.month),
  chat:extent(firstGroups.chat),category:extent(category,off),growth:extent(growth,off),...(metric?{metric:extent(metric,off)}:{})};
 return {spans,nounGrowth:!!second.nounGrowth};
}

/** Bounded, text-only optimization for the isolated lane. A matching shape
 * does not establish a catalog, checkpoint, historical report or any grant. */
export function potentialRecognitionExactCategoryComparisonHistorySource(text:string):boolean{
 return surfaceSpans(text)!==null;
}

function sourceSpans(source:RecognitionExtractionSource,budget:RecognitionWorkBudget):Spans|null{
 const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence;
 if(text.length>320||syntax.length||incomplete.length)return null;
 budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length);
 if(lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined))return null;
 const shape=surfaceSpans(text);
 if(!shape)return null;
 const {spans,nounGrowth}=shape;
 // The only number in the turn is cardinal count. Calendar boundaries,
 // offsets, years, percentages, quoted labels and IDs must not leak into
 // the selector. Written and decimal extraction are checked independently.
 const [numeric]=numbers,[written]=wordNumbers;
 if(!(numeric&&numbers.length===1&&wordNumbers.length===0&&!numeric.quoted&&!numeric.wordNumberSpan&&numeric.raw==='2'&&
      numeric.alternatives.length===1&&numeric.alternatives[0]?.kind==='decimal'&&same(numeric,spans.count)||
    written&&numbers.length===0&&wordNumbers.length===1&&same(written,spans.count)&&recognitionUnsignedWordCardinal(written)===2))return null;
 if(!role(lexical,spans.command,'operation','compare')||!role(lexical,spans.month,'unit','month')||
    !role(lexical,spans.category,'role','category')||
    nounGrowth&&!role(lexical,spans.growth,'operation','change')||
    spans.metric&&!role(lexical,spans.metric,'metric','expenses'))return null;
 // Other lexemes are only the coextensive registered command/metric aliases
 // and deictic grammar not carrying an operand. Nothing may cross the roles.
 if(lexical.some(t=>!(
   same(t,spans.command)&&(t.kind==='operation'&&t.key==='compare'||t.kind==='action'&&t.key==='compute')||
   same(t,spans.recency)&&t.kind==='marker'&&t.key==='last_n'||
   same(t,spans.month)&&t.kind==='unit'&&t.key==='month'||
   within(spans.chat,t)&&t.kind==='marker'&&t.key==='current'||
   same(t,spans.category)&&t.kind==='role'&&t.key==='category'||
   same(t,spans.growth)&&t.kind==='operation'&&t.key==='change'||
   spans.metric&&same(t,spans.metric)&&(t.kind==='metric'||t.kind==='subject')&&t.key==='expenses'
 )))return null;
 return spans;
}

/** Dormant C04 intent only: the source names a count, recency and compatible
 * native report type, not calendar values or specific reports. A later closed
 * resolver must authenticate the active pin and its immediate predecessor,
 * independently prove both current complete monthly expense/category reports,
 * and sort by their actual calendar windows. No scan or attachment to an
 * arbitrary prior report is authorized by this source witness. */
export function proveRecognitionExactCategoryComparisonHistorySource(source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget):RecognitionExactCategoryComparisonHistorySource|null{
 if(!admittedBasis(source,basis))return null;
 try{
  const spans=sourceSpans(source,budget);
  if(!spans)return null;
  const proof=freezeRecognitionValue({version:recognitionExactCategoryComparisonHistorySourceVersion,frame:source.frame,
   selector,spans,partitionDigest:recognitionDigest({frame:source.frame,selector,spans})});
  issued.set(proof,source);
  return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

export function readRecognitionExactCategoryComparisonHistorySource(proof:RecognitionExactCategoryComparisonHistorySource,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionExactCategoryComparisonHistorySource|null{
 if(issued.get(proof)!==source||proof.frame!==source.frame||!admittedBasis(source,basis))return null;
 try{budget.tick();return proof;}
 catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
