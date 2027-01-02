import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import type { PoolConfig } from 'pg';

type FixtureOptions = { beforeNamedBanks?:boolean; beforeProgramGuardMigration?:boolean; beforeSemanticOuterClaimMigration?:boolean; beforeStructuredPreviewRetirementMigration?:boolean; beforePaymentPlanMigration?: boolean; name?: 'finance_staging'; privateSocket?: {
  directory:string;dataDirectory:string;port:number;
} };

/** Dedicated disposable cluster only. CI provisions official PostgreSQL 18 as a service. */
export async function postgresFixture(options: FixtureOptions = {}) {
  const socket=options.privateSocket,connectionString=socket?undefined:process.env.SECURITY_TEST_DATABASE_URL;
  if (!socket&&!connectionString) throw new Error('SECURITY_TEST_DATABASE_URL must point to an isolated PostgreSQL 18 test cluster');
  const url=connectionString?new URL(connectionString):undefined;
  if(url&&!['127.0.0.1','localhost'].includes(url.hostname))throw new Error('Security tests require a local disposable database');
  if(socket){
    if(options.name||!isAbsolute(socket.directory)||!isAbsolute(socket.dataDirectory)||dirname(socket.directory)!==dirname(socket.dataDirectory)||
      !Number.isInteger(socket.port)||socket.port<1024||socket.port>65535)throw new Error('Synthetic private PostgreSQL socket required');
    for(const dir of [socket.directory,socket.dataDirectory]){
      const info=await stat(dir);
      if(dir!==await realpath(dir)||!info.isDirectory()||(info.mode&0o077)!==0||info.uid!==process.getuid?.())
        throw new Error('Synthetic private PostgreSQL directory required');
    }
  }
  const pools:Pool[]=[];
  function open(config:PoolConfig){
    const pool=new Pool(config);
    pools.push(pool);
    return pool;
  }
  try{return await initializeFixture(options,url,connectionString,open);}
  catch(error){
    // Close all pools before the caller stops its cluster. Otherwise a
    // termination from an idle connection can mask the real setup failure.
    await Promise.allSettled(pools.map(pool=>pool.end()));
    throw error;
  }
}

async function initializeFixture(options:FixtureOptions,url:URL|undefined,connectionString:string|undefined,open:(config:PoolConfig)=>Pool){
  const socket=options.privateSocket;
  const socketConnection=socket?{host:socket.directory,port:socket.port,user:'postgres',password:randomBytes(24).toString('hex'),ssl:false}:undefined;
  const operator = open(socketConnection?{...socketConnection,database:'postgres'}:{connectionString});
  if(socket){
    const {rows:[r]}=await operator.query("SELECT current_setting('data_directory') AS data, current_setting('listen_addresses') AS listen,current_setting('unix_socket_directories') AS sockets,current_setting('server_version_num') AS version");
    if(r?.data!==socket.dataDirectory||r.listen!==''||r.sockets!==socket.directory||!/^18[0-9]{4}$/u.test(r.version))throw new Error('Synthetic private PostgreSQL instance required');
  }
  const existing = await operator.query("SELECT 1 FROM pg_roles WHERE rolname IN ('finance_api','control_api','mail_finance','mail_control','analyzer_erasure_writer')");
  if (existing.rowCount) throw new Error('Runtime roles already exist: use a fresh isolated test cluster');
  const name = options.name ?? 'finance_security_test_' + randomBytes(8).toString('hex');
  await operator.query(`CREATE DATABASE ${name}`); if(url)url.pathname='/'+name;
  const owner = open(socketConnection?{...socketConnection,database:name}:{connectionString:url!.toString()});
  const migration = await readFile(new URL('../../../packages/database/migrations/0001_access_security.sql', import.meta.url), 'utf8');
  await owner.query(migration);
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0002_invitation_registration.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0003_access_renewal.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0004_manual_access.sql',import.meta.url),'utf8'));
  const mailOwner=await owner.connect();
  try{
    await mailOwner.query('BEGIN');
    await mailOwner.query(await readFile(new URL('../../../packages/database/migrations/0005_mail_notifications.sql',import.meta.url),'utf8'));
    await (await import('../src/mail-install.ts')).installMailQueues(mailOwner);
    await mailOwner.query('COMMIT');
  }catch(error){await mailOwner.query('ROLLBACK');throw error;}finally{mailOwner.release();}
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0006_finance_foundation.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0007_account_structure_deletion.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0008_category_counterparty_structure.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0009_exclusions_history.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0010_financial_reset.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0011_derived_allocations.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0012_import_ingestion.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0013_bank_contract_alias.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0014_import_cancellation_dedupe.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0015_duplicate_merge.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0016_review_sessions.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0017_import_description_identity.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0018_local_bank_classification.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0019_operations_views.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0020_budgets.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0021_overview_views.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0022_analyzer_foundation.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0023_postbox_acceptance.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0024_yandex_analyzer.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0025_analyzer_cost.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0026_analyzer_tasks.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0027_assistant_runtime.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0028_ai_classification.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0029_bank_description.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0030_marketplace_catalog.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0031_merchant_source.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0032_category_bindings.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0033_attention_queue.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0034_commerce_catalog.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0035_launch_legal.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0036_access_checkout.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0037_budget_settings_history.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0038_admin_checkout_projection.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0039_first_checkout_autorenewal.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0040_mail_request_cooldown.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0041_legacy_analyzer_allowance.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0042_device_timezone.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0043_analyzer_allowance_restoration.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0044_counterparty_proposals.sql',import.meta.url),'utf8'));
  for(const name of ['0045_admin_operations','0046_account_deletion','0047_admin_workspace','0048_customer_allowance','0049_manual_allowance_extension','0050_yookassa_webhook','0051_signup_trial','0052_allowance_lifecycle','0053_checkout_lifecycle','0054_payment_cards','0055_periods_cards_trials','0056_maintenance','0057_bank_event_repair','0058_classifier_dictionary','0059_category_continuity','0060_analyzer_diagnostics','0061_analyzer_dispatch_ownership','0062_analyzer_diagnostic_dispatch_state','0063_import_statement_period','0064_import_statement_period_v2','0065_import_statement_totals','0066_obligations','0067_obligation_settlements','0068_analyzer_diagnostic_summary','0069_analyzer_statement_dependencies','0070_analyzer_chat_erasure','0071_analyzer_recognition_diagnostics','0072_analyzer_recorded_cash_views','0073_analyzer_planned_obligation_dependencies','0074_statement_source_attestation'])await owner.query(await readFile(new URL('../../../packages/database/migrations/'+name+'.sql',import.meta.url),'utf8'));
  if(!options.beforePaymentPlanMigration)for(const name of ['0075_payment_plan','0076_payment_plan_lineage','0077_payment_plan_split_floor'])
    await owner.query(await readFile(new URL('../../../packages/database/migrations/'+name+'.sql',import.meta.url),'utf8'));
  if(!options.beforePaymentPlanMigration&&!options.beforeSemanticOuterClaimMigration)await owner.query(await readFile(new URL('../../../packages/database/migrations/0078_analyzer_semantic_outer_claim.sql',import.meta.url),'utf8'));
  if(!options.beforePaymentPlanMigration&&!options.beforeSemanticOuterClaimMigration&&!options.beforeStructuredPreviewRetirementMigration)await owner.query(await readFile(new URL('../../../packages/database/migrations/0079_recognition_structured_preview_retirement.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0081_public_reference_directory.sql',import.meta.url),'utf8'));
  if(!options.beforeProgramGuardMigration)await owner.query(await readFile(new URL('../../../packages/database/migrations/0082_public_program_withdrawal.sql',import.meta.url),'utf8'));
  if(!options.beforeNamedBanks)await owner.query(await readFile(new URL('../../../packages/database/migrations/0083_named_statement_banks.sql',import.meta.url),'utf8'));
  if(!options.beforeNamedBanks)await owner.query(await readFile(new URL('../../../packages/database/migrations/0084_financial_agent_runtime.sql',import.meta.url),'utf8'));
  if(!options.beforeNamedBanks)await owner.query(await readFile(new URL('../../../packages/database/migrations/0085_financial_agent_summary.sql',import.meta.url),'utf8'));
  if(!options.beforeNamedBanks)await owner.query(await readFile(new URL('../../../packages/database/migrations/0088_analyzer_scenario_records.sql',import.meta.url),'utf8'));
  if(!options.beforeNamedBanks)await owner.query(await readFile(new URL('../../../packages/database/migrations/0087_analyzer_admin_review.sql',import.meta.url),'utf8'));
  await owner.query(await readFile(new URL('../../../packages/database/migrations/0089_staging_diagnostic_chat_archive.sql',import.meta.url),'utf8'));
  const financePassword = randomBytes(32).toString('hex'), controlPassword = randomBytes(32).toString('hex');
  await owner.query(`ALTER ROLE finance_api LOGIN PASSWORD '${financePassword}'`);
  await owner.query(`ALTER ROLE control_api LOGIN PASSWORD '${controlPassword}'`);
  const connection = { host: socket?.directory??url!.hostname, port: socket?.port??Number(url!.port || 5432), database: name, max: 10, ...(socket?{ssl:false}:{}) };
  const finance = open({ ...connection, user: 'finance_api', password: financePassword });
  const control = open({ ...connection, user: 'control_api', password: controlPassword });
  const mfPassword=randomBytes(32).toString('hex'),mcPassword=randomBytes(32).toString('hex');
  await owner.query(`ALTER ROLE mail_finance LOGIN PASSWORD '${mfPassword}'`);await owner.query(`ALTER ROLE mail_control LOGIN PASSWORD '${mcPassword}'`);
  const mailFinance=open({...connection,user:'mail_finance',password:mfPassword}),mailControl=open({...connection,user:'mail_control',password:mcPassword});
  const obligationFixture=socket?await (await import('../src/analyzer-recognition-obligation-list-synthetic-capability.ts'))
    .createSyntheticPlannedObligationFixture(finance,socket.directory,name):null;
  return { owner, finance, control,mailFinance,mailControl,
   sealSyntheticPlannedObligationFixture:obligationFixture?.seal, async close() {
    obligationFixture?.retire();
    await Promise.all([finance.end(), control.end(),mailFinance.end(),mailControl.end(), owner.end()]);
    try{
      await operator.query(`DROP DATABASE ${name}`);
      await operator.query('DROP ROLE finance_api, control_api, mail_finance, mail_control, analyzer_erasure_writer');
    }finally{await operator.end();}
  } };
}
