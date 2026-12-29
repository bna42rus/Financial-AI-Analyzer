import {classifierProvider} from './analyzer-assistant-provider.ts';
import {nextEmailSetting,nextAllSetting} from './analyzer-next-config.ts';
import { setTimeout } from 'node:timers/promises';
import { Pool } from 'pg';
import { createServer } from './server.ts';
import type { Config,Profile } from './types.ts';
import { runtimeKey, stagingDatabase } from './runtime-key.ts';
import { loadAssistantProvider } from './analyzer-assistant-config.ts';
import { testYooKassa } from './yookassa-topups.ts';
import {createAccessPaymentProvider} from './access-payment-provider.ts';
import {runAutoRenewals} from './access-checkout.ts';
import {importRefunds,runReconciliations} from './checkout-operations.ts';
import {envelope} from './crypto.ts';
import { loadYandexAnalyzer } from './yandex-config.ts';
const profile = process.env.API_PROFILE as Profile;
if (!['finance', 'control'].includes(profile)) throw new Error('API_PROFILE must be finance or control');
const environment = process.env.APP_ENV;
// A command-line request is not authority: the selected branch below also
// requires independently provisioned verifier material and exact live SQL.
const args=process.argv.slice(2),sourceFlag='--recognition-application-source';
if(args.some(arg=>arg.startsWith('--recognition-staging-release')))
 (await import('./analyzer-recognition-staging-bootstrap.ts')).denyRecognitionStagingBootstrapActivation();
const applicationSource=args.some(arg=>arg.startsWith(sourceFlag));
if(applicationSource&&(args.length!==1||args[0]!==sourceFlag||environment!=='development'||profile!=='finance'||
 ['ASSISTANT_ENABLED','AI_ENABLED','CLASSIFICATION_ENABLED','CASHNEURO_ANALYZER_NEXT_ALL','CASHNEURO_ANALYZER_DEEPSEEK',
  'YOOKASSA_ACCESS_TEST_ENABLED','YOOKASSA_TEST_ENABLED'].some(k=>process.env[k]!==undefined&&process.env[k]!=='0')||
 !!process.env.CASHNEURO_ANALYZER_NEXT_EMAILS))
 throw new Error('ANALYZER_APPLICATION_COMPOSITION_DENIED');
if (environment !== 'development' && environment !== 'staging') throw new Error('Production requires security and release acceptance');
stagingDatabase(environment, process.env.DATABASE_URL);
const key = await runtimeKey(environment, profile, process.env.WRAPPING_KEY_BASE64, 'base64');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
if (process.env.ASSISTANT_ENABLED === '1' && process.env.AI_ENABLED === '1') throw new Error('ASSISTANT_STAGING_CONFIGURATION_DENIED');
const yandexAnalyzer = await loadYandexAnalyzer(environment, profile, process.env.DATABASE_URL!);
const assistantProvider = await loadAssistantProvider(environment, profile, process.env.DATABASE_URL!, pool);
if(![undefined,'0','1'].includes(process.env.CLASSIFICATION_ENABLED))throw new Error('CLASSIFICATION_CONFIGURATION_DENIED');
const classificationEnabled=process.env.CLASSIFICATION_ENABLED==='1';
if(classificationEnabled&&!assistantProvider)throw new Error('CLASSIFICATION_PROVIDER_REQUIRED');
const accessEnabled=environment==='staging'&&profile==='finance'&&process.env.YOOKASSA_ACCESS_TEST_ENABLED==='1';
const topupsEnabled=environment==='staging'&&profile==='finance'&&process.env.YOOKASSA_TEST_ENABLED==='1';
const shopId=process.env.YOOKASSA_TEST_SHOP_ID??'',secret=process.env.YOOKASSA_TEST_SECRET??'';
const paymentProvider=accessEnabled||topupsEnabled?createAccessPaymentProvider({shopId,secret,origin:process.env.WEB_ORIGIN!,test:true}):undefined;
const accessPayments=accessEnabled?paymentProvider:undefined;
const testPayments=topupsEnabled?{...testYooKassa(shopId,secret,process.env.WEB_ORIGIN!),readRefund:paymentProvider?.readRefund}:undefined;
const config:Config={ profile, pool, baseURL: process.env.API_BASE_URL!, origin: process.env.WEB_ORIGIN!, authSecret: process.env.AUTH_SECRET!,
  ...(profile==='finance'&&process.env.CASHNEURO_FINANCIAL_AGENT_POLICY?{
    ...(process.env.CASHNEURO_FINANCIAL_AGENT_WEB?{financialAgentWeb:JSON.parse(process.env.CASHNEURO_FINANCIAL_AGENT_WEB)}:{}),
    financialAgent:JSON.parse(process.env.CASHNEURO_FINANCIAL_AGENT_POLICY),financialAgentEmails:nextEmailSetting(process.env.CASHNEURO_FINANCIAL_AGENT_EMAILS)
  }:{}),wrappingKey: key.bytes, kmsKey: key.kmsKey, environment, yandexAnalyzer, assistantProvider, analyzerNextEmails:nextEmailSetting(process.env.CASHNEURO_ANALYZER_NEXT_EMAILS),analyzerNextAll:nextAllSetting(process.env.CASHNEURO_ANALYZER_NEXT_ALL),classificationEnabled,testPayments,accessPayments,launchLegal:process.env.CASHNEURO_LEGAL_REQUIRED==='1' };
const server=applicationSource?await (await import('./analyzer-recognition-application-startup.ts')).createRecognitionApplicationServer(config):
 await createServer(config);
await server.app.listen(Number(process.env.PORT ?? (profile === 'control' ? 3001 : 3000)), '127.0.0.1');
const classifier=classifierProvider(assistantProvider);
const classification=classificationEnabled&&(!classifier?.readiness||classifier.readiness.weak==='ready')?await import('./classification-store.ts'):undefined;
let stopping=false;
// This loop uses the control DB role, a static registry and no user/model credentials.
const stopReferences=new AbortController();
const referenceLoop=environment==='staging'&&profile==='control'?(async()=>{
 const {refreshReferenceTick}=await import('./reference-directory.ts');
 while(!stopping){
  try{await refreshReferenceTick(pool);}catch{console.warn('REFERENCE_REFRESH_NOT_COMPLETED');}
  if(!stopping)await setTimeout(10000,undefined,{signal:stopReferences.signal}).catch(()=>{});
 }
})():Promise.resolve();
const classificationLoop=classification?(async()=>{while(!stopping){try{await classification!.runClassificationStage(pool,classifier!);}catch{/* No financial or provider text in logs. */}if(!stopping)await setTimeout(1000);}})():Promise.resolve();
const paymentSeal=accessPayments?envelope(key.bytes):undefined;
const billingLoop=accessPayments&&paymentSeal?(async()=>{
 let nextRefunds=0,cursor:string|undefined;
 let since=new Date(Date.now()-90*86400000).toISOString(),started=Date.now();
 while(!stopping){
  try{await runAutoRenewals(pool,accessPayments,paymentSeal);await runReconciliations(pool,accessPayments,paymentSeal);}catch{/* Retry durable orders on the next pass. */}
  if(Date.now()>=nextRefunds){
   try{
    cursor=await importRefunds(pool,accessPayments,paymentSeal,since,cursor);
    if(!cursor){since=new Date(started-30*86400000).toISOString();started=Date.now();nextRefunds=started+60000;}
   }catch{cursor=undefined;nextRefunds=Date.now()+60000;}
  }
  if(!stopping)await setTimeout(5000);
 }
})():Promise.resolve();
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => { try { stopping=true;stopReferences.abort(); await server.close(); await Promise.all([classificationLoop,billingLoop,referenceLoop]); await pool.end(); await yandexAnalyzer?.pool.end(); } finally { key.destroy(); } });
