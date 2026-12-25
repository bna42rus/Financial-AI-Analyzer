-- Public financial publications only. No account data, raw pages, tokens or user IDs.
CREATE SCHEMA public_reference;
REVOKE ALL ON SCHEMA public_reference FROM PUBLIC;
CREATE TABLE public_reference.refresh (
 id text PRIMARY KEY CHECK(id ~ '^[a-z_]{1,60}$'),
 due_at timestamptz NOT NULL DEFAULT now(), checked_at timestamptz,
 lease uuid, lease_until timestamptz, incident_since timestamptz, recovered_at timestamptz,
 attempts jsonb NOT NULL DEFAULT '[]', manual_at timestamptz
);
CREATE TABLE public_reference.snapshot (
 source_id text NOT NULL REFERENCES public_reference.refresh(id),
 observed_at timestamptz NOT NULL, target_day date NOT NULL,
 quality text NOT NULL CHECK(quality IN ('values','guidance')),
 facts jsonb NOT NULL CHECK(jsonb_typeof(facts)='object' AND octet_length(facts::text)<=524288),
 PRIMARY KEY(source_id,observed_at,target_day)
);
CREATE INDEX ON public_reference.snapshot(source_id,target_day DESC,observed_at DESC);
CREATE TABLE public_reference.backfill (
 id text NOT NULL CHECK(id IN ('currency','key_rate')), day date NOT NULL,
 lease uuid, lease_until timestamptz, attempted_at timestamptz,
 PRIMARY KEY(id,day)
);
-- Fixed-public historical data only: aggregate queue, no caller metadata or money.
CREATE FUNCTION public_reference.request_history(k text,d date) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF k NOT IN ('currency','key_rate') OR d IS NULL OR d<DATE '1992-01-01' OR d>=CURRENT_DATE THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM public_reference.backfill WHERE id=k AND day=d AND attempted_at IS NULL) THEN RETURN true; END IF;
 IF NOT pg_try_advisory_xact_lock(187541029) THEN RETURN false; END IF;
 IF (SELECT count(*) FROM public_reference.backfill WHERE attempted_at IS NULL OR attempted_at>now()-interval '1 day')>=48 THEN RETURN false; END IF;
 INSERT INTO public_reference.backfill(id,day) VALUES(k,d) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public_reference.request_history(text,date) FROM PUBLIC;
GRANT USAGE ON SCHEMA public_reference TO finance_api,control_api;
GRANT SELECT ON public_reference.snapshot,public_reference.refresh TO finance_api;
GRANT EXECUTE ON FUNCTION public_reference.request_history(text,date) TO finance_api;
GRANT SELECT,INSERT,UPDATE ON public_reference.refresh TO control_api;
GRANT SELECT,INSERT,DELETE ON public_reference.snapshot TO control_api;
GRANT SELECT,UPDATE,DELETE ON public_reference.backfill TO control_api;
