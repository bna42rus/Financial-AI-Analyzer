/** Public facts only. Separate fetch adapters and bound each adapter's
 * cache. Partial results may be returned to current callers, but are not
 * evidence to retain for the normal quote lifetime. */
type Entry<T>={created:number;expires:number;promise:Promise<T>};
export class PublicSourceCache<T>{
 private caches=new WeakMap<typeof fetch,Map<string,Entry<T>>>();
 get(fetcher:typeof fetch,key:string,at:number,ttl:number,load:(onPartial:()=>void)=>Promise<T>):Promise<T>{
  const cache=this.caches.get(fetcher)??new Map<string,Entry<T>>();
  this.caches.set(fetcher,cache);
  // Expire on rollback as well as elapsed time.
  for(const [k,value] of cache)if(value.created>at||value.expires<=at)cache.delete(k);
  const old=cache.get(key);
  if(old){cache.delete(key);cache.set(key,old);return old.promise;}
  let complete=true;
  const promise=load(()=>{complete=false;});
  cache.set(key,{created:at,expires:at+ttl,promise});
  if(cache.size>64)cache.delete(cache.keys().next().value!);
  const forget=()=>{if(cache.get(key)?.promise===promise)cache.delete(key);};
  void promise.then(()=>{if(!complete)forget();},forget);
  return promise;
 }
 clear(){this.caches=new WeakMap();}
}
