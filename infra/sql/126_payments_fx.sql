-- Phase 28: PayPal and exchange rates. Rates are platform data (public.exchange_rates); a payment keeps the amount charged in the gateway currency next to the invoice amount.
CREATE TABLE IF NOT EXISTS exchange_rates (
  base CHAR(3) NOT NULL, quote CHAR(3) NOT NULL, rate NUMERIC(20,8) NOT NULL CHECK (rate > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_by TEXT,
  PRIMARY KEY (base, quote), CHECK (base <> quote)
);
ALTER TABLE exchange_rates ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON exchange_rates TO app_runtime;
    DROP POLICY IF EXISTS rates_runtime ON exchange_rates;
    CREATE POLICY rates_runtime ON exchange_rates FOR ALL TO app_runtime USING (true) WITH CHECK (true);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON exchange_rates FROM anon, authenticated; END IF;
END $$;
-- The CFA franc is pegged to the euro (fixed parity): the only rates seeded. Any other rate is entered by the platform administrator.
INSERT INTO exchange_rates (base, quote, rate, updated_by) VALUES ('EUR', 'XAF', 655.957, 'seed'), ('EUR', 'XOF', 655.957, 'seed') ON CONFLICT DO NOTHING;

-- PayPal is a card-type online method offered next to the others; each country keeps or removes it in its own configuration.
UPDATE countries SET payment_providers = payment_providers || '[{"code":"paypal","label":"PayPal","kind":"card"}]'::jsonb
 WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(payment_providers) e WHERE e->>'code' = 'paypal');

CREATE OR REPLACE FUNCTION provision_payments_fx(p_slug TEXT) RETURNS TEXT AS $$
DECLARE s TEXT := 'tenant_' || p_slug;
BEGIN
  IF p_slug !~ '^[a-z0-9_]{2,40}$' THEN RAISE EXCEPTION 'invalid slug'; END IF;
  IF to_regclass(s || '.payments') IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('ALTER TABLE %I.payments ADD COLUMN IF NOT EXISTS charge_currency CHAR(3)', s);
  EXECUTE format('ALTER TABLE %I.payments ADD COLUMN IF NOT EXISTS charge_amount_minor BIGINT', s);
  EXECUTE format('ALTER TABLE %I.payments ADD COLUMN IF NOT EXISTS fx_rate NUMERIC(20,10)', s);
  RETURN s;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION provision_payments_fx(TEXT) FROM PUBLIC;
DO $$
DECLARE r RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON FUNCTION provision_payments_fx(TEXT) FROM anon, authenticated; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN GRANT EXECUTE ON FUNCTION provision_payments_fx(TEXT) TO app_runtime; END IF;
  FOR r IN SELECT slug FROM tenants LOOP PERFORM provision_payments_fx(r.slug); END LOOP;
END $$;
