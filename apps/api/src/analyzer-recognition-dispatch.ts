import { createHash } from 'node:crypto';
import { tokenCost, tokenPrice } from '../../../packages/analyzer/src/cost.ts';
import type { DispatchBound, TokenPrice } from '../../../packages/analyzer/src/cost.ts';
import { verifyRecognitionProjection } from './analyzer-recognition-catalogue.ts';
import type { RecognitionProjection, RecognitionProjectionBasis } from './analyzer-recognition-catalogue.ts';
import { compactRecognitionRegistry } from './analyzer-recognition-compact.ts';
import { completionEndpoints } from './benchmark-transport.ts';
import { recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonValue } from './analyzer-recognition-wire.ts';

import type {MinimizedPacket} from './analyzer-recognition-minimized-source.ts';
import {minimizedPrompt,minimizedPolicy} from './analyzer-recognition-minimized-policy.ts';
const redactedQuotes=new WeakMap<RecognitionDispatch,MinimizedPacket>();
export const quotedMinimizedPacket=(q:RecognitionDispatch)=>redactedQuotes.get(q);
export const recognitionCallContract=(q:RecognitionDispatch)=>quotedMinimizedPacket(q)?{transportVersion:minimizedPolicy.protocol,promptHash:minimizedPolicy.promptHash,schemaHash:minimizedPolicy.schemaHash}:recognitionContract;
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const positive = (value: number) => Number.isSafeInteger(value) && value > 0;
const policy = recognitionWire.bytePolicy;
export const recognitionContract = Object.freeze({
  transportVersion: policy.semanticTransportVersion,
  requestBytePolicyVersion: policy.version,
  registryVersion: 'cashneuro-recognition-registry/11',
  registryHash: recognitionWire.registryHash,
  schemaVersion: 'urn:cashneuro:semantic:9',
  schemaHash: recognitionWire.semanticHash,
  promptHash: recognitionWire.promptHash,
} as const);
const system = 'Protocol ' + recognitionContract.transportVersion + '\n' + recognitionWire.prompt +
  '\nJSON Schema:\n' + JSON.stringify(recognitionWire.semanticSchema);

export type RecognitionCertificate = Readonly<{
  contract: typeof recognitionContract;
  primaryProfileId: string;
  revision: string;
  provider: 'cloud' | 'yandex';
  endpoint: string;
  model: string;
  counterId: string;
  templateHash: string;
  deploymentScope: string;
  pathMaxRequestBytes: number;
  maxRequestBytes: number;
  contextLimit: number;
  outputLimit: number;
  p95Ms: number;
  timeoutMs: number;
  features: readonly string[];
  price: TokenPrice;
}>;
type CountReceipt = Readonly<{
  wireDigest: string;
  counterId: string;
  templateHash: string;
  model: string;
  method: 'exact' | 'certified_upper';
  inputBound: number;
}>;
type PreparationPorts = Readonly<{
  now: () => number;
  current: () => Promise<boolean>;
  countTokens: (body: string, wireDigest: string, certificate: RecognitionCertificate) => Promise<CountReceipt>;
}>;
const quoteIssuer = Symbol('RecognitionDispatch');
export type RecognitionDispatch = Readonly<{
  [quoteIssuer]: true;
  basis: RecognitionProjectionBasis;
  certificate: RecognitionCertificate;
  representation: 'plain' | 'registry-compact/1';
  body: string;
  bytes: number;
  wireDigest: string;
  bound: Readonly<DispatchBound>;
  reserveAtoms: bigint;
  deadline: number;
  tailMs: number;
}>;

// Preserve the actual issued projection through C07. A structurally identical
// projection in the same frame has not necessarily been the quoted catalogue.
const quotedProjections = new WeakMap<RecognitionDispatch, RecognitionProjection>();
export function isRecognitionQuotedProjection(quote: RecognitionDispatch, projection: RecognitionProjection): boolean {
  const issued = quotedProjections.get(quote);
  return !!issued && issued === projection;
}

// Encoding creates bytes, never permission to send. This is the single exact
// serializer shared by live-shaped dispatch preparation and the offline probe.
function renderRecognitionEnvelope(original:string,context:readonly JsonValue[],projection:RecognitionProjection,
 model:string,maxOutputTokens:number,maxRequestBytes:number,compact:boolean){
  const registry = JSON.parse(projection.payload) as JsonValue;
  const serialize = (catalogue: unknown) => JSON.stringify({
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: JSON.stringify({ original, registry: catalogue, context }) },
    ],
    temperature: 0, stream: false, n: 1, max_completion_tokens: maxOutputTokens, response_format: { type: 'json_object' },
  });
  let representation: RecognitionDispatch['representation'] = 'plain';
  let body = serialize(registry);
  let bytes = Buffer.byteLength(body, 'utf8');
  if (bytes > maxRequestBytes && compact) {
    const compactBody = serialize(compactRecognitionRegistry(registry));
    const compactBytes = Buffer.byteLength(compactBody, 'utf8');
    if (compactBytes < bytes) {
      body = compactBody;
      bytes = compactBytes;
      representation = 'registry-compact/1';
    }
  }
  if (bytes > maxRequestBytes) return { status: 'request_bytes_limit', bytes } as const;
  const wireDigest = hash(body);
  return {status:'encoded',body,bytes,representation,wireDigest} as const;
}

/** Non-authorizing inspection. The caller must supply an issued registry
 * projection and exact matching source/basis. Never returns a dispatch quote. */
export function inspectRecognitionWireEnvelope(input:Readonly<{original:string;context:readonly JsonValue[];
 projection:RecognitionProjection;basis:RecognitionProjectionBasis;model:string;maxOutputTokens:number;pathMaxRequestBytes:number;compact:boolean}>){
 verifyRecognitionProjection(input.projection,input.basis);
 if(!input.model||!positive(input.maxOutputTokens)||!positive(input.pathMaxRequestBytes)||typeof input.compact!=='boolean'||
    !input.original.trim()||input.original.length>16384||hash(JSON.stringify(input.original))!==input.basis.sourceDigest||
    recognitionDigest(input.context)!==input.basis.contextDigest)throw new TypeError('ANALYZER_PROBE_INPUT_INVALID');
 return renderRecognitionEnvelope(input.original,input.context,input.projection,input.model,input.maxOutputTokens,
  Math.min(policy.semanticMaxRequestBytes,input.pathMaxRequestBytes),input.compact);
}

/** Use server-owned certification and deployment identity, before reservation. */
export async function prepareRecognitionDispatch(
  input: Readonly<{
    minimized?: MinimizedPacket;
    original: string;
    context: readonly JsonValue[];
    projection: RecognitionProjection;
    basis: RecognitionProjectionBasis;
    deploymentScope: string;
    primaryProfileId: string;
    requiredFeatures: readonly string[];
    maxOutputTokens: number;
    deadline: number;
    tailMs: number;
  }>,
  certificate: RecognitionCertificate | null,
  ports: PreparationPorts,
) {
  const { original, projection, deploymentScope, primaryProfileId, maxOutputTokens, deadline, tailMs } = input;
  const basis = Object.freeze({ ...input.basis });
  verifyRecognitionProjection(projection, basis);
  const context = structuredClone([...input.context]);
  if (!original.trim() || original.length > 16384 ||
      hash(JSON.stringify(original)) !== basis.sourceDigest || recognitionDigest(context) !== basis.contextDigest) {
    return { status: 'projection_or_proof_incomplete' } as const;
  }
  if (!certificate || certificate.primaryProfileId !== primaryProfileId || certificate.deploymentScope !== deploymentScope ||
      !Object.hasOwn(completionEndpoints, certificate.provider) || certificate.endpoint !== completionEndpoints[certificate.provider] ||
      ![primaryProfileId, deploymentScope, certificate.counterId, certificate.templateHash, certificate.revision,
        certificate.model, certificate.endpoint].every(Boolean) ||
      !Object.entries(recognitionContract).every(([key, value]) => certificate.contract[key as keyof typeof recognitionContract] === value) ||
      !positive(certificate.pathMaxRequestBytes) || certificate.maxRequestBytes !== Math.min(policy.semanticMaxRequestBytes, certificate.pathMaxRequestBytes)) {
    return { status: 'profile_not_ready' } as const;
  }
  if (!input.requiredFeatures.every(feature => certificate.features.includes(feature))) return { status: 'capability_unavailable' } as const;
  const snapshot = Object.freeze({
    ...certificate, contract: recognitionContract, features: Object.freeze([...certificate.features]),
    price: Object.freeze(tokenPrice(structuredClone(certificate.price))),
  });
  const timeFits = () => ports.now() + snapshot.p95Ms + tailMs <= deadline;
  if (![maxOutputTokens, snapshot.p95Ms, snapshot.timeoutMs, snapshot.contextLimit, snapshot.outputLimit, tailMs].every(positive) ||
      snapshot.timeoutMs > 90000 || snapshot.p95Ms > snapshot.timeoutMs ||
      maxOutputTokens > snapshot.outputLimit || !Number.isFinite(deadline) || deadline > ports.now() + 110000 || !timeFits()) {
    return { status: 'time_or_output_limit' } as const;
  }
  let minimized:ReturnType<typeof renderRecognitionEnvelope>|undefined;
  if(snapshot.primaryProfileId===minimizedPolicy.profile||input.minimized){
   const packet=input.minimized;
   if(!packet||snapshot.primaryProfileId!==minimizedPolicy.profile||snapshot.deploymentScope!=='staging'||snapshot.templateHash!==minimizedPolicy.promptHash||
    snapshot.revision!==minimizedPolicy.protocol||context.length||!((await import('./analyzer-recognition-minimized-source.ts')).isMinimizedPacket(packet))||
    packet.frame.requestId!==basis.requestId||packet.frame.sourceDigest!==basis.sourceDigest||packet.frame.basisDigest!==basis.basisDigest||
    recognitionDigest(projection.leafCandidates)!==recognitionDigest(packet.public.candidates.map(k=>'calc:'+k)))return {status:'projection_or_proof_incomplete'} as const;
   const body=JSON.stringify({model:snapshot.model,messages:[{role:'system',content:minimizedPrompt},{role:'user',content:JSON.stringify(packet.public)}],
     temperature:0,stream:false,n:1,max_completion_tokens:maxOutputTokens,response_format:{type:'json_object'}});
   const bytes=Buffer.byteLength(body);minimized=bytes<=snapshot.maxRequestBytes?{status:'encoded',body,bytes,representation:'plain',wireDigest:hash(body)}:{status:'request_bytes_limit',bytes};
  }
  const rendered=minimized??renderRecognitionEnvelope(original,context,projection,snapshot.model,maxOutputTokens,snapshot.maxRequestBytes,
    snapshot.features.includes('registry_compact'));
  if(rendered.status!=='encoded')return rendered;
  const {body,bytes,representation,wireDigest}=rendered;
  let counted: CountReceipt;
  try {
    counted = await ports.countTokens(body, wireDigest, snapshot);
  } catch {
    return { status: 'token_bound_unavailable', bytes } as const;
  }
  if (!counted || counted.wireDigest !== wireDigest || counted.counterId !== snapshot.counterId ||
      counted.templateHash !== snapshot.templateHash || counted.model !== snapshot.model ||
      (counted.method !== 'exact' && counted.method !== 'certified_upper') || !positive(counted.inputBound)) {
    return { status: 'token_bound_unavailable', bytes } as const;
  }
  if (counted.inputBound + maxOutputTokens > snapshot.contextLimit ||
      !Number.isSafeInteger(counted.inputBound + maxOutputTokens)) return { status: 'context_limit', bytes } as const;
  if (!await ports.current() || !timeFits()) return { status: 'before_admission_stale_or_deadline', bytes } as const;
  const bound = Object.freeze({ modelVersion: snapshot.model, inputTokens: counted.inputBound, outputTokens: maxOutputTokens });
  const quote = { basis, certificate: snapshot, representation, body, bytes, wireDigest, bound,
    reserveAtoms: tokenCost(snapshot.price, bound.inputTokens, bound.outputTokens), deadline, tailMs };
  Object.defineProperty(quote, quoteIssuer, { value: true });
  const issued = Object.freeze(quote) as RecognitionDispatch;
  if(input.minimized)redactedQuotes.set(issued,input.minimized);
  quotedProjections.set(issued, projection);
  return { status: 'ready', quote: issued } as const;
}

/** Final byte/certificate guard for the HTTP boundary. Use the original body. */
export function recognitionDispatchBody(quote: RecognitionDispatch, active: RecognitionCertificate): string {
  if (!quotedProjections.has(quote) || quote[quoteIssuer] !== true || recognitionDigest(quote.certificate) !== recognitionDigest(active) ||
      quote.bytes !== Buffer.byteLength(quote.body, 'utf8') || hash(quote.body) !== quote.wireDigest ||
      quote.bytes > quote.certificate.maxRequestBytes) throw new TypeError('ANALYZER_DISPATCH_MISMATCH');
  return quote.body;
}
