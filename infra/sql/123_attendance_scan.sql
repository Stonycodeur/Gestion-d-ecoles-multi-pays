-- Phase 25: attendance by badge (QR code or RFID card). provision_attendance_scan(slug) is idempotent, applied to every school below and by the API once per school and process.
CREATE OR REPLACE FUNCTION provision_attendance_scan(p_slug TEXT) RETURNS TEXT AS $$
DECLARE
  s TEXT := 'tenant_' || p_slug;
  t TEXT;
  tid TEXT := $d$ tenant_id UUID NOT NULL DEFAULT NULLIF(current_setting('app.tenant_id', true), '')::uuid $d$;
BEGIN
  IF p_slug !~ '^[a-z0-9_]{2,40}$' THEN RAISE EXCEPTION 'invalid slug'; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = s) THEN RETURN NULL; END IF;

  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.student_badges (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, code TEXT NOT NULL UNIQUE, kind TEXT NOT NULL DEFAULT 'qr' CHECK (kind IN ('qr','rfid')),
    active BOOLEAN NOT NULL DEFAULT TRUE, issued_by TEXT, issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), revoked_at TIMESTAMPTZ)$f$, s, tid, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.attendance_scans (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, badge_id UUID REFERENCES %I.student_badges(id) ON DELETE SET NULL,
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), on_date DATE NOT NULL, period_index SMALLINT, direction TEXT NOT NULL DEFAULT 'in' CHECK (direction IN ('in','out')),
    status TEXT NOT NULL CHECK (status IN ('present','late','absent')), minutes_late INT NOT NULL DEFAULT 0, absence_id UUID, device TEXT, scanned_by TEXT)$f$, s, tid, s, s);

  FOREACH t IN ARRAY ARRAY['student_badges','attendance_scans'] LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', s, t);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', s, t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I.%I', s, t);
    EXECUTE format($f$CREATE POLICY tenant_isolation ON %I.%I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')$f$, s, t);
  END LOOP;
  EXECUTE format('CREATE INDEX IF NOT EXISTS scans_day ON %I.attendance_scans (on_date, period_index)', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS scans_student ON %I.attendance_scans (student_id, on_date)', s);
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO app_runtime', s);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO app_runtime', s);
  END IF;
  RETURN s;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION provision_attendance_scan(TEXT) FROM PUBLIC;
DO $$
DECLARE r RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON FUNCTION provision_attendance_scan(TEXT) FROM anon, authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN GRANT EXECUTE ON FUNCTION provision_attendance_scan(TEXT) TO app_runtime; END IF;
  FOR r IN SELECT slug FROM tenants LOOP PERFORM provision_attendance_scan(r.slug); END LOOP;
END $$;
