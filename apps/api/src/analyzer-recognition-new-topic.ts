import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {foldRecognitionText,recognitionNewTaskForms} from './analyzer-recognition-extraction.ts';
import {nowDiscourseParticle} from '../../../packages/analyzer/src/next/independent-composition.ts';

type Span=Readonly<{start:number;end:number}>;
export type RecognitionNewTopic=Readonly<{frame:RecognitionSourceFrame;prefix:Span;marker:Span;body:Span}>;
const issued=new WeakMap<RecognitionNewTopic,RecognitionExtractionSource>();
const horizontal=/^[ \t\u00a0\u202f]*$/u;
const space=/[ \t\u00a0\u202f]/u;
const bareTemporal=/^[а-яё]+[ \t\u00a0\u202f]+$/iu;
const overlaps=(x:Span,y:Span)=>x.start<y.end&&y.start<x.end;

/** No authority: avoids reopening a catalogue for ordinary C06 scalar replies. */
export const potentialRecognitionNewTopic=(text:string)=>{
 const colon=text.indexOf(':');if(colon<1||colon>256)return false;
 const prefix=foldRecognitionText(text.slice(0,colon)).value;
 return recognitionNewTaskForms.some(f=>prefix===f||prefix===nowDiscourseParticle+' '+f);
};

/** Scope: one complete, unquoted V4 new_task marker at the beginning, followed
 * by an explicit colon and a wholly proved new body. The already supported
 * temporal discourse particle supplies no authority on its own. No state,
 * access, old result, deletion, or implicit permission is changed. */
export function bindRecognitionNewTopic(source:RecognitionExtractionSource,budget:RecognitionWorkBudget):RecognitionNewTopic|null {
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence;
 if(syntax.length||incomplete.length)return null;
 try{
  budget.tick(text.length);
  const colon=text.indexOf(':');if(colon<1)return null;
  let start=0,body=colon+1;
  while(start<colon&&space.test(text[start]!))start++;
  while(body<text.length&&space.test(text[body]!))body++;
  if(body===text.length||/\p{White_Space}/u.test(text[body]!))return null;
  const prefix={start:0,end:body};
  const tokens=lexical.filter(x=>(budget.tick(),overlaps(x,prefix)));
  const marker=tokens.length===1?tokens[0]:undefined;
  if(!marker||marker.kind!=='marker'||marker.key!=='new_task'||marker.quoted||marker.start<start||marker.end>colon||
     !horizontal.test(text.slice(marker.end,colon)))return null;
  const before=text.slice(start,marker.start);
  if(before&&(!bareTemporal.test(before)||foldRecognitionText(before).value!==nowDiscourseParticle))return null;
  for(const list of [numbers,wordNumbers])for(const x of list){
   budget.tick();if(overlaps(x,prefix))return null;
  }
  const offer=Object.freeze({frame:source.frame,prefix:Object.freeze(prefix),
    marker:Object.freeze({start:marker.start,end:marker.end}),body:Object.freeze({start:body,end:text.length})});
  issued.set(offer,source);return offer;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function isIssuedRecognitionNewTopic(offer:RecognitionNewTopic,source:RecognitionExtractionSource){
 return issued.get(offer)===source&&isIssuedRecognitionExtractionSource(source);
}
