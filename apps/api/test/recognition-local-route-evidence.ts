import type { RecognitionCoordinatorTrace } from '../src/analyzer-recognition-turn.ts';

type LocalRouteInput = Readonly<{
  requestId: string;
  timing: RecognitionCoordinatorTrace;
  // Measured at the HTTP observation boundary, not the coordinator clock.
  durationMs: number;
  observedCallReceipts: number;
  observedReservations: number;
}>;

// Call only after a staged, immutable HTTP observation has been joined to
// its real committed answer, Semantic, Plan and stored commercial journal.
// This is the *local* subset of 10A route evidence, not an acceptance grade.
export function localRecognitionRouteTrace(input: LocalRouteInput) {
  const { requestId, timing, durationMs, observedCallReceipts, observedReservations } = input;
  if (!requestId || !Number.isFinite(durationMs) || durationMs < 0 ||
      observedCallReceipts !== 0 || observedReservations !== 0 ||
      timing.sourcePartition !== 'exact_partition' ||
      !Number.isSafeInteger(timing.classifiedBranches) || timing.classifiedBranches < 1) return null;
  let previous = -1;
  const times = new Map<string, number>();
  for (const { stage, elapsedMs } of timing.stages) {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs < previous || elapsedMs > durationMs ||
        times.has(stage) || stage.startsWith('dispatch_') || stage === 'model_verified') return null;
    times.set(stage, elapsedMs);
    previous = elapsedMs;
  }
  if (timing.stages[0]?.stage !== 'claimed' || timing.stages.at(-1)?.stage !== 'committed') return null;
  const startEnd = (a: string, b: string) => {
    const start = times.get(a), end = times.get(b);
    return start === undefined || end === undefined || end < start ? null : end - start;
  };
  const extract = startEnd('extract_started', 'source_extracted');
  const compile = startEnd('compile_started', 'plan_compiled');
  const execute = startEnd('execute_started', 'plan_executed');
  if (extract === null || compile === null || execute === null ||
      times.get('source_extracted')! > times.get('compile_started')! ||
      times.get('plan_compiled')! > times.get('execute_started')!) return null;
  return Object.freeze({
    requestId, path: 'local', localProof: true, dispatches: 0, modelId: null, delivery: 'none',
    tokenIn: 0, tokenOut: 0, costRub: '0', durationMs,
    phaseMs: Object.freeze({ extract, projection: null, provider: null, validate: null,
      context: null, compile, execute, render: null, settle: null }),
    replayOf: null,
  });
}
