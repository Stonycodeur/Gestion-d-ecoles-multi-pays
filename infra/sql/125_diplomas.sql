-- Phase 27: diplomas, certificates and attestations with a verifiable QR code. provision_diplomas(slug) is idempotent (applied to every school below, and by the API once per school and process).
CREATE OR REPLACE FUNCTION provision_diplomas(p_slug TEXT) RETURNS TEXT AS $$
DECLARE
  s TEXT := 'tenant_' || p_slug;
  tid TEXT := $d$ tenant_id UUID NOT NULL DEFAULT NULLIF(current_setting('app.tenant_id', true), '')::uuid $d$;
BEGIN
  IF p_slug !~ '^[a-z0-9_]{2,40}$' THEN RAISE EXCEPTION 'invalid slug'; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = s) THEN RETURN NULL; END IF;

  EXECUTE format('CREATE SEQUENCE IF NOT EXISTS %I.diploma_seq', s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.diplomas (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('diploma','certificate','attestation')),
    title TEXT NOT NULL, mention TEXT, school_year TEXT, issued_on DATE NOT NULL DEFAULT CURRENT_DATE,
    serial TEXT NOT NULL UNIQUE, verify_token TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
    revoked_at TIMESTAMPTZ, revoked_reason TEXT, issued_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s);
  EXECUTE format('ALTER TABLE %I.diplomas ENABLE ROW LEVEL SECURITY', s);
  EXECUTE format('ALTER TABLE %I.diplomas FORCE ROW LEVEL SECURITY', s);
  EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I.diplomas', s);
  EXECUTE format($f$CREATE POLICY tenant_isolation ON %I.diplomas
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')$f$, s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS diplomas_student ON %I.diplomas (student_id)', s);
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO app_runtime', s);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO app_runtime', s);
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO app_runtime', s);
  END IF;
  RETURN s;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION provision_diplomas(TEXT) FROM PUBLIC;
DO $$
DECLARE r RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON FUNCTION provision_diplomas(TEXT) FROM anon, authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN GRANT EXECUTE ON FUNCTION provision_diplomas(TEXT) TO app_runtime; END IF;
  FOR r IN SELECT slug FROM tenants LOOP PERFORM provision_diplomas(r.slug); END LOOP;
END $$;
