import { createHash } from 'node:crypto';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import type { YandexCatalogNameEvidence } from './yandex-runtime.ts';
import { extractRecognitionEvidence } from './analyzer-recognition-extraction.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';

type Role = 'account' | 'category' | 'subcategory' | 'counterparty';
type Span = Readonly<{ start: number; end: number }>;
type Entity = { id: string; name: string; role: Role; exactName: boolean; parentId?: string };
type Pin = Readonly<{ scope: TaskScope; requestId: string; dataRevision: string; accessRevision: string }>;
type Mention = Readonly<{ role: Role; anchor: Span; name: Span; quote: Span }> & (
  | Readonly<{ status: 'bound_name'; entityId: string; parentId?: string }>
  | Readonly<{ status: 'unresolved_name' | 'ambiguous_name' }>
);
const roles = new Set<string>(['account', 'category', 'subcategory', 'counterparty']);

/**
 * Source-side witness for a narrow grammar: an explicit registered role/field
 * followed by a single quoted, exact, visible canonical name. This is not a
 * task, an assertion of positive filter polarity, a write permit, or a full
 * search of transaction text and import identifiers. Never accepts model IDs.
 * Only call with the original text and the store-owned, revision-guarded
 * catalog; the compiler still has to reauthorize the selected ID.
 */
export function bindRecognitionCatalogNames(original: string, pin: Pin, source: YandexCatalogNameEvidence, budget: RecognitionWorkBudget) {
  const { catalog, exactNames } = source;
  const basisDigest = recognitionDigest(pin);
  const sourceDigest = createHash('sha256').update(JSON.stringify(original)).digest('hex');
  const frame = { sourceDigest, basisDigest, domain: 'canonical_catalog_name' as const };
  const failed = (reason: string) => freezeRecognitionValue({ ...frame, scanComplete: false as const,
    reason, mentions: [] as readonly Mention[] });
  if (!pin.requestId || !pin.scope.ownerId || !pin.scope.chatId || !pin.scope.chatEpoch ||
      !pin.scope.generation || !pin.dataRevision || !pin.accessRevision) return failed('basis_missing');
  try {
    const entities: Entity[] = [];
    const rows = new Map<string, Map<string, Entity>>();
    function add(role: Role, id: string, name: string, exactName: boolean, parentId?: string) {
      budget.tick(1 + name.length);
      let names = rows.get(role);
      if (!names) { names = new Map(); rows.set(role, names); }
      if (!id || !name || names.has(id)) return false;
      const entity = { role, id, name, exactName, ...(parentId ? { parentId } : {}) };
      entities.push(entity); names.set(id, entity); return true;
    }
    for (const row of catalog.accounts) if (!add('account', row.id, row.name, exactNames.accounts.has(row.id))) return failed('catalog_invalid');
    for (const row of catalog.counterparties) if (!add('counterparty', row.id, row.name, exactNames.counterparties.has(row.id))) return failed('catalog_invalid');
    for (const row of catalog.categories) if (!add(row.parentId === null ? 'category' : 'subcategory',
      row.id, row.name, exactNames.categories.has(row.id), row.parentId ?? undefined)) return failed('catalog_invalid');

    const extraction = extractRecognitionEvidence(original, { basisDigest, entities, complete: true }, basisDigest, budget);
    if (extraction.incomplete.length) return failed(extraction.incomplete[0]!);
    const labels = new Map<number, Map<string, Span>>();
    const names = new Map<number, typeof extraction.lexical[number][]>();
    // A role word overlapping an authorized, unquoted name can itself be
    // part of that name. Coverage must not promote it to a role anchor.
    const occupied = new Int32Array(original.length + 1);
    for (const hit of extraction.lexical) {
      budget.tick();
      if (hit.kind === 'entity' && hit.quoted) {
        const bucket = names.get(hit.start);
        if (bucket) bucket.push(hit); else names.set(hit.start, [hit]);
      } else if (hit.kind === 'entity' && !hit.quoted) {
        occupied[hit.start]!++; occupied[hit.end]!--;
      } else if (!hit.quoted && (hit.kind === 'role' || hit.kind === 'field')) {
        let group = labels.get(hit.end);
        if (!group) { group = new Map(); labels.set(hit.end, group); }
        const previous = group.get(hit.key);
        if (!previous || hit.start < previous.start) group.set(hit.key, { start: hit.start, end: hit.end });
      }
    }
    let depth = 0, count = 0;
    for (let i = 0; i < original.length; i++) {
      budget.tick(); depth += occupied[i]!; count += Number(depth > 0); occupied[i] = count;
    }
    const mentions: Mention[] = [];
    let outerEnd = 0;
    for (const token of extraction.syntax) {
      budget.tick();
      if (token.kind !== 'quote' || token.start < outerEnd) continue;
      outerEnd = token.end;
      let boundary = token.start;
      while (boundary && /[ \t\u00a0\u202f]/u.test(original[boundary - 1]!)) { budget.tick(); boundary--; }
      if (boundary === token.start) continue;
      const label = labels.get(boundary);
      // A raw dictionary collision is not independent proof of a role.
      if (label?.size !== 1) continue;
      const [key, anchor] = label.entries().next().value!;
      if (!roles.has(key) || occupied[anchor.end - 1]! !== (anchor.start ? occupied[anchor.start - 1]! : 0)) continue;
      const role = key as Role, name = { start: token.start + 1, end: token.end - 1 };
      const quote = { start: token.start, end: token.end };
      const targets = new Set<string>();
      for (const hit of names.get(name.start) ?? []) {
        budget.tick();
        if (hit.end === name.end && hit.key === role && hit.entityRef) targets.add(hit.entityRef);
      }
      const rawName = original.slice(name.start, name.end);
      const unique = targets.size === 1 ? rows.get(role)?.get(targets.values().next().value!) : undefined;
      // Normalization is for searching. A folded near-match alone cannot bind
      // an ID. Do not select the exact-spelling row out of a folded collision.
      if (unique?.exactName && unique.name === rawName && (!unique.parentId || rows.get('category')?.has(unique.parentId))) {
        mentions.push({ role, anchor, quote, name, status: 'bound_name', entityId: unique.id,
          ...(unique.parentId ? { parentId: unique.parentId } : {}) });
      } else mentions.push({ role, anchor, quote, name, status: targets.size > 1 ? 'ambiguous_name' : 'unresolved_name' });
    }
    return freezeRecognitionValue({ ...frame, scanComplete: true as const, mentions });
  } catch (error) {
    if (error instanceof RecognitionWorkLimit) return failed('work_limit');
    throw error;
  }
}
