import {flashModel,flashPrice,flashContext} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import type { Pool, PoolClient } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import { inspectCloudTaskModel } from './task-trial.ts';
import { checkAssistantStagingSettings } from './analyzer-assistant-settings.ts';
import { AssistantError } from '../../../packages/analyzer/src/assistant-plan.ts';
import type { AssistantModel } from './assistant-workflow.ts';
import { assistantWorkflowVersion } from './assistant-workflow.ts';
import { assistantVersion } from '../../../packages/analyzer/src/assistant-plan.ts';
import { createCloudAssistantModel,callRecognitionPrimary } from './assistant-transport.ts';
import type {StatedTurn} from './analyzer-recognition-stated-application.ts';
import type {RecognitionDispatch} from './analyzer-recognition-dispatch.ts';
import type {AssistantJournal} from './assistant-workflow.ts';
import { BenchmarkFailure,candidates,deepSeekStrongPilotProfile } from './benchmark-transport.ts';
import {admitStrongPilot,createStrongSyntheticModel, strongPilotCatalogInspector} from './analyzer-next-strong-pilot.ts';
import { costPolicy } from './analyzer-cost.ts';
import type { CostPolicy } from './analyzer-cost.ts';
import { monthlyPolicy, prepareMonthlyDispatch, authorizeMonthlyDispatch, monthlyBudgetState } from './assistant-monthly.ts';
import type { MonthlyBudgetState } from './assistant-monthly.ts';
import {readAcceptanceSeal,inspectAcceptanceSeal} from './analyzer-acceptance-seal.ts';
import type {AcceptanceWorkspace} from './analyzer-acceptance-seal.ts';
import {admitDiagnostic,readDiagnostic} from './analyzer-diagnostic-authorization.ts';
import { acceptanceBatchPolicy, acceptanceBatchMode, acceptancePermitMatches, readStagingAcceptancePermit } from './analyzer-staging-acceptance-authorization.ts';

export type StrongNextProvider={model:()=>AssistantModel;policy:CostPolicy};
export type ModelReadiness='disabled'|'ready'|'unavailable'|'config_denied'|'catalog_mismatch';
export type AssistantProvider = { readonly pool: Pool; readonly environment: 'test' | 'staging'; readonly costPeriod?: 'project'; allowed(email: string): boolean; budgetState?(db: PoolClient): Promise<MonthlyBudgetState | undefined>; prepareDispatch?(db: PoolClient, policy: CostPolicy,parallel?:boolean): Promise<void>; authorizeDispatch(db: PoolClient, policy?: CostPolicy,parallel?:boolean): Promise<void>; readonly model: AssistantModel; forRequest(purpose?: 'assistant'|'classification'): AssistantModel; forNextRequest():AssistantModel; readonly policy: CostPolicy; readonly binding: unknown;
 readonly readiness?:Readonly<{weak:ModelReadiness;strong:ModelReadiness}>;
 readonly weakRecovery?:boolean; readonly diagnosticCustomerAnchor?:string;
 strongForNextRequest?():StrongNextProvider|undefined;
 /** Only for acceptance diagnostics. undefined = no own seal; null = failed verification. */
 acceptanceWorkspace?(db:PoolClient,userId:string):Promise<AcceptanceWorkspace|null|undefined>;
 forDiagnosticRequest?(db:PoolClient,userId:string,run:string,body:unknown):Promise<AssistantProvider>;
 forTargetedRequest?(db:PoolClient,userId:string,run:string,body:unknown):Promise<AssistantProvider>;
 forAcceptanceRequest?(db:PoolClient,userId:string,run:string,body:unknown):Promise<AssistantProvider>; };
const providers = new WeakSet<object>();
const classifiers=new WeakMap<AssistantProvider,AssistantProvider>();
export const classifierProvider=(p:AssistantProvider|undefined)=>p&&(classifiers.get(p)??p);
/** Public facts of the original credential-backed Staging provider. Acceptance
 * overrides and test providers are never members. No keys or send function. */
const stagingRecognitionProfiles=new WeakMap<AssistantProvider,Readonly<{sourceSha256:string;modelMetadataSha256:string;model:string;allowedEmails:readonly string[];tariffCheckedAt:string;maxContextTokens:number;maxOutputTokens:number}>>();
export function stagingRecognitionProviderProfile(provider:AssistantProvider){return stagingRecognitionProfiles.get(provider)??null;}
// Credentials never leave this closure. Test factories, acceptance wrappers
// and arbitrarily supplied fetchers cannot be substituted at call time.
const stagingRecognitionPrimary=new WeakMap<AssistantProvider,(ticket:StatedTurn,quote:RecognitionDispatch,journal:AssistantJournal)=>ReturnType<typeof callRecognitionPrimary>>();
export async function callStagingRecognitionPrimary(provider:AssistantProvider,ticket:StatedTurn,quote:RecognitionDispatch,journal:AssistantJournal){
 const send=stagingRecognitionPrimary.get(provider);if(!send)throw new AssistantError('ASSISTANT_MODEL_CHANGED');return send(ticket,quote,journal);
}


export class AssistantModelAdmissionError extends AssistantError {
  readonly diagnostic: unknown;
  constructor(diagnostic: unknown) { super('ASSISTANT_MODEL_CHANGED'); this.diagnostic=diagnostic; }
}
// Local PG/HTTP proof uses the real admission and reservation code. This
// constructor only accepts an already-created synthetic provider, never a
// staging provider. No request-body flag selects a harness in production.
const nativeLocal=new WeakSet<AssistantProvider>();
export const isNativeAgentLocalHarness=(p:AssistantProvider|undefined)=>!!p&&p.environment==='test'&&nativeLocal.has(p);
export function createNativeAgentLocalHarness(parent:AssistantProvider,a:import('./analyzer-native-agent-grant.ts').NativeAgentAuthority,diag?:import('./analyzer-native-agent-grant.ts').NativeAgentAuthority){
 if(parent.environment!=='test'||!providers.has(parent))throw Error('AGENT_TEST_PROVIDER_REQUIRED');
 const out:AssistantProvider=Object.freeze({...parent,...(diag?{async forTargetedRequest(db:PoolClient,u:string,id:string,b:unknown){const {bindNativeAgent}=await import('./analyzer-native-agent-grant.ts');const child=await bindNativeAgent(parent,db,u,id,b,diag,true);providers.add(child);return child;}}:{}),async forAcceptanceRequest(db:PoolClient,u:string,id:string,b:unknown){const {bindNativeAgent}=await import('./analyzer-native-agent-grant.ts');const child=await bindNativeAgent(parent,db,u,id,b,a);providers.add(child);return child;}});
 providers.add(out);nativeLocal.add(out);return out;
}
export async function syntheticAcceptanceState(provider:AssistantProvider,db:PoolClient,userId:string){
 const permit=await provider.acceptanceWorkspace?.(db,userId);
 // Retain the wire name for deployed SSH preflight bundles. Routing does not use it.
 return {syntheticStrongEligible:permit===undefined?await syntheticStrongWorkspace(db,userId):permit!==null,...(permit?{syntheticAcceptance:permit}:{})};
}
export const isAssistantProvider = (value: unknown): value is AssistantProvider => !!value && typeof value === 'object' && providers.has(value);
/** Legacy empty-workspace acceptance. Built-in categories are allowed. */
export async function syntheticStrongWorkspace(db:PoolClient,userId:string){
 return !(await db.query(`SELECT 1 WHERE EXISTS(SELECT 1 FROM finance.transaction WHERE user_id=$1)
    OR EXISTS(SELECT 1 FROM finance.account WHERE user_id=$1)
    OR EXISTS(SELECT 1 FROM finance.counterparty WHERE user_id=$1)
    OR EXISTS(SELECT 1 FROM finance.budget WHERE user_id=$1)
    OR EXISTS(SELECT 1 FROM finance.rule WHERE user_id=$1)`,[userId])).rowCount;
}

/** Isolated HTTP/DB acceptance only. No key loader, default fetch or live switch.
 * The explicit fetcher receives a synthetic key; it must be a test transport. */
export function createTestAssistantProvider(pool: Pool, fetcher: typeof fetch, policy: Omit<CostPolicy, 'price'>, allowedEmails?:readonly string[],strongSyntheticFetcher?:typeof fetch,weakReadiness:ModelReadiness='ready',weakRecovery=false,flash=false,historicalFlashFixture=false): AssistantProvider {
  if (typeof fetcher !== 'function') throw new Error('ASSISTANT_PROVIDER_CONFIGURATION_DENIED');
  if(historicalFlashFixture&&(!flash||!policy.projectId.startsWith('test/')))throw Error('AGENT_TEST_PROVIDER_REQUIRED');
  const fixtureKey={apiKey:'synthetic-assistant-key-for-tests-only'};
  const model = createCloudAssistantModel(fixtureKey,fetcher,'assistant',undefined,flash,historicalFlashFixture);
  const cost = costPolicy({ ...policy, price: flash?flashPrice:candidates['cloud-oss'].price });
  if(strongSyntheticFetcher&&!policy.projectId.startsWith('test/'))throw Error('STRONG_SYNTHETIC_PROJECT_REQUIRED');
  const strongSynthetic=strongSyntheticFetcher?Object.freeze({
   model:()=>createStrongSyntheticModel({apiKey:'synthetic-strong-assistant-key-for-tests-only'},strongSyntheticFetcher),
   policy:costPolicy({...policy,price:deepSeekStrongPilotProfile.price}),
  }):undefined;
  const provider = Object.freeze({ pool, environment: 'test' as const, model, policy: cost,weakRecovery:weakRecovery&&!strongSynthetic,readiness:{weak:weakReadiness,strong:strongSynthetic?'ready':'disabled'} as const, allowed: (email: string) => !allowedEmails||allowedEmails.includes(email.toLowerCase()), async authorizeDispatch(_db: PoolClient) {},
    forRequest: (purpose: 'assistant'|'classification' = 'assistant') => createCloudAssistantModel({ apiKey: 'synthetic-assistant-key-for-tests-only' }, fetcher,purpose,undefined,flash),
    forNextRequest:()=>createCloudAssistantModel({apiKey:'synthetic-assistant-key-for-tests-only'},fetcher,'assistant','cashneuro-intent-prototype/1',flash,historicalFlashFixture),
    ...(strongSynthetic?{strongForNextRequest:()=>strongSynthetic}:{}),
    binding: { workflow: assistantWorkflowVersion, plan: assistantVersion, bound: model.bound, cost,...(weakRecovery?{weakRecovery:true}:{}),
     ...(strongSynthetic?{strongProfile:deepSeekStrongPilotProfile.version,strongPolicy:strongSynthetic.policy}:{}) } });
  providers.add(provider);
  if(flash)classifiers.set(provider,createTestAssistantProvider(pool,fetcher,policy,allowedEmails));
  return provider;
}

const syntheticBudgetActor=/^synthetic-scoped-concept-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const syntheticBudgetProject=/^test\/scoped-concept\/shared-ai-budget\/[a-z0-9-]{1,32}(?:\/[a-z0-9-]{1,16})?$/u;
const syntheticBudgetTariffs=Object.freeze({
 scoped_36:{inputRubPerMillion:'9600',outputRubPerMillion:'8000'},
 classifier_65:{inputRubPerMillion:'450',outputRubPerMillion:'1469.140625'},
 classifier_64:{inputRubPerMillion:'450',outputRubPerMillion:'1225'},
 classifier_64_plus_atom:{inputRubPerMillion:'450',outputRubPerMillion:'1225.000000001'},
});
type SyntheticBudgetTariff=keyof typeof syntheticBudgetTariffs;
type SyntheticBudgetProviderScope=Readonly<{pool:Pool;ownerId:string;database:string;lane:'assistant'|'classification';profile:SyntheticBudgetTariff}>;
const syntheticBudgetProviders=new WeakMap<AssistantProvider,SyntheticBudgetProviderScope>();

export function syntheticSharedBudgetTestProviderScope(provider:AssistantProvider){return syntheticBudgetProviders.get(provider)??null;}

/** Isolated, nominal price fixtures only. These are not provider tariffs,
 * credentials, cost-policy defaults or a way to rewrite an existing slot.
 * Nothing reaches an outside fetcher; all attempted calls need the actual
 * shared reservation issued in this exact authorized native transaction. */
export function createSyntheticSharedBudgetTestAssistantProvider(pool:Pool,ownerId:string,profile:SyntheticBudgetTariff,projectId:string,
 respond:(body:string)=>Promise<Response>):AssistantProvider{
 const pg=(pool as Pool&{options?:{host?:string;database?:string;connectionString?:unknown;stream?:unknown;Client?:unknown}}).options;
 if(!pg||pg.host!=='127.0.0.1'||typeof pg.database!=='string'||!/^finance_security_test_[0-9a-f]{16}$/u.test(pg.database)||
   pg.connectionString!==undefined||pg.stream!==undefined||pg.Client!==undefined||
   !syntheticBudgetActor.test(ownerId)||!syntheticBudgetProject.test(projectId)||!Object.hasOwn(syntheticBudgetTariffs,profile)||
   typeof respond!=='function')throw Error('SYNTHETIC_SHARED_COST_SCOPE_DENIED');
 const testPolicy={projectId,projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'250'};
 const lane=profile==='scoped_36'?'assistant':'classification';
 const base=createTestAssistantProvider(pool,async(_url,options)=>{
  if(lane!=='classification'||options?.method!=='POST'||typeof options.body!=='string')throw Error('SYNTHETIC_SHARED_COST_TRANSPORT_DENIED');
  return respond(options.body);
 },testPolicy,[ownerId+'@example.test']);
 const policy=Object.freeze(costPolicy({...testPolicy,price:Object.freeze({version:'test-shared-budget-'+profile,currency:'RUB',...syntheticBudgetTariffs[profile]})}));
 const provider:AssistantProvider=Object.freeze({...base,policy,binding:Object.freeze({base:base.binding,scopedBudgetTariff:profile,cost:policy}),
  async authorizeDispatch(db:PoolClient,quoted=policy,parallel=false){
   const {authorizeSyntheticSharedBudgetDispatch}=await import('./analyzer-synthetic-shared-monthly-cost.ts');
   await authorizeSyntheticSharedBudgetDispatch(db,provider,quoted,parallel);
  }});
 providers.add(provider);
 syntheticBudgetProviders.set(provider,Object.freeze({pool,ownerId,database:pg.database,lane,profile}));
 return provider;
}

/** Explicit, short-lived Staging pilot. It cannot be constructed from a test
 * provider, activate Production, select arbitrary endpoints or retry a POST. */
export async function createStagingAssistantProvider(pool: Pool, raw: unknown, fetcher: typeof fetch, sourceSha256: string, now = () => new Date(), inspectModel=inspectCloudTaskModel, strongEnabled=false,options:{isolateCatalog?:boolean;invalidStrongConfig?:boolean;sealedAcceptance?:boolean}={}): Promise<AssistantProvider> {
  const settings = checkAssistantStagingSettings(raw,now());
  const flash=!!settings.analyzerPrimary,primary=settings.analyzerPrimary;
  const activeCost=primary?costPolicy({...settings.cost,price:primary.price}):settings.cost;
  const pin=primary?.modelMetadataSha256??settings.modelMetadataSha256;
  // The old authority is kept intact for classification: same key, grants, tariff,
  // accounting cohort, metadata admission and nominal issuer. No analyzer fallback.
  let classifier:AssistantProvider|undefined;
  if(primary){
    const {analyzerPrimary:_unused,...old}=settings;
    classifier=await createStagingAssistantProvider(pool,old,fetcher,sourceSha256,now,inspectModel,false,{isolateCatalog:options.isolateCatalog});
  }
  const metered=settings.monthly?.version==='cashneuro-staging-monthly/3';
  if (sourceSha256 !== settings.sourceSha256) throw new AssistantError('ASSISTANT_RELEASE_CHANGED');
  const strongConfigDenied=options.invalidStrongConfig===true||strongEnabled&&!settings.monthly;
  if(strongConfigDenied&&!options.isolateCatalog)throw new AssistantError('ASSISTANT_STAGING_CONFIGURATION_DENIED');
  const identity = (await pool.query('SELECT current_user AS role,current_database() AS name')).rows[0];
  if (identity?.role !== 'finance_api' || identity.name !== 'finance_staging') throw new AssistantError('ASSISTANT_DATABASE_DENIED');
  await pool.query('SELECT 1 FROM finance.assistant_run LIMIT 0');
  await pool.query('SELECT 1 FROM commerce.ai_cost_reservation LIMIT 0');
  const credentials = { apiKey: settings.apiKey };
  // Operator probes retain strict, shared admission. The serving API checks
  // each configured model separately so a rejected partner card cannot hide
  // a valid primary card. No paid transport is admitted on a failed check.
  const catalog=!flash&&!options.isolateCatalog&&strongEnabled&&inspectModel===inspectCloudTaskModel?strongPilotCatalogInspector(()=>{}):inspectModel;
  const model = createCloudAssistantModel(credentials,fetcher,'assistant',undefined,flash), snapshot = structuredClone(settings);
  const classification = createCloudAssistantModel(credentials,fetcher,'classification');
  let weakReadiness:ModelReadiness='ready';
  let strongReadiness:ModelReadiness=strongConfigDenied?'config_denied':strongEnabled?'unavailable':'disabled';
  let modelAdmission;
  try{
    const metadata=await catalog(credentials,fetcher,...(flash?[flashModel]:[]));
    const hashMatches=metadata.modelMetadataSha256===pin;
    const versioned=metadata.metadataFieldsPresent.some(k=>['version','revision','snapshot'].includes(k));
    const n=metadata.numericMetadata,has=(key:string)=>metadata.metadataFieldsPresent.includes(key);
    const limitsMatch=metadata.model===(flash?flashModel:candidates['cloud-oss'].model)&&n.context_length===(flash?flashContext:candidates['cloud-oss'].contextTokens)&&n.max_model_len===n.context_length&&
      (!has('max_input_tokens')||n.max_input_tokens!==undefined&&n.max_input_tokens>=model.bound.inputTokens)&&
      (!has('max_output_tokens')||n.max_output_tokens!==undefined&&n.max_output_tokens>=(flash?model.bound.outputTokens:Math.max(model.bound.outputTokens,classification.bound.outputTokens)));
    const monthlyContract=!flash&&!!settings.monthly&&!versioned;
    modelAdmission={model:metadata.model,hashMatches,versioned,limitsMatch,monthlyContract,
      expectedHash:pin,actualHash:metadata.modelMetadataSha256,numericMetadata:n,immutableModelVersionVerified:false};
    if(!limitsMatch||!hashMatches&&!monthlyContract)throw new AssistantModelAdmissionError(modelAdmission);
  }catch(error){
    const failure=admissionFailure(error);
    if(!options.isolateCatalog||!failure)throw error;
    weakReadiness=failure;
  }
  let strong:Awaited<ReturnType<typeof admitStrongPilot>>|undefined;
  if(strongEnabled&&!strongConfigDenied&&(options.isolateCatalog||weakReadiness==='ready')){
    try{strong=await admitStrongPilot(credentials,fetcher,catalog);strongReadiness='ready';}
    catch(error){
      const failure=admissionFailure(error);
      if(!options.isolateCatalog||!failure)throw error;
      strongReadiness=failure;
    }
  }
  const readiness=Object.freeze({weak:weakReadiness,strong:strongReadiness});
  const admitted=(transport:AssistantModel):AssistantModel=>weakReadiness==='ready'?transport:{
    bound:transport.bound,async complete(){throw new AssistantError('ASSISTANT_MODEL_UNAVAILABLE');},
  };
  // Owner-managed price schedule. Monthly verification is manual; no tariff
  // PDF, parser, quote refresh or freshness dependency is on the request path.
  const requestModel = (purpose: 'assistant'|'classification' = 'assistant') =>
    admitted(createCloudAssistantModel(credentials,fetcher,purpose,undefined,flash));
  const provider: AssistantProvider = Object.freeze({ pool,environment:'staging' as const, model:admitted(model),readiness,
    costPeriod: settings.monthly ? 'project' as const : undefined,
    weakRecovery:metered,
    get policy() { return settings.monthly ? monthlyPolicy(activeCost, settings.monthly, now()) : activeCost; },
    allowed: (email: string) => settings.allowedEmails.includes(email.toLowerCase()),
    async budgetState(db: PoolClient) { return settings.monthly ? monthlyBudgetState(db, provider.policy) : undefined; },
    forRequest: requestModel,
    ...(options.sealedAcceptance?{async acceptanceWorkspace(db:PoolClient,userId:string){
      try{const permits=(await Promise.all([readAcceptanceSeal('standard_ledger',userId),readAcceptanceSeal('goal_history',userId),readAcceptanceSeal('credit_ledger',userId)])).filter(p=>p!==undefined);
       return permits.length===1?await inspectAcceptanceSeal(db,userId,sourceSha256,permits[0]!,now()):permits.length?null:undefined;}
      catch{return null;}
    },async forDiagnosticRequest(db:PoolClient,userId:string,run:string,body:unknown){
      const deny=():never=>{throw new AssistantError('STAGING_DIAGNOSTIC_DENIED');};
      if(!metered||weakReadiness!=='ready')return deny();
      const first=await readDiagnostic(run),check=(v:unknown)=>admitDiagnostic(v,run,userId,sourceSha256,body,now(),process.cwd(),model.bound,activeCost.price);
      const initial=check(first.value),policy=initial.policy,ordinaryStart=provider.policy.projectPeriodStart;
      const verify=async(connection:PoolClient)=>{
       const current=await readDiagnostic(run);if(current.hash!==first.hash||provider.policy.projectPeriodStart!==ordinaryStart)return deny();check(current.value);
       const seal=await provider.acceptanceWorkspace?.(connection,userId);
       if(seal?.dataSet!=='standard_ledger'||seal.sealSha256!==initial.seal)return deny();
      };
      await verify(db);
      const single:AssistantProvider=Object.freeze({
       ...provider,policy,diagnosticCustomerAnchor:ordinaryStart,weakRecovery:false,readiness:Object.freeze({...readiness,strong:'disabled' as const}),
       binding:{provider:provider.binding,diagnostic:first.hash,project:policy.projectId},
       forAcceptanceRequest:undefined,forDiagnosticRequest:undefined,forTargetedRequest:undefined,strongForNextRequest:()=>undefined,
       async prepareDispatch(connection:PoolClient,quoted:CostPolicy,parallel=false){
        if(!isDeepStrictEqual(quoted,policy)||!parallel)return deny();
        await verify(connection);
        // Keep the ordinary account's admission/reconciliation lock too.
        await provider.prepareDispatch?.(connection,provider.policy,false);
        await provider.prepareDispatch?.(connection,policy,parallel);
        const old=await connection.query(`SELECT 1 FROM commerce.ai_cost_reservation WHERE
         project_id=$1 OR(user_id=$2 AND state IN('unknown','reserved')) LIMIT 1`,[policy.projectId,userId]);
        if(old.rowCount)return deny();
       },
       async authorizeDispatch(connection:PoolClient,quoted:CostPolicy=policy,parallel=false){
        if(!isDeepStrictEqual(quoted,policy)||!parallel)return deny();await verify(connection);
        const row=await connection.query(`SELECT step,request_id,user_id,state FROM commerce.ai_cost_reservation WHERE project_id=$1 LIMIT 2`,[policy.projectId]);
        if(row.rowCount!==1||row.rows[0].step!=='assistant_0'||row.rows[0].request_id!==initial.request||
          row.rows[0].user_id!==userId||row.rows[0].state!=='reserved')return deny();
        await provider.authorizeDispatch(connection,policy,parallel);
       },
      });providers.add(single);return single;
    },async forTargetedRequest(db:PoolClient,userId:string,run:string,body:unknown){
      const n=await import('./analyzer-native-agent-grant.ts');
      if(!settings.monthly||readiness.weak!=='ready'||await n.readNativeAgentPermit(run)||await readStagingAcceptancePermit(run))throw new AssistantError('STAGING_DIAGNOSTIC_DENIED');
      const id=await n.releaseAgentIdentity(),child=await n.bindNativeAgent(provider,db,userId,run,body,{...id,sourceSha256,now,read:n.readTargetedPermit,synthetic:async(conn,owner,p,archive)=>{
        if(archive==='prism-december-2026'){
         if(p.dataset!=='goal_history')return false;
         const frozen=await (await import('./analyzer-acceptance-seal.ts')).inspectPrismArchive(conn,owner,sourceSha256);
         return !!frozen&&frozen.sealSha256===p.sealSha256;
        }
        const enrolled=await provider.acceptanceWorkspace?.(conn,owner);
        return p.dataset==='empty_workspace'?enrolled===undefined&&await (await import('./analyzer-native-agent-inventory.ts')).nativeEmptyFixture(conn,owner):!!enrolled&&enrolled.dataSet===p.dataset&&enrolled.sealSha256===p.sealSha256;
      }},true);providers.add(child);return child;
    },async forAcceptanceRequest(db:PoolClient,userId:string,run:string,body:unknown){
      const approval=await readStagingAcceptancePermit(run);
      const n=await import('./analyzer-native-agent-grant.ts'),native=await n.readNativeAgentPermit(run);
      if(await n.readTargetedPermit(run))throw new AssistantError('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
      if(native){
       if(approval||!settings.monthly||readiness.weak!=='ready')throw new AssistantError('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
       const id=await n.releaseAgentIdentity();
       const child=await n.bindNativeAgent(provider,db,userId,run,body,{...id,sourceSha256,now,read:n.readNativeAgentPermit,freeWeb:n.readNativeFreeWeb,synthetic:async(conn,owner,p)=>{
        const enrolled=await provider.acceptanceWorkspace?.(conn,owner);
        return p.dataset==='empty_workspace'?enrolled===undefined&&await (await import('./analyzer-native-agent-inventory.ts')).nativeEmptyFixture(conn,owner):
         !!enrolled&&enrolled.dataSet===p.dataset&&enrolled.sealSha256===p.sealSha256;
       }});providers.add(child);return child;
      }
      if(!settings.monthly||!approval||approval.permit.runId!==run||
       !acceptancePermitMatches(approval.permit,sourceSha256,userId,body,now()))
       throw new AssistantError('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
      const initial=approval.permit;
      const quote={...model.bound,price:activeCost.price};
      const mode=acceptanceBatchMode(initial.requests.length,quote,initial.quoteAtoms);
      const policy=acceptanceBatchPolicy(initial,quote);
      const verify=async(connection:PoolClient)=>{
       const current=await readStagingAcceptancePermit(run);
       if(!current||current.binding!==approval.binding||
          !acceptancePermitMatches(current.permit,sourceSha256,userId,body,now()))
        throw new AssistantError('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
       const workspace=await provider.acceptanceWorkspace?.(connection,userId);
       const verified=initial.dataset==='empty_workspace'?
        mode==='weak_only'&&workspace===undefined&&await syntheticStrongWorkspace(connection,userId):
        workspace?.dataSet===initial.dataset;
       if(!verified)throw new AssistantError('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
      };
      await verify(db);
      const isolated:AssistantProvider=Object.freeze({
       ...provider,policy,weakRecovery:mode==='weak_only',
       readiness:mode==='weak_only'?Object.freeze({...readiness,strong:'disabled' as const}):readiness,
       binding:{provider:provider.binding,acceptance:approval.binding,project:policy.projectId,modelMode:mode},
       forAcceptanceRequest:undefined,forDiagnosticRequest:undefined,forTargetedRequest:undefined,
       strongForNextRequest(){
        if(mode==='weak_only')return undefined;
        return strong?{model:()=>strong.model,policy:costPolicy({...policy,price:strong.profile.price})}:undefined;
       },
       async prepareDispatch(connection:PoolClient,quoted:CostPolicy,parallel=false){
        await verify(connection);
        await provider.prepareDispatch?.(connection,quoted,parallel);
       },
       async authorizeDispatch(connection:PoolClient,quoted:CostPolicy=policy,parallel=false){
        await verify(connection);
        await provider.authorizeDispatch(connection,quoted,parallel);
       },
      });
      providers.add(isolated);
      return isolated;
    }}:{}),
    strongForNextRequest() {
      // Ordinary metered operation is server + weak only. A strong transport can
      // only be selected by a distinct, exact mixed acceptance authorization.
      if(!strong||metered)return undefined;
      return {model:()=>strong.model,policy:costPolicy({...provider.policy,price:strong.profile.price})};
    },
    forNextRequest:()=>admitted(createCloudAssistantModel(credentials,fetcher,'assistant','cashneuro-intent-prototype/1',flash)),
    async prepareDispatch(db: PoolClient, policy: CostPolicy,parallel=false) { if (settings.monthly) await prepareMonthlyDispatch(db, policy,parallel); },
    async authorizeDispatch(db: PoolClient, policy = provider.policy,parallel=false) {
      checkAssistantStagingSettings(settings,now());
      if (!isDeepStrictEqual(settings,snapshot)) throw new AssistantError('ASSISTANT_STAGING_CONFIGURATION_DENIED');
      if (settings.monthly) { await authorizeMonthlyDispatch(db,policy,now(),parallel);if(policy.projectId===provider.policy.projectId)await (await import('./analyzer-native-agent-budget.ts')).assertNativeParentHeadroom(db,policy);return; }
      // reserveCost holds the project row lock through this check; concurrent
      // users cannot race the total-call ceiling. A trigger counts all tenants
      // without exposing their RLS-protected receipts, including the new reserve.
      const count = Number((await db.query('SELECT dispatch_count AS n FROM commerce.ai_project_budget WHERE project_id=$1 AND period_start=$2', [settings.cost.projectId,settings.cost.projectPeriodStart])).rows[0].n);
      if (count > settings.maximumCalls) throw new AssistantError('ASSISTANT_PILOT_CALL_LIMIT');
    },
    binding:{workflow:assistantWorkflowVersion,plan:assistantVersion,sourceSha256,modelMetadataSha256:modelAdmission?.actualHash??pin,modelAdmission:modelAdmission??null,
      bound:model.bound,cost:activeCost,admission:settings.admission,...(settings.monthly ? { monthly: settings.monthly } : { maximumCalls:settings.maximumCalls,expiresAt:settings.expiresAt,tariffCheckedAt:settings.tariffCheckedAt })},
  });
  // Legacy monthly settings can tolerate an unversioned card change. The new
  // signed recognition release cannot: it needs the exact fresh metadata pin,
  // no configured strong model, bounded project and separate shared owner cap.
  if(!flash&&weakReadiness==='ready'&&strongReadiness==='disabled'&&modelAdmission?.hashMatches===true&&modelAdmission.limitsMatch===true)
   stagingRecognitionProfiles.set(provider,Object.freeze({sourceSha256,modelMetadataSha256:settings.modelMetadataSha256,model:model.bound.modelVersion,
    allowedEmails:Object.freeze([...settings.allowedEmails]),tariffCheckedAt:settings.tariffCheckedAt,maxContextTokens:Math.min(candidates['cloud-oss'].contextTokens,model.bound.inputTokens),maxOutputTokens:model.bound.outputTokens}));
  if(stagingRecognitionProfiles.has(provider))stagingRecognitionPrimary.set(provider,async(ticket,quote,journal)=>{
   const {readStagingStatedPrimaryGate}=await import('./analyzer-recognition-stated-application.ts');
   const gate=readStagingStatedPrimaryGate(ticket,provider,quote);
   if(!gate)throw new AssistantError('ASSISTANT_MODEL_CHANGED');
   // The exact committed native hold, current owner and release are checked
   // after durable reserve and before the original credential-backed fetch.
   return callRecognitionPrimary(credentials,async(endpoint,options)=>{
    await gate.guardFetch(endpoint,options);return fetcher(endpoint,options);
   },gate.certificate,quote,journal,'allow');
  });
  providers.add(provider);if(classifier)classifiers.set(provider,classifier);return provider;
}

function admissionFailure(error:unknown):Exclude<ModelReadiness,'disabled'|'ready'|'config_denied'>|null{
 if(error instanceof AssistantModelAdmissionError||error instanceof Error&&error.message==='STRONG_CATALOG_LIMITS_CHANGED')
  return 'catalog_mismatch';
 if(error instanceof BenchmarkFailure&&error.code.startsWith('TASK_TRIAL_CATALOG_'))
  return error.code==='TASK_TRIAL_CATALOG_INVALID'?'catalog_mismatch':'unavailable';
 return null;
}
