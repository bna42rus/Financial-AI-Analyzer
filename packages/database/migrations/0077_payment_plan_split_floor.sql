-- 0076 assigned families but did not retain the original split day. Once
-- segments can be moved without preserving their former date, so deriving
-- a floor for existing rows from the current date would guess at history.
ALTER TABLE finance.payment_plan_series
 ADD COLUMN split_day date,
 ADD CONSTRAINT payment_plan_split_identity CHECK(split_day IS NULL OR segment_depth>0);
