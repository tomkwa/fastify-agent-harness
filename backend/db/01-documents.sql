-- PostgreSQL itself raises the version of a document whenever the document or any of its parts changes, whoever changes it.
-- Bootstrap, once, as cluster admin, after 00-roles.sql and before any migration.
BEGIN;
CREATE SCHEMA documents;
-- Only migration owners declare documents. The application logins need nothing here.
GRANT USAGE ON SCHEMA documents TO orders_owner, billing_owner;

-- Two counters. Live columns, such as stock, change by themselves and raise only live_version.
CREATE FUNCTION documents.next_version() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    live text[] := TG_ARGV[0];
    counters text[] := '{version,live_version}';
    others_changed boolean := to_jsonb(NEW) - live - counters IS DISTINCT FROM to_jsonb(OLD) - live - counters;
    live_changed boolean := NEW.live_version <> OLD.live_version
        OR EXISTS (SELECT FROM unnest(live) AS c WHERE to_jsonb(NEW) -> c IS DISTINCT FROM to_jsonb(OLD) -> c);
BEGIN
    NEW.version := OLD.version + (others_changed OR NOT live_changed)::integer;
    NEW.live_version := OLD.live_version + live_changed::integer;
    RETURN NEW;
END $$;

CREATE FUNCTION documents.touch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    touch text := format('UPDATE %s SET %s WHERE id = ($1).%I', TG_ARGV[0], TG_ARGV[2], TG_ARGV[1]);
BEGIN
    IF TG_OP <> 'INSERT' THEN EXECUTE touch USING OLD; END IF;
    IF TG_OP <> 'DELETE' THEN EXECUTE touch USING NEW; END IF;
    RETURN NULL;
END $$;

-- One line in the first migration of a module: SELECT documents.is_module('shop');
CREATE FUNCTION documents.is_module(module name) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    -- Every save leaves its number here, so a repeated one is recognised.
    EXECUTE format('CREATE TABLE %I.saves (
        id uuid PRIMARY KEY, print bytea NOT NULL, saved_at timestamptz NOT NULL DEFAULT now())', module);
    -- Work outside the document, such as an invoice or a payout, planned by the save with the same number.
    -- To resume one that is stuck:
    -- UPDATE shop.effects SET status = 'waiting', attempts = 0, due_at = now() WHERE id = '…' AND status = 'stuck';
    EXECUTE format('CREATE TABLE %I.effects (
        id uuid PRIMARY KEY, document text NOT NULL, name text NOT NULL, input jsonb NOT NULL,
        status text NOT NULL DEFAULT ''waiting'' CHECK (status IN (''waiting'', ''done'', ''stuck'')),
        attempts integer NOT NULL DEFAULT 0, due_at timestamptz NOT NULL DEFAULT now())', module);
    EXECUTE format('CREATE INDEX ON %I.effects (document)', module);
    EXECUTE format('CREATE INDEX ON %I.effects (due_at) WHERE status = ''waiting''', module);
    EXECUTE format('GRANT UPDATE (status, attempts, due_at) ON %I.effects TO %I', module, module || '_app');
END $$;

-- One line in a migration: SELECT documents.is_document('shop.products', live => '{stock}');
-- The login may touch the counters, which also lets it lock the row. The trigger decides their values.
-- Grant every other column it changes by name: GRANT UPDATE (price) ON shop.products TO shop_app;
CREATE FUNCTION documents.is_document(tab regclass, live text[] DEFAULT '{}') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format('ALTER TABLE %s ADD COLUMN version integer NOT NULL DEFAULT 1, ADD COLUMN live_version integer NOT NULL DEFAULT 0', tab);
    EXECUTE format('CREATE TRIGGER version BEFORE UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION documents.next_version(%L)', tab, live);
    EXECUTE format('GRANT UPDATE (version, live_version) ON %s TO %I', tab,
        (SELECT relnamespace::regnamespace || '_app' FROM pg_class WHERE oid = tab));
END $$;

-- One line in a migration: SELECT documents.is_part('shop.reviews', 'shop.products', 'product_id');
CREATE FUNCTION documents.is_part(tab regclass, of_document regclass, via name, live boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format('CREATE TRIGGER touch AFTER INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION documents.touch(%L, %L, %L)',
        tab, of_document, via, CASE WHEN live THEN 'live_version = live_version + 1' ELSE 'version = version' END);
END $$;
COMMIT;
