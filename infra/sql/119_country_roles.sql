-- Phase 20: roles and permissions per country. country_code '' = rules for every country (set by the root); a country super-admin edits only his own country.
-- Custom roles are defined per country on top of a standard role (base_role keeps its scope rules); their permissions are stored as overrides of the base role.
ALTER TABLE role_permission_overrides ADD COLUMN IF NOT EXISTS country_code TEXT NOT NULL DEFAULT '';
ALTER TABLE role_permission_overrides DROP CONSTRAINT IF EXISTS role_permission_overrides_pkey;
ALTER TABLE role_permission_overrides ADD PRIMARY KEY (country_code, role_code, permission);

CREATE TABLE IF NOT EXISTS custom_roles (
  country_code TEXT NOT NULL,
  code         TEXT NOT NULL CHECK (code ~ '^c_[a-z0-9_]{2,30}$'),
  label_fr     TEXT NOT NULL CHECK (length(label_fr) BETWEEN 2 AND 80),
  label_en     TEXT NOT NULL CHECK (length(label_en) BETWEEN 2 AND 80),
  base_role    TEXT NOT NULL CHECK (base_role IN ('admin','head','teacher','education_assistant','accountant','student','guardian','inspector')),
  created_by   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (country_code, code)
);
CREATE TABLE IF NOT EXISTS user_custom_roles (
  user_id      TEXT NOT NULL,
  tenant_slug  TEXT NOT NULL,
  country_code TEXT NOT NULL,
  role_code    TEXT NOT NULL,
  assigned_by  TEXT,
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, tenant_slug)
);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON custom_roles, user_custom_roles TO app_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    ALTER TABLE custom_roles ENABLE ROW LEVEL SECURITY; ALTER TABLE user_custom_roles ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS app_runtime_all ON custom_roles; DROP POLICY IF EXISTS app_runtime_all ON user_custom_roles;
    CREATE POLICY app_runtime_all ON custom_roles FOR ALL TO app_runtime USING (true) WITH CHECK (true);
    CREATE POLICY app_runtime_all ON user_custom_roles FOR ALL TO app_runtime USING (true) WITH CHECK (true);
    REVOKE ALL ON custom_roles, user_custom_roles FROM anon, authenticated;
  END IF;
END $$;
