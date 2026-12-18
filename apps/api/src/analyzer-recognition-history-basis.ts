import { recognitionRegistryCompatible, recognitionWire } from './analyzer-recognition-wire.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { profileCalendar } from '../../../packages/analyzer/src/assistant-plan.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';

type HistoryMode = 'view' | 'frozen_ref' | 'reuse' | 'edit';

/** C01 identity, never from a wire task or model-supplied reference. This
 * shape is not a storage format. Its adapter is responsible for authenticating
 * the existing persisted record before passing its actual metadata through. */
type HistoryBasis = Readonly<{
  scope: Readonly<TaskScope>;
  scopeKey: string;
  accessRevision: string;
  erasureRevision: string;
  registryVersion: string;
  registryHash: string;
  policyVersion: string;
  zone: string;
  dataRevision: string;
  asOf: string;
  now: string;
}>;

function row(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

const scopeFields = ['ownerId', 'chatId', 'chatEpoch', 'generation'] as const;
const basisFields = ['scopeKey', 'accessRevision', 'erasureRevision', 'registryVersion', 'registryHash',
  'policyVersion', 'zone', 'dataRevision', 'asOf', 'now'] as const;
function nonempty(r: Record<string, unknown>, key: string) {
  return Object.hasOwn(r, key) && typeof r[key] === 'string' && r[key].length > 0;
}
function hasBasis(value: unknown): value is HistoryBasis {
  if (!row(value) || !Object.hasOwn(value, 'scope') || !row(value.scope)) return false;
  const scope = value.scope;
  return scopeFields.every(key => nonempty(scope, key)) && basisFields.every(key => nonempty(value, key));
}

const blocked = <R extends string>(reason: R) => ({ status: 'blocked' as const, reason });

/** C06, called after the actor's current access and the exact stored record
 * have been checked. The direction ends at the *active* registry; a valid
 * hash does not prove a task, old output, or source receipt. These metadata
 * checks produce no alias, change, restored graph, financial fact, or Ref. */
export function checkRecognitionHistoryBasis(saved: unknown, current: unknown, mode: HistoryMode) {
  if (!hasBasis(current) || current.registryVersion !== recognitionWire.registry.version ||
      current.registryHash !== recognitionWire.registryHash) return blocked('history_unavailable');
  if (!hasBasis(saved)) return blocked('history_unavailable');
  if (scopeFields.some(key => saved.scope[key] !== current.scope[key]) || saved.scopeKey !== current.scopeKey ||
      saved.accessRevision !== current.accessRevision || saved.erasureRevision !== current.erasureRevision) return blocked('history_unavailable');
  if (!recognitionRegistryCompatible(saved)) return blocked('history_registry_incompatible');
  if ((mode === 'reuse' || mode === 'edit') &&
      (saved.policyVersion !== current.policyVersion || saved.zone !== current.zone)) return blocked('history_recipe_basis_changed');
  if (!['view', 'frozen_ref', 'reuse', 'edit'].includes(mode)) return blocked('history_unavailable');
  try {
    for (const basis of [saved, current]) {
      dateFact({ precision: 'instant', instant: basis.asOf });
      dateFact({ precision: 'instant', instant: basis.now });
      profileCalendar(new Date(basis.asOf), basis.zone);
      if (Date.parse(basis.asOf) > Date.parse(basis.now)) return blocked('history_unavailable');
    }
    // "asOf" is the sampled data timestamp, not the date of the current
    // request. A valid old view may be newer than the live data watermark.
    if (Date.parse(saved.asOf) > Date.parse(current.now)) return blocked('history_unavailable');
  } catch {
    return blocked('history_unavailable');
  }
  return {
    status: 'compatible_basis_only' as const,
    presentationBasis: Object.freeze({ asOf: saved.asOf, zone: saved.zone, dataRevision: saved.dataRevision,
      registryVersion: saved.registryVersion }),
    dataRevisionChanged: saved.dataRevision !== current.dataRevision,
  };
}
