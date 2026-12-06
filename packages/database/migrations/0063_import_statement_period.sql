-- Optional, finite client-extracted statement metadata. No file/text/account number.
-- All old rows remain unknown. Server reconciliation is not a bank attestation.
ALTER TABLE finance.ingestion_file
 ADD COLUMN statement_from date,
 ADD COLUMN statement_through date,
 ADD COLUMN statement_basis text,
 ADD COLUMN statement_declared_rows integer,
 ADD COLUMN statement_rows_reconciled boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT ingestion_statement_period CHECK(
 (statement_from IS NULL AND statement_through IS NULL AND statement_basis IS NULL AND statement_declared_rows IS NULL AND NOT statement_rows_reconciled)
 OR (statement_from IS NOT NULL AND statement_through IS NOT NULL AND statement_from<=statement_through
 AND statement_basis IS NOT NULL AND statement_basis IN ('operation','unspecified')
 AND (statement_declared_rows IS NULL OR statement_declared_rows BETWEEN 0 AND 1000)
 AND NOT blocked AND (NOT statement_rows_reconciled OR
 (statement_basis='operation' AND statement_declared_rows IS NOT NULL AND statement_declared_rows=rows_found AND rows_found>0))));
CREATE INDEX ingestion_statement_period_lookup ON finance.ingestion_file(user_id,statement_from,statement_through)
 WHERE statement_from IS NOT NULL AND cancelled_at IS NULL;
