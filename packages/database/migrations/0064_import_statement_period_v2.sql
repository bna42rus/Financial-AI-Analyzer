-- Preserve v1 checks and add a separate v2 capability marker.
-- Only a tenant-local account ID is persisted, never the header alias.
ALTER TABLE finance.ingestion_file
 ADD COLUMN statement_account_id uuid,
 ADD CONSTRAINT ingestion_statement_account_fk FOREIGN KEY(user_id,statement_account_id)
 REFERENCES finance.account(user_id,id) ON DELETE SET NULL(statement_account_id);
ALTER TABLE finance.ingestion_file DROP CONSTRAINT ingestion_statement_period;
ALTER TABLE finance.ingestion_file ADD CONSTRAINT ingestion_statement_period CHECK(
 (statement_from IS NULL AND statement_through IS NULL AND statement_basis IS NULL AND statement_declared_rows IS NULL AND NOT statement_rows_reconciled AND statement_account_id IS NULL)
 OR (statement_from IS NOT NULL AND statement_through IS NOT NULL AND statement_from<=statement_through
 AND statement_basis IS NOT NULL AND statement_basis IN ('operation','posted','unspecified')
 AND (statement_declared_rows IS NULL OR statement_declared_rows BETWEEN 0 AND 1000)
 AND NOT blocked AND (NOT statement_rows_reconciled OR
 (statement_basis IN ('operation','posted') AND statement_declared_rows IS NOT NULL AND statement_declared_rows=rows_found))));
ALTER TABLE finance.ingestion_file ADD CONSTRAINT ingestion_statement_period_v2 CHECK(
 statement_account_id IS NULL OR (statement_from IS NOT NULL AND rows_found=0 AND statement_declared_rows IS NOT NULL AND statement_declared_rows=0 AND statement_basis IN ('operation','posted')));
