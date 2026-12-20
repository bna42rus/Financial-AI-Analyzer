import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionHasUnfilteredLedgerScope,type RecognitionResultExplanationView} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';

type Owner='deposit'|'loan';
const h='[ \\t\\u00a0\\u202f]';
const subject='(?:'+h+'+(?<owner>вклада|кредита|займа))?';
const result='(?:(?:этот|данный|последний|сохран[её]нный)'+h+'+)?(?:расч[её]т|результат)';
const method='(?:формулу(?:'+h+'+расч[её]та)?|метод'+h+'+расч[её]та)';
const noChange='(?:без'+h+'+пересч[её]та|не'+h+'+пересчитывай(?:те)?'+h+'+и'+h+'+не'+h+'+меняй(?:те)?'+h+'+данные)';
// A single exact result or formula clause, optionally qualified to a
// product. The suffix "without formulas" cannot modify a formula request.
const grammar=new RegExp('^'+h+'*(?<action>объясни(?:те)?|поясни(?:те)?)'+h+'+(?:(?<plain>'+result+')|(?<formula>'+method+'))'+subject+
 '(?:'+h+'+(?<simple>без'+h+'+формул|простыми'+h+'+словами))?'+
 '(?:'+h+'*(?:[,;]'+h+'*|'+h+'+)'+noChange+')?'+h+'*[.!?]?'+h+'*$(?![\\s\\S])','diu');
const families=recognitionWire.registry.canonicalFamilies as Record<string,{signatures?:unknown;slots?:Record<string,{type?:string;required?:boolean}>;rules?:string[]} >|undefined;
const declared=families?.explanation;
const registered=Array.isArray(declared?.signatures)&&declared.signatures.some(s=>same(s,{action:'explain',subject:'financial_concept'}))&&
 declared.slots?.financial_question?.type==='source_literal'&&declared.slots.financial_question.required===true&&
 declared.rules?.includes('dedicated_result_context_view')&&declared.rules.includes('exact_financial_clause')&&declared.rules.includes('no_new_data_or_effect');
function speech(text:string){
 if(text.length>256||/[\p{Cf}\p{Cs}\r\n]/u.test(text))return null;
 const match=grammar.exec(text);
 return match&&!(match.groups?.formula&&match.groups.simple)?match:null;
}
function selection(match:RegExpExecArray,context:Owner):RecognitionResultExplanationView{
 const owner=match.groups?.owner?(match.groups.owner.toLowerCase()==='вклада'?'deposit':'loan'):context;
 return match.groups?.formula?owner==='loan'?'loan_result_formula':'deposit_result_formula':
  owner==='loan'?'loan_result_plain':'deposit_result_plain';
}
/** A hint for admission only. An explicit product cannot be redirected to
 * a differently typed parent. Generic "this" is for the current proved owner. */
export function potentialRecognitionResultExplanation(text:string,context:Owner='deposit'){
 const match=speech(text);
 return match?selection(match,context):null;
}
export function recognitionResultExplanationIntent(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,context:Owner){
 if(!registered||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  !recognitionHasUnfilteredLedgerScope(basis)||basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash)return null;
 const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence,match=speech(text),action=match?.indices?.groups?.action;
 if(!match||!action||syntax.length||numbers.length||wordNumbers.length||incomplete.length)return null;
 try{
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined)||
   !lexical.some(x=>x.kind==='action'&&x.key==='explain'&&x.start===action[0]&&x.end===action[1]))return null;
  return selection(match,context);
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
