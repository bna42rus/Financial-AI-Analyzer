/** Public facts only. Separate fetch adapters and bound each adapter's
 * cache. Partial results may be returned to current callers, but are not
 * evidence to retain for the normal quote lifetime. */
type Entry<T>={created:number;expires:number;promise:Promise<T>;pending:boolean};
// A cache-size bound is not a network-concurrency bound: evicted or expired
// pending loads continue running. Count those until they actually settle.
export const publicSourceLimits=Object.freeze({entries:64,activeLoads:8});
export class PublicSourceCache<T>{
 private caches=new WeakMap<typeof fetch,Map<string,Entry<T>>>();
 private active=new WeakMap<typeof fetch,number>();
 get(fetcher:typeof fetch,key:string,at:number,ttl:number,load:(onPartial:()=>void)=>Promise<T>):Promise<T>{
  const cache=this.caches.get(fetcher)??new Map<string,Entry<T>>();
  this.caches.set(fetcher,cache);
  // Expire on rollback as well as elapsed time.
  for(const [k,value] of cache)if(value.created>at||value.expires<=at)cache.delete(k);
  const old=cache.get(key);
  if(old){cache.delete(key);cache.set(key,old);return old.promise;}
  const active=this.active.get(fetcher)??0;
  if(active>=publicSourceLimits.activeLoads)return Promise.reject(new Error('FINANCIAL_SOURCE_BUSY'));
  this.active.set(fetcher,active+1);
  const finish=()=>{const left=(this.active.get(fetcher)??1)-1;if(left)this.active.set(fetcher,left);else this.active.delete(fetcher);};
  let complete=true,promise:Promise<T>;
  try{promise=load(()=>{complete=false;});}catch(error){finish();return Promise.reject(error);}
  const entry:Entry<T>={created:at,expires:at+ttl,promise,pending:true};
  cache.set(key,entry);
  if(cache.size>publicSourceLimits.entries){
   // Keep in-flight keys coalescible under pressure; the separate load bound
   // also covers stale, cleared or replaced pending entries.
   const oldest=[...cache].find(([,v])=>!v.pending)?.[0];
   if(oldest!==undefined)cache.delete(oldest);
  }
  const forget=()=>{if(cache.get(key)===entry)cache.delete(key);};
  void promise.then(()=>{entry.pending=false;finish();if(!complete)forget();},()=>{entry.pending=false;finish();forget();});
  return promise;
 }
 // Clearing values does not release a network admission still in flight.
 clear(){this.caches=new WeakMap();}
}
