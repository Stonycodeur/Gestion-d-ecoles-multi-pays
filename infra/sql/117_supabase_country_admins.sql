-- Supabase only (Phase 19): the country super-admin's token carries his country, and the platform owner can create such accounts.
-- Apply 116_country_admins.sql first.

CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  uid UUID := (event->>'user_id')::uuid;
  claims jsonb := COALESCE(event->'claims', '{}'::jsonb);
  u RECORD; r jsonb; slug TEXT; sch TEXT; d RECORD; got BOOLEAN; ctry TEXT;
BEGIN
  SELECT id, is_root, tenant_id INTO u FROM public.users WHERE id = uid;
  IF NOT FOUND THEN RETURN event; END IF;   -- unlinked account: token without roles, the API refuses it
  SELECT COALESCE(jsonb_agg(ro.code), '[]'::jsonb) INTO r FROM public.user_roles ur JOIN public.roles ro ON ro.id = ur.role_id WHERE ur.user_id = uid;
  claims := jsonb_set(claims, '{roles}', r);
  SELECT country_code INTO ctry FROM public.country_admins WHERE user_id = uid;   -- country super-admin: the country whose schools he manages
  IF ctry IS NOT NULL THEN claims := jsonb_set(claims, '{country}', to_jsonb(ctry)); END IF;
  IF u.is_root THEN claims := jsonb_set(claims, '{is_root}', 'true'::jsonb); END IF;
  IF u.tenant_id IS NOT NULL THEN
    SELECT t.slug, t.schema_name INTO slug, sch FROM public.tenants t WHERE t.id = u.tenant_id AND t.active;
    IF slug IS NOT NULL THEN
      claims := jsonb_set(claims, '{tenant}', to_jsonb(slug));
      -- school directory: classes taught, children, own student record. Read with the tenant bypass on, inside this function only.
      PERFORM set_config('app.root_bypass', 'on', true);
      EXECUTE format('SELECT class_ids, child_ids, student_id FROM %I.directory WHERE user_id = $1', sch) INTO d USING uid;
      got := FOUND;
      PERFORM set_config('app.root_bypass', 'off', true);
      IF got THEN
        IF cardinality(d.class_ids) > 0 THEN claims := jsonb_set(claims, '{class_ids}', to_jsonb(d.class_ids)); END IF;
        IF cardinality(d.child_ids) > 0 THEN claims := jsonb_set(claims, '{child_ids}', to_jsonb(d.child_ids)); END IF;
        IF d.student_id IS NOT NULL THEN claims := jsonb_set(claims, '{student_id}', to_jsonb(d.student_id)); END IF;
      END IF;
    END IF;
  END IF;
  RETURN jsonb_set(event, '{claims}', claims);
END $$;
REVOKE ALL ON FUNCTION public.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin;

CREATE OR REPLACE FUNCTION admin_create_country_admin(p_email TEXT, p_password TEXT, p_country TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions, pg_temp AS $$
DECLARE v_email TEXT := lower(btrim(p_email)); v_id UUID; v_role INT;
BEGIN
  IF current_setting('app.root_bypass', true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'root super-admin only'; END IF;
  IF v_email !~ '^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$' THEN RAISE EXCEPTION 'invalid email'; END IF;
  IF length(COALESCE(p_password, '')) < 10 THEN RAISE EXCEPTION 'password too short'; END IF;
  IF NOT EXISTS (SELECT 1 FROM countries WHERE code = upper(p_country)) THEN RAISE EXCEPTION 'unknown country'; END IF;
  SELECT id INTO v_role FROM roles WHERE code = 'country_super_admin';
  IF v_role IS NULL THEN RAISE EXCEPTION 'unknown role'; END IF;
  SELECT id INTO v_id FROM auth.users WHERE lower(email) = v_email;
  IF v_id IS NULL THEN
    v_id := gen_random_uuid();
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    VALUES ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, crypt(p_password, gen_salt('bf', 10)), now(),
            '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
    INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    VALUES (v_id::TEXT, v_id, jsonb_build_object('sub', v_id::TEXT, 'email', v_email, 'email_verified', TRUE, 'phone_verified', FALSE), 'email', now(), now(), now());
  END IF;
  INSERT INTO public.users(id, email, password_hash, tenant_id) VALUES (v_id, v_email, 'managed-by-supabase-auth', NULL) ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles(user_id, role_id, tenant_id) VALUES (v_id, v_role, NULL) ON CONFLICT DO NOTHING;
  INSERT INTO public.country_admins(user_id, country_code) VALUES (v_id, upper(p_country)) ON CONFLICT (user_id) DO UPDATE SET country_code = EXCLUDED.country_code;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION admin_create_country_admin(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    GRANT EXECUTE ON FUNCTION admin_create_country_admin(TEXT, TEXT, TEXT) TO app_runtime;
  END IF;
  IF to_regclass('public.country_admins') IS NOT NULL THEN
    ALTER TABLE public.country_admins ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS app_runtime_all ON public.country_admins;
    CREATE POLICY app_runtime_all ON public.country_admins FOR ALL TO app_runtime USING (true) WITH CHECK (true);
    REVOKE ALL ON public.country_admins FROM anon, authenticated;
  END IF;
END $$;
