import {assertClosedSchema} from '../closed-schema.ts';
import {agentVersion} from './contracts.ts';
export const agentSlots=['agent_0','agent_1','agent_2','agent_3','agent_4','agent_5','agent_6','agent_7'] as const;
export type AgentSlot=typeof agentSlots[number];
export type AgentLimits={version:typeof agentVersion;maxModelCalls:number;maxToolActions:number;maxExternalRequests:number;
 maxConcurrentTools:number;turnDeadlineMs:number;maxContextBytes:number;maxReceiptBytes:number};
const bounded=(minimum:number,maximum:number)=>({type:'integer',minimum,maximum});
const properties={version:{type:'string',enum:[agentVersion]},maxModelCalls:bounded(1,8),maxToolActions:bounded(1,40),maxExternalRequests:bounded(0,6),maxConcurrentTools:bounded(1,4),
 turnDeadlineMs:bounded(1000,110000),maxContextBytes:bounded(2048,98304),maxReceiptBytes:bounded(4096,2097152)};
export function parseAgentLimits(v:unknown):Readonly<AgentLimits>{
 assertClosedSchema(v,{type:'object',properties,required:Object.keys(properties),additionalProperties:false});
 const policy=v as AgentLimits;if(policy.maxConcurrentTools>policy.maxToolActions||policy.maxExternalRequests>policy.maxToolActions)throw new TypeError('AGENT_LIMITS_INVALID');
 return Object.freeze({...policy});
}
export function agentSlot(i:number):AgentSlot{const s=agentSlots[i];if(!Number.isInteger(i)||s===undefined)throw new TypeError('ASSISTANT_CALL_LIMIT');return s;}
