-- Phase 24: learning platform — structured courses and progress, virtual classes, homework with plagiarism check, question bank, proctored online exams.
-- provision_lms(slug) is idempotent: applied to every existing school below and called by the API once per school and process.
CREATE OR REPLACE FUNCTION provision_lms(p_slug TEXT) RETURNS TEXT AS $$
DECLARE
  s TEXT := 'tenant_' || p_slug;
  t TEXT;
  tid TEXT := $d$ tenant_id UUID NOT NULL DEFAULT NULLIF(current_setting('app.tenant_id', true), '')::uuid $d$;
BEGIN
  IF p_slug !~ '^[a-z0-9_]{2,40}$' THEN RAISE EXCEPTION 'invalid slug'; END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = s) THEN RETURN NULL; END IF;

  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.courses (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    title TEXT NOT NULL, description TEXT, subject TEXT, class_id UUID REFERENCES %I.classes(id) ON DELETE SET NULL, published BOOLEAN NOT NULL DEFAULT FALSE,
    created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.course_items (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    course_id UUID NOT NULL REFERENCES %I.courses(id) ON DELETE CASCADE, section TEXT NOT NULL DEFAULT 'Général',
    kind TEXT NOT NULL DEFAULT 'lesson' CHECK (kind IN ('lesson','video','file','link','quiz')), title TEXT NOT NULL, content TEXT, url TEXT,
    position INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.course_progress (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE, item_id UUID NOT NULL REFERENCES %I.course_items(id) ON DELETE CASCADE,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (student_id, item_id))$f$, s, tid, s, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.virtual_classes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    class_id UUID NOT NULL REFERENCES %I.classes(id) ON DELETE CASCADE, course_id UUID REFERENCES %I.courses(id) ON DELETE SET NULL, title TEXT NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL, duration_min INT NOT NULL DEFAULT 60 CHECK (duration_min BETWEEN 5 AND 480), room_url TEXT NOT NULL, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.assignments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    class_id UUID NOT NULL REFERENCES %I.classes(id) ON DELETE CASCADE, course_id UUID REFERENCES %I.courses(id) ON DELETE SET NULL, title TEXT NOT NULL, instructions TEXT,
    due_at TIMESTAMPTZ NOT NULL, max_score NUMERIC NOT NULL DEFAULT 20 CHECK (max_score > 0), allow_late BOOLEAN NOT NULL DEFAULT FALSE, plagiarism_check BOOLEAN NOT NULL DEFAULT TRUE,
    created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.submissions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    assignment_id UUID NOT NULL REFERENCES %I.assignments(id) ON DELETE CASCADE, student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE,
    content TEXT NOT NULL, submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), late BOOLEAN NOT NULL DEFAULT FALSE, plagiarism_score INT, plagiarism_matches JSONB NOT NULL DEFAULT '[]',
    score NUMERIC, feedback TEXT, graded_by TEXT, graded_at TIMESTAMPTZ, UNIQUE (assignment_id, student_id))$f$, s, tid, s, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.question_bank (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    subject TEXT NOT NULL, level_code TEXT, kind TEXT NOT NULL CHECK (kind IN ('mcq','truefalse','short')), prompt TEXT NOT NULL, options JSONB NOT NULL DEFAULT '[]',
    answer JSONB NOT NULL, points NUMERIC NOT NULL DEFAULT 1 CHECK (points > 0), created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.online_exams (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    class_id UUID NOT NULL REFERENCES %I.classes(id) ON DELETE CASCADE, title TEXT NOT NULL, starts_at TIMESTAMPTZ NOT NULL, duration_min INT NOT NULL DEFAULT 60 CHECK (duration_min BETWEEN 5 AND 480),
    question_ids JSONB NOT NULL DEFAULT '[]', shuffle BOOLEAN NOT NULL DEFAULT TRUE, proctoring BOOLEAN NOT NULL DEFAULT TRUE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')), created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.exam_attempts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    exam_id UUID NOT NULL REFERENCES %I.online_exams(id) ON DELETE CASCADE, student_id UUID NOT NULL REFERENCES %I.students(id) ON DELETE CASCADE,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), submitted_at TIMESTAMPTZ, answers JSONB NOT NULL DEFAULT '{}', score NUMERIC, max_score NUMERIC, UNIQUE (exam_id, student_id))$f$, s, tid, s, s);
  EXECUTE format($f$CREATE TABLE IF NOT EXISTS %I.proctor_events (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), %s,
    attempt_id UUID NOT NULL REFERENCES %I.exam_attempts(id) ON DELETE CASCADE, kind TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT NOW())$f$, s, tid, s);

  FOREACH t IN ARRAY ARRAY['courses','course_items','course_progress','virtual_classes','assignments','submissions','question_bank','online_exams','exam_attempts','proctor_events'] LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', s, t);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY', s, t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I.%I', s, t);
    EXECUTE format($f$CREATE POLICY tenant_isolation ON %I.%I
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid OR current_setting('app.root_bypass', true) = 'on')$f$, s, t);
  END LOOP;
  EXECUTE format('CREATE INDEX IF NOT EXISTS course_items_course ON %I.course_items (course_id, position)', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS submissions_assignment ON %I.submissions (assignment_id)', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS attempts_exam ON %I.exam_attempts (exam_id)', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS proctor_attempt ON %I.proctor_events (attempt_id)', s);
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO app_runtime', s);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO app_runtime', s);
  END IF;
  RETURN s;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION provision_lms(TEXT) FROM PUBLIC;
DO $$
DECLARE r RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON FUNCTION provision_lms(TEXT) FROM anon, authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN GRANT EXECUTE ON FUNCTION provision_lms(TEXT) TO app_runtime; END IF;
  FOR r IN SELECT id, slug FROM tenants LOOP
    PERFORM provision_lms(r.slug);
    INSERT INTO feature_flags(tenant_id, module_name, enabled) VALUES (r.id, 'module-lms', TRUE) ON CONFLICT DO NOTHING;
  END LOOP;
END $$;
