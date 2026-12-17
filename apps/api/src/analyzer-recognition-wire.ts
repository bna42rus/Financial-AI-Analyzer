import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import type { AnySchema, ValidateFunction } from 'ajv';
import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';

export type JsonValue = null | boolean | number | string | JsonObject | JsonValue[];
export type JsonObject = { [key: string]: JsonValue };
export type RecognitionSemantic = {
  tasks: JsonObject[];
  issues?: JsonObject[];
};
export type RecognitionPlan = {
  steps: JsonObject[];
  outputs: { ref: string; output: string }[];
};

const contracts = new URL('../../../packages/analyzer/contracts/recognition/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('implementation-manifest.json', contracts), 'utf8')) as {
  sha256: Record<string, string>;
};

function artifact(name: string) {
  const content = readFileSync(new URL(name, contracts));
  const hash = createHash('sha256').update(content).digest('hex');
  if (hash !== manifest.sha256[name]) throw new Error('ANALYZER_CONTRACT_HASH_MISMATCH');
  return { text: content.toString('utf8'), hash };
}

export function freezeRecognitionValue<T>(value: T): Readonly<T> {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeRecognitionValue(child);
    Object.freeze(value);
  }
  return value;
}

const policyFile = artifact('request-byte-policy.json');
const bytePolicy = freezeRecognitionValue(JSON.parse(policyFile.text) as {
  version: 'cashneuro-request-bytes/2';
  semanticTransportVersion: 'cashneuro-semantic-http/2';
  semanticMaxRequestBytes: number;
  legacyAssistantMaxRequestBytes: number;
  classificationMaxRequestBytes: number;
  benchmarkDefaultMaxRequestBytes: number;
  maxResponseBytes: number;
});
const registryFile = artifact('registry-v11.json');
const prompt = artifact('model-prompt-v11.md').text.split('\n---\n')[1]?.trim();
if (!prompt) throw new Error('ANALYZER_PROMPT_INVALID');
const semanticFile = artifact('semantic.schema.json');
const planFile = artifact('plan.schema.json');
const semanticSchema = freezeRecognitionValue(JSON.parse(semanticFile.text) as AnySchema);
const planSchema = freezeRecognitionValue(JSON.parse(planFile.text) as AnySchema);
const ajv = new Ajv2020({ ownProperties: true, strictTypes: false });
const validateSemantic: ValidateFunction<RecognitionSemantic> = ajv.compile(semanticSchema);
const validatePlan: ValidateFunction<RecognitionPlan> = ajv.compile(planSchema);

export function compileRecognitionSchema(schema: AnySchema): ValidateFunction<JsonObject> {
  return ajv.compile(schema);
}

export function recognitionDigest(value: JsonValue | AnySchema): string {
  return createHash('sha256').update(canonicalFinancial(value)).digest('hex');
}

const registry = JSON.parse(registryFile.text) as JsonObject;
const compatibility = freezeRecognitionValue(JSON.parse(readFileSync(new URL('registry-compatibility.json', contracts), 'utf8')) as {
  from: string;
  to: string;
  oldDigest: string;
  newDigest: string;
  scope: string;
});
const registryHash = recognitionDigest(registry);
if (compatibility.to !== registry.version || compatibility.newDigest !== registryHash ||
    compatibility.scope !== 'leaf_type_compatibility_only') throw new Error('ANALYZER_REGISTRY_MIGRATION_INVALID');
export const recognitionWire = freezeRecognitionValue({
  registryHash,
  registry,
  promptHash: createHash('sha256').update(prompt).digest('hex'),
  prompt,
  semanticHash: recognitionDigest(semanticSchema),
  semanticSchema,
  planHash: planFile.hash,
  planSchema,
  bytePolicy,
});

/** Version proof only. History still requires server authorization, basis and C04 validation. */
export function recognitionRegistryCompatible(saved: Readonly<{ registryVersion: string; registryHash: string }>): boolean {
  if (saved.registryVersion === registry.version) return saved.registryHash === registryHash;
  return saved.registryVersion === compatibility.from && saved.registryHash === compatibility.oldDigest;
}

function invalid(code: string): never {
  throw new TypeError(code);
}

/**
 * Check numeric lexemes and key uniqueness before standard JSON decoding.
 * The wire represents financial quantities as strings and accepts only safe
 * integer JSON numbers (for example, explicit priorities).
 */
function parseRecognitionJson(text: string): unknown {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > bytePolicy.maxResponseBytes) {
    invalid('ANALYZER_WIRE_SIZE_LIMIT');
  }
  const whitespace = /[ \t\r\n]*/y;
  const stringToken = /"(?:[\u0020-\u0021\u0023-\u005b\u005d-\uffff]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
  const primitive = /(?:true|false|null|-?(?:0|[1-9][0-9]*))/y;
  let offset = 0;
  function token(pattern: RegExp): string {
    pattern.lastIndex = offset;
    const match = pattern.exec(text);
    if (!match) invalid('ANALYZER_WIRE_JSON_INVALID');
    offset = pattern.lastIndex;
    return match[0];
  }
  function spaces() {
    token(whitespace);
  }
  function value(depth: number): void {
    if (depth > 128) invalid('ANALYZER_WIRE_DEPTH_LIMIT');
    spaces();
    const start = text[offset];
    if (start === '"') {
      token(stringToken);
      return;
    }
    if (start !== '{' && start !== '[') {
      const literal = token(primitive);
      if (literal !== 'true' && literal !== 'false' && literal !== 'null' &&
          (literal === '-0' || !Number.isSafeInteger(Number(literal)))) {
        invalid('ANALYZER_WIRE_NUMBER_INVALID');
      }
      return;
    }
    const keys = start === '{' ? new Set<string>() : null;
    const end = keys ? '}' : ']';
    offset++;
    spaces();
    if (text[offset] === end) {
      offset++;
      return;
    }
    for (;;) {
      if (keys) {
        const key = JSON.parse(token(stringToken)) as string;
        if (keys.has(key)) invalid('ANALYZER_WIRE_DUPLICATE_KEY');
        keys.add(key);
        spaces();
        if (text[offset++] !== ':') invalid('ANALYZER_WIRE_JSON_INVALID');
      }
      value(depth + 1);
      spaces();
      const separator = text[offset++];
      if (separator === end) return;
      if (separator !== ',') invalid('ANALYZER_WIRE_JSON_INVALID');
      spaces();
    }
  }
  value(0);
  spaces();
  if (offset !== text.length) invalid('ANALYZER_WIRE_JSON_INVALID');
  return JSON.parse(text) as unknown;
}

export function decodeRecognitionSemantic(text: string): RecognitionSemantic {
  const value = parseRecognitionJson(text);
  if (!validateSemantic(value)) invalid('ANALYZER_SEMANTIC_SCHEMA_INVALID');
  return value;
}

/** Call after server compilation. Shape alone is never authorization to execute. */
export function assertRecognitionPlan(value: unknown): asserts value is RecognitionPlan {
  if (!validatePlan(value)) invalid('ANALYZER_PLAN_SCHEMA_INVALID');
}
