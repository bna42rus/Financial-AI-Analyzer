import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assertConnectedBrowserEntry} from './connected-browser-entry.mts';
import {assistantRuntimeManifest} from '../apps/api/src/analyzer-assistant-manifest.ts';

const root=new URL('../',import.meta.url),directory=fileURLToPath(root);
const git=(...args)=>execFileSync('git',args,{cwd:directory,encoding:'utf8'}).trim();
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const revision=process.env.CASHNEURO_CANDIDATE_REVISION??git('rev-parse','HEAD');
if(!/^[a-f0-9]{40}$/.test(revision)||git('rev-parse',revision+'^{commit}')!==revision||git('rev-parse',revision+'^{tree}')!==git('rev-parse','HEAD^{tree}'))throw Error('RELEASE_CANDIDATE_TREE_CHANGED');
execFileSync('git',['diff','--quiet','HEAD','--','.'],{cwd:directory});
const read=path=>readFile(new URL(path,root));
const primary=hash(await read('docs/product/master_spec_v1.pdf'));
if(primary!=='5255d758534e74c9329cb8437e8a862f4bf989999172903a862462294b4ce9c8')throw Error('RELEASE_PRIMARY_SPEC_CHANGED');
const manifest=await assistantRuntimeManifest(),source=await read('apps/api/src/assistant-workflow.ts'),match=/export const assistantWorkflowVersion = '([^']+)'/u.exec(source.toString());
if(!match)throw Error('RELEASE_WORKFLOW_MISSING');
const migrations={};
for(const name of ['0027_assistant_runtime.sql','0028_ai_classification.sql','0029_bank_description.sql','0030_marketplace_catalog.sql','0031_merchant_source.sql','0032_category_bindings.sql','0033_attention_queue.sql','0034_commerce_catalog.sql','0063_import_statement_period.sql','0064_import_statement_period_v2.sql','0065_import_statement_totals.sql','0066_obligations.sql','0067_obligation_settlements.sql','0068_analyzer_diagnostic_summary.sql','0069_analyzer_statement_dependencies.sql','0070_analyzer_chat_erasure.sql','0071_analyzer_recognition_diagnostics.sql','0072_analyzer_recorded_cash_views.sql','0073_analyzer_planned_obligation_dependencies.sql','0075_payment_plan.sql','0076_payment_plan_lineage.sql','0077_payment_plan_split_floor.sql','0078_analyzer_semantic_outer_claim.sql','0079_recognition_structured_preview_retirement.sql','0081_public_reference_directory.sql','0082_public_program_withdrawal.sql','0083_named_statement_banks.sql','0084_financial_agent_runtime.sql','0085_financial_agent_summary.sql','0086_analyzer_flash_diagnostic_label.sql','0087_analyzer_admin_review.sql','0088_analyzer_scenario_records.sql'])migrations[name]=hash(await read('packages/database/migrations/'+name));
for(const name of ['0074_statement_source_attestation.sql','0080_statement_source_operator_capability.sql']) migrations[name]=hash(await read('packages/database/migrations/'+name));
let frontend=null;
try{frontend=JSON.parse(await read('apps/web/dist/release.json'));}catch(error){if(error.code!=='ENOENT')throw error;}
const connected=frontend?.schema==='cashneuro-web-build/1'&&frontend?.mode==='connected'&&frontend?.profile==='finance'&&frontend?.apiOrigin==='https://test.cashneuro.ru'&&frontend?.revision===revision;
const assets={};
async function walk(base,relative=''){
 for(const entry of (await readdir(base,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
  const name=relative+entry.name,url=new URL(entry.name+(entry.isDirectory()?'/':''),base);
  if(entry.isDirectory())await walk(url,name+'/');
  else if(entry.isFile())assets[name]=hash(await readFile(url));
  else throw Error('RELEASE_ASSET_TYPE_INVALID');
 }
}
if(connected){
 const dist=new URL('apps/web/dist/',root);
 await assertConnectedBrowserEntry(fileURLToPath(dist));
 await walk(dist);
}
const result={version:'cashneuro-release-candidate/1',revision,treeSha:git('rev-parse',revision+'^{tree}'),primarySpecSha256:primary,lockfileSha256:hash(await read('pnpm-lock.yaml')),assistant:manifest,workflow:match[1],outerExecutionSchemaSha256:hash(await read('packages/database/src/analyzer-semantic-outer-schema.json')),structuredPreviewRetirementSchemaSha256:hash(await read('packages/database/src/recognition-structured-preview-schema.json')),worker:{sourceRevision:revision,entrySha256:hash(await read('apps/api/src/import-main.ts'))},migrations,frontend:{connected,manifest:frontend,assetCount:Object.keys(assets).length,assetsSha256:connected?hash(JSON.stringify(assets)):null,assets},paidCalls:0,modelAcceptance:'not_executed',recognition:{status:'not_attested_by_legacy_release',preflight:'scripts/check-recognition-release-preflight.mjs'},stagingInstalled:false,productionApproved:false,rollback:{additiveMigrationsRetained:true,restoreOldDatabaseOverNewWrites:false,afterNewCalendarOrBindingsWrites:'compatible_forward_fix_required'}};
result.statementSourceSchemaSha256=hash(await read('packages/database/src/statement-source-schema.json'));
const action=process.argv[2]??'--prepare';
if(process.argv.length>3||!['--prepare','--check','--write'].includes(action))throw Error('RELEASE_PREPARE_ARGUMENTS_INVALID');
const candidateFile=new URL('artifacts/release-candidate.json',root);
const candidateBytes=JSON.stringify(result,null,2)+'\n';
if(action!=='--prepare'&&!connected)throw Error('RELEASE_CONNECTED_FRONTEND_REQUIRED');
if(action==='--check'){
  // Recomputing a different digest is not a successful check of the
  // recorded artifact. Compare exact canonical bytes, including every asset.
  const saved=await readFile(candidateFile,'utf8').catch(error=>{
    if(error.code==='ENOENT')throw Error('RELEASE_CANDIDATE_MANIFEST_REQUIRED');
    throw error;
  });
  if(saved!==candidateBytes)throw Error('RELEASE_CANDIDATE_MANIFEST_MISMATCH');
}
if(action==='--write'){
  await mkdir(new URL('artifacts/',root),{recursive:true});
  await writeFile(candidateFile,candidateBytes,{mode:0o600});
}
console.log(JSON.stringify({...result,frontend:{...result.frontend,assets:undefined}},null,2));
