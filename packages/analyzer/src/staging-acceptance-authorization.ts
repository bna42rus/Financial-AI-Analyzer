/** Immutable identity of a finite staging acceptance batch. */
import { createHash } from 'node:crypto';
import { cleanAssistantQuestion } from './assistant-plan.ts';

const digest = /^[a-f0-9]{64}$/u;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const datasets = ['standard_ledger', 'goal_history', 'credit_ledger', 'empty_workspace'] as const;
type Dataset = typeof datasets[number];
export type StagingAcceptancePermit = {
 version: 'cashneuro-staging-acceptance-authorization/1';
 runId: string; userId: string; sourceSha256: string; dataset: Dataset;
 startsAt: string; expiresAt: string; quoteAtoms: string;
 requests: {id:string; questionSha256:string}[];
};
function matches(value:unknown, pattern:RegExp):value is string {
 return typeof value === 'string' && pattern.test(value);
}
function fields(value:unknown, keys:readonly string[]): value is Record<string,unknown> {
 return !!value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function denied():never { throw Error('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED'); }

export function parseStagingAcceptancePermit(value:unknown):StagingAcceptancePermit {
 if(!fields(value,['version','runId','userId','sourceSha256','dataset','startsAt','expiresAt','quoteAtoms','requests']) ||
    value.version!=='cashneuro-staging-acceptance-authorization/1'||!matches(value.runId,uuid)||
    !matches(value.userId,/^[A-Za-z0-9_-]{1,256}$/u)||!matches(value.sourceSha256,digest)||
    !datasets.some(dataset=>dataset===value.dataset)||!matches(value.startsAt,iso)||!matches(value.expiresAt,iso)||
    !matches(value.quoteAtoms,/^[1-9]\d{0,11}$/u)||
    !Array.isArray(value.requests)||value.requests.length<1||value.requests.length>25||
    !value.requests.every(row=>fields(row,['id','questionSha256'])&&matches(row.id,uuid)&&matches(row.questionSha256,digest))||
    new Set(value.requests.map(row=>row.id)).size!==value.requests.length) return denied();
 const start=Date.parse(value.startsAt),end=Date.parse(value.expiresAt);
 if(!Number.isFinite(start)||!Number.isFinite(end)||new Date(start).toISOString()!==value.startsAt||
    new Date(end).toISOString()!==value.expiresAt||end<=start||end-start>86_400_000)return denied();
 return value as StagingAcceptancePermit;
}
export function acceptanceQuestionHash(value:unknown) {
 return createHash('sha256').update(cleanAssistantQuestion(value)).digest('hex');
}
export function acceptancePermitMatches(permit:StagingAcceptancePermit, source:string, userId:string, body:unknown, now:Date) {
 if(!body||typeof body!=='object'||!('id' in body)||!('text' in body))return false;
 const record=permit.requests.find(entry=>entry.id===body.id);
 if(!record)return false;
 if(permit.sourceSha256!==source||permit.userId!==userId||Date.parse(permit.startsAt)>now.getTime()||
    Date.parse(permit.expiresAt)<=now.getTime()||record.questionSha256!==acceptanceQuestionHash(body.text))return denied();
 return true;
}
