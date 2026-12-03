-- Phase 34: formations offered by a school (public catalogue), admission information requests, and the formation chosen in an online application.
-- provision_formations(slug) is idempotent (applied to every school below, and by the API once per school and process).
CREATE OR REPLACE FUNCTION provision_formations(p_slug TEXT) RETURNS TEXT AS $$
DECLARE
  s TEXT := 'tenant_' || p_slug;
  t TEXT;
  tid TEXT := $d$ tenant_id UUID NOT NULL DEFAULT NULLIF(current_setting('app.tenant_id', true), '')::uuid $d$;
BEGIN
  IF p_slug !~ '^[a-z0-9_]{2,40}$' THEN RAISE EXCEPTION 'invalid slug'; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = s) THEN RETURN NULL; END IF;

  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.formations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    code TEXT NOT NULL UNIQUE, title TEXT NOT NULL, level TEXT, duration_months INT CHECK (duration_months BETWEEN 1 AND 120), description TEXT,
    tuition_minor BIGINT CHECK (tuition_minor >= 0), currency TEXT, seats INT CHECK (seats >= 0), start_date DATE, is_open BOOLEAN NOT NULL DEFAULT TRUE,
    created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.info_requests (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    formation_id UUID REFERENCES %I.formations(id) ON DELETE SET NULL, name TEXT NOT NULL, email TEXT, phone TEXT, message TEXT,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','handled')), handled_by TEXT, handled_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s);
  IF to_regclass(format('%I.visitor_applications', s)) IS NOT NULL THEN
    EXECUTE format('ALTER TABLE %I.visitor_applications ADD COLUMN IF NOT EXISTS formation_id UUID REFERENCES %I.formations(id) ON DELETE SET NULL', s, s);
  END IF;
  FOREACH t IN ARRAY ARRAY['formations', 'info_requests'] LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', s, t);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', s, t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I.%I', s, t);
    EXECUTE format($f$CREATE POLICY tenant_isolation ON %I.%I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')$f$, s, t);
  END LOOP;
  EXECUTE format('CREATE INDEX IF NOT EXISTS info_requests_status ON %I.info_requests (status, created_at DESC)', s);
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO app_runtime', s);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO app_runtime', s);
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO app_runtime', s);
  END IF;
  RETURN s;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION provision_formations(TEXT) FROM PUBLIC;
DO $$
DECLARE r RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON FUNCTION provision_formations(TEXT) FROM anon, authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN GRANT EXECUTE ON FUNCTION provision_formations(TEXT) TO app_runtime; END IF;
  FOR r IN SELECT slug FROM tenants LOOP PERFORM provision_formations(r.slug); END LOOP;
END $$;
