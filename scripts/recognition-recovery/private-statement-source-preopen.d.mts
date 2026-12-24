type Scope=Readonly<{ownerId:string;generation:string;fileId:string}>;
export type StatementSourceRetirement=Scope&(
 Readonly<{kind:'source_file_retired'}>|Readonly<{kind:'source_receipt_retired';receiptDigest:string}>);
type Reader={query:(sql:string,params:[string])=>Promise<{rows:readonly Record<string,unknown>[]} >};
export function readStatementSourceRetirements(db:Reader,events:readonly StatementSourceRetirement[]):Promise<Readonly<{grantsRetired:boolean;receiptsRetired:boolean}>>;
