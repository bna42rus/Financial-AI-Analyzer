export function publicNativeBrowserOriginal(id: unknown): id is string;
export function localRecognitionPostgres(value: unknown): boolean;
export function parseRecognitionOfflineArguments(args: string[]): {
  filename: string;
  dataset: 'standard_ledger' | 'credit_ledger' | 'goal_history' | 'empty_workspace';
  cases: string[];
  replayDirectory?: string;
  browserThrough?: true;
};
