import {classifierProvider} from './analyzer-assistant-provider.ts';
import {validateNextConfiguration,nextRequestRoute,nextAccountEnabled,guardLegacyAnalyzerTaskResume} from './analyzer-next-config.ts';
import {maintenanceStatus,changeMaintenance} from './maintenance.ts';
import {maintenanceBlocks} from '../../../packages/access/src/maintenance.ts';
import {analyzerAccess,hasCustomerAnalyzerEntitlement} from './analyzer-access.ts';
import {paymentCards,removePaymentCard} from './payment-cards.ts';
import {signupStart,signupComplete,signupResend} from './signup.ts';
import {startTrial,trialInfo,enableRenewal} from './trial.ts';
import {requestReconciliation} from './checkout-operations.ts';
import {adminInvitations,adminPreferences,adminRequests,changeUserAccessStatus} from './admin-workspace.ts';
import {accountDeletion,deletionQueue,deletionPreview,finishAccountDeletion} from './account-deletion.ts';
import {adminHistory} from './admin-history.ts';
import {MailCooldownError} from './mail-cooldown.ts';
import {historicalRuleCandidates} from './finance-rules.ts';
import {assistantWorkflowVersion} from './assistant-workflow.ts';
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { PoolClient } from 'pg';
import type { FastifyRequest,FastifyReply } from 'fastify';
import { fromNodeHeaders } from 'better-auth/node';
import {commerceCatalog,updateCommerceCatalog,archiveCatalogItem} from './commerce-catalog.ts';
import {accessWarning,describeDevice} from './mail-templates.ts';
import {mailQueue,retryMail,resendInvitation} from './mail-admin.ts';
import { envelope } from './crypto.ts';
import { isKmsKey } from './kms.ts';
import { makeAuth, current, requireAdmin, recordAuthResult } from './auth.ts';
import { resetRequest, resetPassword, recoverAdmin } from './security.ts';
import { realm, HttpError, LinkEditError, fields, string, email, event, outbox } from './types.ts';
import type { Config } from './types.ts';
import { isAssistantProvider, syntheticAcceptanceState } from './analyzer-assistant-provider.ts';
import { isCloudTaskProvider } from './analyzer-task-provider.ts';
import {assertRecognitionLocalComposition,matchesRecognitionLocalPool} from './analyzer-recognition-local-policy.ts';
import {recognitionApplicationVersion,isRecognitionDeterministicRuntime,isSyntheticRecognitionCandidateRuntime,recognitionDeterministicRequestBinding,requireDeterministicRecognitionAccess} from './analyzer-recognition-deterministic-runtime.ts';
import type {RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import type {RecognitionStagingApplicationRuntime} from './analyzer-recognition-staging-application-runtime.ts';
import {nativeSharedMonthlyAiCostVersion} from './analyzer-native-shared-monthly-cost.ts';
import type { RecognitionHttpTestRuntime } from './analyzer-recognition-engine.ts';

import {accountLegal,recordLegal} from './launch-legal.ts';
import {cancelAccessCheckout,checkoutAccountState,disableAutoRenewal,firstCheckoutState,quoteAccess,startAccessCheckout,startFirstCheckout,disableFirstAutoRenewal,syncAccessCheckout} from './access-checkout.ts';

export async function createServer(config: Config, recognitionTestRuntime?: RecognitionHttpTestRuntime,deterministicRuntime?:RecognitionDeterministicRuntime,stagingRuntime?:RecognitionStagingApplicationRuntime) {
  if (config.assistantProvider && (config.profile !== 'finance' || !['test','staging'].includes(config.environment) || !isAssistantProvider(config.assistantProvider) || config.environment !== config.assistantProvider.environment || config.assistantProvider.pool !== config.pool || config.taskProvider || config.yandexAnalyzer || config.analyzerAdapter)) throw new Error('Assistant provider requires explicit matching acceptance configuration');
  const stagingApi=stagingRuntime&&await import('./analyzer-recognition-staging-application-runtime.ts');
  if(stagingRuntime&&(!stagingApi?.matchesRecognitionStagingApplicationMount(stagingRuntime,config)||config.environment!=='staging'||config.profile!=='finance'||
    !config.assistantProvider||config.assistantProvider.policy.sharedCustomerMonthlyCost!==nativeSharedMonthlyAiCostVersion||recognitionTestRuntime||deterministicRuntime||
    config.analyzerNextEmails||config.analyzerNextAll))throw new Error('ANALYZER_RECOGNITION_STAGING_ACTIVATION_BLOCKED');
  // A shared release policy without its separate runtime must not silently
  // enter an earlier multi-call analyzer or acceptance override.
  if(!stagingRuntime&&config.environment==='staging'&&config.assistantProvider?.policy.sharedCustomerMonthlyCost===nativeSharedMonthlyAiCostVersion)
   throw new Error('ANALYZER_RECOGNITION_STAGING_ACTIVATION_BLOCKED');
  if(config.financialAgent&&(!['test','staging'].includes(config.environment)||config.profile!=='finance'||!config.assistantProvider||
   !config.financialAgentEmails?.length||config.financialAgentEmails.some(v=>!v||v.trim().toLowerCase()!==v)))throw Error('AGENT_CONFIGURATION_DENIED');
  const agentPolicy=config.financialAgent?(await import('../../../packages/analyzer/src/agent/limits.ts')).parseAgentLimits(config.financialAgent):undefined;
  if(config.financialAgentWeb&&!agentPolicy)throw Error('AGENT_WEB_CONFIGURATION_DENIED');
  const agentWeb=config.financialAgentWeb?(await import('./analyzer-agent-web.ts')).parseWebConfig(config.financialAgentWeb):undefined;
  const nextEmails=validateNextConfiguration(config.analyzerNextEmails,config.profile,config.environment,config.assistantProvider,config.analyzerNextAll??false);
  if (recognitionTestRuntime && (config.profile !== 'finance' || config.environment !== 'test' ||
      !config.assistantProvider || !nextEmails?.length || config.analyzerNextAll)) throw new Error('ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED');
  if(deterministicRuntime!==undefined){
    assertRecognitionLocalComposition(config);
    if(!isRecognitionDeterministicRuntime(deterministicRuntime,config.pool)||!matchesRecognitionLocalPool(config.pool,deterministicRuntime.database)||
       recognitionTestRuntime||nextEmails||isSyntheticRecognitionCandidateRuntime(deterministicRuntime)&&config.environment!=='test')
      throw new Error('ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED');
  }
  const candidateRuntime=deterministicRuntime&&(isSyntheticRecognitionCandidateRuntime(deterministicRuntime)||deterministicRuntime.version===recognitionApplicationVersion)?deterministicRuntime:undefined;
  const recognitionEngine = recognitionTestRuntime||deterministicRuntime||stagingRuntime ? await import('./analyzer-recognition-engine.ts') : null;
  const recognitionTranscript = config.profile==='finance' ? await import('./analyzer-recognition-transcript-state.ts') : null;
  if (recognitionTestRuntime) recognitionEngine!.validateRecognitionHttpTestRuntime(recognitionTestRuntime!, config.assistantProvider!);
  const allStagingAnalyzer=config.environment==='staging'&&config.analyzerNextAll===true;
  if (config.taskProvider && (config.profile !== 'finance' || config.environment !== 'test' || !isCloudTaskProvider(config.taskProvider) || config.taskProvider.pool !== config.pool)) throw new Error('Task provider requires isolated test acceptance');
  if (config.accessPayments && (config.profile!=='finance'||config.accessPayments.test!==true||!['test','staging'].includes(config.environment)))throw Error('Access checkout requires an isolated test shop');
  if (!['development', 'test', 'staging'].includes(config.environment)) throw new Error('Production requires separate security and release acceptance');
  if (config.environment === 'staging' && !isKmsKey(config.kmsKey, 'staging/' + config.profile, config.wrappingKey)) throw new Error('Staging requires its own KMS key');
  try {
    const base=new URL(config.baseURL), origin=new URL(config.origin);
    if (base.origin!==config.baseURL || origin.origin!==config.origin || !['http:','https:'].includes(base.protocol) || !['http:','https:'].includes(origin.protocol)) throw new Error();
    if (config.environment === 'staging' && [base, origin].some(u => u.protocol !== 'https:' || !(u.hostname === 'test.cashneuro.ru' || u.hostname.endsWith('.test.cashneuro.ru')))) throw new Error();
  } catch { throw new Error('API and frontend must have explicit valid origins'); }
  const expectedRole = config.profile === 'control' ? 'control_api' : 'finance_api';
  const role = (await config.pool.query(`SELECT oid,current_user AS name,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`)).rows[0];
  if (role.name !== expectedRole || role.rolsuper || role.rolbypassrls) throw new Error('Runtime database credentials must use the scoped application role');
  const owned = await config.pool.query(`SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE (c.relowner=$1 OR n.nspowner=$1) AND n.nspname IN ('identity','control','access','commerce','finance','protected_keys') LIMIT 1`, [role.oid]);
  if (owned.rowCount) throw new Error('Runtime database credentials must not own application objects');
  if (config.authSecret.length < 32 || config.wrappingKey.length !== 32) throw new Error('Independent runtime secrets are required');
  const seal = envelope(config.wrappingKey), schema = realm(config.profile);
  // Finance repositories are never loaded by the control deployment profile.
  const application = config.profile === 'finance' ? await import('./application.ts') : null;
  const finance = config.profile === 'finance' ? await import('./finance.ts') : null;
  if(config.analyzerAdapter&&(config.environment!=='test'||config.analyzerAdapter.id!=='test-fixture'))throw new Error('Only an explicit synthetic Analyzer adapter is enabled before provider acceptance');
  if(config.yandexAnalyzer){
    const {isYandexAnalyzer}=await import('./yandex-runtime.ts');
    if(config.profile!=='finance'||!['test','staging'].includes(config.environment)||config.analyzerAdapter||!isYandexAnalyzer(config.yandexAnalyzer)||config.environment!=='test'&&!config.yandexAnalyzer.cost)throw new Error('AI_RUNTIME_CONFIGURATION_DENIED');
    const metadata=(await config.yandexAnalyzer.pool.query('SELECT current_user AS role,current_database() AS name')).rows[0];
    const main=(await config.pool.query('SELECT current_database() AS name')).rows[0];
    if(metadata.role!=='finance_api'||metadata.name!==main.name||config.yandexAnalyzer.pool===config.pool)throw new Error('AI_METADATA_ROLE_DENIED');
    await config.yandexAnalyzer.pool.query('SELECT 1 FROM commerce.analyzer_request LIMIT 0');
  }
  const financialProfile = config.profile === 'finance' ? await import('./finance-profile.ts') : null;
  const analyzer = config.profile === 'finance' ? await import('./analyzer.ts') : null;
  const classifier=classifierProvider(config.assistantProvider);
  const readyAssistant=classifier?.readiness&&classifier.readiness.weak!=='ready'?undefined:classifier;
  const assistant = config.assistantProvider ? await import('./analyzer-assistant-store.ts') : null;
  const assistantProfileStore=assistant??(deterministicRuntime?await import('./analyzer-assistant-store.ts'):null);
  const nextEngine=nextEmails?await import('./analyzer-next-engine.ts'):null;
  const classification = config.profile === 'finance' ? await import('./classification-store.ts') : null;
  if(config.classificationEnabled&&!config.assistantProvider)throw new Error('CLASSIFICATION_PROVIDER_REQUIRED');
  const tasks = config.profile === 'finance' && (config.taskProvider || config.assistantProvider || deterministicRuntime) ? await import('./analyzer-task-store.ts') : null;
  const overview = config.profile === 'finance' ? await import('./overview.ts') : null;
  const budgets = config.profile === 'finance' ? await import('./budgets.ts') : null;
  const payments = config.profile === 'finance' ? await import('./payment-plan.ts') : null;
  const obligations = config.profile === 'finance' ? await import('./obligations.ts') : null;
  const operations = config.profile === 'finance' ? await import('./operations.ts') : null;
  const review = config.profile === 'finance' ? await import('./finance-review.ts') : null;
  const importValidation = config.profile === 'finance' ? await import('./import-validation.ts') : null;
  const importIngestion = config.profile === 'finance' ? await import('./import-ingestion.ts') : null;
  const accountProfile=config.profile==='finance'?await import('./account-profile.ts'):null;
  const checkout=config.profile==='finance'?await import('./yookassa-topups.ts'):null;
  const webhook=config.profile==='finance'&&['test','staging'].includes(config.environment)&&(config.accessPayments||config.testPayments)?await import('./yookassa-webhook.ts'):null;
  const customerBudget=config.profile==='finance'?await import('./customer-ai-budget.ts'):null;
  const registration = config.profile === 'finance' ? await import('./registration.ts') : null;
  const renewalApplication = config.profile === 'finance' ? await import('./renewal-application.ts') : null;
  const renewalCommerce = config.profile === 'control' ? await import('./renewal-commerce.ts') : null;
  const manual = config.profile === 'control' ? await import('./manual-access.ts') : null;
  const commerce = config.profile === 'control' ? await import('./commerce.ts') : null;
  class RootModule {} Module({})(RootModule);
  const app = await NestFactory.create<NestFastifyApplication>(RootModule, new FastifyAdapter({ logger: false, trustProxy: false, bodyLimit: 8192 }), { logger: false });
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onSend', async (_request, reply, payload) => {
    reply.header('cache-control','no-store').header('referrer-policy','no-referrer').header('x-content-type-options','nosniff');
    return payload;
  });
  async function subjectRate(userId: string,purpose='enrollment') {
    const result = await config.pool.query(`INSERT INTO ${schema}.rate_limit(key,hits,expires_at) VALUES($1,1,now()+interval '5 minutes')
      ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN ${schema}.rate_limit.expires_at<=now() THEN 1 ELSE ${schema}.rate_limit.hits+1 END,
      expires_at=CASE WHEN ${schema}.rate_limit.expires_at<=now() THEN EXCLUDED.expires_at ELSE ${schema}.rate_limit.expires_at END RETURNING hits`, [seal.rateKey(purpose+':'+userId)]);
    if (result.rows[0].hits>5) throw new HttpError(429,'RATE_LIMITED');
  }
  const financeReads=new Set(['/finance/analyzer-state','/finance/analyzer-answer-rows','/finance/ai-packages','/finance/overview','/finance/overview-views','/finance/budgets','/finance/obligations','/finance/payment-plan','/finance/operations-page','/finance/operations-selection','/finance/operations-views','/finance/operation','/finance/rule-candidates','/finance/summary','/finance/history-query','/finance/imports','/finance/import-status','/finance/classification','/finance/review-queue','/finance/review-sessions']);
  const financeWrites=new Set(['/finance/ai-topup','/finance/analyzer-context','/finance/analyzer-task','/finance/analyzer-task-cancel','/finance/analyzer-chat','/finance/analyzer-query','/finance/analyzer-propose','/finance/preview','/finance/commit','/finance/edit','/finance/import-context','/finance/import-validation','/finance/import-accept','/finance/review-command','/finance/obligations-change','/finance/payment-plan-change']);
  async function rate(request: FastifyRequest) {
    if (request.method !== 'POST') return;
    const route = request.url.split('?')[0]!.replace(/^\/access\/profile\//,'/account/').replace(/^\/finance\/analyzer-diagnostic$/u,'/finance/analyzer-task').replace(/^\/finance\/analyzer-diagnostic-chat$/u,'/finance/analyzer-chat');
    const address = typeof (request.body as Record<string, unknown> | undefined)?.email === 'string' ? String((request.body as Record<string, unknown>).email).trim().toLowerCase() : '';
    // Interactive finance snapshots and field edits must not consume authentication budgets.
    // Snapshots and writes have separate IP budgets so two devices and widget reads do not exhaust edits.
    // Per-route limits and authentication budgets stay unchanged and durable; server authority still gates all data.
    const financial=config.profile==='finance'&&(financeReads.has(route)||financeWrites.has(route)),scope=financial?'finance:':'';
    const ipScope=financial?(financeReads.has(route)?'finance:read:':'finance:write:'):'';
    const adminRead=config.profile==='control'&&['/control/history','/control/analyzer-review-page','/control/analyzer-review-detail'].includes(route);
    const budgets: [string, number, number][] = [[ipScope+'ip:' + request.ip, financial?(financeReads.has(route)?240:120):adminRead?90:30, 60]];
    const invitationSecret = (request.body as Record<string, unknown> | undefined)?.invitationToken;
    if(typeof invitationSecret==='string') budgets.push(['invitation:'+route+':'+invitationSecret,5,300]);
    if (address) budgets.push(['account:' + route + ':' + address, route.endsWith('reset-request') ? 3 : 5, 300]);
    else budgets.push([scope+'action:' + route + ':' + request.ip, financial?(financeReads.has(route)?120:60):adminRead?60:10, 60]);
    for (const [key, max, seconds] of budgets) {
      const entry = (await config.pool.query(`INSERT INTO ${schema}.rate_limit(key,hits,expires_at) VALUES($1,1,now()+$2*interval '1 second')
        ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN ${schema}.rate_limit.expires_at<=now() THEN 1 ELSE ${schema}.rate_limit.hits+1 END,
        expires_at=CASE WHEN ${schema}.rate_limit.expires_at<=now() THEN EXCLUDED.expires_at ELSE ${schema}.rate_limit.expires_at END RETURNING hits`, [seal.rateKey(key), seconds])).rows[0];
      if (entry.hits > max) throw new HttpError(429, 'RATE_LIMITED');
    }
  }
  const requestHandler=async (request:FastifyRequest,reply:FastifyReply) => {
    reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer').header('x-content-type-options', 'nosniff');
    const origin = request.headers.origin;
    if (origin === config.origin) reply.header('access-control-allow-origin', origin).header('access-control-allow-credentials', 'true').header('vary', 'Origin');
    if (request.method === 'OPTIONS') {
      if (origin !== config.origin) return reply.code(403).send({ code: 'ORIGIN_DENIED' });
      return reply.header('access-control-allow-methods', 'GET, POST').header('access-control-allow-headers', 'Content-Type').code(204).send();
    }
    if (request.method === 'POST' && (origin !== config.origin || request.headers['content-type']?.split(';')[0] !== 'application/json')) return reply.code(403).send({ code: 'ORIGIN_DENIED' });
    const rawPath=request.url.split('?')[0]!.replace(/^\/access\/profile\//,'/account/');
    const targeted=rawPath==='/finance/analyzer-targeted-smoke',targetRun=request.headers['x-cashneuro-agent-targeted-run'];
    if(targeted?(request.method!=='POST'||config.profile!=='finance'||(config.environment!=='staging'||!config.analyzerNextAll)&&!(config.environment==='test'&&(await import('./analyzer-assistant-provider.ts')).isNativeAgentLocalHarness(config.assistantProvider))||!config.assistantProvider?.forTargetedRequest||
      typeof targetRun!=='string'||request.headers.host!=='127.0.0.1:3000'||!['127.0.0.1','::ffff:127.0.0.1'].includes(request.raw.socket.remoteAddress??'')||
      ['forwarded','via','x-forwarded-for','x-forwarded-host','x-forwarded-proto','x-real-ip','x-cashneuro-acceptance-run','x-cashneuro-diagnostic-run','x-cashneuro-diagnostic-chat'].some(k=>request.headers[k]!==undefined)):targetRun!==undefined)return reply.code(403).send({code:'STAGING_TARGETED_DIAGNOSTIC_DENIED'});
    const diagnostic=rawPath==='/finance/analyzer-diagnostic',diagnosticChat=rawPath==='/finance/analyzer-diagnostic-chat';
    // Dedicated path: a previous deployment that ignores an unknown header
    // returns 404; it can never dispatch the unsafeguarded ordinary request.
    if(diagnosticChat&&(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(request.ip)||request.headers.host!=='127.0.0.1:3000'||
       ['forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','x-real-ip'].some(k=>request.headers[k]!==undefined)||config.profile!=='finance'||config.environment!=='staging'||config.analyzerNextAll!==true||!config.assistantProvider?.forDiagnosticRequest||typeof request.headers['x-cashneuro-diagnostic-chat']!=='string'||request.headers['x-cashneuro-acceptance-run']!==undefined)||!diagnosticChat&&request.headers['x-cashneuro-diagnostic-chat']!==undefined||diagnostic&&(config.environment!=='staging'||!config.assistantProvider?.forDiagnosticRequest||
       typeof request.headers['x-cashneuro-diagnostic-run']!=='string')||
       !diagnostic&&request.headers['x-cashneuro-diagnostic-run']!==undefined)return reply.code(403).send({code:'STAGING_DIAGNOSTIC_DENIED'});
    const path=(diagnostic||targeted)?'/finance/analyzer-task':diagnosticChat?'/finance/analyzer-chat':rawPath;
    if (path === '/health' && request.method === 'GET') return { status: 'ok', profile: config.profile, ...(config.assistantProvider?{assistant:assistantWorkflowVersion,models:config.assistantProvider.readiness,...(classifier&&classifier!==config.assistantProvider?{modelRoles:{analyzer:config.assistantProvider.model.bound.modelVersion,classifier:classifier.forRequest('classification').bound.modelVersion},classifierReady:classifier.readiness?.weak==='ready'}:{})}:{}),...(config.analyzerNextAll?{analyzerNext:'all-staging'}:{}) };
    let db: PoolClient | undefined;
    try {
      if(config.profile==='finance'&&['/public/maintenance','/access/maintenance'].includes(path)&&request.method==='GET')return reply.send(await maintenanceStatus(config.pool));
      if(config.profile==='finance'&&maintenanceBlocks(path,request.method)){
        const maintenance=await maintenanceStatus(config.pool);
        if(maintenance.phase==='active')return reply.header('retry-after','60').code(503).send({code:'MAINTENANCE',maintenance});
      }
      await rate(request);
      const resetPasswordProof=config.profile==='finance'&&path==='/finance/commit'&&typeof request.body==='object'&&request.body!==null&&'password'in request.body;
      const profileEmailProof=config.profile==='finance'&&path.startsWith('/account/email-')&&request.method==='POST';
      const deletionProof=request.method==='POST'&&((config.profile==='finance'&&['/account/deletion-start','/account/deletion-confirm'].includes(path))||(config.profile==='control'&&path==='/control/account-deletion-approve'));
      if (deletionProof || config.profile==='control' && ['/auth/two-factor/enable','/auth/two-factor/verify-totp'].includes(path)||resetPasswordProof||profileEmailProof) {
        // Read the candidate before acquiring the mutation lock, release its connection,
        // then persist the limit. Re-check all authority inside the locked transaction below.
        // A second pool checkout while holding that lock can deadlock a saturated pool.
        const candidate=await config.pool.connect();let userId:string|undefined;
        try { userId=(await current(makeAuth(config,candidate,seal),request))?.user.id; }
        finally { candidate.release(); }
        if(userId)await subjectRate(userId,resetPasswordProof?'financial-reset':profileEmailProof||deletionProof?path:'enrollment');
      }
      db = await config.pool.connect(); await db.query('BEGIN');
      // Serialize authentication mutations across instances. This foundation favors correctness over login throughput.
      await db.query('SELECT pg_advisory_xact_lock($1)', [config.profile === 'control' ? 92041 : 92042]);
      const auth = makeAuth(config, db, seal);
      let result: unknown, cookies: string[] = [], status = 200;
      if(config.profile==='control'&&path==='/control/maintenance'&&['GET','POST'].includes(request.method)){
        const s=await requireAdmin(auth,db,request);
        result=request.method==='GET'?await maintenanceStatus(db):await changeMaintenance(db,s.user.id,request.body);
      } else if (path.startsWith('/auth/')) {
        const allowed = ['/auth/sign-in/email', '/auth/sign-out', ...(config.profile === 'control' ? ['/auth/two-factor/enable', '/auth/two-factor/verify-totp'] : [])];
        if (request.method !== 'POST' || !allowed.includes(path)) throw new HttpError(404, 'NOT_FOUND');
        let enrollment = false;
        if (path === '/auth/sign-in/email') {
          const input = fields(request, ['email', 'password']); email(input.email); string(input.password, 128);
        } else if (path === '/auth/two-factor/enable') {
          fields(request, ['password', 'method']);
          if ((request.body as Record<string, unknown>).method && (request.body as Record<string, unknown>).method !== 'totp') throw new HttpError(400, 'TOTP_ONLY');
          await requireAdmin(auth, db, request, ['enrollment', 'recovery']);
        } else if (path === '/auth/two-factor/verify-totp') {
          const input = fields(request, ['code']); if (!/^\d{6}$/.test(string(input.code, 6))) throw new HttpError(400, 'INVALID_INPUT');
          // A password-only session without the bootstrap/recovery proof cannot use enrollment verification as a bypass.
          const session = await current(auth, request);
          if (session) { const proof = await requireAdmin(auth, db, request, ['enrollment', 'recovery', 'admin']); enrollment = proof.proof.level !== 'admin'; }
        } else fields(request, []);
        const headers = fromNodeHeaders(request.headers);
        headers.set('cookie', (headers.get('cookie') ?? '').split(';').filter(part => !part.includes('trust_device')).join(';'));
        let response = await auth.handler(new Request(new URL(path, config.baseURL), { method: 'POST', headers, body: JSON.stringify(request.body) }));
        response = await recordAuthResult(auth, db, config, request, response, seal, enrollment);
        status = response.status; cookies = response.headers.getSetCookie();
        result = await response.json();
        if (!response.ok) {
          // Preserve the library's account-wide failed-TOTP/challenge counters across challenges and IPs.
          // Unexpected library failures roll back. Capability proof is issued only after a successful response.
          await db.query(path==='/auth/two-factor/verify-totp' && response.status<500 ? 'COMMIT' : 'ROLLBACK'); db.release(); db = undefined;
          return reply.code(status === 429 ? 429 : 401).send({ code: 'INVALID_CREDENTIALS' });
        }
        if (path === '/auth/sign-in/email') {
          if (!(result as Record<string, unknown>).twoFactorRedirect) {
            const newSession = await auth.api.getSession({ headers: new Headers({ ...Object.fromEntries(headers), cookie: cookies.map(c => c.split(';')[0]).join('; ') }), query: { disableCookieCache: true } });
            if (newSession && config.profile === 'finance') {
              await event(db, schema, newSession.user.id, 'password_login');
              await outbox(db, schema, seal, 'security_login', { email: newSession.user.email, at: newSession.session.createdAt, profile: 'finance',device:describeDevice(request.headers['user-agent']) },{subjectId:newSession.user.id});
            }
          }
          // Do not expose native user/session tokens in JSON. Cookies carry the opaque session.
          result = (result as Record<string, unknown>).twoFactorRedirect ? { status: 'totp_required' } : { status: config.profile === 'control' ? 'enrollment_or_recovery_required' : 'authenticated' };
        } else if (path === '/auth/two-factor/verify-totp') {
          result = { status: 'authenticated', ...((result as Record<string, unknown>).recoveryCodes ? { recoveryCodes: (result as Record<string, unknown>).recoveryCodes } : {}) };
        }
      } else if (path === '/security/reset-request' && request.method === 'POST') {
        result = await resetRequest(db, config, request, seal); status = 202;
      } else if (path === '/security/reset' && request.method === 'POST') {
        result = await resetPassword(db, config, request, seal);
      } else if (path === '/control/recovery' && config.profile === 'control' && request.method === 'POST') {
        const recovered = await recoverAdmin(auth, db, config, request, seal); result = recovered.result; cookies = [recovered.cookie];
      } else if(config.profile==='finance'&&((path==='/account/deletion'&&request.method==='GET')||
        (['/account/deletion-start','/account/deletion-confirm','/account/deletion-cancel'].includes(path)&&request.method==='POST'))){
        const s=await current(auth,request);if(!s?.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
        await db.query("SELECT set_config('app.user_id',$1,true)",[s.user.id]);
        const step=path.endsWith('-start')?'start':path.endsWith('-confirm')?'confirm':path.endsWith('-cancel')?'cancel':'status';
        result=await accountDeletion(db,s.user,step,step==='status'?{}:fields(request,step==='start'?['password','confirm']:step==='confirm'?['code']:[]),seal);
      } else if(config.profile==='control'&&path==='/control/account-deletions'&&request.method==='GET'){
        await requireAdmin(auth,db,request);result=await deletionQueue(db);
      } else if(config.profile==='control'&&path==='/control/account-deletion-preview'&&request.method==='POST'){
        await requireAdmin(auth,db,request);result=await deletionPreview(db,fields(request,['id']));
      } else if(config.profile==='control'&&path==='/control/account-deletion-approve'&&request.method==='POST'){
        const s=await requireAdmin(auth,db,request),body=fields(request,['id','email','code']);
        const code=string(body.code,6);
        if(!/^\d{6}$/.test(code))throw new HttpError(400,'INVALID_INPUT');
        const headers=fromNodeHeaders(request.headers);
        headers.set('cookie',(headers.get('cookie')??'').split(';').filter(part=>!part.includes('trust_device')).join(';'));
        const response=await auth.handler(new Request(new URL('/auth/two-factor/verify-totp',config.baseURL),{method:'POST',headers,body:JSON.stringify({code})}));
        if(!response.ok)throw new HttpError(response.status===429?429:401,'DELETION_ADMIN_CODE_INVALID');
        result=await finishAccountDeletion(db,s.user.id,body,seal);
      } else if(config.profile==='finance'&&['/account/name','/account/timezone','/account/email-request','/account/email-confirm'].includes(path)&&request.method==='POST'){
        const s=await current(auth,request);if(!s||!s.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
        await db.query("SELECT set_config('app.user_id',$1,true)",[s.user.id]);
        if(path==='/account/name')result=await accountProfile!.saveAccountName(db,s.user.id,fields(request,['name']).name);
        else if(path==='/account/timezone')result=await financialProfile!.financeProfile(db,s.user.id,fields(request,['timezone','followsDevice','syncDevice']));
        else result=await accountProfile!.accountEmail(db,{id:s.user.id,email:s.user.email,sessionId:s.session.id},fields(request,path.endsWith('-request')?['email','password']:['code']),seal);
       } else if(config.profile==='finance'&&['/access/signup-start','/access/signup-complete','/access/signup-resend'].includes(path)&&request.method==='POST'){
        if(path.endsWith('start'))result=await signupStart(db,fields(request,['email','name','password','confirmPassword','termsVersion','consentVersion']),seal);
        else if(path.endsWith('resend'))result=await signupResend(db,fields(request,['id']),seal);
        else{result=await signupComplete(db,fields(request,['id','code']));if((result as {code?:string}).code)status=400;}
      } else if(config.profile==='finance'&&((['/access/billing','/access/cards'].includes(path)&&request.method==='GET')||(['/access/billing-quote','/access/billing-create','/access/billing-sync','/access/billing-disable','/access/trial-create','/access/card-create','/access/billing-enable','/access/billing-cancel','/access/card-remove'].includes(path)&&request.method==='POST'))){
        const u=await current(auth,request);if(!u||!u.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
        await db.query("SELECT set_config('app.user_id',$1,true)",[u.user.id]);
        if(path==='/access/cards')result={cards:await paymentCards(db,u.user.id,seal)};
        else if(path==='/access/card-remove')result=await removePaymentCard(db,u.user.id,request.body);
        else if(path==='/access/billing')result=await checkoutAccountState(db,u.user.id,config.accessPayments,seal);
        else if(path==='/access/billing-quote')result=await quoteAccess(db,u.user.id,fields(request,['tariffId']),config.accessPayments);
        else if(path==='/access/billing-create')result=await startAccessCheckout(db,u.user,request.body,config.accessPayments,config.launchLegal);
        else if(path==='/access/billing-sync')result=await syncAccessCheckout(db,string(fields(request,['id']).id,36),u.user,config.accessPayments,seal);
        else if(path==='/access/billing-cancel')result=await cancelAccessCheckout(db,u.user,request.body,config.accessPayments,seal);
        else if(path==='/access/card-create')result=await startTrial(db,u.user,request.body,config.accessPayments,seal,true);
        else if(path==='/access/trial-create')result=await startTrial(db,u.user,request.body,config.accessPayments,seal);
        else if(path==='/access/billing-enable')result=await enableRenewal(db,u.user.id,request.body);
        else {fields(request,[]);result=await disableAutoRenewal(db,u.user.id);}
      } else if(application&&((path==='/access/first-checkout'&&request.method==='GET')||(['/access/first-checkout-create','/access/first-checkout-sync','/access/first-checkout-disable'].includes(path)&&request.method==='POST'))){
        const row=await application.ownedApplication(db,config,request);
        if(path==='/access/first-checkout')result=await firstCheckoutState(db,row,config.accessPayments);
        else if(path==='/access/first-checkout-disable'){fields(request,[]);result=await disableFirstAutoRenewal(db,row);}
        else if(path==='/access/first-checkout-create')result=await startFirstCheckout(db,row,request.body,config.accessPayments);
        else result=await syncAccessCheckout(db,string(fields(request,['id']).id,36),row,config.accessPayments,seal);
      } else if (config.profile==='finance'&&((path==='/access/legal'&&request.method==='GET')||(path==='/access/legal-accept'&&request.method==='POST'))) {
        const s=await current(auth,request);if(!s||!s.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
        await db.query("SELECT set_config('app.user_id',$1,true)",[s.user.id]);
        if(request.method==='POST'){const b=fields(request,['document','version']);await recordLegal(db,s.user.id,b.document,b.version);}
        result=await accountLegal(db,s.user.id);
      } else if (path === '/session' && request.method === 'GET') {
        if (config.profile === 'control') {
          const s = await requireAdmin(auth, db, request, ['enrollment', 'recovery', 'admin']);
          result = { name: s.user.name,email:s.user.email, scope: s.proof.level, capabilities: s.proof.level === 'admin' ? ['review_requests','manual_access'] : ['enroll_totp'] };
        } else {
          const s = await current(auth, request); if (!s || !s.user.emailVerified) throw new HttpError(401, 'AUTH_REQUIRED');
          await db.query("SELECT set_config('app.user_id',$1,true)",[s.user.id]);
          const state = (await db.query('SELECT s.status,CASE WHEN c.user_id IS NOT NULL THEN c.indefinite ELSE s.indefinite END AS indefinite,CASE WHEN c.user_id IS NOT NULL THEN c.access_end ELSE s.access_end END AS access_end,c.timezone FROM identity.security_state s LEFT JOIN commerce.access_cycle c USING(user_id) WHERE s.user_id=$1', [s.user.id])).rows[0];
          if (!state) throw new HttpError(403, 'AUTH_REQUIRED');
          const now = (await db.query('SELECT clock_timestamp() AS now')).rows[0].now;
          const active = state.status === 'active' && (state.indefinite || state.access_end && state.access_end > now);
          const onboarding=await trialInfo(db,s.user.id);
          result = { ...onboarding,name: s.user.name,email:s.user.email,accessWarning:onboarding.isNew?null:accessWarning(state.access_end?.toISOString(),state.indefinite,now), accessEnd:onboarding.isNew?null:state.access_end,...await financialProfile!.financialTimezonePreference(db,s.user.id),indefinite:state.indefinite,blocked:state.status==='suspended', scope: active ? 'active' : 'restricted', capabilities: active ? ['account','security','access','support','privacy','delete_own_data','finance'] : ['account','security','access','support','privacy','delete_own_data'] };
        }
      } else if(config.profile==='control'&&path==='/control/admin-preferences'&&['GET','POST'].includes(request.method)){
        const s=await requireAdmin(auth,db,request);
        result=await adminPreferences(db,s.user.id,request.method==='POST'?fields(request,['timezone']):undefined);
      } else if(config.profile==='control'&&path==='/control/user-status'&&request.method==='POST'){
        const s=await requireAdmin(auth,db,request);
        result=await changeUserAccessStatus(db,s.user.id,fields(request,['actionId','userId','status','note','endSessions']),seal);
      } else if(config.profile==='control'&&path==='/control/workspace-requests'&&request.method==='GET'){
        await requireAdmin(auth,db,request);result=await adminRequests(db,new URL(request.url,config.baseURL).searchParams.get('id')?.slice(0,100));
      } else if(config.profile==='control'&&path==='/control/workspace-invitations'&&request.method==='GET'){
        await requireAdmin(auth,db,request);result=await adminInvitations(db,new URL(request.url,config.baseURL).searchParams.get('id')?.slice(0,100));
      } else if(config.profile==='control'&&path==='/control/checkout-reconciliation'&&request.method==='POST'){
        const s=await requireAdmin(auth,db,request);
        result=await requestReconciliation(db,s.user.id,fields(request,['actionId','checkoutId','providerId','step']));
      } else if(config.profile==='control'&&path==='/control/access-checkouts'&&request.method==='GET'){
        await requireAdmin(auth,db,request);
        const target=new URL(request.url,config.baseURL).searchParams.get('id');
        const facts=new Map((await db.query('SELECT * FROM commerce.control_billing_facts()')).rows.map(f=>[f.id,f]));
        const orders=(await db.query('SELECT * FROM commerce.control_checkout_queue($1)',[target&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(target)?target:null])).rows.map(o=>{const f=facts.get(o.id);return {...o,purpose:f?.purpose??'access',firstPurchase:f?.first_purchase??false,refunds:[...(o.refunds??[]),...(f?.refunds??[])]};});
        result={orders:[...orders,...(await db.query('SELECT commerce.control_topup_payments() AS value')).rows.map(r=>r.value)].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))};
      } else if(config.profile==='control'&&(path==='/control/commerce-catalog'&&['GET','POST'].includes(request.method)||path==='/control/commerce-catalog-archive'&&request.method==='POST')){
        const s=await requireAdmin(auth,db,request);
        if(request.method==='POST'){
          const updated=await (path.endsWith('-archive')?archiveCatalogItem:updateCommerceCatalog)(db,request.body);result=updated.catalog;
          if(updated.audit){
            await db.query('INSERT INTO commerce.action(id,actor_id,payload) VALUES($1,$2,$3)',[crypto.randomUUID(),s.user.id,updated.audit]);
            await event(db,'control',s.user.id,'commerce_catalog_updated');
          }
        }
        else result=await commerceCatalog(db);
      } else if (config.profile==='control'&&path==='/control/deliveries'&&request.method==='GET'){
        await requireAdmin(auth,db,request);const target=new URL(request.url,config.baseURL).searchParams.get('id');result=await mailQueue(db,target&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(target)?target:null);
      } else if (config.profile==='control'&&path==='/control/delivery-retry'&&request.method==='POST'){
        const s=await requireAdmin(auth,db,request);result=await retryMail(db,request,s.user.id,seal);
      } else if (config.profile==='control'&&path==='/control/invitation-resend'&&request.method==='POST'){
        const s=await requireAdmin(auth,db,request);result=await resendInvitation(db,request,s.user.id,seal);
      } else if (manual && path==='/control/accesses' && request.method==='GET') {
        await requireAdmin(auth,db,request);
        const query=new URL(request.url,config.baseURL).searchParams;
        const search=query.get('search')??'',filter=query.get('filter')??'',page=Number(query.get('page')??0),target=query.get('target')??'';
        if(search.length>254||target.length>100||!['','blocked','active','expired','unlimited'].includes(filter)||!Number.isSafeInteger(page)||page<0||page>100000)throw new HttpError(400,'INVALID_INPUT');
        result=await manual.manualQueue(db,query.size?{search,filter,page,target}:undefined);
      } else if (manual && ['/control/manual-preview','/control/manual-access'].includes(path) && request.method==='POST') {
        const s=await requireAdmin(auth,db,request);result=await manual.manualAccess(db,request,s.user.id,seal,path==='/control/manual-preview');
      } else if (manual && path==='/control/manual-invitation-action' && request.method==='POST') {
        const s=await requireAdmin(auth,db,request);result=await manual.manualInvitationAction(db,request,s.user.id,seal);
      } else if (renewalCommerce && path==='/control/renewals' && request.method==='GET') {
        await requireAdmin(auth,db,request); result=await renewalCommerce.renewalQueue(db);
      } else if (renewalCommerce && ['/control/renewal-preview','/control/renewal-review'].includes(path) && request.method==='POST') {
        const s=await requireAdmin(auth,db,request);result=await renewalCommerce.reviewRenewal(db,request,s.user.id,seal,path==='/control/renewal-preview');
      } else if (renewalApplication && ['/access/renewal','/access/renewal-create','/access/renewal-change','/access/renewal-cancel','/access/renewal-claim'].includes(path)) {
        if(request.url.includes('?')||(path==='/access/renewal'?request.method!=='GET':request.method!=='POST'))throw new HttpError(404,'NOT_FOUND');
        const s=await current(auth,request);if(!s||!s.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
        await db.query("SELECT set_config('app.user_id',$1,true)",[s.user.id]);
        const state=(await db.query('SELECT CASE WHEN c.user_id IS NOT NULL THEN c.indefinite ELSE s.indefinite END AS indefinite FROM identity.security_state s LEFT JOIN commerce.access_cycle c USING(user_id) WHERE s.user_id=$1',[s.user.id])).rows[0];
        if(!state||state.indefinite&&path!=='/access/renewal')throw new HttpError(409,'CYCLE_UNAVAILABLE');
        if(config.accessPayments&&path!=='/access/renewal')throw new HttpError(409,'PAYMENT_CHANNEL_CHANGED');
        result=path==='/access/renewal'?await renewalApplication.ownRenewal(db,s.user.id):await renewalApplication.renewalApplication(db,request,s.user,seal,path.slice('/access/renewal-'.length) as 'create'|'change'|'cancel'|'claim');
      } else if (finance && ['/finance/profile','/finance/assistant-profile','/finance/analyzer-state','/finance/analyzer-answer-rows','/finance/ai-packages','/finance/ai-topup','/finance/analyzer-progress','/finance/analyzer-context','/finance/analyzer-task','/finance/analyzer-task-cancel','/finance/analyzer-chat','/finance/analyzer-query','/finance/analyzer-propose','/finance/overview','/finance/overview-views','/finance/budgets','/finance/obligations','/finance/payment-plan','/finance/operations-page','/finance/operations-selection','/finance/operations-views','/finance/state','/finance/epoch','/finance/summary','/finance/operation','/finance/rule-candidates','/finance/preview','/finance/commit','/finance/edit','/finance/history','/finance/history-query','/finance/import-context','/finance/import-validation','/finance/import-accept','/finance/import-status','/finance/imports','/finance/classification','/finance/review-queue','/finance/review-sessions','/finance/review-command','/finance/obligations-change','/finance/payment-plan-change'].includes(path)) {
        const methodAllowed=path==='/finance/imports'?['GET','POST'].includes(request.method):['/finance/state','/finance/history','/finance/epoch'].includes(path)?request.method==='GET':request.method==='POST';
        if(request.url.includes('?')||!methodAllowed)throw new HttpError(404,'NOT_FOUND');
        const s=await current(auth,request);if(!s||!s.user.emailVerified)throw new HttpError(401,'AUTH_REQUIRED');
        const candidateSurface=candidateRuntime&&(path.startsWith('/finance/analyzer')||path==='/finance/assistant-profile')?candidateRuntime:undefined;
        if(stagingRuntime&&stagingApi&&(path.startsWith('/finance/analyzer')||path==='/finance/assistant-profile')){
          if(['/finance/analyzer-query','/finance/analyzer-propose','/finance/analyzer-answer-rows'].includes(path))throw new HttpError(503,'AI_UNAVAILABLE');
          await db.query("SELECT set_config('app.user_id',$1,true)",[s.user.id]);
          const stageOwner=stagingApi.readRecognitionStagingApplicationOwner(stagingRuntime,config.pool,s.user.id);
          if(!stageOwner||stageOwner.provider!==config.assistantProvider||stageOwner.email!==s.user.email)throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
          const {withNextPublicationSession}=await import('./analyzer-next-session-latch.ts');
          await stagingApi.requireRecognitionStagingApplicationAccess(db,stagingRuntime,config.pool,s.user.id,withNextPublicationSession(async()=>{},s.user.id,s.session.id));
        }
        if(candidateSurface){
          if(['/finance/analyzer-query','/finance/analyzer-answer-rows'].includes(path)||
            path==='/finance/analyzer-propose'&&candidateSurface.version!==recognitionApplicationVersion)
            throw new HttpError(503,'AI_UNAVAILABLE');
          await db.query("SELECT set_config('app.user_id',$1,true)",[s.user.id]);
          await requireDeterministicRecognitionAccess(db,candidateSurface,config.pool,s.user.id);
        }
        const lockedWorkspace=path==='/finance/payment-plan'||path==='/finance/payment-plan-change'
          ?await finance.lockFinanceWorkspace(db,s.user.id):await finance.prepareFinance(db,s.user.id);
        if(config.assistantProvider&&(path.startsWith('/finance/analyzer')||path==='/finance/assistant-profile')&&!(await analyzerAccess(db,s.user.id,s.user.email,config.assistantProvider,allStagingAnalyzer)))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
        if(deterministicRuntime&&!candidateSurface&&path!=='/finance/analyzer-task'&&(path.startsWith('/finance/analyzer')||path==='/finance/assistant-profile')&&
           !(await hasCustomerAnalyzerEntitlement(db,s.user.id,deterministicRuntime.database)))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
        if(tasks&&path==='/finance/analyzer-task'){
          if(recognitionTestRuntime&&!nextAccountEnabled(s.user.email,nextEmails,false))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
          if(!recognitionEngine&&!assistant)await guardLegacyAnalyzerTaskResume(db,s.user.id,request.body);
          const nextSelected=!!recognitionEngine||!!assistant&&await nextRequestRoute(db,s.user.id,request.body,!!nextEngine&&nextAccountEnabled(s.user.email,nextEmails,config.analyzerNextAll===true));
          const acceptanceRun=request.headers['x-cashneuro-acceptance-run'];
          let selectedProvider=config.assistantProvider;
          const diagnosticRun=request.headers['x-cashneuro-diagnostic-run'];
          if(targeted){
            if(!nextSelected||stagingRuntime||recognitionEngine||!selectedProvider?.forTargetedRequest||typeof targetRun!=='string')throw new HttpError(403,'STAGING_TARGETED_DIAGNOSTIC_DENIED');
            try{selectedProvider=await selectedProvider.forTargetedRequest(db,s.user.id,targetRun,request.body);}catch{throw new HttpError(403,'STAGING_TARGETED_DIAGNOSTIC_DENIED');}
          }
          if(diagnosticRun!==undefined){
            if(acceptanceRun!==undefined||stagingRuntime||recognitionEngine||config.environment!=='staging'||!nextSelected||
              typeof diagnosticRun!=='string'||!selectedProvider?.forDiagnosticRequest)throw new HttpError(403,'STAGING_DIAGNOSTIC_DENIED');
            try{selectedProvider=await selectedProvider.forDiagnosticRequest(db,s.user.id,diagnosticRun,request.body);}
            catch{throw new HttpError(403,'STAGING_DIAGNOSTIC_DENIED');}
          }
          if(acceptanceRun!==undefined){
            if(stagingRuntime||config.environment!=='staging'&&!(config.environment==='test'&&(await import('./analyzer-assistant-provider.ts')).isNativeAgentLocalHarness(selectedProvider))||!nextSelected||typeof acceptanceRun!=='string'||
               !selectedProvider?.forAcceptanceRequest)throw new HttpError(403,'STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
            try{selectedProvider=await selectedProvider.forAcceptanceRequest(db,s.user.id,acceptanceRun,request.body);if(recognitionEngine&&(await import('./analyzer-native-agent-grant.ts')).nativeAgentGrant(selectedProvider))throw Error('AGENT_ROUTE_DENIED');}
            catch{throw new HttpError(403,'STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');}
          }
          // Release the outer global/auth/workspace transaction before ANY network.
          await db.query('COMMIT');db.release();db=undefined;
          const authorizeRequest=async (connection:PoolClient)=>{
            const session=await current(makeAuth(config,connection,seal),request);
            if(!session||!session.user.emailVerified||session.user.id!==s.user.id||session.user.email!==s.user.email||
               nextSelected&&session.session.id!==s.session.id)throw new HttpError(401,'AUTH_REQUIRED');
            if(config.assistantProvider&&!(await analyzerAccess(connection,session.user.id,session.user.email,config.assistantProvider,allStagingAnalyzer)))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
            if(nextSelected&&!deterministicRuntime&&!stagingRuntime&&!nextAccountEnabled(session.user.email,nextEmails,config.analyzerNextAll===true))throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
          };
          const authorize=nextSelected
            ?(await import('./analyzer-next-session-latch.ts')).withNextPublicationSession(authorizeRequest,s.user.id,s.session.id)
            :authorizeRequest;
          const result=stagingRuntime
            ?await recognitionEngine!.executeStagingRecognitionHttpRequest(config.pool,s.user.id,request.body,stagingRuntime,config.wrappingKey,authorize)
            :deterministicRuntime
            ?await recognitionEngine!.executeDeterministicRecognitionHttpRequest(config.pool,s.user.id,request.body,deterministicRuntime,config.wrappingKey,authorize)
            :recognitionEngine
            ?await recognitionEngine.executeRecognitionHttpRequest(config.pool,s.user.id,request.body,selectedProvider!,config.wrappingKey,authorize,recognitionTestRuntime!)
            :nextSelected
            ?await nextEngine!.executeNextRequest(config.pool,s.user.id,request.body,selectedProvider!,config.wrappingKey,authorize,
              (await import('./analyzer-native-agent-grant.ts')).nativeAgentGrant(selectedProvider)??(selectedProvider===config.assistantProvider&&config.financialAgentEmails?.includes(s.user.email.toLowerCase())?agentPolicy:undefined),acceptanceRun===undefined&&!targeted?agentWeb:(await import('./analyzer-native-agent-grant.ts')).nativeWebFor(selectedProvider))
            :assistant
            ?await assistant.executeAssistant(config.pool,s.user.id,request.body,config.assistantProvider!,authorize)
            :await tasks.executeAnalyzerTask(config.pool,s.user.id,request.body,config.taskProvider!,authorize);
          return reply.send(result);
        }
        if(path==='/finance/profile')result=await financialProfile!.financeProfile(db,s.user.id,request.body);
        else if(path==='/finance/classification')result=await classification!.classificationStatus(db,s.user.id,request.body,config.classificationEnabled?readyAssistant:undefined);
        else if(path==='/finance/assistant-profile'){if(!assistantProfileStore)throw new HttpError(503,'AI_UNAVAILABLE');result=await assistantProfileStore.assistantProfile(db,s.user.id,request.body);}
        else if(tasks&&path==='/finance/analyzer-context')result=await tasks.analyzerTaskContext(db,s.user.id,request.body);
        else if(tasks&&path==='/finance/analyzer-progress'&&request.method==='POST')result=await (await import('./analyzer-agent-progress-read.ts')).readAgentProgress(db,s.user.id,request.body);
        else if(tasks&&path==='/finance/analyzer-task-cancel')result=await tasks.cancelAnalyzerTask(db,s.user.id,request.body);
        else if(['/finance/analyzer-context','/finance/analyzer-task','/finance/analyzer-task-cancel'].includes(path))throw new HttpError(503,'AI_UNAVAILABLE');
        else if(path==='/finance/ai-packages')result=await checkout!.aiPackCatalog(db,s.user.id,config.testPayments,seal);
        else if(path==='/finance/ai-topup')result=await checkout!.aiTopup(db,s.user,request.body,config.testPayments,seal);
        else if(path==='/finance/analyzer-answer-rows')result=await analyzer!.analyzerAnswerRows(db,s.user.id,request.body);
        else if(path==='/finance/analyzer-state'){
          const transcript=await analyzer!.analyzerState(db,s.user.id,request.body,!!tasks||!!config.analyzerAdapter||!!config.yandexAnalyzer?.transport.allowed(s.user.email),!!tasks||!!config.yandexAnalyzer);
          const safeTranscript=recognitionTranscript?await recognitionTranscript.projectRecognitionTranscript(
            db,s.user.id,lockedWorkspace,transcript,config.wrappingKey,!!stagingRuntime||isRecognitionDeterministicRuntime(deterministicRuntime,config.pool)||!!recognitionTestRuntime&&nextAccountEnabled(s.user.email,nextEmails,false),config.assistantProvider,recognitionTestRuntime?.expenseLoanFixture,recognitionTestRuntime?.purchaseAmountFixture,!!deterministicRuntime,
            {...(recognitionTestRuntime?.writeOwnedChoiceClarification?{previewSessionId:s.session.id}:{}),readSyntheticLoanTerms:recognitionTestRuntime?.writeLoanTermsClarification,readProtectedLedgerViews:recognitionTestRuntime?.writeProtectedLedgerViews},
            candidateSurface?recognitionDeterministicRequestBinding(candidateSurface):undefined,
            deterministicRuntime?{runtime:deterministicRuntime,pool:config.pool,sessionId:s.session.id}:undefined,
            stagingRuntime?{runtime:stagingRuntime,pool:config.pool,sessionId:s.session.id}:undefined):transcript;
          if(recognitionTestRuntime?.writeProtectedLedgerViews){
            const {requireCurrentOwnedPublicationSession}=await import('./analyzer-next-session-latch.ts');
            await requireCurrentOwnedPublicationSession(db,{ownerId:s.user.id,sessionId:s.session.id});
          }
          result={...(assistantProfileStore?{assistantProtocol:assistantWorkflowVersion,assistantProfile:await assistantProfileStore.assistantProfile(db,s.user.id,{}),modelAvailability:config.assistantProvider?.readiness,
          ...(config.assistantProvider?.environment==='staging'&&config.assistantProvider.acceptanceWorkspace?
            await syntheticAcceptanceState(config.assistantProvider,db,s.user.id):{})}:{}),customerBudget:await customerBudget!.customerAiBudget(db,s.user.id),financialAgentEnabled:!!agentPolicy&&!!config.financialAgentEmails?.includes(s.user.email.toLowerCase()),taskProtocol:tasks?'analyzer-task-protocol/2':undefined,...(tasks?{pendingTasks:await tasks.pendingAnalyzerTasks(db,s.user.id)}:{}),...safeTranscript};
        }
        else if(diagnosticChat){
          if(stagingRuntime||candidateSurface||!config.assistantProvider)throw new HttpError(403,'STAGING_DIAGNOSTIC_CHAT_DENIED');
          try{result=await (await import('./analyzer-diagnostic-chat.ts')).diagnosticChat(db,s.user.id,config.assistantProvider,request.headers['x-cashneuro-diagnostic-chat'] as string,request.body);}
          catch{throw new HttpError(403,'STAGING_DIAGNOSTIC_CHAT_DENIED');}
        }
        else if(path==='/finance/analyzer-chat')result=await analyzer!.analyzerChat(db,s.user.id,request.body);
        else if(path==='/finance/analyzer-query')result=await analyzer!.analyzerQuery(db,s.user.id,request.body,config.analyzerAdapter,config.yandexAnalyzer,s.user.email);
        else if(path==='/finance/analyzer-propose')result=candidateSurface?.version===recognitionApplicationVersion?
          await (await import('./analyzer-recognition-structured-preview-http.ts')).recognitionStructuredCataloguePropose(db,s.user.id,request.body,candidateSurface,config.pool,config.wrappingKey,s.session.id):
          await analyzer!.analyzerPropose(db,s.user.id,request.body);
        else if(path==='/finance/overview')result=await overview!.queryOverview(db,s.user.id,request.body);
        else if(path==='/finance/overview-views')result=await overview!.overviewViews(db,s.user.id);
        else if(path==='/finance/budgets')result=await budgets!.queryBudgets(db,s.user.id,request.body);
        else if(path==='/finance/obligations')result=await obligations!.obligationRead(db,s.user.id,request.body);
        else if(path==='/finance/obligations-change')result=await obligations!.obligationChange(db,s.user.id,request.body);
        else if(path==='/finance/payment-plan')result=await payments!.readPaymentPlan(db,s.user.id,lockedWorkspace.generation,request.body);
        else if(path==='/finance/payment-plan-change')result=await payments!.changePaymentPlan(db,s.user.id,lockedWorkspace.generation,request.body,s.session.id);
        else if(path==='/finance/state')result=await finance.financeView(db,s.user.id);
        else if(path==='/finance/epoch'){const w=await finance.prepareFinance(db,s.user.id);result={generation:w.generation,revision:w.revision,keyVersion:w.key_version,interfaceEpoch:w.interface_epoch,recentAuthenticationRequired:!(await db.query("SELECT created_at>clock_timestamp()-interval '5 minutes' AS fresh FROM identity.auth_session WHERE user_id=$1 AND id=$2",[s.user.id,s.session.id])).rows[0]?.fresh};}
        else if(path==='/finance/operations-page')result=await operations!.operationsPage(db,s.user.id,request.body);
        else if(path==='/finance/operations-selection')result=await operations!.operationsSelection(db,s.user.id,request.body);
        else if(path==='/finance/operations-views')result=await operations!.operationsViews(db,s.user.id);
        else if(path==='/finance/summary')result=await finance.financeView(db,s.user.id,finance.parseFilter(request.body),(request.body as {compact?:boolean}).compact===true);
        else if(path==='/finance/operation')result=await finance.operationView(db,s.user.id,fields(request,['id']).id);
        else if(path==='/finance/review-queue')result=await review!.attentionQueue(db,s.user.id,request.body);
        else if(path==='/finance/review-sessions')result=await review!.reviewSessions(db,s.user.id,request.body);
        else if(path==='/finance/review-command')result=await review!.reviewCommand(db,s.user.id,request.body);
        else if(path==='/finance/preview')result=await finance.previewFinance(db,s.user.id,request.body);
        else if(path==='/finance/commit')result=await finance.commitFinance(db,s.user.id,request.body,seal,s.session.id);
        else if(path==='/finance/import-context')result=await finance.prepareImportContext(db,s.user.id,await finance.prepareFinance(db,s.user.id),request.body,seal);
        else if(path==='/finance/import-validation')result=await importValidation!.validateImport(db,s.user.id,request.body);
        else if(path==='/finance/import-accept'){result=await importIngestion!.acceptImport(db,s.user.id,request.body);status=202;}
        else if(path==='/finance/import-status')result=await importIngestion!.importStatus(db,s.user.id,request.body);
        else if(path==='/finance/rule-candidates'){const snapshot=await finance!.loadFinance(db,s.user.id);result={...historicalRuleCandidates(request.body,snapshot.graph,snapshot.rules),revision:snapshot.state.revision};}
        else if(path==='/finance/imports')result=await importIngestion!.importHistory(db,s.user.id,request.method==='GET'?{}:request.body);
        else if(path==='/finance/edit')result=await finance.editFinance(db,s.user.id,request.body);
        else result=await finance.queryHistory(db,s.user.id,(await finance.prepareFinance(db,s.user.id)).generation,path==='/finance/history'?{}:request.body);
        if(stagingRuntime&&stagingApi&&(path.startsWith('/finance/analyzer')||path==='/finance/assistant-profile')){
          if(['/finance/analyzer-query','/finance/analyzer-propose','/finance/analyzer-answer-rows'].includes(path))throw new HttpError(503,'AI_UNAVAILABLE');
          await db.query("SELECT set_config('app.user_id',$1,true)",[s.user.id]);
          const stageOwner=stagingApi.readRecognitionStagingApplicationOwner(stagingRuntime,config.pool,s.user.id);
          if(!stageOwner||stageOwner.provider!==config.assistantProvider||stageOwner.email!==s.user.email)throw new HttpError(403,'ASSISTANT_PILOT_ACCESS_DENIED');
          const {withNextPublicationSession}=await import('./analyzer-next-session-latch.ts');
          await stagingApi.requireRecognitionStagingApplicationAccess(db,stagingRuntime,config.pool,s.user.id,withNextPublicationSession(async()=>{},s.user.id,s.session.id));
        }
        if(candidateSurface){
          await requireDeterministicRecognitionAccess(db,candidateSurface,config.pool,s.user.id);
          if(path==='/finance/analyzer-state'){
            const {requireCurrentOwnedPublicationSession}=await import('./analyzer-next-session-latch.ts');
            // Do not release an opened signed transcript unless this exact
            // HTTP session is live in the same transaction through commit.
            await requireCurrentOwnedPublicationSession(db,{ownerId:s.user.id,sessionId:s.session.id});
          }
        }
      } else if(config.profile==='control'&&path==='/control/analyzer-sources'&&request.method==='GET'){
        await requireAdmin(auth,db,request);
        result=await (await import('./reference-directory.ts')).referenceReport(db);
      } else if(config.profile==='control'&&path==='/control/analyzer-sources/recheck'&&request.method==='POST'){
        await requireAdmin(auth,db,request);
        const id=fields(request,['id']).id;
        if(!await (await import('./reference-directory.ts')).requestReferenceRefresh(db,id))throw new HttpError(429,'REFERENCE_RECHECK_UNAVAILABLE');
        status=202;result={queued:true};
      } else if(config.profile==='control'&&['/control/analyzer-review-page','/control/analyzer-review-detail'].includes(path)&&request.method==='POST'){
        const s=await requireAdmin(auth,db,request);
        const b=request.body as Record<string,unknown>,uuid=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v),owner=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=256&&!/[\u0000-\u001f]/u.test(v);
        if(!b||typeof b!=='object'||Array.isArray(b))throw new HttpError(400,'ANALYZER_REVIEW_FILTER_INVALID');
        if(path.endsWith('-page')){
          const cur=b.cursor as Record<string,unknown>|null;
          if(Object.keys(b).some(k=>!['days','cursor'].includes(k))||![1,7,30].includes(Number(b.days))||typeof b.days!=='number'||cur!==null&&cur!==undefined&&(!cur||typeof cur!=='object'||Object.keys(cur).sort().join(',')!=='at,owner,request'||typeof cur.at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(cur.at)||!Number.isFinite(Date.parse(cur.at))||!uuid(cur.request)||!owner(cur.owner)))throw new HttpError(400,'ANALYZER_REVIEW_FILTER_INVALID');
          result=(await db.query('SELECT control.analyzer_review_page($1,$2,$3,$4,$5,$6) AS v',[s.user.id,s.session.id,b.days,cur?.at??null,cur?.request??null,cur?.owner??null])).rows[0].v;
        }else{
          if(Object.keys(b).sort().join(',')!=='owner,request'||!uuid(b.request)||!owner(b.owner))throw new HttpError(400,'ANALYZER_REVIEW_FILTER_INVALID');
          result=(await db.query('SELECT control.analyzer_review_detail($1,$2,$3,$4) AS v',[s.user.id,s.session.id,b.owner,b.request])).rows[0].v;
          if(!result)throw new HttpError(404,'ANALYZER_REVIEW_NOT_FOUND');
          await event(db,'control',s.user.id,'analyzer_review_opened');
        }
      } else if(config.profile==='control'&&path==='/control/analyzer-diagnostics'&&request.method==='GET'){
        await requireAdmin(auth,db,request);
        const params=new URL(request.url,config.baseURL).searchParams;
        const days=params.get('days')??'7',errors=params.get('errors')??'0';
        if(!['1','7','30'].includes(days)||!['0','1'].includes(errors)||[...params.keys()].some(key=>key!=='days'&&key!=='errors'))
          throw new HttpError(400,'ANALYZER_DIAGNOSTICS_FILTER_INVALID');
        result=(await db.query("SELECT control.analyzer_diagnostics($1,$2)||jsonb_build_object('financialAgent',control.financial_agent_summary($1)) AS projection",[Number(days),errors==='1'])).rows[0].projection;
      } else if(config.profile==='control'&&path==='/control/history'&&request.method==='POST'){
        await requireAdmin(auth,db,request);result=await adminHistory(db,request);
      } else if (path === '/control/requests' && config.profile === 'control' && request.method === 'GET') {
        await requireAdmin(auth, db, request);
        result = await commerce!.queue(db);
      } else if (commerce && ['/control/review-preview','/control/review'].includes(path) && request.method === 'POST') {
        const s=await requireAdmin(auth,db,request);
        result=await commerce.review(db,request,s.user.id,seal,path==='/control/review-preview');
      } else if (commerce && path==='/control/invitation-action' && request.method==='POST') {
        const s=await requireAdmin(auth,db,request);result=await commerce.invitationAction(db,request,s.user.id,seal);
      } else if (commerce && path==='/control/invitation-link' && request.method==='POST') {
        const s=await requireAdmin(auth,db,request);result=await commerce.copyInvitation(db,request,s.user.id,seal);
      } else if (registration && path==='/access/registration-proof' && request.method==='POST') {
        result=await registration.requestRegistrationProof(db,request,seal);status=202;
      } else if (registration && path==='/access/register' && request.method==='POST') {
        result=await registration.register(db,request,seal,config.launchLegal);status=201;
      } else if (application && path==='/access/tariffs' && request.method==='GET') {
        result={tariffs:(await db.query("SELECT snapshot FROM access.tariff WHERE snapshot->>'active'='true' AND snapshot->>'publicVisible'='true' AND snapshot->>'availableForNew'='true' ORDER BY CASE WHEN snapshot->'duration'->>'kind'='days' THEN (snapshot->'duration'->>'count')::int ELSE (snapshot->'duration'->>'count')::int*31 END,id")).rows.map(r=>r.snapshot)};
      } else if (path === '/security/sessions' && request.method === 'GET') {
        const s = config.profile === 'control' ? await requireAdmin(auth, db, request) : await current(auth, request);
        if (!s || !s.user.emailVerified) throw new HttpError(401, 'AUTH_REQUIRED');
        result = { sessions: (await db.query(`SELECT id,created_at,expires_at,user_agent FROM ${schema}.auth_session WHERE user_id=$1 AND expires_at>clock_timestamp()`, [s.user.id])).rows.map(r => ({ id: r.id, createdAt: r.created_at, expiresAt: r.expires_at, current: r.id === s.session.id,device:describeDevice(r.user_agent||(r.id===s.session.id?request.headers['user-agent']:undefined)) })) };
      } else if (path === '/security/revoke-session' && request.method === 'POST') {
        const input = fields(request, ['sessionId']), s = config.profile === 'control' ? await requireAdmin(auth, db, request) : await current(auth, request);
        if (!s || !s.user.emailVerified) throw new HttpError(401, 'AUTH_REQUIRED');
        const revoked = await db.query(`DELETE FROM ${schema}.auth_session WHERE id=$1 AND user_id=$2 RETURNING id`, [string(input.sessionId, 100), s.user.id]);
        if (!revoked.rowCount) throw new HttpError(404, 'NOT_FOUND');
        await event(db, schema, s.user.id, 'session_revoked'); result = { status: 'revoked' };
      } else if (application && path === '/access/requests' && request.method === 'POST') {
        result = await application.createApplication(db, request, seal,config.launchLegal); status = 202;
      } else if (application && path === '/access/verify' && request.method === 'POST') {
        const verified = await application.verifyApplication(db, request); result = { status: 'verified',requestId:verified.row.id }; cookies = [application.appCookie(config, verified.session)];
      } else if (application && path === '/access/request' && request.method === 'GET') {
        if (request.url.includes('?')) throw new HttpError(400, 'INVALID_INPUT');
        result = { request: application.publicRequest(await application.ownedApplication(db, config, request)) };
      } else if (application && path === '/access/payment-claim' && request.method === 'POST') {
        if(config.accessPayments)throw new HttpError(409,'PAYMENT_CHANNEL_CHANGED');
        result = { request: await application.applicationClaim(db, config, request, seal) };
      } else throw new HttpError(404, 'NOT_FOUND');
      await db.query('COMMIT'); db.release(); db = undefined;
      if (cookies.length) reply.header('set-cookie', cookies);
      return reply.code(status).send(result);
    } catch (error) {
      if (db) { await db.query('ROLLBACK'); db.release(); }
      // No raw credentials, identifiers, payloads, SQL errors or reset links in responses/logs.
      const code=error instanceof HttpError ? error.code : 'REQUEST_FAILED';
      const recovery=code==='IMPORT_CONTEXT_CHANGED'?'Данные были сброшены на другом устройстве. Загрузите файл заново.':code==='IMPORT_CONTEXT_EXPIRED'?'Срок подготовки загрузки истёк. Загрузите файл заново.':undefined;
      if(error instanceof MailCooldownError)reply.header('retry-after',String(error.retryAfterSeconds));
      return reply.code(error instanceof HttpError ? error.status : 400).send({code,...(error instanceof MailCooldownError?{retryAfterSeconds:error.retryAfterSeconds}:{}),...(error instanceof LinkEditError?{linkIndex:error.linkIndex}:{}),...(recovery?{message:recovery}:{})});
    }
  };
  if(webhook)fastify.post('/api/payments/yookassa/webhook',{bodyLimit:32*1024},async(request,reply)=>{
    if(request.headers['content-type']?.split(';')[0]!=='application/json')return reply.code(415).send({code:'INVALID_NOTIFICATION'});
    let db:PoolClient|undefined;
    try{
      db=await config.pool.connect();
      await db.query('BEGIN');
      await db.query('SELECT pg_advisory_xact_lock(92042)');
      await webhook.handleYooKassaNotification(db,request.body,config.accessPayments,config.testPayments,seal);
      await db.query('COMMIT');
      return reply.code(200).send({status:'ok'});
    }catch(error){
      await db?.query('ROLLBACK').catch(()=>{});
      return reply.code(error instanceof HttpError?error.status:503).send({code:'PAYMENT_NOTIFICATION_FAILED'});
    }finally{db?.release();}
  });
  fastify.route({method:['GET','POST','OPTIONS'],url:'/*',handler:requestHandler});
  if(finance)for(const url of ['/finance/preview','/finance/review-command','/finance/obligations'])fastify.route({method:['GET','POST','OPTIONS'],url,bodyLimit:256*1024,handler:requestHandler});
  // Isolated normalized-contract budget; password/auth routes retain the 8 KiB default.
  // A closed 1000-row profile with instants and all HMAC fields exceeds 512 KiB.
  // Keep this allowance scoped to imports; schema limits still bound every field.
  if(finance)for(const url of ['/finance/analyzer-context','/finance/analyzer-query','/finance/overview','/finance/operations-page','/finance/operations-selection'])fastify.route({method:['GET','POST','OPTIONS'],url,bodyLimit:256*1024,handler:requestHandler});
  if(importValidation)fastify.route({method:['GET','POST','OPTIONS'],url:'/finance/import-validation',bodyLimit:8*1024*1024,handler:requestHandler});
  if(importIngestion)fastify.route({method:['GET','POST','OPTIONS'],url:'/finance/import-accept',bodyLimit:8*1024*1024,handler:requestHandler});
  await app.init();
  fastify.setErrorHandler((error, _request, reply) => {
    // Parser/oversize failures must never reflect raw request fragments or tokens.
    const oversized=error && typeof error==='object' && 'statusCode' in error && error.statusCode===413;
    return reply.code(oversized ? 413 : 400).send({code:'INVALID_REQUEST'});
  });
  await fastify.ready();
  return { app, fastify, close: () => app.close() };
}
