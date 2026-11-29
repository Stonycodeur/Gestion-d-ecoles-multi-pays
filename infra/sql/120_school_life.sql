-- Phase 21: school life — discipline, class councils, canteen, transport, library, infirmary. Tables live in each school's schema (forced RLS), like the rest of the school data.
-- provision_school_life(slug) is idempotent: it is applied to every existing school below, and the API calls it once per school and process, so new schools get the tables too.
CREATE OR REPLACE FUNCTION provision_school_life(p_slug TEXT) RETURNS TEXT AS $$
DECLARE
  s TEXT := 'tenant_' || p_slug;
  t TEXT;
  tid TEXT := $d$ tenant_id UUID NOT NULL DEFAULT NULLIF(current_setting('app.tenant_id', true), '')::uuid $d$;
BEGIN
  IF p_slug !~ '^[a-z0-9_]{2,40}$' THEN RAISE EXCEPTION 'invalid slug'; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = s) THEN RETURN NULL; END IF;

  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.discipline_incidents (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, occurred_on DATE NOT NULL DEFAULT CURRENT_DATE,
    kind TEXT NOT NULL DEFAULT 'incident' CHECK (kind IN ('incident','sanction','reward')), category TEXT, description TEXT NOT NULL,
    sanction_type TEXT, sanction_until DATE, points INT NOT NULL DEFAULT 0 CHECK (points BETWEEN -100 AND 100),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','validated','closed')), reported_by TEXT, decided_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.class_councils (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    class_id UUID NOT NULL REFERENCES %I.classes(id) ON DELETE CASCADE, period_code TEXT NOT NULL, school_year TEXT NOT NULL, held_on DATE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','validated')), president TEXT, notes TEXT, validated_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (class_id, period_code, school_year))$f$, s, tid, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.council_decisions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    council_id UUID NOT NULL REFERENCES %I.class_councils(id) ON DELETE CASCADE, student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE,
    decision TEXT NOT NULL CHECK (decision IN ('passage','repeat','orientation','congratulations','encouragements','honour_roll','work_warning','conduct_warning','blame','none')),
    appreciation TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (council_id, student_id))$f$, s, tid, s, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.canteen_menus (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    on_date DATE NOT NULL, meal TEXT NOT NULL DEFAULT 'lunch' CHECK (meal IN ('breakfast','lunch','snack','dinner')), items TEXT NOT NULL, price NUMERIC CHECK (price >= 0),
    UNIQUE (on_date, meal))$f$, s, tid);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.canteen_subscriptions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, plan TEXT NOT NULL DEFAULT 'monthly' CHECK (plan IN ('daily','weekly','monthly','term','occasional')),
    days JSONB NOT NULL DEFAULT '["mon","tue","wed","thu","fri"]', active BOOLEAN NOT NULL DEFAULT TRUE, starts_on DATE, ends_on DATE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (student_id))$f$, s, tid, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.canteen_meals (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, on_date DATE NOT NULL DEFAULT CURRENT_DATE, UNIQUE (student_id, on_date))$f$, s, tid, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.transport_routes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    name TEXT NOT NULL UNIQUE, stops JSONB NOT NULL DEFAULT '[]', driver_name TEXT, vehicle TEXT, capacity INT CHECK (capacity > 0), morning_time TEXT, evening_time TEXT)$f$, s, tid);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.transport_subscriptions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, route_id UUID NOT NULL REFERENCES %I.transport_routes(id) ON DELETE CASCADE,
    stop_name TEXT, direction TEXT NOT NULL DEFAULT 'both' CHECK (direction IN ('both','morning','evening')), active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (student_id, route_id))$f$, s, tid, s, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.library_books (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    title TEXT NOT NULL, author TEXT, isbn TEXT, category TEXT, copies INT NOT NULL DEFAULT 1 CHECK (copies >= 1))$f$, s, tid);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.library_loans (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    book_id UUID NOT NULL REFERENCES %I.library_books(id) ON DELETE CASCADE, student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE,
    loaned_on DATE NOT NULL DEFAULT CURRENT_DATE, due_on DATE NOT NULL, returned_on DATE, CHECK (due_on >= loaned_on))$f$, s, tid, s, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.infirmary_visits (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), reason TEXT NOT NULL, care TEXT,
    outcome TEXT NOT NULL DEFAULT 'returned_to_class' CHECK (outcome IN ('returned_to_class','sent_home','referred','other')), guardian_notified BOOLEAN NOT NULL DEFAULT FALSE, recorded_by TEXT)$f$, s, tid, s);

  FOREACH t IN ARRAY ARRAY['discipline_incidents','class_councils','council_decisions','canteen_menus','canteen_subscriptions','canteen_meals','transport_routes','transport_subscriptions','library_books','library_loans','infirmary_visits'] LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', s, t);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', s, t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I.%I', s, t);
    EXECUTE format($f$CREATE POLICY tenant_isolation ON %I.%I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')$f$, s, t);
  END LOOP;
  EXECUTE format('CREATE INDEX IF NOT EXISTS discipline_student ON %I.discipline_incidents (student_id, occurred_on DESC)', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS loans_student ON %I.library_loans (student_id, due_on)', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS loans_book ON %I.library_loans (book_id) WHERE returned_on IS NULL', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS infirmary_student ON %I.infirmary_visits (student_id, visited_at DESC)', s);
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO app_runtime', s);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO app_runtime', s);
  END IF;
  RETURN s;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION provision_school_life(TEXT) FROM PUBLIC;
DO $$
DECLARE r RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON FUNCTION provision_school_life(TEXT) FROM anon, authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN GRANT EXECUTE ON FUNCTION provision_school_life(TEXT) TO app_runtime; END IF;
  FOR r IN SELECT id, slug FROM tenants LOOP
    PERFORM provision_school_life(r.slug);
    INSERT INTO feature_flags(tenant_id, module_name, enabled) VALUES (r.id, 'module-school-life', TRUE) ON CONFLICT DO NOTHING;
  END LOOP;
END $$;
