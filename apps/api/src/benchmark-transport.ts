import {cloudOssModel,deepSeekStrongPilotProfile,flashPrice,flashContext,flashInputBound,flashModel,flashReportedAlias,flashOutputBound,flashRoute} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import { object } from '../../../packages/finance-core/src/model.ts';
import { usageTokens } from '../../../packages/analyzer/src/cost.ts';
import type { TokenPrice, Usage, DispatchBound } from '../../../packages/analyzer/src/cost.ts';
import requestBytePolicy from '../../../packages/analyzer/contracts/recognition/request-byte-policy.json' with { type: 'json' };

// Experimental adapters only. They are deliberately not registered as runtime
// Yandex transports and cannot enable paid calls in Finance/Control services.
export const candidates = {
  'cloud-oss': { provider: 'cloud', model: cloudOssModel, contextTokens: 131072,
    price: { version: 'cloud-internal-261002-oss120', currency: 'RUB', inputRubPerMillion: '15.86', outputRubPerMillion: '61' } },
  'cloud-giga': { provider: 'cloud', model: 'ai-sage/GigaChat3-10B-A1.8B', contextTokens: 262144,
    price: { version: 'cloud-internal-261002-giga3', currency: 'RUB', inputRubPerMillion: '12.2', outputRubPerMillion: '12.2' } },
  'yandex-qwen': { provider: 'yandex', model: 'qwen3.6-35b-a3b', contextTokens: 262144,
    price: { version: 'yandex-20261014-qwen36', currency: 'RUB', inputRubPerMillion: '200', outputRubPerMillion: '300' } },
} as const satisfies Record<string, { provider: string; model: string; contextTokens: number; price: TokenPrice }>;
export type Candidate = keyof typeof candidates;
export type ResponseContract = 'legacy' | 'empty-tools';
export const correctedResponseContractVersion = 'cashneuro-response/2';
function contractFields(contract: ResponseContract): { responseContract?: typeof correctedResponseContractVersion } {
  if (!['legacy', 'empty-tools'].includes(contract)) throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
  return contract === 'empty-tools' ? { responseContract: correctedResponseContractVersion } : {};
}
function parseCompletionJson(text:string):unknown{
 const value:unknown=JSON.parse(text);
 // JSON.parse consumes duplicate keys silently. At the model boundary they
 // can represent two contradictory values for the same financial condition.
 const containers:(Set<string>|null)[]=[];
 const colon=/\s*:/yu;
 for(const token of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]]/gsu)){
  const item=token[0];
  if(item==='{')containers.push(new Set());
  else if(item==='[')containers.push(null);
  else if(item==='}'||item===']')containers.pop();
  else {
   colon.lastIndex=token.index+item.length;
   if(colon.test(text)){
    const key=JSON.parse(item) as string,keys=containers.at(-1);
    if(keys?.has(key))throw new TypeError('DUPLICATE_COMPLETION_KEY');
    keys?.add(key);
   }
  }
 }
 return value;
}

export type ResponsePhase = 'BODY' | 'USAGE' | 'DETAILS' | 'MODEL' | 'CHOICES' | 'FINISH' | 'ROLE' | 'REFUSAL' | 'TOOL_CALLS' | 'FUNCTION_CALL' | 'CONTENT' | 'JSON';
export type ResponseShape = { finishReason: 'stop' | 'length' | 'content_filter' | 'tool_calls' | 'function_call' | 'other' | 'missing';
  role: 'assistant' | 'other' | 'missing'; toolCalls: 'missing' | 'null' | 'empty_array' | 'nonempty_array' | 'other';
  functionCall: 'missing' | 'null' | 'present'; refusal: 'missing' | 'null' | 'empty_string' | 'present';
  content: 'missing' | 'null' | 'string' | 'other'; contentIsJson: boolean | null; contentHasFence: boolean | null };
function responseShape(choice: unknown): ResponseShape {
  const c = choice && typeof choice === 'object' ? choice as Record<string, unknown> : {};
  const m = c.message && typeof c.message === 'object' ? c.message as Record<string, unknown> : {};
  const finish = c.finish_reason;
  const finishReason = ['stop', 'length', 'content_filter', 'tool_calls', 'function_call'].includes(String(finish)) ? finish as ResponseShape['finishReason'] : finish === undefined ? 'missing' : 'other';
  let contentIsJson: boolean | null = null;
  if (typeof m.content === 'string' && m.content.length <= 32768) { try { JSON.parse(m.content); contentIsJson = true; } catch { contentIsJson = false; } }
  return { finishReason, role: m.role === 'assistant' ? 'assistant' : m.role === undefined ? 'missing' : 'other',
    toolCalls: m.tool_calls === undefined ? 'missing' : m.tool_calls === null ? 'null' : Array.isArray(m.tool_calls) ? m.tool_calls.length ? 'nonempty_array' : 'empty_array' : 'other',
    functionCall: m.function_call === undefined ? 'missing' : m.function_call === null ? 'null' : 'present',
    refusal: m.refusal === undefined ? 'missing' : m.refusal === null ? 'null' : m.refusal === '' ? 'empty_string' : 'present',
    content: m.content === undefined ? 'missing' : m.content === null ? 'null' : typeof m.content === 'string' ? 'string' : 'other',
    contentIsJson, contentHasFence: typeof m.content === 'string' ? m.content.trimStart().startsWith('```') : null };
}
export class BenchmarkFailure extends Error {
  code: string; usage?: Usage; fingerprint?: string; referencedParameters?: string[];
  responsePhase?: ResponsePhase; responseShape?: ResponseShape;
  networkCode?: string; elapsedMs?: number;
  constructor(code: string, usage?: Usage, fingerprint?: string) { super(code); this.code = code; this.usage = usage; this.fingerprint = fingerprint; }
}
// Proof is created only by the local branch preceding any fetch. Neither a
// provider response nor an exception thrown by the fetcher is this object.
const deadlineBeforeSemanticFetch=new WeakSet<Error>();
export function isDeadlineBeforeSemanticFetch(error:unknown):boolean{
 return error instanceof Error&&deadlineBeforeSemanticFetch.has(error);
}
const networkCodes = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET', 'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'TIMEOUT', 'ABORT', 'OTHER'];
const parameters = ['max_completion_tokens', 'max_tokens', 'response_format', 'json_schema', 'messages', 'model', 'temperature'];
const responsePhases = ['BODY', 'USAGE', 'DETAILS', 'MODEL', 'CHOICES', 'FINISH', 'ROLE', 'REFUSAL', 'TOOL_CALLS', 'FUNCTION_CALL', 'CONTENT', 'JSON'];
const rejectedFinishReasons = ['length', 'content_filter', 'tool_calls', 'function_call', 'other', 'missing'] as const;
export type TransportDiagnostic = { code: string; networkCode?: string; elapsedMs?: number; responsePhase?: ResponsePhase;
  finishReason?: typeof rejectedFinishReasons[number]; referencedParameters?: string[] };
/** Fixed codes only: never retain exception messages, URLs, headers or provider text. */
export function networkFailureCode(error: unknown): string {
  const e = error && typeof error === 'object' ? error as { name?: unknown; code?: unknown; cause?: { code?: unknown } } : {};
  if (e.name === 'TimeoutError') return 'TIMEOUT';
  if (e.name === 'AbortError') return 'ABORT';
  const code = e.cause?.code ?? e.code;
  return typeof code === 'string' && networkCodes.includes(code) ? code : 'OTHER';
}
export function checkedTransportDiagnostic(raw: unknown): TransportDiagnostic {
  const r = object(raw, ['code', 'networkCode', 'elapsedMs', 'responsePhase', 'finishReason', 'referencedParameters']);
  if (typeof r.code !== 'string' || !/^(?:BENCH_DELIVERY_UNKNOWN|BENCH_RESPONSE_INVALID|BENCH_(?:IDENTITY_DENIED|PROVIDER_FAILURE)_HTTP_[45][0-9]{2})$/.test(r.code) ||
      r.networkCode !== undefined && !networkCodes.includes(String(r.networkCode)) ||
      r.elapsedMs !== undefined && (!Number.isSafeInteger(r.elapsedMs) || Number(r.elapsedMs) < 0 || Number(r.elapsedMs) > 86400000) ||
      r.responsePhase !== undefined && !responsePhases.includes(String(r.responsePhase)) ||
      r.finishReason !== undefined && (r.code !== 'BENCH_RESPONSE_INVALID' || r.responsePhase !== 'FINISH' || !rejectedFinishReasons.some(reason => reason === r.finishReason)) ||
      r.referencedParameters !== undefined && (!Array.isArray(r.referencedParameters) || r.referencedParameters.length > parameters.length || new Set(r.referencedParameters).size !== r.referencedParameters.length || r.referencedParameters.some(p => !parameters.includes(p)))) throw new BenchmarkFailure('BENCH_DIAGNOSTIC_INVALID');
  return r as TransportDiagnostic;
}
export function transportDiagnostic(error: unknown): TransportDiagnostic | undefined {
  if (!(error instanceof BenchmarkFailure)) return undefined;
  const finishReason = error.responsePhase === 'FINISH' ? error.responseShape?.finishReason : undefined;
  try { return checkedTransportDiagnostic({ code: error.code,
    ...(error.networkCode !== undefined ? { networkCode: error.networkCode } : {}),
    ...(error.elapsedMs !== undefined ? { elapsedMs: error.elapsedMs } : {}),
    ...(error.responsePhase !== undefined ? { responsePhase: error.responsePhase } : {}),
    ...(finishReason !== undefined && finishReason !== 'stop' ? { finishReason } : {}),
    ...(error.referencedParameters !== undefined ? { referencedParameters: error.referencedParameters } : {}) }); }
  catch { return undefined; }
}
export type BenchmarkResult = { value: unknown; usage: Usage; fingerprint: string | null; cachedTokens: number | null; reasoningTokens: number | null; responseShape?: ResponseShape };
export type BenchmarkTransport = { candidate: Candidate; price: TokenPrice; bound: DispatchBound; replayOnly?: boolean; responseContract?: typeof correctedResponseContractVersion;
  requestBody?(prompt: string, input: unknown, schema: unknown): string;
  complete(prompt: string, input: unknown, schema: unknown, reserve: () => Promise<void>,observeBytes?:(bytes:number)=>void,deadline?:number): Promise<BenchmarkResult> };

/** Exact request body, shared with offline forensic reconstruction.
 * Credentials belong only in transport headers and are never part of it. */
export function benchmarkRequestBody(candidate: Candidate, bound: DispatchBound, prompt: string, input: unknown, schema: unknown) {
  return JSON.stringify({ model: bound.modelVersion, messages: [{ role: 'system', content: prompt }, { role: 'user', content: JSON.stringify(input) }],
    temperature: 0, stream: false, n: 1,
    ...(candidates[candidate].provider === 'cloud' ? { max_completion_tokens: bound.outputTokens } : { max_tokens: bound.outputTokens }),
    response_format: { type: 'json_schema', json_schema: { name: 'cashneuro_benchmark', schema } } });
}

// No credentials, fetch or reservation callback: a missing cached request fails.
export function replayOnlyBenchmarkTransport(candidate: Candidate, contract: ResponseContract = 'legacy'): BenchmarkTransport {
  if (!Object.hasOwn(candidates, candidate)) throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
  const spec = candidates[candidate];
  return { candidate, price: spec.price, ...contractFields(contract), replayOnly: true, bound: { inputTokens: spec.contextTokens, outputTokens: 1200, modelVersion: spec.model },
    async complete() { throw new BenchmarkFailure('BENCH_REPLAY_ONLY'); } };
}

export function createBenchmarkTransport(candidate: Candidate, credentials: unknown, fetcher: typeof fetch = fetch, contract: ResponseContract = 'legacy', bodyBuilder: typeof benchmarkRequestBody = benchmarkRequestBody, timeoutMs = 30000, maximumRequestBytes = 65536): BenchmarkTransport {
  if (!Object.hasOwn(candidates, candidate)) throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
  return {candidate,...createCompletionTransport(candidates[candidate],credentials,fetcher,contract,
    (bound,prompt,input,schema)=>bodyBuilder(candidate,bound,prompt,input,schema),timeoutMs,maximumRequestBytes).transport};
}

export {deepSeekStrongPilotProfile};
// Distinct live analyzer adapter, not an alias of the historical benchmark candidate.
export function createFlashCompletionTransport(credentials:unknown,fetcher:typeof fetch,build:CompletionBody,maxBytes:number){
 return createCompletionTransport({provider:'cloud',model:flashModel,contextTokens:flashContext,price:flashPrice},credentials,fetcher,'empty-tools',build,90000,maxBytes,{inputTokens:flashInputBound,outputTokens:flashOutputBound}).transport;
}

type CompletionBody=(bound:DispatchBound,prompt:string,input:unknown,schema:unknown)=>string;
type ModelSpec={provider:'cloud'|'yandex';model:string;contextTokens:number;price:TokenPrice};
type RecognitionResponse={ maxResponseBytes:number; requestBytePolicyVersion:'cashneuro-request-bytes/2'; transportVersion:'cashneuro-semantic-http/2' };
export const completionEndpoints = Object.freeze({
  cloud:'https://foundation-models.api.cloud.ru/v1/chat/completions',
  yandex:'https://ai.api.cloud.yandex.net/v1/chat/completions',
} as const);

export function createDeepSeekStrongPilotTransport(credentials:unknown,fetcher:typeof fetch,bodyBuilder:CompletionBody){
  const profile=deepSeekStrongPilotProfile;
  // Reserve one token per transmitted byte plus 8192 for the provider's chat
  // framing. The server verifies reported usage against both reservations.
  return createCompletionTransport(profile,credentials,fetcher,'empty-tools',bodyBuilder,profile.timeoutMs,
    profile.maxRequestBytes,{inputTokens:profile.inputTokens,outputTokens:profile.outputTokens}).transport;
}

function createCompletionTransport(spec:ModelSpec,credentials:unknown,fetcher:typeof fetch,contract:ResponseContract,
  bodyBuilder:CompletionBody,timeoutMs:number,maximumRequestBytes:number,
  limits={inputTokens:spec.contextTokens,outputTokens:1200},semantic?:RecognitionResponse){
  if (!Number.isSafeInteger(maximumRequestBytes) || maximumRequestBytes < (semantic ? 1 : 65536) ||
      (!semantic && maximumRequestBytes > 98304)) throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
  if (!Number.isInteger(timeoutMs) || timeoutMs < (semantic ? 1 : 30000) || timeoutMs > (semantic ? 90000 : 120000)) {
    throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
  }
  const r = object(credentials, ['apiKey', 'folderId']);
  if (typeof r.apiKey !== 'string' || !/^[\x21-\x7e]{20,512}$/.test(r.apiKey) ||
      (spec.provider === 'yandex' ? typeof r.folderId !== 'string' || !/^[a-z0-9]{20}$/.test(r.folderId) : r.folderId !== undefined)) throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
  const model = spec.provider === 'yandex' ? `gpt://${r.folderId}/${spec.model}` : spec.model;
  const endpoint = completionEndpoints[spec.provider];
  const headers: Record<string, string> = spec.provider === 'cloud' ? { authorization: 'Bearer ' + r.apiKey } : {
    authorization: 'Api-Key ' + r.apiKey, 'OpenAI-Project': String(r.folderId), 'x-data-logging-enabled': 'false' };
  // Legacy candidates still reserve their full context, as in their receipts.
  const bound = {...limits,modelVersion:model};
  const requestBody = (prompt: string, input: unknown, schema: unknown) => bodyBuilder(bound,prompt,input,schema);
  async function completeBody(body:string,reserve:()=>Promise<void>,observeBytes?:(bytes:number)=>void,deadline?:number):Promise<BenchmarkResult> {
      if(spec.model===flashModel){
        const w=JSON.parse(body);
        // Only two plain text messages, no files, tools or provider-injected payload.
        // Preserve the serialized prompts verbatim. Reject before reservation when
        // bytes plus the reserved template headroom would touch the transport cap.
        if(!Array.isArray(w.messages)||w.messages.length!==2||w.messages.some((m:any,i:number)=>m?.role!==['system','user'][i]||typeof m.content!=='string')||
           w.tools!==undefined||Buffer.byteLength(body)+32768>flashInputBound)throw new BenchmarkFailure('BENCH_CONTEXT_LIMIT');
        if(w.model!==flashModel||JSON.stringify(w.provider)!==JSON.stringify(flashRoute)||w.truncate_prompt_tokens!==flashInputBound||w.max_completion_tokens!==bound.outputTokens||w.models!==undefined||w.fallbacks!==undefined)throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
      }
      const requestBytes=Buffer.byteLength(body);
      observeBytes?.(requestBytes);
      if (requestBytes > maximumRequestBytes) throw new BenchmarkFailure('BENCH_CONTEXT_LIMIT');
      await reserve(); // durable reservation must precede every possible dispatch
      // Only the semantic protocol uses this exact authorization/deadline
      // pair. Reservation can commit just as the remaining budget expires.
      // Emit local proof only here, after a known committed reservation and
      // before fetch. An ambiguous database commit or network failure is not proof.
      if (semantic && deadline !== undefined && performance.now() >= deadline) {
        const error=new BenchmarkFailure('BENCH_TURN_DEADLINE');
        deadlineBeforeSemanticFetch.add(error);
        throw error;
      }
      const started = performance.now();
      const elapsed = () => Math.min(86400000, Math.max(0, Math.round(performance.now() - started)));
      let response: Response;
      try { response = await fetcher(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body, redirect: 'error', signal: AbortSignal.timeout(deadline===undefined?timeoutMs:Math.max(1,Math.min(timeoutMs,Math.floor(deadline-performance.now())))) }); }
      catch (error) { const failure = new BenchmarkFailure('BENCH_DELIVERY_UNKNOWN'); failure.networkCode = networkFailureCode(error); failure.elapsedMs = elapsed(); throw failure; }
      if (!response.ok) {
        // Preserve only the numeric HTTP status, never an untrusted error body.
        const code = [401, 403].includes(response.status) ? 'BENCH_IDENTITY_DENIED' : 'BENCH_PROVIDER_FAILURE';
        const failure = new BenchmarkFailure(`${code}_HTTP_${response.status}`);
        const reader = response.body?.getReader();
        try {
          if (reader) {
            const parts: Uint8Array[] = []; let bytes = 0;
            while (true) {
              const part = await reader.read(); if (part.done) break;
              bytes += part.value.byteLength; if (bytes > 16384) break;
              parts.push(part.value);
            }
            const text = Buffer.concat(parts).toString('utf8');
            // Only fixed public parameter names survive; reflected keys/text do not.
            failure.referencedParameters = parameters.filter(name => text.includes(name));
          }
        } catch { /* A body read error does not erase the known HTTP status. */ }
        finally { try { await reader?.cancel(); } catch { /* No retry. */ } }
        failure.elapsedMs = elapsed(); throw failure;
      }
      let usage: Usage | undefined; let fingerprint: string | undefined;
      let phase: ResponsePhase = 'BODY', shape: ResponseShape | undefined;
      try {
        const reader = response.body?.getReader(); if (!reader) throw new Error();
        const parts: Uint8Array[] = []; let bytes = 0;
        while (true) { const part = await reader.read(); if (part.done) break; bytes += part.value.byteLength;
          if (bytes > (semantic?.maxResponseBytes ?? 131072)) { await reader.cancel(); throw new Error(); } parts.push(part.value); }
        const buffer = Buffer.concat(parts);
        const decoded = semantic ? parseCompletionJson(new TextDecoder('utf-8', { fatal: true }).decode(buffer)) as any :
          JSON.parse(buffer.toString('utf8'));
        // Extract billable usage before interpreting choices, JSON or refusals.
        phase = 'USAGE'; const u = decoded?.usage; if (!u || typeof u !== 'object') throw new Error();
        const inputTokens = usageTokens(u.prompt_tokens), outputTokens = usageTokens(u.completion_tokens);
        if (usageTokens(u.total_tokens) !== inputTokens + outputTokens) throw new Error();
        // A different model has no trusted tariff for this semantic quote.
        // Retain the hold for reconciliation rather than settling at the
        // pinned model's price. Verified same-model usage is still accounted
        // for even when the response cannot be interpreted.
        // The exact dated request, capped internal-only route, endpoint, output
        // and no-fallback policy have already been checked before reserve/fetch.
        // A missing/null provider is not evidence of a separate response route.
        const pinnedFlash=!semantic && spec.provider==='cloud' && spec.model===flashModel && model===flashModel && spec.price===flashPrice;
        const familyLabel=pinnedFlash && decoded.model===flashReportedAlias;
        if ((semantic || spec.model===flashModel) && decoded.model !== model && !familyLabel) { phase = 'MODEL'; throw new Error(); }
        if(spec.model===flashModel&&(decoded.provider!=null&&decoded.provider!=='Cloud.ru'&&decoded.provider!=='cloud.ru'||inputTokens>bound.inputTokens||outputTokens>bound.outputTokens))throw new Error();
        // modelVersion is the resolved billing identity; wireModel preserves
        // the actual (allowlisted) response value if it differs.
        usage = { inputTokens, outputTokens, modelVersion: decoded.model === model || familyLabel ? model : null,
          ...(familyLabel?{wireModel:flashReportedAlias}:{}) };
        if (typeof decoded.system_fingerprint === 'string' && /^[A-Za-z0-9._-]{1,160}$/.test(decoded.system_fingerprint)) fingerprint = decoded.system_fingerprint;
        const detail = (value: unknown, maximum: number): number | null => value === undefined ? null : (() => { const n = usageTokens(value); if (n > maximum) throw new Error(); return n; })();
        phase = 'DETAILS'; const cachedTokens = detail(u.prompt_tokens_details?.cached_tokens, inputTokens);
        const reasoningTokens = detail(u.completion_tokens_details?.reasoning_tokens, outputTokens);
        // Reasoning and cached counts are subsets, not additional billable tokens.
        // Even at the exact limit we cannot prove the provider did not truncate.
        // Settle its known pinned usage, but never publish/action this candidate.
        if(spec.model===flashModel&&(!inputTokens||inputTokens>=flashInputBound)){phase='USAGE';throw new Error();}
        phase = 'MODEL'; if (decoded.model !== model && !familyLabel) throw new Error();
        phase = 'CHOICES'; if (!Array.isArray(decoded.choices) || decoded.choices.length !== 1) throw new Error();
        const c = decoded.choices[0];
        shape = responseShape(c);
        phase = 'FINISH'; if (c?.finish_reason !== 'stop') throw new Error();
        phase = 'ROLE'; if (c.message?.role !== 'assistant') throw new Error();
        phase = 'REFUSAL'; if (c.message.refusal) throw new Error();
        phase = 'TOOL_CALLS';
        const calls = c.message.tool_calls;
        if (contract === 'legacy' ? Boolean(calls) : calls !== undefined && calls !== null && !(Array.isArray(calls) && calls.length === 0)) throw new Error();
        phase = 'FUNCTION_CALL'; if (c.message.function_call !== undefined && c.message.function_call !== null) throw new Error();
        phase = 'CONTENT'; if (typeof c.message.content !== 'string' || c.message.content.length > 32768) throw new Error();
        phase = 'JSON'; const value = semantic ? c.message.content : parseCompletionJson(c.message.content);
        return { value, usage, fingerprint: fingerprint ?? null, cachedTokens, reasoningTokens, responseShape: shape };
      } catch (error) { const failure = new BenchmarkFailure('BENCH_RESPONSE_INVALID', usage, fingerprint); failure.responsePhase = phase; failure.responseShape = shape; failure.elapsedMs = elapsed(); if (phase === 'BODY') failure.networkCode = networkFailureCode(error); throw failure; }
  }
  const legacy: Omit<BenchmarkTransport,'candidate'> = {price:spec.price,bound,...contractFields(contract),requestBody,
    async complete(prompt,input,schema,reserve,observeBytes,deadline) {
      return completeBody(requestBody(prompt,input,schema),reserve,observeBytes,deadline);
    },
  };
  return { transport:legacy, completeBody };
}

/** The semantic caller verifies its sealed certificate/body before invoking this port. */
export function createRecognitionHttpPort(spec:ModelSpec,credentials:unknown,fetcher:typeof fetch,limits:Readonly<{
  maxRequestBytes:number; timeoutMs:number; endpoint:string; model:string;
  requestBytePolicyVersion:'cashneuro-request-bytes/2'; transportVersion:'cashneuro-semantic-http/2';
}>) {
  if (limits.requestBytePolicyVersion !== requestBytePolicy.version || limits.transportVersion !== requestBytePolicy.semanticTransportVersion ||
      limits.maxRequestBytes > requestBytePolicy.semanticMaxRequestBytes || limits.endpoint !== completionEndpoints[spec.provider]) {
    throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
  }
  const transport = createCompletionTransport(spec, credentials, fetcher, 'empty-tools',
    () => { throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID'); }, limits.timeoutMs, limits.maxRequestBytes, undefined,
    { ...limits, maxResponseBytes:requestBytePolicy.maxResponseBytes });
  if (transport.transport.bound.modelVersion !== limits.model) throw new BenchmarkFailure('BENCH_CONFIGURATION_INVALID');
  return transport.completeBody;
}
