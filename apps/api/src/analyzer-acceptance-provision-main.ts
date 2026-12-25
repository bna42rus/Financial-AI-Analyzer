/** Local root command; credential is read over stdin and never logged.
 * Does not load the assistant provider or create paid receipts. */
import {readFileSync} from 'node:fs';
import {chmod,lstat,mkdir,open,rename,unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
import {Pool} from 'pg';
import {stagingDatabase} from './runtime-key.ts';
import {assistantRuntimeManifest} from './analyzer-assistant-manifest.ts';
import {prepareFinance} from './finance.ts';
import {prepareStandardAcceptance} from './analyzer-acceptance-provision.ts';
import {acceptanceSealDirectory,acceptanceSealPathFor,readAcceptanceSeal,parseAcceptanceSeal,inspectAcceptanceSeal,makeAcceptanceSeal,makeGoalHistoryAcceptanceSeal,makeCreditAcceptanceSeal,sealDataSet} from './analyzer-acceptance-seal.ts';
import type {AcceptanceSeal,SealedDataSet} from './analyzer-acceptance-seal.ts';
import {goalHistoryAnchorMonth} from './analyzer-standard-ledger.ts';

async function pendingSeal(pending:string,dataSet:SealedDataSet):Promise<AcceptanceSeal|undefined>{
 let file;
 try{file=await open(pending,constants.O_RDONLY|constants.O_NOFOLLOW);}
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw e;}
 try{const info=await file.stat();if(!info.isFile()||info.uid!==0||info.nlink!==1||(info.mode&0o077)!==0||info.size>16384)throw Error('ACCEPTANCE_PENDING_SEAL_DENIED');
  const seal=parseAcceptanceSeal(JSON.parse(await file.readFile('utf8')));if(sealDataSet(seal)!==dataSet)throw Error('ACCEPTANCE_PENDING_SEAL_DENIED');return seal;
 }finally{await file.close();}
}
let pool:Pool|undefined;
try{
 if(process.getuid?.()!==0||process.argv.length!==3||!['--prepare','--verify','--renew-existing'].includes(process.argv[2]??''))throw Error('ACCEPTANCE_LOCAL_ROOT_REQUIRED');
 const input=JSON.parse(readFileSync(0,'utf8'));
 if(!input||typeof input.email!=='string'||typeof input.userId!=='string'||!/^[A-Za-z0-9_-]{1,256}$/u.test(input.userId)||
  typeof input.databaseUrl!=='string'||typeof input.sourceSha256!=='string')throw Error('ACCEPTANCE_PREPARATION_INPUT_INVALID');
 const dataSet:SealedDataSet=input.dataSet??'standard_ledger';
 if(dataSet!=='standard_ledger'&&dataSet!=='goal_history'&&dataSet!=='credit_ledger')throw Error('ACCEPTANCE_DATASET_INVALID');
 const acceptanceSealPath=acceptanceSealPathFor(dataSet,input.userId);
 const pending=acceptanceSealPath+'.pending',legacyPending=acceptanceSealDirectory+'/.pending-'+dataSet.replaceAll('_','-')+'.json';
 const operations=dataSet==='goal_history'?9:dataSet==='credit_ledger'?2:20;
 stagingDatabase('staging',input.databaseUrl);
 const url=new URL(input.databaseUrl);
 if(url.username!=='finance_api'||url.pathname!=='/finance_staging')throw Error('ACCEPTANCE_DATABASE_DENIED');
 const source=(await assistantRuntimeManifest()).sourceSha256;
 if(source!==input.sourceSha256)throw Error('ACCEPTANCE_RELEASE_MISMATCH');
 if(process.argv[2]==='--prepare')await mkdir(acceptanceSealDirectory,{mode:0o755,recursive:true});
 const directory=await lstat(acceptanceSealDirectory);
 if(!directory.isDirectory()||directory.uid!==0||(directory.mode&0o022)!==0)throw Error('ACCEPTANCE_SEAL_DIRECTORY_DENIED');
 if(process.argv[2]==='--prepare')await chmod(acceptanceSealDirectory,0o755);
 pool=new Pool({connectionString:input.databaseUrl,max:1,connectionTimeoutMillis:5000,statement_timeout:20000});
 const db=await pool.connect();let committed=false,wrotePending=false;
 try{
  const identity=(await db.query('SELECT current_user AS role,current_database() AS name')).rows[0];
  if(identity?.role!=='finance_api'||identity.name!=='finance_staging')throw Error('ACCEPTANCE_DATABASE_DENIED');
  await db.query('BEGIN');
  await prepareFinance(db,input.userId);
  const account=(await db.query('SELECT email,email_verified FROM identity.auth_user WHERE id=$1',[input.userId])).rows[0];
  if(!account?.email_verified||account.email.toLowerCase()!==input.email)throw Error('ACCEPTANCE_ACCOUNT_MISMATCH');
  const existing=await readAcceptanceSeal(dataSet,input.userId),scopedPending=await pendingSeal(pending,dataSet);
  if(scopedPending&&scopedPending.userId!==input.userId)throw Error('ACCEPTANCE_PENDING_SEAL_DENIED');
  const legacy=await pendingSeal(legacyPending,dataSet);
  const unpublished=scopedPending??(legacy?.userId===input.userId?legacy:undefined);
  if(scopedPending&&legacy?.userId===input.userId)throw Error('ACCEPTANCE_PENDING_SEAL_RECONCILIATION_REQUIRED');
  if(process.argv[2]==='--verify'){
   if(!existing||unpublished||!await inspectAcceptanceSeal(db,input.userId,source,existing))throw Error('ACCEPTANCE_SEAL_NOT_READY');
   await db.query('ROLLBACK');committed=true;
   console.log(JSON.stringify({status:'VERIFIED',dataSet,operations,paidCalls:0}));
  }else{
   // A previous root-issued permit can be refreshed only if the entire
   // original snapshot still matches. Never bless changed user data.
   if(existing&&unpublished)throw Error('ACCEPTANCE_PENDING_SEAL_RECONCILIATION_REQUIRED');
   if(process.argv[2]==='--renew-existing'&&(!existing||unpublished))throw Error('ACCEPTANCE_EXISTING_SEAL_REQUIRED');
   const prior=existing??unpublished;
   let permit:AcceptanceSeal;
   if(prior){
    const originalTime=new Date(Date.parse(prior.expiresAt)-(prior.version==='cashneuro-goal-history-acceptance-seal/1'?24*3600000:1));
    if(!await inspectAcceptanceSeal(db,input.userId,prior.sourceSha256,prior,originalTime))throw Error('ACCEPTANCE_EXISTING_DATASET_CHANGED');
    if(prior.version==='cashneuro-goal-history-acceptance-seal/1'){
     if(prior.anchorMonth!==goalHistoryAnchorMonth(new Date()))throw Error('ACCEPTANCE_GOAL_HISTORY_MONTH_CHANGED');
     permit=await makeGoalHistoryAcceptanceSeal(db,input.userId,source,prior.labels);
    }else if(prior.version==='cashneuro-credit-ledger-acceptance-seal/1')permit=await makeCreditAcceptanceSeal(db,input.userId,source,prior.labels);
    else permit=await makeAcceptanceSeal(db,input.userId,source,prior.labels);
   }else permit=await prepareStandardAcceptance(db,input.userId,source,dataSet);
   if(unpublished)await unlink(scopedPending?pending:legacyPending);
   const file=await open(pending,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
   wrotePending=true;
   try{await file.writeFile(JSON.stringify(permit)+'\n');await file.sync();}finally{await file.close();}
   await db.query('COMMIT');committed=true;
   // Publish a root-owned read-only-to-runtime document. It contains only
   // synthetic IDs/hash, never financial contents, emails or credentials.
   const pub=await open(pending,constants.O_RDONLY|constants.O_NOFOLLOW);
   try{await pub.chmod(0o644);await pub.sync();}finally{await pub.close();}
   await rename(pending,acceptanceSealPath);
   console.log(JSON.stringify({status:'PREPARED',dataSet,operations,paidCalls:0}));
  }
 }catch(e){if(!committed){try{await db.query('ROLLBACK');}catch{}if(wrotePending){try{await unlink(pending);}catch{}}}throw e;}
 finally{db.release();}
}catch(e){const code=e instanceof Error&&/^ACCEPTANCE_[A-Z0-9_]+$/u.test(e.message)?e.message:'ACCEPTANCE_PREPARATION_FAILED';console.error(code);process.exitCode=1;}
finally{await pool?.end();}
