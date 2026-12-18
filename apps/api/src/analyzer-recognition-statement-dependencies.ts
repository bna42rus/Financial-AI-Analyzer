import type { PoolClient } from 'pg';
import { uuid } from '../../../packages/finance-core/src/model.ts';
import { HttpError } from './types.ts';

/** Use only with verified, server-owned file lineage, within the store's
 * guarded transaction after inserting the message. An absent migration,
 * erased file or foreign ID must abort that publication, never drop lineage. */
export async function persistRecognitionStatementDependencies(
  db: PoolClient, userId: string, messageId: string, fileIds: readonly string[],
): Promise<void> {
  if (!fileIds.length) return;
  if (fileIds.length > 1000) throw new HttpError(409, 'DEPENDENCY_UNAVAILABLE');
  const ids = [...new Set(fileIds.map(uuid))].sort();
  const inserted = await db.query(
    `WITH eligible AS (
       SELECT f.id FROM finance.ingestion_file f JOIN finance.ingestion_batch b
         ON (b.user_id,b.id)=(f.user_id,f.batch_id)
       WHERE f.user_id=$1 AND f.id=ANY($3::uuid[]) AND NOT f.blocked AND f.cancelled_at IS NULL
         AND b.status IN ('completed','partial')
     )
     INSERT INTO finance.analyzer_statement_dependency(user_id,message_id,file_id)
     SELECT $1,$2,id FROM eligible WHERE (SELECT count(*) FROM eligible)=cardinality($3::uuid[])`,
    [userId, uuid(messageId), ids],
  );
  if (inserted.rowCount !== ids.length) throw new HttpError(409, 'DEPENDENCY_UNAVAILABLE');
}

/** Reread the surviving exact private set inside an authorized publication
 * or replay transaction. This is not authorization and never goes on wire. */
export async function readRecognitionStatementDependencies(
  db: PoolClient, userId: string, messageId: string,
): Promise<readonly string[]> {
  const { rows } = await db.query<{file_id:string}>(
    `SELECT d.file_id FROM finance.analyzer_statement_dependency d
       JOIN finance.ingestion_file f ON (f.user_id,f.id)=(d.user_id,d.file_id)
       JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id)
     WHERE d.user_id=$1 AND d.message_id=$2 AND NOT f.blocked AND f.cancelled_at IS NULL
       AND b.status IN ('completed','partial') ORDER BY d.file_id`,
    [userId, uuid(messageId)],
  );
  return Object.freeze(rows.map(row => row.file_id));
}
