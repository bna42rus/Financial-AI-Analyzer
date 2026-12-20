export type PublicBrowserThroughProfile='desktop'|'mobile';
export const publicNativeMobileCustomer: Readonly<{
  descriptor: 'iPhone 13'; viewportWidth: 390; viewportHeight: 664; screenWidth: 390; screenHeight: 844;
  devicePixelRatio: 3; touch: true; coarsePointer: true;
}>;
export function matchesPublicBrowserThroughProfile(browser: unknown, profile: PublicBrowserThroughProfile): boolean;
export const publicIsolatedRefreshCase:'standard-ledger-isolated-read-refresh/revision-preserve-bank';
export const publicCashBrowserFirstTurnCase:'empty-finance-deep-variants/cash-plan-and-shortage-baseline';
export function publicBrowserThroughCase(id: unknown, profile: PublicBrowserThroughProfile, firstTurnOnly?: boolean): boolean;
export function matchesPublicBrowserThroughSlice(report: unknown, firstTurnOnly?: boolean): boolean;
export function publicNativeBrowserOriginal(id: unknown): id is string;
export function localRecognitionPostgres(value: unknown): boolean;
export function parseRecognitionOfflineArguments(args: string[]): {
  filename: string;
  dataset: 'standard_ledger' | 'credit_ledger' | 'goal_history' | 'empty_workspace';
  cases: string[];
  replayDirectory?: string;
  browserThrough?: true;
  browserProfile?: PublicBrowserThroughProfile;
  firstTurnOnly?: true;
  isolatedBankRefresh?: true;
  ownedOutputDiagnostic?: true;
  gapDiagnostic?: true;
};
export function withPinned10AInputs<T>(filename:string, callback:(publicDirectory:string, privateRoot:string)=>T):T;
export function matchesPublicOwnedOutputDiagnostic(report:unknown,sha:string,tree:string,cases:readonly string[]):boolean;
