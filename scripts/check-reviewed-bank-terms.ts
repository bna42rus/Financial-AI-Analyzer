/** Diagnostic only; inputs are prior offline PDF review JSON outputs. */
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {reconcileReviewedBankTerms,prepareReviewedBankPdfDraft} from './reviewed-bank-terms.ts';
const args=process.argv.slice(2);
if(args.length<2||args.length>41||!/^--date=\d{4}-\d{2}-\d{2}$/u.test(args[0]!))throw new TypeError('BANK_PDF_CANDIDATE_ARGUMENTS');
const date=args[0]!.slice(7);
const draft=args[1]?.startsWith('--draft-through=')?args[1].slice('--draft-through='.length):undefined;
if(draft!==undefined&&(args.length!==3||!/^\d{4}-\d{2}-\d{2}$/u.test(draft)))throw new TypeError('BANK_PDF_CANDIDATE_ARGUMENTS');
const reports:unknown[]=[];
for(const path of args.slice(draft===undefined?1:2)){
 if(!path||path.startsWith('--'))throw new TypeError('BANK_PDF_CANDIDATE_ARGUMENTS');
 const fd=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const meta=await fd.stat();
  if(!meta.isFile()||meta.size<1||meta.size>1_000_000)throw new TypeError('BANK_PDF_CANDIDATE_INPUT');
  const bytes=Buffer.alloc(meta.size+1);
  let length=0;
  while(length<bytes.length){
   const {bytesRead}=await fd.read(bytes,length,bytes.length-length,null);
   if(!bytesRead)break;
   length+=bytesRead;
  }
  if(length!==meta.size)throw new TypeError('BANK_PDF_CANDIDATE_INPUT');
  reports.push(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,length))));
 }finally{await fd.close();}
}
console.log(JSON.stringify(draft===undefined?reconcileReviewedBankTerms(reports,date):prepareReviewedBankPdfDraft(reports[0],date,draft)));
process.exitCode=2; // Even compatible terms are NOT admitted for live calculations.
