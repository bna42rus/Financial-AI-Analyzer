export type PublicBrowserThroughProfile='desktop'|'mobile';
export const publicNativeMobileCustomer: Readonly<{
  descriptor: 'iPhone 13'; viewportWidth: 390; viewportHeight: 664; screenWidth: 390; screenHeight: 844;
  devicePixelRatio: 3; touch: true; coarsePointer: true;
}>;
export function matchesPublicBrowserThroughProfile(browser: unknown, profile: PublicBrowserThroughProfile): boolean;
export function publicNativeBrowserOriginal(id: unknown): id is string;
export function localRecognitionPostgres(value: unknown): boolean;
export function parseRecognitionOfflineArguments(args: string[]): {
  filename: string;
  dataset: 'standard_ledger' | 'credit_ledger' | 'goal_history' | 'empty_workspace';
  cases: string[];
  replayDirectory?: string;
  browserThrough?: true;
  browserProfile?: PublicBrowserThroughProfile;
};
