import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

type CompactRegistry = Readonly<{
  format: 'registry-compact/1';
  root: JsonValue;
  definitions: readonly JsonValue[];
  headers: readonly (readonly string[])[];
}>;
const objectValue = (x: JsonValue): x is JsonObject => x !== null && typeof x === 'object' && !Array.isArray(x);
const container = (x: JsonValue): x is JsonObject | JsonValue[] => x !== null && typeof x === 'object';

/** Reversible registry-only wire representation from the handoff contract. */
export function compactRecognitionRegistry(root: JsonValue): CompactRegistry {
  const counts = new Map<string, number>();
  const shapes = new Map<string, number>();
  function walk(value: JsonValue) {
    if (objectValue(value)) {
      if (Object.hasOwn(value, '$r') || Object.hasOwn(value, '$t')) throw new TypeError('ANALYZER_REGISTRY_COMPACT_KEY');
      const shape = JSON.stringify(Object.keys(value).sort());
      shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
    }
    if (container(value) || typeof value === 'string') {
      const key = canonicalFinancial(value);
      if (Buffer.byteLength(key, 'utf8') >= 24) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (container(value)) Object.values(value).forEach(walk);
  }
  walk(root);
  const values = [...counts].filter(([key, count]) => count > 1 && Buffer.byteLength(key, 'utf8') * (count - 1) > 15 * count)
    .map(([key]) => key).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
  const headers = [...shapes].filter(([shape, count]) => {
    const keys = JSON.parse(shape) as string[];
    const gain = keys.reduce((total, key) => total + key.length + 3, 0) - 14;
    return count > 2 && gain > 0 && gain * count > shape.length;
  }).map(([shape]) => shape).sort();
  const valueIndex = new Map(values.map((key, i) => [key, i]));
  const headerIndex = new Map(headers.map((key, i) => [key, i]));
  function encode(value: JsonValue, skip?: string): JsonValue {
    if (container(value) || typeof value === 'string') {
      const key = canonicalFinancial(value);
      const index = valueIndex.get(key);
      if (key !== skip && index !== undefined) return { $r: index };
    }
    if (Array.isArray(value)) return value.map(child => encode(child));
    if (objectValue(value)) {
      const keys = Object.keys(value).sort();
      const index = headerIndex.get(JSON.stringify(keys));
      if (index !== undefined) return { $t: [index, ...keys.map(key => encode(value[key]!))] };
      return Object.fromEntries(keys.map(key => [key, encode(value[key]!)]));
    }
    return value;
  }
  const compact = { format: 'registry-compact/1' as const, root: encode(root),
    definitions: values.map(key => encode(JSON.parse(key) as JsonValue, key)), headers: headers.map(key => JSON.parse(key) as string[]) };
  if (canonicalFinancial(expandRecognitionRegistry(compact)) !== canonicalFinancial(root)) {
    throw new TypeError('ANALYZER_REGISTRY_COMPACT_MISMATCH');
  }
  return compact;
}

export function expandRecognitionRegistry(doc: CompactRegistry): JsonValue {
  const memo = new Map<number, JsonValue>();
  const pending = new Set<number>();
  function expand(value: JsonValue): JsonValue {
    if (Array.isArray(value)) return value.map(expand);
    if (!objectValue(value)) return value;
    if (Object.hasOwn(value, '$r')) {
      const index = value.$r;
      if (typeof index !== 'number' || doc.definitions[index] === undefined || pending.has(index)) {
        throw new TypeError('ANALYZER_REGISTRY_COMPACT_REFERENCE');
      }
      if (!memo.has(index)) {
        pending.add(index);
        memo.set(index, expand(doc.definitions[index]!));
        pending.delete(index);
      }
      return memo.get(index)!;
    }
    if (Object.hasOwn(value, '$t')) {
      const row = value.$t;
      const header = Array.isArray(row) && typeof row[0] === 'number' ? doc.headers[row[0]] : undefined;
      if (!Array.isArray(row) || !header || header.length !== row.length - 1) throw new TypeError('ANALYZER_REGISTRY_COMPACT_ROW');
      return Object.fromEntries(header.map((key, i) => [key, expand(row[i + 1]!)]));
    }
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, expand(child)]));
  }
  return expand(doc.root);
}
