import {canonicalFinancial} from '../next/financial-equality.ts';
import {agentVersion} from './contracts.ts';
import type {AgentLimits} from './limits.ts';
export type AgentStep={key:string;fingerprint:string;state:'started'|'done'|'failed';effect:'read'|'calculate'|'public_read'|'propose';payload?:unknown};
const check=(x:boolean):void=>{if(!x)throw new TypeError('AGENT_CHECKPOINT_INVALID');};
export function checkedAgentSteps(v:unknown,limits:Readonly<AgentLimits>):AgentStep[]{
 check(limits.version===agentVersion&&Array.isArray(v)&&(v as unknown[]).length<=limits.maxToolActions);
 const steps=v as AgentStep[];const ids=new Set<string>();
 for(const t of steps){
  check(!!t&&typeof t==='object'&&Object.keys(t).every(k=>['key','fingerprint','state','effect','payload'].includes(k))
   &&typeof t.key==='string'&&/^s[0-7]\/c[1-9]\d{0,3}$/u.test(t.key)&&!ids.has(t.key)&&typeof t.fingerprint==='string'&&/^[0-9a-f]{64}$/u.test(t.fingerprint)
   &&['started','done','failed'].includes(t.state)&&['read','calculate','public_read','propose'].includes(t.effect)
   &&Object.hasOwn(t,'payload')===(t.state!=='started'));
  ids.add(t.key);
 }
 return steps;
}
export function advanceAgentSteps(old:AgentStep[],step:AgentStep,limits:Readonly<AgentLimits>):AgentStep[]{
 const at=old.findIndex(x=>x.key===step.key);let next:AgentStep[];
 if(at===-1){
  check(step.state==='started'&&old.length<limits.maxToolActions);
  next=[...old,step];
 }else{
  const prev=old[at]!;check(prev.state==='started'&&step.state!=='started'&&step.fingerprint===prev.fingerprint&&step.effect===prev.effect);
  next=old.slice();next[at]=step;
 }
 return structuredClone(checkedAgentSteps(next,limits));
}
export function sameRecordedStep(a:unknown,b:unknown){return canonicalFinancial(a)===canonicalFinancial(b);}
