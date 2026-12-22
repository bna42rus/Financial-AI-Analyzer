/** Offline-only semantic authority. It is not a provider credential, a default
 * route, a list of approved requests, or the right to spend a real budget. */
import type {Pool} from 'pg';
import type {Config} from './types.ts';
import type {RecognitionDeterministicRuntime} from './analyzer-recognition-deterministic-runtime.ts';
import type {OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import type {SyntheticSharedMonthlyCostGrant} from './analyzer-synthetic-shared-monthly-cost.ts';

export const applicationSemanticPurpose='cashneuro-application-scoped-semantic-offline/1';
type Interpret=(publicWire:string)=>Promise<string|null>;
type Resource=Readonly<{runtime:RecognitionDeterministicRuntime;pool:Pool;ownerId:string;provider:AssistantProvider;archive:OperatorStatementArchive;
 monthly: SyntheticSharedMonthlyCostGrant;interpret:Interpret;profileDigest:string}>;
const authorities=new WeakMap<RecognitionDeterministicRuntime,{resource:Resource;live:()=>boolean}>();
const deny=()=>new TypeError('APPLICATION_SEMANTIC_AUTHORITY_UNAVAILABLE');
/** Only constructed by a trusted local composition root. The script sees the
 * issued public wire, not the original request, SQL connection or auth scope. */
export async function createRecognitionApplicationSemanticRuntime(config:Config,archive:OperatorStatementArchive,provider:AssistantProvider,ownerId:string,interpret:Interpret){
 if(config.environment!=='test')throw deny();
 const [{issueRecognitionApplicationRuntime,readRecognitionApplicationArchive,retireRecognitionDeterministicRuntime},
  {isOperatorStatementArchive,operatorStatementArchiveAllowsOwner,operatorStatementArchiveBinding},
  {syntheticSharedBudgetTestProviderScope},{createSyntheticSharedMonthlyCostGrant,isSyntheticBudgetedScopedCompoundCostGrant},{recognitionDigest}]=await Promise.all([
   import('./analyzer-recognition-deterministic-runtime.ts'),import('./analyzer-statement-source-archive.ts'),
   import('./analyzer-assistant-provider.ts'),import('./analyzer-synthetic-shared-monthly-cost.ts'),import('./analyzer-recognition-wire.ts')]);
 const brand=syntheticSharedBudgetTestProviderScope(provider);
 if(config.environment!=='test'||!isOperatorStatementArchive(archive)||!operatorStatementArchiveAllowsOwner(archive,ownerId)||
  brand?.ownerId!==ownerId||brand.pool!==config.pool||brand.profile!=='scoped_36'||brand.lane!=='assistant'||typeof interpret!=='function')throw deny();
 const runtime=await issueRecognitionApplicationRuntime(config,archive);
 try{
  const monthly=createSyntheticSharedMonthlyCostGrant(provider,ownerId),profile=operatorStatementArchiveBinding(archive);
  if(!monthly||!profile||!isSyntheticBudgetedScopedCompoundCostGrant(monthly,provider,config.pool,ownerId))throw deny();
  const profileDigest=recognitionDigest({purpose:applicationSemanticPurpose,profile,authority:provider.binding,ownerId});
  const pool=config.pool,resource=Object.freeze({runtime,pool,ownerId,provider,archive,monthly,interpret,profileDigest});
  authorities.set(runtime,{resource,live:()=>archive===readRecognitionApplicationArchive(runtime,pool)&&
   operatorStatementArchiveAllowsOwner(archive,ownerId)&&isSyntheticBudgetedScopedCompoundCostGrant(monthly,provider,pool,ownerId)});
  return runtime;
 }catch(error){retireRecognitionDeterministicRuntime(runtime);throw error;}
}
export function applicationSemanticResource(runtime:RecognitionDeterministicRuntime,pool:Pool,ownerId:string){
 const s=authorities.get(runtime);return s&&s.resource.pool===pool&&s.resource.ownerId===ownerId&&s.live()?s.resource:null;
}
