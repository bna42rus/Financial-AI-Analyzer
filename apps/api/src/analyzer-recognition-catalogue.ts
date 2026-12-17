import { createHash } from 'node:crypto';
import { recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonValue } from './analyzer-recognition-wire.ts';
import { recognitionSlotLayout } from './analyzer-recognition-slots.ts';
import type { RegistrySlot } from './analyzer-recognition-slots.ts';
import type { AnySchema } from 'ajv';

export type RecognitionSignature = Readonly<{ action: string; subject: string; operation?: string }>;
type Signature = RecognitionSignature;
type Output = Readonly<{ key: string } & Record<string, unknown>>;
type Leaf = Readonly<{
  semanticDispatch: Signature;
  variants: readonly { input: RegistrySlot; variant: string; dispatch: string; runtimeSchema: AnySchema }[];
  outputs: Readonly<Record<string, { wireKey: string; binding: null | { unit: string; role: string } }>>;
}>;
type OperationCase = Readonly<{
  owner: string;
  meaning: string;
  variants: readonly {
    id: string;
    required: readonly string[];
    allowed: readonly string[];
    slotTypes: Readonly<Record<string, unknown>>;
  }[];
}>;
type Family = Readonly<{
  signature: Signature;
  cases: readonly OperationCase[];
  outputConcepts: Readonly<Record<string, Readonly<Record<string, string>>>>;
}>;
type Projected = Readonly<{ signatures: readonly Signature[]; outputs?: readonly Output[] } & Record<string, unknown>>;
type Registry = Readonly<{
  owners: Readonly<Record<string, Leaf>>;
  modelOperationFamilies: Readonly<Record<string, Family>>;
  canonicalFamilies: Readonly<Record<string, Projected & {
    recipeOwner?: string;
    modelExposure?: boolean;
    slots?: Readonly<Record<string, { exposure?: string }>>;
  }>>;
  specializedModes: Readonly<Record<string, { signature: Signature; outputs?: readonly Output[] } & Record<string, unknown>>>;
  structuredOutputs: Readonly<Record<string, readonly (Output & { fact: string; authority: string })[]>>;
  semanticBindingAdapters: readonly {
    owner: string;
    legacyStep: string;
    legacyFact: string;
    sourceKey: string;
    outputType: string;
  }[];
  executionPolicy: {
    internalResultOutput: string;
    internalDescriptors: Readonly<Record<string, {
      signature: Signature; runtimeAdapter: string; outputs: readonly Output[];
    }>>;
  };
}>;

const registry = recognitionWire.registry as unknown as Registry;
const signatureKey = (signature: Signature) => JSON.stringify([signature.action, signature.subject, signature.operation ?? null]);
const bySignature = new Map(
  Object.entries(registry.modelOperationFamilies).map(([id, family]) => [signatureKey(family.signature), id]),
);
const ownerFamilies = new Map(Object.entries(registry.modelOperationFamilies)
  .flatMap(([id, family]) => family.cases.map(entry => [entry.owner, id] as const)));
const hiddenLeafSignatures = new Set([...ownerFamilies.keys()].map(owner => signatureKey(registry.owners[owner]!.semanticDispatch)));
const limits = ['minItems', 'maxItems', 'uniqueItems', 'minimum', 'maximum', 'minLength', 'maxLength'];
const slotDescription = ['type', 'unit', 'cadence', 'values', 'unitFromSibling'];
const familyDescription = new Set(['signatures', 'subjectAliasMetrics', 'slots', 'rows', 'groups', 'outputs',
  'rules', 'requiredSlotsByAction', 'variables', 'goals', 'constraints', 'modelExposure']);
const specialDescription = new Set(['slots', 'rows', 'outputs', 'guide', 'arity']);
const pick = (record: Readonly<Record<string, unknown>>, keys: ReadonlySet<string>) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => keys.has(key)));

function slotShape(slot: RegistrySlot, owner: string): Record<string, unknown> {
  if (slot.anyOf) return { anyOf: slot.anyOf.map(child => slotShape(child, owner)) };
  if (slot.type === 'object' && slot.fields) {
    const fields: Record<string, Record<string, unknown>> = Object.fromEntries(recognitionSlotLayout(slot).map(({ key, members, indexed, required }) => {
      if (!indexed) {
        return [key, { ...slotShape(members[0]!.schema, owner), required }];
      }
      const slots = members.map(field => slotShape(field.schema, owner));
      const shape = slots.every(item => JSON.stringify(item) === JSON.stringify(slots[0])) ?
        { items: slots[0] } : { prefixItems: slots };
      return [key, { type: 'list', length: slots.length, ...shape, required }];
    }));
    for (const adapter of registry.semanticBindingAdapters) {
      if (adapter.owner !== owner) continue;
      const step = fields[adapter.legacyStep], fact = fields[adapter.legacyFact];
      if (!step && !fact) continue;
      if (!step || !fact || !Array.isArray(fact.values)) throw new Error('ANALYZER_REGISTRY_INCOMPLETE_REFERENCE_ADAPTER');
      delete fields[adapter.legacyStep];
      delete fields[adapter.legacyFact];
      const allowedOutputs = Object.values(registry.structuredOutputs).flat()
        .filter(output => (fact.values as unknown[]).includes(output.fact)).map(output => output.key).sort();
      fields[adapter.sourceKey] = { type: 'ref', outputType: adapter.outputType, allowedOutputs, required: true };
    }
    return { type: 'object', fields };
  }
  const bounds = Object.fromEntries(limits.filter(key => Object.hasOwn(slot.runtimeConstraints ?? {}, key))
    .map(key => [key, slot.runtimeConstraints![key]]));
  if (slot.type === 'list' && slot.items) return { type: 'list', items: slotShape(slot.items, owner), ...bounds };
  if (slot.type === 'explicit_null') return { type: 'source_literal', meaning: 'explicit absence only; use original wording, not null' };
  const description = Object.fromEntries(slotDescription.filter(key => Object.hasOwn(slot, key))
    .map(key => [key, slot[key as keyof RegistrySlot]]));
  return slot.type === 'integer' || slot.type === 'text' ? { ...description, ...bounds } : description;
}

function makeLeafProjection() {
  const result = new Map<string, Projected>();
  const variants = (owner: string) => registry.owners[owner]!.variants.map(row => slotShape(row.input, owner));
  for (const [owner, leaf] of Object.entries(registry.owners)) {
    const { action, subject, operation } = leaf.semanticDispatch;
    const outputs = Object.values(leaf.outputs).flatMap(({ wireKey, binding }) =>
      binding ? [{ key: wireKey, unit: binding.unit, role: binding.role, reference: 'conditional' }] : []);
    result.set('calc:' + owner, {
      signatures: [{ action, subject, operation }],
      inputVariants: variants(owner),
      outputs: [...outputs, ...(registry.structuredOutputs[owner] ?? []).map(({ fact: _fact, authority: _authority, ...rest }) => rest)],
    });
  }
  for (const [id, family] of Object.entries(registry.canonicalFamilies)) {
    if (id === 'specialized' || !family.signatures || family.modelExposure === false) continue;
    const doc = { ...pick(family, familyDescription), signatures: family.signatures };
    result.set('family:' + id, {
      ...doc,
      ...(family.recipeOwner ? { inputVariants: variants(family.recipeOwner) } : {}),
      ...(family.slots ? { slots: Object.fromEntries(Object.entries(family.slots)
        .filter(([, slot]) => slot.exposure !== 'legacy_alias_only')) } : {}),
    });
  }
  for (const [id, mode] of Object.entries(registry.specializedModes)) {
    result.set('specialized:' + id, { signatures: [mode.signature], ...pick(mode, specialDescription) });
  }
  return result;
}

function referenceOutputs(value: unknown): string[] {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap(referenceOutputs);
  const node = value as { allowedOutputs?: readonly string[] };
  return [...(node.allowedOutputs ?? []), ...Object.values(node).flatMap(referenceOutputs)];
}

const leafProjection = makeLeafProjection();
const outputProducers = new Map<string, Set<string>>();
for (const [candidate, shape] of leafProjection) {
  for (const output of shape.outputs ?? []) {
    if (!outputProducers.has(output.key)) outputProducers.set(output.key, new Set());
    outputProducers.get(output.key)!.add(candidate);
  }
}
const directDependencies = new Map([...leafProjection].map(([key, shape]) =>
  [key, new Set(referenceOutputs(shape).flatMap(output => [...(outputProducers.get(output) ?? [])]))]));

/** Issued in an authorized request scope. Neither completeness nor context is a model input. */
export type RecognitionProjectionBasis = Readonly<{
  requestId: string;
  sourceDigest: string;
  basisDigest: string;
  contextDigest: string;
}>;
const issuer = Symbol('RecognitionProjection');
export type RecognitionProjection = Readonly<RecognitionProjectionBasis & {
  [issuer]: true;
  registryHash: string;
  payload: string;
  payloadDigest: string;
  leafCandidates: readonly string[];
  allowedCases: Readonly<Record<string, readonly string[]>>;
}>;
type ProjectionResult =
  | { status: 'projection_ready'; projection: RecognitionProjection }
  | { status: 'unknown_candidate' }
  | { status: 'projection_limit'; bytes: number };

export function projectRecognition(
  proof: Readonly<{ candidates: readonly string[]; complete: boolean }>,
  basis: RecognitionProjectionBasis,
  context: JsonValue,
  maxBytes: number,
): ProjectionResult {
  if (recognitionDigest(context) !== basis.contextDigest) {
    throw new TypeError('ANALYZER_PROJECTION_MISMATCH');
  }
  const requested = new Set<string>();
  for (const candidate of proof.candidates) {
    const id = candidate.startsWith('calc:') ? candidate.slice(5) : '';
    const family = Object.hasOwn(registry.modelOperationFamilies, id) ? registry.modelOperationFamilies[id] : undefined;
    if (family) family.cases.forEach(entry => requested.add('calc:' + entry.owner));
    else if (leafProjection.has(candidate)) requested.add(candidate);
    else return { status: 'unknown_candidate' };
  }
  const closure = proof.complete && requested.size ? requested : new Set(leafProjection.keys());
  for (const key of closure) {
    for (const dependency of directDependencies.get(key)!) closure.add(dependency);
  }
  const leaves = [...closure].sort();
  const shapes = new Map<string, Projected>();
  const cases = new Map<string, OperationCase[]>();
  for (const leaf of leaves) {
    const owner = leaf.startsWith('calc:') ? leaf.slice(5) : '';
    const family = ownerFamilies.get(owner);
    if (!family) {
      shapes.set(leaf, leafProjection.get(leaf)!);
      continue;
    }
    const key = 'calc:' + family;
    const descriptor = registry.modelOperationFamilies[family]!;
    if (!cases.has(key)) {
      cases.set(key, []);
      shapes.set(key, { signatures: [descriptor.signature] });
    }
    cases.get(key)!.push(descriptor.cases.find(entry => entry.owner === owner)!);
  }
  for (const [key, entries] of cases) {
    const shape = shapes.get(key)!;
    const projectCase = (entry: OperationCase) => {
      const { inputVariants, outputs } = leafProjection.get('calc:' + entry.owner)!;
      return { inputVariants, outputs };
    };
    const [only] = entries;
    shapes.set(key, entries.length === 1 ? { ...shape, ...projectCase(only!) } : {
      ...shape, cases: entries.map(entry => ({ meaning: entry.meaning, ...projectCase(entry) })),
    });
  }
  const computeBySubject = new Map<string, string[]>();
  const other: (string | null)[][] = [];
  for (const [key, shape] of shapes) {
    for (const { action, subject, operation } of shape.signatures) {
      if (key.startsWith('calc:')) {
        if (!computeBySubject.has(subject)) computeBySubject.set(subject, []);
        computeBySubject.get(subject)!.push(operation!);
      } else {
        other.push([action, subject, operation ?? null]);
      }
    }
  }
  const payload = JSON.stringify({
    index: { computeBySubject: Object.fromEntries(computeBySubject), otherColumns: ['action', 'subject', 'operation'], other },
    signatures: Object.fromEntries(shapes),
    notExposed: ['individual_bank_offer_lookup', 'public_bank_scenario', 'unregistered_effects'],
  });
  const bytes = Buffer.byteLength(payload, 'utf8');
  if (!Number.isSafeInteger(maxBytes) || bytes > Math.min(maxBytes, recognitionWire.bytePolicy.semanticMaxRequestBytes)) {
    return { status: 'projection_limit', bytes };
  }
  const projection = {
    ...basis,
    registryHash: recognitionWire.registryHash,
    payload,
    payloadDigest: createHash('sha256').update(payload).digest('hex'),
    leafCandidates: Object.freeze(leaves),
    allowedCases: Object.freeze(Object.fromEntries([...cases].map(([key, entries]) =>
      [key, Object.freeze(entries.map(entry => entry.owner))]))),
  };
  Object.defineProperty(projection, issuer, { value: true });
  return { status: 'projection_ready', projection: Object.freeze(projection) as RecognitionProjection };
}

export function verifyRecognitionProjection(projection: RecognitionProjection, basis: RecognitionProjectionBasis): void {
  if (projection[issuer] !== true || projection.registryHash !== recognitionWire.registryHash ||
      projection.requestId !== basis.requestId || projection.sourceDigest !== basis.sourceDigest ||
      projection.basisDigest !== basis.basisDigest || projection.contextDigest !== basis.contextDigest) {
    throw new TypeError('ANALYZER_PROJECTION_MISMATCH');
  }
}

export function lookupRecognitionFamily(signature: Signature): Family | 'hidden' | undefined {
  const key = signatureKey(signature);
  if (hiddenLeafSignatures.has(key)) return 'hidden';
  const family = bySignature.get(key);
  return family ? registry.modelOperationFamilies[family] : undefined;
}

export function recognitionLeafSignature(owner: string): Signature {
  const { action, subject, operation } = registry.owners[owner]!.semanticDispatch;
  return { action, subject, operation };
}

export function recognitionCalculatorDescriptors() {
  return Object.entries(registry.owners);
}

export const recognitionResultKey = registry.executionPolicy.internalResultOutput;

export function recognitionExecutionKey(signature: Signature): string {
  return ['exec', signature.action, signature.subject, signature.operation ?? '-'].join(':');
}

export function recognitionExecutionDescriptors() {
  const calculators = Object.entries(registry.owners).map(([owner, leaf]) => {
    const structured = registry.structuredOutputs[owner] ?? [];
    const keys = new Set(structured.map(output => output.key));
    const outputs = Object.values(leaf.outputs).filter(output => !keys.has(output.wireKey)).map(output => ({
      key: output.wireKey, type: output.binding?.unit ?? 'display_value', role: output.binding?.role ?? null,
      reference: output.binding !== null,
    }));
    return { owner, signature: leaf.semanticDispatch, adapter: 'calculator', outputs: [...outputs, ...structured], internal: false };
  });
  const families = Object.entries(registry.canonicalFamilies).flatMap(([owner, family]) =>
    owner === 'specialized' || !family.signatures ? [] : family.signatures.map(signature => ({
      owner, signature, adapter: typeof family.runtimeAdapter === 'string' ? family.runtimeAdapter : owner,
      outputs: family.outputs ?? [], internal: false,
    })));
  const specialized = Object.entries(registry.specializedModes).map(([owner, mode]) => ({
    owner, signature: mode.signature, adapter: String(mode.legacyOwner), outputs: mode.outputs ?? [], internal: false,
  }));
  const internal = Object.entries(registry.executionPolicy.internalDescriptors).map(([owner, descriptor]) => ({
    owner, signature: descriptor.signature, adapter: descriptor.runtimeAdapter, outputs: descriptor.outputs, internal: true,
  }));
  return [...calculators, ...families, ...specialized, ...internal];
}

export function recognitionFamilyForOwner(owner: string): Family | undefined {
  const id = ownerFamilies.get(owner);
  return id ? registry.modelOperationFamilies[id] : undefined;
}

export function recognitionOutputTransition(from: string, to: string, key: string): string | null {
  if (from === to) {
    const leaf = Object.hasOwn(registry.owners, to) ? registry.owners[to] : undefined;
    return Object.values(leaf?.outputs ?? {}).some(output => output.binding && output.wireKey === key) ? key : null;
  }
  const family = recognitionFamilyForOwner(from);
  if (!family || recognitionFamilyForOwner(to) !== family) return null;
  const matches = Object.values(family.outputConcepts).filter(map => map[from] === key && map[to]);
  return matches.length === 1 ? matches[0]![to]! : null;
}
