-- NULL: no hold. Empty: legacy history is inconclusive; require new positive evidence.
-- Nonempty: each publisher that explicitly withdrew the program must positively confirm resumption.
ALTER TABLE public_reference.refresh
 ADD COLUMN program_blocked_urls text[],
 ADD COLUMN program_blocked_at timestamptz,
 ADD COLUMN program_usable_since timestamptz,
 ADD CONSTRAINT program_guard_shape CHECK ((program_blocked_urls IS NULL) = (program_blocked_at IS NULL));
-- 0081 only retained the last attempts. Do not invent a withdrawal (or trust old rates)
-- when earlier attempts can no longer be reconstructed. This does not affect a fresh install.
UPDATE public_reference.refresh r SET
 program_blocked_urls=ARRAY(SELECT DISTINCT a->>'url' FROM jsonb_array_elements(r.attempts) a
   WHERE a->>'error'='FINANCIAL_SOURCE_PROGRAM_INACTIVE' AND a->>'url' IS NOT NULL),
 program_blocked_at=now(),due_at=least(due_at,now())
 WHERE id IN ('mortgage_it','mortgage_rural','mortgage_military','mortgage_military_family','mortgage_far_east_arctic')
 AND (checked_at IS NOT NULL OR EXISTS(SELECT 1 FROM public_reference.snapshot s WHERE s.source_id=r.id));
