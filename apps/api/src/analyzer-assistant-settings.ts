import {flashModel,flashPrice,isFlashPrice} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import { object } from '../../../packages/finance-core/src/model.ts';
import { rubAmount } from '../../../packages/analyzer/src/cost.ts';
import { costPolicy } from './analyzer-cost.ts';
import type { CostPolicy } from './analyzer-cost.ts';
import { AssistantError } from '../../../packages/analyzer/src/assistant-plan.ts';
import type { MonthlyAuthorization } from './assistant-monthly.ts';

export type AnalyzerPrimary={version:'cashneuro-staging-model/1';model:typeof flashModel;modelMetadataSha256:string;price:typeof flashPrice};
export type AssistantStagingSettings = { analyzerPrimary?:AnalyzerPrimary; realm: 'staging/finance'; apiKey: string; allowedEmails: string[]; sourceSha256: string; modelMetadataSha256: string;
  admission: { budgetSha256: string; spentAtoms: string; calls: number; stageCapAtoms: string; stageMaximumCalls: number }; maximumCalls: number; expiresAt: string; tariffCheckedAt: string; tariffSource: string; cost: CostPolicy; monthly?: MonthlyAuthorization };
export const assistantTariffSource = 'https://cdn.cloud.ru/docs/legal/tariffs/evolution/current-version/foundation-models.pdf';
export function checkAssistantStagingSettings(value: unknown, now = new Date()): AssistantStagingSettings {
  if(value&&typeof value==='object'&&'analyzerPrimary'in value){
    const {analyzerPrimary:extension,...base}=value as Record<string,unknown>;
    const p=object(extension,['version','model','modelMetadataSha256','price']);
    const price=object(p.price,['version','currency','inputRubPerMillion','outputRubPerMillion']);
    const previous=checkAssistantStagingSettings(base,now);
    if(previous.monthly?.version!=='cashneuro-staging-monthly/3'||p.version!=='cashneuro-staging-model/1'||p.model!==flashModel||
       !isFlashPrice(price as typeof flashPrice)||typeof p.modelMetadataSha256!=='string'||!(/^[a-f0-9]{64}$/u).test(p.modelMetadataSha256))throw new AssistantError('ASSISTANT_PRIMARY_CONFIGURATION_DENIED');
    return {...previous,analyzerPrimary:p as AnalyzerPrimary};
  }
  if (value && typeof value === 'object' && 'monthly' in value) {
    const { monthly: rawMonthly, ...legacy } = value as Record<string, unknown>;
    const mode=rawMonthly&&typeof rawMonthly==='object'&&'version' in rawMonthly?rawMonthly.version:undefined;
    const metered=mode==='cashneuro-staging-monthly/3';
    const restarted=mode==='cashneuro-staging-monthly/2'||metered&&'ledgerReferenceRub' in (rawMonthly as object)&&(rawMonthly as {ledgerReferenceRub?:unknown}).ledgerReferenceRub==='150';
    const monthly=object(rawMonthly,['version','limitRub','activatedAt',...(restarted?['restartedAt']:[]),...(metered?['ledgerReferenceRub']:[])]);
    const activated = typeof monthly.activatedAt === 'string' ? Date.parse(monthly.activatedAt) : NaN;
    const restart = typeof monthly.restartedAt === 'string' ? Date.parse(monthly.restartedAt) : NaN;
    const validMode=metered?monthly.limitRub===null&&(monthly.ledgerReferenceRub==='100'||monthly.ledgerReferenceRub==='150'):
      restarted?monthly.limitRub==='150':mode==='cashneuro-staging-monthly/1'&&monthly.limitRub==='100';
    if (!Number.isFinite(activated)||activated>now.getTime()||!validMode||
     restarted&&(!Number.isFinite(restart)||new Date(restart).toISOString()!==monthly.restartedAt||restart<=activated||restart>now.getTime()))
      throw new AssistantError('ASSISTANT_MONTHLY_CONFIGURATION_DENIED');
    // Preserve and validate the complete historical permit without making its
    // short trial expiration a permanent operating deadline.
    const historical = new Date(Math.max(Date.parse(String(legacy.tariffCheckedAt)), Date.parse((legacy.cost as CostPolicy)?.projectPeriodStart)) + 1);
    const checked = checkAssistantStagingSettings(legacy, historical);
    if (checked.allowedEmails.length !== 1 || !checked.cost.projectId.startsWith('staging/')||(checked.cost.projectId.startsWith('staging/acceptance/')||checked.cost.projectId.startsWith('staging/agent-acceptance/'))) throw new AssistantError('ASSISTANT_MONTHLY_CONFIGURATION_DENIED');
    return { ...checked, monthly: monthly as MonthlyAuthorization };
  }
  const r = object(value, ['realm','apiKey','allowedEmails','sourceSha256','modelMetadataSha256','admission','maximumCalls','expiresAt','tariffCheckedAt','tariffSource','cost']);
  const denied = () => { throw new AssistantError('ASSISTANT_STAGING_CONFIGURATION_DENIED'); };
  if (r.realm !== 'staging/finance' || typeof r.apiKey !== 'string' || !/^[\x21-\x7e]{20,512}$/.test(r.apiKey) ||
      ![r.sourceSha256,r.modelMetadataSha256].every(v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)) ||
      !Array.isArray(r.allowedEmails) || r.allowedEmails.length < 1 || r.allowedEmails.length > 5 || new Set(r.allowedEmails).size !== r.allowedEmails.length ||
      r.allowedEmails.some(v => typeof v !== 'string' || v !== v.toLowerCase() || !/^[^\s@]{1,100}@[^\s@]{1,150}\.[^\s@]{1,50}$/.test(v)) ||
      !Number.isSafeInteger(r.maximumCalls) || Number(r.maximumCalls) < 1 || Number(r.maximumCalls) > 70 ||
      typeof r.expiresAt !== 'string' || typeof r.tariffCheckedAt !== 'string' || r.tariffSource !== assistantTariffSource) return denied();
  const checked = Date.parse(r.tariffCheckedAt), expires = Date.parse(r.expiresAt), at = now.getTime();
  if (![checked,expires,at].every(Number.isFinite) || checked > at || at - checked > 86400000 || expires <= at || expires - checked > 86400000) return denied();
  const admission = object(r.admission, ['budgetSha256','spentAtoms','calls','stageCapAtoms','stageMaximumCalls']);
  if (typeof admission.budgetSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(admission.budgetSha256) ||
      typeof admission.spentAtoms !== 'string' || !/^(0|[1-9]\d{0,10})$/.test(admission.spentAtoms) ||
      typeof admission.stageCapAtoms !== 'string' || !/^[1-9]\d{0,10}$/.test(admission.stageCapAtoms) || BigInt(admission.stageCapAtoms)>10_000_000_000n ||
      !Number.isSafeInteger(admission.calls) || Number(admission.calls)<0 || !Number.isSafeInteger(admission.stageMaximumCalls) || Number(admission.stageMaximumCalls)>70 ||
      Number(admission.stageMaximumCalls)-Number(admission.calls)!==r.maximumCalls) return denied();
  const cost = costPolicy(r.cost);
  if (cost.projectLimitEnforced!==undefined)return denied();
  if (rubAmount(cost.projectLimitRub)!==BigInt(admission.stageCapAtoms)-BigInt(admission.spentAtoms)) return denied();
  if (cost.price.inputRubPerMillion !== '15.86' || cost.price.outputRubPerMillion !== '61' || rubAmount(cost.projectLimitRub) > 10_000_000_000n ||
      Date.parse(cost.projectPeriodStart) > at || Date.parse(cost.projectPeriodEnd) !== expires) return denied();
  return { ...r, admission, cost } as AssistantStagingSettings;
}
