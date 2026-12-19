import {createHash,randomUUID} from 'node:crypto';
import type {calculateAnalyzerQuery} from './analyzer.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Query} from '../../../packages/analyzer/src/registry.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {analyzerLexiconVersion} from '../../../packages/analyzer/src/next/lexicon.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {stableJSON} from './finance-history.ts';

type ReadResult=Awaited<ReturnType<typeof calculateAnalyzerQuery>>;
type CachedRead={expires:number;bytes:number;result:ReadResult};
const cacheLimits={entries:128,bytes:16384,totalBytes:2*1024*1024,ttlMs:30000} as const;
type ScheduleExpiry=(run:()=>void,ms:number)=>()=>void;
const scheduleExpiry:ScheduleExpiry=(run,ms)=>{const timer=setTimeout(run,ms);timer.unref();return ()=>clearTimeout(timer);};
/** Bounded LRU of calculation values, never model decisions, requests or
 * permissions. Callers must acquire the authorized workspace guard first. */
export class NextReadCache{
 private entries=new Map<string,CachedRead>();
 private sizeBytes=0;
 private cancelExpiry:(()=>void)|undefined;
 private scheduledAt:number|undefined;
 constructor(private readonly clock:()=>number=()=>performance.now(),private readonly schedule:ScheduleExpiry|null=scheduleExpiry){}
 private arm(){
  if(!this.schedule)return;
  const next=this.entries.size?Math.min(...[...this.entries.values()].map(entry=>entry.expires)):undefined;
  if(next===this.scheduledAt)return;
  this.cancelExpiry?.();this.cancelExpiry=undefined;this.scheduledAt=next;
  if(next===undefined)return;
  this.cancelExpiry=this.schedule(()=>{this.cancelExpiry=undefined;this.scheduledAt=undefined;this.expire(this.clock());this.arm();},Math.max(1,Math.ceil(next-this.clock())));
 }
 /** Counts only: no private keys or values exposed. */
 size(){return {entries:this.entries.size,bytes:this.sizeBytes};}
 clear(){this.cancelExpiry?.();this.cancelExpiry=undefined;this.scheduledAt=undefined;this.entries.clear();this.sizeBytes=0;}
 private remove(key:string){
  const old=this.entries.get(key);
  if(old){this.sizeBytes-=old.bytes;this.entries.delete(key);}
 }
 private expire(now:number){let changed=false;for(const [key,value] of this.entries)if(value.expires<=now){this.remove(key);changed=true;}return changed;}
 get(key:string,computedAt:string):ReadResult|undefined{
  const now=this.clock();if(this.expire(now))this.arm();
  const old=this.entries.get(key);if(!old)return;
  this.entries.delete(key);this.entries.set(key,old);
  const copy=structuredClone(old.result);
  if(copy.answer.widget){
   if(copy.answer.result&&copy.answer.result.id!==copy.answer.widget.id){this.remove(key);this.arm();return;}
   const id=randomUUID();
   copy.answer.widget.id=id;
   if(copy.answer.result)copy.answer.result.id=id;
  }
  copy.answer.computedAt=computedAt;
  return copy;
 }
 put(key:string,result:ReadResult){
  const now=this.clock();this.expire(now);
  const bytes=Buffer.byteLength(key)+Buffer.byteLength(JSON.stringify(result));
  this.remove(key);
  if(bytes>cacheLimits.bytes){this.arm();return;}
  while(this.entries.size>=cacheLimits.entries||this.sizeBytes+bytes>cacheLimits.totalBytes){
   const oldest=this.entries.keys().next().value;if(oldest===undefined){this.arm();return;}this.remove(oldest);
  }
  this.entries.set(key,{expires:now+cacheLimits.ttlMs,bytes,result:structuredClone(result)});this.sizeBytes+=bytes;this.arm();
 }
}

export type NextReadCacheBasis=Readonly<{settingsRevision:string;erasureRevision:string}>;
type ReadOptions=Readonly<{followUp:boolean;periodFromQuestion:boolean;modelVersion:string|null;monthlyEvidence:boolean}>;
const readCacheVersion='cashneuro-next-calculation-cache/2';
/** No shared lookup of references, model results, or derived row selections.
 * Request-local plain/report memoization remains available for one snapshot. */
export function nextReadCacheShared(query:Query,options:ReadOptions,basis:NextReadCacheBasis|undefined,requestLocal:boolean){
 return !!basis&&!requestLocal&&!options.followUp&&options.modelVersion===null&&!options.monthlyEvidence&&
  !query.options?.purpose&&!query.filter.operationIds&&!query.filter.rowSelection;
}
/** Every material input to calculateAnalyzerQuery belongs to the identity.
 * No question text, result, model interpretation or permission is a key. */
export function nextReadCacheKey(env:Pick<Environment,'scope'|'dataRevision'|'accessRevision'|'global'|'date'>,
 query:Query,timezone:string,dictionary:string,options:ReadOptions,basis?:NextReadCacheBasis){
 const global=createHash('sha256').update(stableJSON(env.global)).digest('hex');
 return stableJSON({version:readCacheVersion,scope:env.scope,data:env.dataRevision,access:env.accessRevision,global,basis:basis??null,
  date:env.date,timezone,query,...options,dictionary,registryVersion,analyzerLexiconVersion,intentVersion});
}
