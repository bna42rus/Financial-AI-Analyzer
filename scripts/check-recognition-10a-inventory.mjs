/** Exact public stage-10A registry inventory vs the runtime descriptor generator.
 * Never open a private corpus or accept unpinned test JSON as the authority. */
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {basename} from 'node:path';
import {readAcceptanceBytes} from './analyzer-acceptance-input.ts';
import {declaredRecognitionVariants} from './analyzer-recognition-release-accounting.ts';
import {recognitionExecutionKey} from '../apps/api/src/analyzer-recognition-catalogue.ts';

const pin='f65ea1f6f6d50b4b7fb206f12222ff304fcc0583b094e2032c8347f022612789';
const encode=r=>JSON.stringify([r.key,r.owner,r.variant]);
/** A matching number of rows does not establish matching ownership, variant
 * or one-to-one coverage; an unauthorized extra is as important as a gap. */
export function compare10ADeclarationRows(expected,actual){
 const rows=xs=>{const set=new Set(xs.map(encode));if(set.size!==xs.length)throw Error('DUPLICATE_10A_DECLARATION');return set;};
 const e=rows(expected),a=rows(actual);
 return {expected:e.size,current:a.size,missing:[...e].filter(k=>!a.has(k)).sort(),extra:[...a].filter(k=>!e.has(k)).sort()};
}
export function check10AIndex(path){
 if(basename(path)!=='coverage-index.json')throw Error('PUBLIC_10A_COVERAGE_INDEX_REQUIRED');
 const input=readAcceptanceBytes(path,2_000_000,'PUBLIC_10A_COVERAGE_INDEX_REQUIRED');
 if(createHash('sha256').update(input.bytes).digest('hex')!==pin)throw Error('PUBLIC_10A_COVERAGE_INDEX_HASH_MISMATCH');
 const index=JSON.parse(input.text);
 if(index.version!=='cashneuro-acceptance-coverage/1'||index.status!=='REQUIRES_PRODUCTION_EVIDENCE')throw Error('PUBLIC_10A_COVERAGE_INDEX_INVALID');
 const declared=index.signatureRows.flatMap(row=>(row.variants??[null]).map(variant=>({
  key:recognitionExecutionKey(row.signature),owner:row.legacyOwner,variant
 })));
 const diff=compare10ADeclarationRows(declared,declaredRecognitionVariants().filter(row=>!row.internal));
 return {version:'cashneuro-public-10a-declaration-check/1',sourceSha256:pin,
  status:diff.missing.length||diff.extra.length?'DECLARATION_MISMATCH':'DECLARATIONS_MATCH',
  signatureRows:index.signatureRows.length,taskSlots:index.taskSlots.length,dialogueObligations:index.allDialogueObligations.length,
  ...diff,runtimeExecution:'NOT_RUN',acceptance:'NOT_GRADED'};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  if(process.argv.length!==3)throw Error('PUBLIC_10A_COVERAGE_INDEX_REQUIRED');
  const r=check10AIndex(process.argv[2]);console.log(JSON.stringify(r,null,2));
  if(r.status!=='DECLARATIONS_MATCH')process.exitCode=2;
 }catch(error){console.error(['PUBLIC_10A_COVERAGE_INDEX_REQUIRED','PUBLIC_10A_COVERAGE_INDEX_HASH_MISMATCH','DUPLICATE_10A_DECLARATION'].includes(error?.message)?error.message:'PUBLIC_10A_COVERAGE_INDEX_INVALID');process.exitCode=2;}
}
