-- Optional RUB totals extracted locally. Old files have no totals evidence.
ALTER TABLE finance.ingestion_file
 ADD COLUMN statement_totals_status text,
 ADD COLUMN statement_opening_minor bigint,
 ADD COLUMN statement_closing_minor bigint,
 ADD COLUMN statement_credit_minor bigint,
 ADD COLUMN statement_debit_minor bigint,
 ADD CONSTRAINT ingestion_statement_totals CHECK(
 (statement_totals_status IS NULL AND statement_opening_minor IS NULL AND statement_closing_minor IS NULL AND statement_credit_minor IS NULL AND statement_debit_minor IS NULL)
 OR (statement_from IS NOT NULL AND NOT blocked AND statement_totals_status IS NOT NULL AND
 ((statement_totals_status='unusable' AND statement_opening_minor IS NULL AND statement_closing_minor IS NULL AND statement_credit_minor IS NULL AND statement_debit_minor IS NULL AND NOT statement_rows_reconciled)
 OR (statement_totals_status IN ('reconciled','mismatch') AND statement_opening_minor IS NOT NULL AND statement_closing_minor IS NOT NULL AND statement_credit_minor IS NOT NULL AND statement_debit_minor IS NOT NULL AND statement_credit_minor>=0 AND statement_debit_minor>=0
 AND (statement_totals_status='mismatch' AND NOT statement_rows_reconciled OR statement_totals_status='reconciled' AND statement_opening_minor::numeric+statement_credit_minor::numeric-statement_debit_minor::numeric=statement_closing_minor::numeric)))));
