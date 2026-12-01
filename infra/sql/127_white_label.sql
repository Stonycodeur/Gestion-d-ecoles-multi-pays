-- Phase 29: white label. Groups of schools share branding and rules; a school may have its own domain name.
CREATE TABLE IF NOT EXISTS school_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9_]{2,40}$'),
  name TEXT NOT NULL,
  branding JSONB NOT NULL DEFAULT '{}',
  rules JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE school_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES school_groups(id) ON DELETE SET NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS custom_domain TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS tenants_custom_domain_key ON tenants (custom_domain) WHERE custom_domain IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON school_groups TO app_runtime;
    DROP POLICY IF EXISTS groups_runtime ON school_groups;
    CREATE POLICY groups_runtime ON school_groups FOR ALL TO app_runtime USING (true) WITH CHECK (true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON school_groups FROM anon, authenticated; END IF;
END $$;

-- Root-only changes go through SECURITY DEFINER functions, like the other tenant administration functions.
CREATE OR REPLACE FUNCTION admin_set_tenant_domain(p_slug TEXT, p_domain TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF current_setting('app.root_bypass', true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'root super-admin only'; END IF;
  IF p_domain IS NOT NULL AND p_domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$' THEN RAISE EXCEPTION 'invalid domain'; END IF;
  UPDATE tenants SET custom_domain = p_domain WHERE slug = p_slug;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown tenant'; END IF;
END $$;

CREATE OR REPLACE FUNCTION admin_set_tenant_group(p_slug TEXT, p_group TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE gid UUID;
BEGIN
  IF current_setting('app.root_bypass', true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'root super-admin only'; END IF;
  IF p_group IS NOT NULL THEN SELECT id INTO gid FROM school_groups WHERE slug = p_group; IF gid IS NULL THEN RAISE EXCEPTION 'unknown group'; END IF; END IF;
  UPDATE tenants SET group_id = gid WHERE slug = p_slug;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown tenant'; END IF;
END $$;

REVOKE ALL ON FUNCTION admin_set_tenant_domain(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_set_tenant_group(TEXT, TEXT) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON FUNCTION admin_set_tenant_domain(TEXT, TEXT) FROM anon, authenticated; REVOKE ALL ON FUNCTION admin_set_tenant_group(TEXT, TEXT) FROM anon, authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN GRANT EXECUTE ON FUNCTION admin_set_tenant_domain(TEXT, TEXT) TO app_runtime; GRANT EXECUTE ON FUNCTION admin_set_tenant_group(TEXT, TEXT) TO app_runtime; END IF;
END $$;
