/** R35, R40 and R41 consume server proof facts. No model confidence or route hint. */
export type RecognitionFacts = Readonly<{
  technical?: boolean;
  origin: 'local' | 'model';
  access: 'allowed' | 'denied' | 'unknown';
  accessAttempted?: boolean;
  modelAttempted?: boolean;
  modelPermitted?: boolean;
  sourceIntact?: boolean;
  budgetAvailable?: boolean;
  proofPossible?: boolean;
  schemaOK?: boolean;
  proof: 'true' | 'false' | 'unknown' | 'model_only';
  repairAvailable?: boolean;
  repairUsed?: boolean;
  affectedIntent?: boolean;
  materialGap?: boolean;
  noSourceOrPolicy?: boolean;
  requestedUnknown?: boolean;
  userCanResolve?: boolean;
  catalogComplete?: boolean;
  representable?: 'true' | 'false' | 'unknown';
  needsData?: boolean;
  unknownHard?: boolean;
  uncoveredHard?: boolean;
  effect?: boolean;
  commandIndependent?: boolean;
  hardChecks?: readonly ('pass' | 'fail' | 'unknown')[];
  action?: string;
}>;
export type RecognitionDecision = 'technical_block' | 'reject_access' | 'resolve_access' | 'model_once' | 'unresolved' |
  'repair_once' | 'check_catalog' | 'clarify' | 'unsupported_structure' | 'ready_needs_data' |
  'semantic_ready' | 'interpreted_needs_compilation';

export function decideRecognition(facts: RecognitionFacts): RecognitionDecision {
  if (facts.technical || (facts.origin !== 'local' && facts.origin !== 'model')) return 'technical_block';
  if (facts.access === 'denied') return 'reject_access';
  if (facts.access !== 'allowed') return facts.accessAttempted ? 'technical_block' : 'resolve_access';
  const mayAskModel = !facts.modelAttempted && facts.modelPermitted && facts.sourceIntact && facts.budgetAvailable && facts.proofPossible;
  const model = () => mayAskModel ? 'model_once' : 'unresolved';
  if (!facts.schemaOK) return facts.origin === 'local' ? model() : 'unresolved';
  if (facts.proof === 'false') {
    if (facts.repairAvailable && !facts.repairUsed) return 'repair_once';
    return facts.origin === 'local' ? model() : 'unresolved';
  }
  const ask = facts.affectedIntent && facts.materialGap && facts.noSourceOrPolicy &&
    facts.requestedUnknown === false && facts.userCanResolve;
  if (ask && (facts.proof === 'true' || facts.proof === 'unknown')) {
    if (!facts.catalogComplete) return 'check_catalog';
    if (facts.representable === 'true') return 'clarify';
  }
  if (facts.origin === 'local' && facts.proof !== 'true') return model();
  if (facts.origin === 'model' && facts.proof === 'unknown') return 'unresolved';
  if (!facts.catalogComplete) return 'check_catalog';
  if (facts.representable === 'false') return facts.proof === 'true' ? 'unsupported_structure' : 'unresolved';
  if (facts.representable !== 'true') return 'unresolved';
  if (facts.proof === 'model_only') {
    const hard = facts.hardChecks?.length === 9 && facts.hardChecks.every(check => check === 'pass');
    return facts.origin === 'model' && !ask && !facts.materialGap && !facts.unknownHard && !facts.effect && !facts.uncoveredHard &&
      hard && ['read', 'compute', 'explain'].includes(facts.action ?? '') ?
      facts.needsData ? 'ready_needs_data' : 'interpreted_needs_compilation' : 'unresolved';
  }
  if (facts.proof !== 'true') return 'unresolved';
  if (ask) return 'clarify';
  if (facts.materialGap) return facts.needsData ? 'ready_needs_data' : 'unresolved';
  return facts.needsData ? 'ready_needs_data' : 'semantic_ready';
}
