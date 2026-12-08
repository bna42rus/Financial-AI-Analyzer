/** Single serial runner; conservatively reserve headroom below production
 * fixed-window quotas. Never retry a rejected financial request. */
type Scope='read'|'write'|'other';
const reads=new Set(['/finance/analyzer-state','/finance/analyzer-answer-rows','/finance/ai-packages','/finance/overview','/finance/overview-views','/finance/budgets','/finance/obligations','/finance/operations-page','/finance/operations-selection','/finance/operations-views','/finance/operation','/finance/rule-candidates','/finance/summary','/finance/history-query','/finance/imports','/finance/import-status','/finance/classification','/finance/review-queue','/finance/review-sessions']);
const writes=new Set(['/finance/ai-topup','/finance/analyzer-context','/finance/analyzer-task','/finance/analyzer-task-cancel','/finance/analyzer-chat','/finance/analyzer-query','/finance/analyzer-propose','/finance/preview','/finance/commit','/finance/edit','/finance/import-context','/finance/import-validation','/finance/import-accept','/finance/review-command','/finance/obligations-change']);
const limits:Record<Scope,readonly [number,number]>={read:[200,100],write:[100,50],other:[20,8]};
const windowMs=61000;
export function createAcceptancePacer(now:()=>number,sleep:(ms:number)=>Promise<unknown>){
 const history=new Map<string,number[]>();
 return async(path:string)=>{
  const scope:Scope=reads.has(path)?'read':writes.has(path)?'write':'other';
  const keys=['scope:'+scope,'route:'+path],caps=limits[scope];
  for(;;){
   const t=now();
   const entries=keys.map(key=>(history.get(key)??[]).filter(at=>t-at<windowMs));
   const delay=Math.max(0,...entries.map((a,i)=>a.length>=caps[i]!?a[0]!+windowMs-t:0));
   if(delay>0){await sleep(delay);continue;}
   for(const [i,key] of keys.entries())history.set(key,[...entries[i]!,t]);
   return;
  }
 };
}
