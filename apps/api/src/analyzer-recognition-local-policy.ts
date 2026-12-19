import type {Pool} from 'pg';
import type {Config} from './types.ts';

/** Explicitly disposable names, not an authorization or evidence receipt. */
export function isRecognitionLocalDatabase(value:unknown):value is string{
 return typeof value==='string'&&/^(?:finance_security_test|cashneuro_recognition_local)_[a-f0-9]{16}$(?![\s\S])/u.test(value);
}
function localOrigin(value:string){
 try{
  const url=new URL(value);
  return url.origin===value&&['http:','https:'].includes(url.protocol)&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 }catch{return false;}
}
/** Local composition cannot grow into a model, fixture, payment or staging
 * configuration through extra application settings or a forwarded header. */
export function assertRecognitionLocalComposition(config:Config){
 if(config.profile!=='finance'||(config.environment!=='test'&&config.environment!=='development')||
   !localOrigin(config.baseURL)||!localOrigin(config.origin)||config.kmsKey!==undefined||
   config.assistantProvider!==undefined||config.taskProvider!==undefined||config.yandexAnalyzer!==undefined||
   config.analyzerAdapter!==undefined||config.analyzerNextEmails!==undefined||
   (config.analyzerNextAll!==undefined&&config.analyzerNextAll!==false)||
   (config.classificationEnabled!==undefined&&config.classificationEnabled!==false)||
   config.accessPayments!==undefined||config.testPayments!==undefined)
  throw new TypeError('ANALYZER_DETERMINISTIC_CONFIGURATION_DENIED');
}
/** Static preflight prevents even opening a connection to a remote
 * or differently named PostgreSQL. pg gives connectionString precedence
 * over individual options; disallow query overrides and implicit env hosts. */
export function matchesRecognitionLocalPool(pool:Pool,expected?:string){
 if(pool.options.stream!==undefined||pool.options.Client!==undefined)return false;
 let {host,database}=pool.options;
 const dsn=pool.options.connectionString;
 if(dsn!==undefined){
  try{
   const url=new URL(dsn);
   if(!['postgres:','postgresql:'].includes(url.protocol)||url.search||url.hash)return false;
   host=url.hostname==='[::1]'?'::1':url.hostname;database=url.pathname.slice(1);
  }catch{return false;}
 }
 return (host==='127.0.0.1'||host==='::1')&&isRecognitionLocalDatabase(database)&&
  (expected===undefined||database===expected);
}
/** Only TCP loopback here; local DNS and reported app names alone do not
 * attest to the actual SQL connection. NULL (Unix socket) fails closed. */
export const recognitionLocalConnectionSql="COALESCE((inet_client_addr() <<= inet '127.0.0.0/8' OR inet_client_addr() = inet '::1') AND (inet_server_addr() <<= inet '127.0.0.0/8' OR inet_server_addr() = inet '::1'),false)";
