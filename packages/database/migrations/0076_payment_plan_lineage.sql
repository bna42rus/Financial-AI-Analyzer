-- 0075 did not record which split came from which series. Leave those
-- identities independent; never reconstruct ancestry from names/dates/amounts.
ALTER TABLE finance.payment_plan_series
 ADD COLUMN family_id uuid,
 ADD COLUMN segment_depth integer NOT NULL DEFAULT 0 CHECK(segment_depth >= 0),
 ADD COLUMN chain_stop date;
CREATE INDEX payment_plan_family_segments ON finance.payment_plan_series(user_id,family_id,segment_depth);
