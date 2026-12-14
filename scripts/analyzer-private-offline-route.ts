/** Classify a model stub observation without treating a wrong server route
 * as a legitimate pending live-model test. Transport faults have a separate
 * receipt oracle in the isolated executor. */
export function privateOfflineModelDisposition(expectedRoute:string,observedCalls:number,code:unknown,transportFault=false):'continue'|'model_required'|'route_violation'{
 if(!Number.isSafeInteger(observedCalls)||observedCalls<0)return 'route_violation';
 if(transportFault)return 'continue';
 if(observedCalls===0&&code!=='ASSISTANT_MODEL_UNAVAILABLE')return 'continue';
 return expectedRoute==='server'?'route_violation':'model_required';
}


import type {AcceptanceFixture} from './analyzer-acceptance-fixture.ts';
export type PrivateTurnStatus='pass'|'fail'|'modelRequired'|'dependencyBlocked'|'notRun';
export type PrivateTurnReason='UNEXPECTED_MODEL_ROUTE'|'MODEL_NOT_TESTED'|'STATUS_MISMATCH'|'ROUTE_MISMATCH'|'ORACLE_MISMATCH'|'DISPATCH_MISMATCH'|'HTTP_OR_RECEIPT_ERROR'|'FINANCE_STATE_CHANGED'|'DEPENDENCY_FAILED'|'TURN_NOT_OBSERVED';
type PrivateTurnEvidence={case:string;scenario:string;turn:number;expectedRoute:string;status:PrivateTurnStatus;reason:PrivateTurnReason|null;ms:number|null;simulatedCalls:number|null;failedChecks:string[]};
/** Only identifiers and observations, never the private question, result,
 * expected values, prompt or raw exception. A missing turn is not a PASS. */
export function createPrivateOfflineTrace(fixture:AcceptanceFixture){
 const plan=fixture.scenarios.flatMap(s=>s.turns.map((t,i)=>({case:s.id+'-t'+String(i+1).padStart(2,'0'),scenario:s.id,turn:i+1,expectedRoute:t.route})));
 const byCase=new Map(plan.map(p=>[p.case,p]));
 const observed=new Map<string,PrivateTurnEvidence>();
 return {
  has(name:string){return observed.has(name);},
  record(name:string,status:'pass'|'fail'|'modelRequired',reason:PrivateTurnReason|null,ms:number,simulatedCalls:number,checks:readonly {check:string}[]=[]){
   const want=byCase.get(name);
   if(!want||observed.has(name)||!Number.isSafeInteger(ms)||ms<0||!Number.isSafeInteger(simulatedCalls)||simulatedCalls<0)throw Error('PRIVATE_TURN_OBSERVATION_INVALID');
   const failedChecks=[...new Set(checks.map(c=>c.check).filter(c=>/^[a-z0-9-]{1,100}$/u.test(c)))].slice(0,80);
   observed.set(name,{...want,status,reason,ms,simulatedCalls,failedChecks});
  },
  finish(){
   const failed=new Set<string>();
   return plan.map(p=>{
    const row=observed.get(p.case);
    if(row){
     if(row.status==='fail'||row.status==='modelRequired')failed.add(p.scenario);
     return row;
    }
    const blocked=failed.has(p.scenario);
    return {...p,status:blocked?'dependencyBlocked' as const:'notRun' as const,reason:blocked?'DEPENDENCY_FAILED' as const:'TURN_NOT_OBSERVED' as const,ms:null,simulatedCalls:null,failedChecks:[]};
   });
  }
 };
}
