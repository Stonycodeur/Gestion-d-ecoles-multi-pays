-- A signed access token stays valid until it expires, even after an administrator disabled the account or closed its sessions.
-- session_alive() lets the API refuse such a token at once: false when the account is banned or deleted, or when the session of the token is gone.
-- Without the Supabase "auth" schema (Keycloak, tests) there is nothing to check and the answer is true.
CREATE OR REPLACE FUNCTION session_alive(p_user UUID, p_session UUID) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth, pg_temp AS $$
DECLARE known BOOLEAN := FALSE; banned TIMESTAMPTZ; gone TIMESTAMPTZ; ok BOOLEAN := TRUE;
BEGIN
  IF to_regclass('auth.users') IS NULL THEN RETURN TRUE; END IF;
  EXECUTE 'SELECT TRUE, banned_until, deleted_at FROM auth.users WHERE id = $1' INTO known, banned, gone USING p_user;
  IF NOT COALESCE(known, FALSE) THEN RETURN TRUE; END IF;
  IF gone IS NOT NULL OR (banned IS NOT NULL AND banned > now()) THEN RETURN FALSE; END IF;
  IF p_session IS NOT NULL AND to_regclass('auth.sessions') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM auth.sessions WHERE id = $1 AND user_id = $2 AND (not_after IS NULL OR not_after > now()))' INTO ok USING p_session, p_user;
  END IF;
  RETURN ok;
END $$;

REVOKE ALL ON FUNCTION session_alive(UUID, UUID) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON FUNCTION session_alive(UUID, UUID) FROM anon, authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN GRANT EXECUTE ON FUNCTION session_alive(UUID, UUID) TO app_runtime; END IF;
END $$;
