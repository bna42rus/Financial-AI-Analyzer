import {strict as assert} from 'node:assert';
import {createHmac,randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {acceptAccount,financeView,importEpoch} from '../src/finance.ts';
import type {readRecognitionCalendarSnapshots} from '../src/analyzer-recognition-ledger-window.ts';
import type {openOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {statementCalendarReceiptVersion,statementSourceRowsDigest} from '../src/analyzer-statement-calendar-proof.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';

/** The source archive in these legacy synthetic checks is explicitly approved
 * for T-Bank only. Two distinct accounts must both belong to that same bank;
 * the independent two-bank registry has a separate fixture for two profiles.
 * No canonical S-A account, row or acceptance expectation is modified. */
export async function seedTwoSyntheticSameBankAccounts(db:PoolClient,owner:string){
 const ws=await financeView(db,owner);assert.equal(ws.accounts.length,0);
 const epoch=importEpoch(ws);
 for(const name of ['Основной учебный счёт','Дополнительный учебный счёт'])
  await acceptAccount(db,owner,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:name});
}
type Seed=Readonly<{fileId:string;accountId:string;from:string;through:string;rows:readonly unknown[]}>;
const artificialWindows=new Set([
 // Separate synthetic statement fixture for the stock multi-month comparison;
 // neither this declaration nor its synthetic verifier is used by production.
 '2024-01-01/2024-02-29',
 '2024-01-01/2024-01-31','2024-03-01/2024-03-31',
 '2024-03-01/2024-03-10','2024-03-11/2024-03-31','2024-03-01/2024-03-18','2024-03-14/2024-03-31',
]);
/** Independent offline expectation for the chosen synthetic example only.
 * Existing receipt formatter, no reading or authenticating bank documents. */
export async function recordIndependentSyntheticArchive(db:Pool,basis:{owner:string;generation:string},seeds:readonly Seed[],
 snaps:Awaited<ReturnType<typeof readRecognitionCalendarSnapshots>>,approval:Parameters<typeof openOperatorStatementArchive>[0],key:Uint8Array,evidence:string){
 for(const seed of seeds){
  assert.ok(artificialWindows.has(seed.from+'/'+seed.through),'only the independently authored synthetic fixture windows');
  assert.equal(approval.sourceZone,'Europe/Moscow');
  const snapshot=snaps.get(seed.fileId)!;assert.ok(snapshot);assert.equal(snapshot.statement.accountId,seed.accountId);
  assert.equal(snapshot.statement.from,seed.from);assert.equal(snapshot.statement.through,seed.through);
  assert.equal(snapshot.statement.declaredRows,seed.rows.length);
  const sourceRowsDigest=statementSourceRowsDigest(seed.rows,seed.accountId);assert.ok(sourceRowsDigest);
  assert.equal(sourceRowsDigest,statementSourceRowsDigest(snapshot.liveRows,seed.accountId));
  const windowStart=new Date(Date.parse(seed.from+'T00:00:00.000Z')-3*3600_000).toISOString();
  const windowEndExclusive=new Date(Date.parse(seed.through+'T00:00:00.000Z')+21*3600_000).toISOString();
  const d={...snapshot.statement,version:statementCalendarReceiptVersion,profileId:approval.profileId,profileHash:approval.hash,keyId:approval.keyId,
   authority:approval.authority,sourceZone:approval.sourceZone,tzdb:approval.tzdb,windowStart,
   windowEndExclusive,closedAt:windowEndExclusive,sourceRowsDigest};
  const mac=createHmac('sha256',key).update('cashneuro-statement-declared-calendar/2\0').update(canonicalFinancial(d)).digest('hex');
  await db.query(`INSERT INTO finance.statement_source_attestation(user_id,generation,batch_id,file_id,account_id,archive_version,
   verifier_id,verification_digest,profile_id,profile_hash,key_id,authority,basis,from_day,through_day,declared_rows,source_state_digest,
   source_rows_digest,source_zone,tzdb,window_start,window_end_exclusive,closed_at,receipt_mac)
   VALUES($1,$2,$3,$4,$5,1,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
   [basis.owner,basis.generation,d.batchId,d.fileId,d.accountId,approval.verifierId,evidence,d.profileId,d.profileHash,d.keyId,d.authority,d.basis,d.from,d.through,
    d.declaredRows,d.sourceStateDigest,d.sourceRowsDigest,approval.sourceZone,d.tzdb,d.windowStart,d.windowEndExclusive,d.closedAt,mac]);
 }
}
