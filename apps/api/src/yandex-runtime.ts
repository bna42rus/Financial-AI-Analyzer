import type { Pool, PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { stableJSON } from './finance-history.ts';
import { HttpError } from './types.ts';
import { YandexFailure, isYandexTransport } from './yandex-transport.ts';
import type { YandexTransport } from './yandex-transport.ts';
import type { Catalog } from '../../../packages/analyzer/src/yandex-contract.ts';
import { catalogLimits, YandexPlanError } from '../../../packages/analyzer/src/yandex-contract.ts';
import { safeText } from '../../../packages/privacy/src/text.ts';
import { CostError } from '../../../packages/analyzer/src/cost.ts';
import { costPolicy, reserveCost, settleCost } from './analyzer-cost.ts';
import type { CostPolicy } from './analyzer-cost.ts';

type Step = 'gate' | 'plan';
type Call = { userId: string; chatId: string; requestId: string; step: Step; binding: unknown; prompt: string; input: unknown; schema: unknown; periodStart?: string; anchorAt?: string };
type Result<T> = { value: T; inputTokens: number; outputTokens: number; modelVersion: string };
const services = new WeakSet<object>();
export function isYandexAnalyzer(value: unknown): value is YandexAnalyzer { return !!value && typeof value === 'object' && services.has(value); }
export type YandexAnalyzer = {
  transport: YandexTransport; pool: Pool; cost?: CostPolicy;
  call<T>(request: Call, parse: (value: unknown, cached: boolean) => T): Promise<Result<T>>;
  discard(userId: string, requestId: string, code: string): Promise<void>;
};
async function within<T>(pool: Pool, userId: string, action: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try { await db.query('BEGIN'); await db.query("SELECT set_config('app.user_id',$1,true)", [userId]); const result = await action(db); await db.query('COMMIT'); return result; }
  catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}
/** Separate connections persist dispatch/receipt even if the financial transaction
 * rolls back. They never acquire access/workspace locks or reference their rows. */
export function createYandexAnalyzer(pool: Pool, transport: YandexTransport, policy?: CostPolicy): YandexAnalyzer {
  if (!isYandexTransport(transport)) throw new YandexFailure('AI_CONFIGURATION_DENIED');
  const cost = policy ? costPolicy(policy) : undefined;
  const service: YandexAnalyzer = {
    pool, transport, cost,
    async call<T>(request: Call, parse: (value: unknown, cached: boolean) => T): Promise<Result<T>> {
      const wire = transport.prepare(request.prompt, request.input, request.schema);
      // v1 did not bind the invocation (including its date) or the full
      // authority snapshot. Unknown or unfinished v1 rows cannot be upgraded.
      // The serialized provider request is hashed, never persisted/exported.
      const fingerprint = createHash('sha256').update('cashneuro-yandex-recovery/2\0').update(stableJSON({
        userId: request.userId, chatId: request.chatId, requestId: request.requestId, step: request.step,
        binding: request.binding, wire: wire.body, transport: transport.recoveryIdentity, cost: cost ?? null,
      })).digest('hex');
      const previous = await within(pool, request.userId, async db => {
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['yandex-dispatch:' + request.userId]);
        const old = (await db.query('SELECT * FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 AND step=$3 FOR UPDATE', [request.userId, request.requestId, request.step])).rows[0];
        if (old) {
          if (old.fingerprint !== fingerprint || old.provider !== 'yandex-ai-studio' || old.model !== transport.model) throw new HttpError(409, 'AI_REQUEST_CHANGED');
          if (['sent', 'unknown'].includes(old.state)) throw new HttpError(409, 'AI_DELIVERY_UNKNOWN');
          if (old.state === 'failed') throw new HttpError(502, old.error_code?.startsWith('AI_PLAN_INVALID__') ? 'AI_PLAN_INVALID' : old.error_code ?? 'AI_RESPONSE_INVALID');
          if (!['received', 'completed'].includes(old.state) || old.usage_state !== 'reported' || !old.model_version) throw new HttpError(409, 'AI_RESPONSE_UNAVAILABLE');
          const cache = (await db.query('SELECT payload FROM finance.analyzer_provider_plan WHERE user_id=$1 AND request_id=$2 AND step=$3 AND chat_id=$4', [request.userId, request.requestId, request.step, request.chatId])).rows[0];
          if (!cache) throw new HttpError(409, 'AI_RESPONSE_UNAVAILABLE');
          return { value: parse(cache.payload, true), inputTokens: old.input_tokens, outputTokens: old.output_tokens, modelVersion: old.model_version } as Result<T>;
        }
        const count = Number((await db.query("SELECT count(*) AS n FROM commerce.analyzer_request WHERE user_id=$1 AND created_at>=(date_trunc('day',clock_timestamp() AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'Europe/Moscow')", [request.userId])).rows[0].n);
        if (count >= transport.dailyLimit) throw new HttpError(429, 'AI_DAILY_LIMIT');
        await db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,model,period_start,anchor_at,usage_state)
          VALUES($1,$2,$3,$4,'sent',$5,$6,$7,$8)`, [request.userId, request.requestId, request.step, fingerprint, transport.model, request.periodStart ?? null, request.anchorAt ?? null, cost ? 'not_sent' : 'unknown']);
        return null;
      });
      if (previous) return previous;
      let completion: Awaited<ReturnType<YandexTransport['complete']>> | undefined;
      try {
        completion = await wire.dispatch(cost ? async bound => {
          if (!request.anchorAt || !request.periodStart) throw new YandexFailure('AI_BUDGET_PERIOD_REQUIRED', false, undefined, undefined, false);
          try {
            await within(pool, request.userId, db => reserveCost(db, { userId: request.userId, requestId: request.requestId, step: request.step, anchorAt: request.anchorAt!, periodStart: request.periodStart! }, cost, bound));
          } catch (error) { if (error instanceof CostError) throw new YandexFailure(error.code, false, undefined, undefined, false); throw error; }
        } : undefined);
        if (cost) {
          const violation = await within(pool, request.userId, db => settleCost(db, request.userId, request.requestId, request.step, completion));
          if (violation) throw new YandexFailure('AI_PROVIDER_CONTRACT_CHANGED', false, undefined, completion);
        }
        let parsed: T;
        try { parsed = parse(completion.value, false); } catch (error) { throw new YandexFailure('AI_PLAN_INVALID', false, error instanceof YandexPlanError ? error.phase : undefined); }
        await within(pool, request.userId, async db => {
          await db.query('INSERT INTO finance.analyzer_provider_plan(user_id,request_id,step,chat_id,payload) VALUES($1,$2,$3,$4,$5)', [request.userId, request.requestId, request.step, request.chatId, JSON.stringify(parsed)]);
          await db.query(`UPDATE commerce.analyzer_request SET state='received',input_tokens=$4,output_tokens=$5,model_version=$6,usage_state='reported',updated_at=clock_timestamp()
            WHERE user_id=$1 AND request_id=$2 AND step=$3 AND state='sent'`, [request.userId, request.requestId, request.step, completion!.inputTokens, completion!.outputTokens, completion!.modelVersion]);
        });
        return { ...completion, value: parsed };
      } catch (error) {
        const known = error instanceof YandexFailure, code = known ? error.code : 'AI_DELIVERY_UNKNOWN';
        const unknown = !known || error.unknownOutcome;
        const receipt = completion ?? (known ? error.usage : undefined), notSent = known && !error.dispatched;
        await within(pool, request.userId, async db => {
          if (cost) await settleCost(db, request.userId, request.requestId, request.step, receipt, notSent);
          await db.query(`UPDATE commerce.analyzer_request SET state=$4,error_code=$5,input_tokens=$6,output_tokens=$7,model_version=$8,usage_state=$9,updated_at=clock_timestamp()
          WHERE user_id=$1 AND request_id=$2 AND step=$3 AND state='sent'`, [request.userId, request.requestId, request.step, unknown ? 'unknown' : 'failed', known && error.diagnostic ? code + '__' + error.diagnostic : code, receipt?.inputTokens ?? null, receipt?.outputTokens ?? null, receipt?.modelVersion ?? null, receipt ? 'reported' : notSent ? 'not_sent' : 'unknown']);
        });
        const exhausted = ['AI_USER_COST_EXHAUSTED','AI_PROJECT_COST_EXHAUSTED'].includes(code);
        throw new HttpError(exhausted ? 429 : unknown ? 409 : 502, code);
      }
    },
    async discard(userId, requestId, code) {
      await within(pool, userId, async db => {
        await db.query("UPDATE commerce.analyzer_request SET state='failed',error_code=$3,updated_at=clock_timestamp() WHERE user_id=$1 AND request_id=$2 AND step='plan' AND state='received'", [userId, requestId, code]);
        await db.query("DELETE FROM finance.analyzer_provider_plan WHERE user_id=$1 AND request_id=$2 AND step='plan'", [userId, requestId]);
      });
    },
  };
  services.add(service); return service;
}
type ExactNameSets = Record<keyof Catalog, Set<string>>;
export type YandexCatalogNameEvidence = Readonly<{
  ownedBankIds?:readonly string[];
  ledgerPartialRoles?:ReadonlyArray<keyof Catalog>;
  catalog: Readonly<Catalog>;
  exactNames: Readonly<Record<keyof Catalog, ReadonlySet<string>>>;
}>;

/** Metadata only, after the relevance gate. Never load transaction rows here. */
async function loadYandexCatalog(db: PoolClient, userId: string, includeAnalytics: boolean, exactNames?: ExactNameSets, bankIds?:Set<string>): Promise<Catalog> {
  const accountColumns = 'id,display_name AS name' + (bankIds?',bank_id':'') + (includeAnalytics ? ',analytics_enabled AS "analyticsEnabled"' : '');
  const accounts = (await db.query('SELECT '+accountColumns+' FROM finance.account WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id LIMIT 101', [userId])).rows;
  if(bankIds)for(const account of accounts){if(typeof account.bank_id==='string')bankIds.add(account.bank_id);delete account.bank_id;}
  const categories = (await db.query('SELECT id,name,parent_id AS "parentId",role FROM finance.category WHERE user_id=$1 AND hidden=false ORDER BY id LIMIT 251', [userId])).rows;
  const counterparties = (await db.query("SELECT id,name FROM finance.counterparty WHERE user_id=$1 AND merged_into_id IS NULL AND state='registered' ORDER BY id LIMIT 101", [userId])).rows;
  const catalog: Catalog = { accounts, categories, counterparties };
  for (const key of Object.keys(catalogLimits) as (keyof Catalog)[]) {
    const rows = catalog[key];
    if (rows.length > catalogLimits[key]) throw new HttpError(409, 'AI_CATALOG_LIMIT');
    for (const row of rows) {
      const safe = safeText(row.name, 160);
      if (exactNames && safe === row.name) exactNames[key].add(row.id);
      row.name = safe;
    }
  }
  return catalog;
}

export function yandexCatalog(db: PoolClient, userId: string, includeAnalytics = false): Promise<Catalog> {
  return loadYandexCatalog(db, userId, includeAnalytics);
}

/** Same authorized rows, plus server-only exactness. Compare before the name
 * is sanitized instead of retaining the unsanitized value. A changed label
 * still competes in lookup, but cannot prove a canonical name by itself. */
export async function yandexCatalogWithNameEvidence(db: PoolClient, userId: string): Promise<YandexCatalogNameEvidence> {
  const exactNames: ExactNameSets = { accounts: new Set(), categories: new Set(), counterparties: new Set() };
  const owned = new Set<string>();const catalog = await loadYandexCatalog(db, userId, true, exactNames, owned);
  return { catalog, exactNames, ownedBankIds:[...owned] };
}
