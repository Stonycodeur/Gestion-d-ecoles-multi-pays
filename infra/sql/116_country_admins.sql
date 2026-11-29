-- Phase 19: country super-admin. One person manages every school of ONE country (and that country's roles and permissions).
-- Portable (plain PostgreSQL). The Supabase-only part (token claim, account creation) is in 117_supabase_country_admins.sql.

DO $$ DECLARE c TEXT; BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'roles'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%scope%' LOOP
    EXECUTE format('ALTER TABLE roles DROP CONSTRAINT %I', c);
  END LOOP;
  ALTER TABLE roles ADD CONSTRAINT roles_scope_check CHECK (scope IN ('global','country','tenant','none'));
END $$;

INSERT INTO roles (code, label_fr, label_en, scope) VALUES ('country_super_admin', 'Super-Admin du pays', 'Country Super-Admin', 'country')
  ON CONFLICT (code) DO UPDATE SET label_fr = EXCLUDED.label_fr, label_en = EXCLUDED.label_en, scope = EXCLUDED.scope;
UPDATE roles SET label_fr = 'Administrateur d’école', label_en = 'School administrator' WHERE code = 'admin';
UPDATE roles SET label_fr = 'Administrateur d’école (ancien nom)', label_en = 'School administrator (former name)' WHERE code = 'tenant_super_admin';

CREATE TABLE IF NOT EXISTS country_admins (
  user_id      UUID PRIMARY KEY,
  country_code TEXT NOT NULL REFERENCES countries(code),
  created_by   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS country_admins_country ON country_admins (country_code);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON country_admins TO app_runtime;
  END IF;
END $$;
