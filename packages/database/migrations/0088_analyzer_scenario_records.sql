-- An additive, nullable private payload on the already RLS-protected source
-- message. No default, no backfill, no grant, no rewrite of financial data.
ALTER TABLE finance.analyzer_message ADD COLUMN scenario_records jsonb
 CHECK (scenario_records IS NULL OR jsonb_typeof(scenario_records)='array');
