import {randomUUID} from 'node:crypto';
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
/** Bounded LRU of calculation values, never model decisions, requests or
 * permissions. Callers must acquire the authorized workspace guard first. */
export class NextReadCache{
 private entries=new Map<string,CachedRead>();
 private sizeBytes=0;
 constructor(private readonly clock:()=>number=()=>performance.now()){}
 private remove(key:string){
  const old=this.entries.get(key);
  if(old){this.sizeBytes-=old.bytes;this.entries.delete(key);}
 }
 private expire(now:number){for(const [key,value] of this.entries)if(value.expires<=now)this.remove(key);}
 get(key:string,computedAt:string):ReadResult|undefined{
  const now=this.clock();this.expire(now);
  const old=this.entries.get(key);if(!old)return;
  this.entries.delete(key);this.entries.set(key,old);
  const copy=structuredClone(old.result);
  if(copy.answer.widget)copy.answer.widget.id=randomUUID();
  copy.answer.computedAt=computedAt;
  return copy;
 }
 put(key:string,result:ReadResult){
  const now=this.clock();this.expire(now);
  const bytes=Buffer.byteLength(key)+Buffer.byteLength(JSON.stringify(result));
  this.remove(key);
  if(bytes>cacheLimits.bytes)return;
  while(this.entries.size>=cacheLimits.entries||this.sizeBytes+bytes>cacheLimits.totalBytes){
   const oldest=this.entries.keys().next().value;if(oldest===undefined)return;this.remove(oldest);
  }
  this.entries.set(key,{expires:now+cacheLimits.ttlMs,bytes,result:structuredClone(result)});this.sizeBytes+=bytes;
 }
}

/** Every material input to calculateAnalyzerQuery belongs to the identity.
 * No question text, result, model interpretation or permission is a key. */
export function nextReadCacheKey(env:Pick<Environment,'scope'|'dataRevision'|'accessRevision'|'global'|'date'>,
 query:Query,timezone:string,dictionary:string,options:{followUp:boolean;periodFromQuestion:boolean;modelVersion:string|null;monthlyEvidence:boolean}){
 return stableJSON({scope:env.scope,data:env.dataRevision,access:env.accessRevision,global:env.global.revision,
  date:env.date,timezone,query,...options,dictionary,registryVersion,analyzerLexiconVersion,intentVersion});
}
