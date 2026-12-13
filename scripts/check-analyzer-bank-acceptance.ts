/** Run only from a reviewed release, as an unprivileged user. */
import {mkdtemp,readFile,lstat,writeFile,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {publicFinancialFetch} from '../apps/api/src/financial-sources.ts';
import {collectBankMatrix,bankMatrixSummary,replayBankReview,inspectCapturedBankFacts,collectBankTariffDocuments,captureReviewedBankPdf} from './analyzer-bank-acceptance.ts';
const args=process.argv.slice(2),revision=args.find(a=>/^--sha=[a-f0-9]{40}$/u.test(a))?.slice(6);
if(!revision)throw new TypeError('BANK_ACCEPTANCE_SHA_REQUIRED');
if(args.length===2&&args.includes('--capture')){
 if(process.env.APP_ENV!=='staging'||process.getuid?.()===0)throw new TypeError('BANK_ACCEPTANCE_STAGING_UNPRIVILEGED_REQUIRED');
 const release=await realpath(fileURLToPath(new URL('../',import.meta.url)));
 if(release!=='/srv/cashneuro/staging/backend-releases/'+revision)throw new TypeError('BANK_ACCEPTANCE_ACTIVE_RELEASE_PATH_REQUIRED');
 const dir=await mkdtemp(join(tmpdir(),'cashneuro-bank-evidence-'));
 const {manifest,manifestSha256}=await collectBankMatrix(dir,revision,publicFinancialFetch,()=>new Date(),'live_public_http');
 const report={...bankMatrixSummary(manifest),manifestSha256,evidenceDirectory:dir};
 await writeFile(join(dir,'summary.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});
 const reviewTemplate={version:'cashneuro-bank-review/1',manifestSha256,reviewer:'',rows:manifest.rows.filter(r=>r.bodySha256).map(r=>({bank:r.bank,product:r.product,bodySha256:r.bodySha256,expectedTerms:null,notes:''}))};
 await writeFile(join(dir,'review-template.json'),JSON.stringify(reviewTemplate,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log(JSON.stringify(report));
 process.exitCode=2; // Collection alone is never paid admission.
}else if(args.length===2&&args.includes('--tariff-documents')){
 if(process.env.APP_ENV!=='staging'||process.getuid?.()===0)throw new TypeError('BANK_ACCEPTANCE_STAGING_UNPRIVILEGED_REQUIRED');
 const release=await realpath(fileURLToPath(new URL('../',import.meta.url)));
 if(release!=='/srv/cashneuro/staging/backend-releases/'+revision)throw new TypeError('BANK_ACCEPTANCE_ACTIVE_RELEASE_PATH_REQUIRED');
 const dir=await mkdtemp(join(tmpdir(),'cashneuro-bank-documents-'));
 const report=await collectBankTariffDocuments(dir,revision,publicFinancialFetch,()=>new Date(),'live_public_http');
 console.log(JSON.stringify({...report,evidenceDirectory:dir}));
 process.exitCode=2;
}else if(args.length===6&&args.some(a=>a.startsWith('--capture-pdf='))){
 if(process.env.APP_ENV!=='staging'||process.getuid?.()===0)throw new TypeError('BANK_ACCEPTANCE_STAGING_UNPRIVILEGED_REQUIRED');
 const release=await realpath(fileURLToPath(new URL('../',import.meta.url)));
 if(release!=='/srv/cashneuro/staging/backend-releases/'+revision)throw new TypeError('BANK_ACCEPTANCE_ACTIVE_RELEASE_PATH_REQUIRED');
 const argument=(name:string)=>{const matches=args.filter(a=>a.startsWith(name+'='));if(matches.length!==1||matches[0]!.length===name.length+1)throw new TypeError('BANK_PDF_ARGUMENTS');return matches[0]!.slice(name.length+1);};
 const source=argument('--source-dir'),hash=argument('--manifest-sha'),url=argument('--capture-pdf');
 const bank=argument('--bank') as Parameters<typeof captureReviewedBankPdf>[2],product=argument('--product') as Parameters<typeof captureReviewedBankPdf>[3];
 const dir=await mkdtemp(join(tmpdir(),'cashneuro-bank-pdf-'));
 // Do not call the extra-CA transport for a dynamically approved PDF.
 const report=await captureReviewedBankPdf(source,hash,bank,product,url,dir,fetch,()=>new Date(),revision);
 console.log(JSON.stringify({...report,evidenceDirectory:dir}));
 process.exitCode=2;
}else if(args.length===3&&args.some(a=>a.startsWith('--inspect-capture='))&&args.some(a=>a.startsWith('--manifest-sha='))){
 const dir=args.find(a=>a.startsWith('--inspect-capture='))!.slice('--inspect-capture='.length);
 const hash=args.find(a=>a.startsWith('--manifest-sha='))!.slice('--manifest-sha='.length);
 console.log(JSON.stringify(await inspectCapturedBankFacts(dir,hash,revision)));
 process.exitCode=2;
}else if(args.length===3&&args.some(a=>a.startsWith('--replay='))&&args.some(a=>a.startsWith('--review='))){
 const dir=args.find(a=>a.startsWith('--replay='))!.slice(9),review=args.find(a=>a.startsWith('--review='))!.slice(9);
 const meta=await lstat(review);
 if(!meta.isFile()||meta.isSymbolicLink()||meta.size>8_000_000)throw new TypeError('BANK_ACCEPTANCE_REVIEW_INVALID');
 const result=await replayBankReview(dir,JSON.parse(await readFile(review,'utf8')),revision);
 console.log(JSON.stringify(result));
 process.exitCode=2;
}else throw new TypeError('BANK_ACCEPTANCE_ARGUMENTS');
