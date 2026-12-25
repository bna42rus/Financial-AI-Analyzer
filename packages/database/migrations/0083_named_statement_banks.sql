-- Existing IDs remain byte-for-byte unchanged. No row, key, owner grant, evidence
-- capability or historical statement is rewritten. Limit custom identity to bank labels.
ALTER TABLE finance.ingestion_file DROP CONSTRAINT ingestion_file_bank_check,
 ADD CONSTRAINT ingestion_named_bank_v1 CHECK (
 bank IN ('tbank','sber','ozon','other') OR (
 length(bank) BETWEEN 8 AND 60 AND bank COLLATE "C" ~ '^named:[a-zа-я][a-zа-я0-9]*([ -][a-zа-я0-9]+)*$'
 AND bank !~ '[0-9]{4}' AND NOT blocked));
