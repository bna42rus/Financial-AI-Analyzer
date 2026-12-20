type Pin = Readonly<{file: string; matches: boolean}>;
type PackageStatus = 'missing' | 'unreadable' | 'match' | 'mismatch';
export type RecognitionOperatorReport = Readonly<{
  version: 'cashneuro-recognition-operator-preflight/1';
  decision: 'BLOCKED';
  deploymentAuthorized: false;
  deployed: false;
  paidCalls: 0;
  git: Readonly<{revision: string | null; tree: string | null; expectedMatch: boolean; clean: boolean}>;
  package: Readonly<{approvedSha256: string; status: PackageStatus}>;
  contractPins: readonly Pin[];
  bootPins: readonly Pin[];
  legacy: string;
  blockers: readonly string[];
}>;
export function inspectRecognitionCandidate(input: Readonly<{
  expectedSha: string;
  approvedPackage?: string;
  root?: URL;
}>): Promise<RecognitionOperatorReport>;
export function recognitionOperatorReport(input: Readonly<{
  expectedSha: string;
  head: string | null;
  tree: string | null;
  clean: boolean;
  packageStatus: PackageStatus;
  contractPins: readonly Pin[];
  bootPins: readonly Pin[];
}>): RecognitionOperatorReport;
