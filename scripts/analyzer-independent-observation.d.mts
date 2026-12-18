export const independentEvidenceKeys:readonly [
 'request','routing','semantic','plan','context','execution','selectionCoverage',
 'visibleResponse','effects','stageJournal','externalSource','fault',
];
type EvidenceKey=typeof independentEvidenceKeys[number];
type Pointer=Readonly<{path:string;sha256:string}>;
type Freeze=Readonly<{targetSha:string;frozenManifestSha256:string}>;
type TurnKey=Readonly<{turnId:string;scenarioId:string;fixtureId:string}>;
type CapturedTurn=TurnKey&Readonly<{
 /** A distinct trace ID for each attempt, including replay. Preserve the HTTP ID in request evidence. */
 requestId:string;
 paidCalls:0;
 financialBeforeHash:string|null;
 financialAfterHash:string|null;
 /** Actual JSON snapshots of observed stages. Omit unobserved evidence. */
 evidence:Partial<Readonly<Record<EvidenceKey,unknown>>>;
}>;
export function createIndependentObservationCapture(config:Freeze&{outputDirectory:string}):Readonly<{
 record(turn:CapturedTurn):Pointer;
 finish():Pointer;
}>;
export function verifyIndependentObservationCapture(config:Freeze&{
 outputDirectory:string;indexSha256:string;expectedTurns:readonly TurnKey[];
}):Freeze&{
 version:'cashneuro-independent-offline-index/1';
 indexSha256:string;
 status:'INCOMPLETE'|'CAPTURED_NOT_GRADED';
 admission:'BLOCKED';
 observedTurns:number;
 expectedTurns:number;
 missingTurns:string[];
 unavailable:Array<{turnId:string;missing:Array<EvidenceKey|'financialBeforeHash'|'financialAfterHash'>}>;
};
