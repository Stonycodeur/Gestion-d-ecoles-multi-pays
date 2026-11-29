-- Phase 19: school years. Every school has a current school year (default from the country calendar, or chosen at creation); a new year opens with fresh data.
CREATE TABLE IF NOT EXISTS school_years (
  tenant_slug TEXT NOT NULL,
  label       TEXT NOT NULL CHECK (label ~ '^\d{4}(-\d{4})?$'),
  starts_on   DATE NOT NULL,
  ends_on     DATE NOT NULL,
  status      TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'current', 'closed')),
  is_current  BOOLEAN NOT NULL DEFAULT FALSE,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_slug, label),
  CHECK (ends_on > starts_on)
);
CREATE UNIQUE INDEX IF NOT EXISTS school_years_one_current ON school_years (tenant_slug) WHERE is_current;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON school_years TO app_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN   -- Supabase: not reachable through the public API
    ALTER TABLE school_years ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS app_runtime_all ON school_years;
    CREATE POLICY app_runtime_all ON school_years FOR ALL TO app_runtime USING (true) WITH CHECK (true);
    REVOKE ALL ON school_years FROM anon, authenticated;
  END IF;
END $$;
