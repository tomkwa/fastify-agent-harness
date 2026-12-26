-- PostgreSQL itself raises the version of a document whenever the document or any of its parts changes, whoever changes it.
-- Bootstrap, once, as cluster admin, after 00-roles.sql and before any migration.
BEGIN;
CREATE SCHEMA documents;
-- Only migration owners declare documents, one line per module. The application logins need nothing here.
GRANT USAGE ON SCHEMA documents TO orders_owner;
GRANT USAGE ON SCHEMA documents TO billing_owner;

-- Two counters. Live columns, such as stock, change by themselves and raise only live_version. A write that changes
-- nothing raises neither, unless it asks for one more by writing a different number into the counter. A new row always
-- starts at 1.0.
CREATE FUNCTION documents.next_version() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    live text[] := TG_ARGV[0];
    -- PostgreSQL fills a generated column after this trigger, and it changes only together with the others.
    counters text[] := '{version,live_version,live_written_by}'
        || ARRAY(SELECT attname::text FROM pg_attribute WHERE attrelid = TG_RELID AND attgenerated <> '');
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.version := 1;
        NEW.live_version := 0;
        RETURN NEW;
    END IF;
    NEW.version := OLD.version + (NEW.version <> OLD.version
        OR to_jsonb(NEW) - live - counters IS DISTINCT FROM to_jsonb(OLD) - live - counters)::integer;
    NEW.live_version := OLD.live_version + (NEW.live_version <> OLD.live_version
        OR EXISTS (SELECT FROM unnest(live) AS c WHERE to_jsonb(NEW) -> c IS DISTINCT FROM to_jsonb(OLD) -> c))::integer;
    RETURN NEW;
END $$;

-- A save that writes a live column has to know its latest value, also when it writes the value that is already there.
CREATE FUNCTION documents.live_written() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.live_written_by := pg_current_xact_id();
    RETURN NEW;
END $$;

CREATE FUNCTION documents.key_of(tab regclass, OUT key name) LANGUAGE plpgsql AS $$
BEGIN
    SELECT attname INTO STRICT key FROM pg_index JOIN pg_attribute ON attrelid = indrelid AND attnum = ANY (indkey)
    WHERE indrelid = tab AND indisprimary;
EXCEPTION WHEN no_data_found OR too_many_rows THEN
    RAISE EXCEPTION '% needs a primary key of exactly one column to be a document', tab;
END $$;

-- A save names every document it writes, so the shared package locks each of them and shows it to the author.
-- Imports and manual SQL name nothing and are free to write.
CREATE FUNCTION documents.named() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    -- Lower case, because PostgreSQL returns a uuid so, whatever the client sent.
    save jsonb := lower(nullif(current_setting('documents.save', true), ''));
    document text := format('%s.%s/%s', TG_TABLE_SCHEMA, TG_TABLE_NAME,
        CASE TG_OP WHEN 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END ->> TG_ARGV[0]);
BEGIN
    IF NOT save ? lower(document) THEN
        RAISE EXCEPTION 'This save writes to % without naming it. Name it with other: x.with({ other: y.at(id) }).save(…)', document;
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END $$;

-- Adding 0 when nothing changed in the part still shows that this save wrote to the document.
CREATE FUNCTION documents.touch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    via text := TG_ARGV[1];
    touch text := format('UPDATE %1$s SET %2$I = %2$I + $2 WHERE %3$I = ($1).%4$I', TG_ARGV[0], TG_ARGV[2], TG_ARGV[3], via);
    changed integer := (NEW IS DISTINCT FROM OLD)::integer;
BEGIN
    IF TG_OP = 'DELETE' OR TG_OP = 'UPDATE' AND to_jsonb(NEW) -> via IS DISTINCT FROM to_jsonb(OLD) -> via THEN
        EXECUTE touch USING OLD, changed;
    END IF;
    IF TG_OP <> 'DELETE' THEN EXECUTE touch USING NEW, changed; END IF;
    RETURN NULL;
END $$;

-- One line in the first migration of a module: SELECT documents.is_module('shop');
CREATE FUNCTION documents.is_module(module name) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    -- Every save leaves its number here, so a repeated one is recognised.
    EXECUTE format('CREATE TABLE %I.saves (
        id uuid PRIMARY KEY, print bytea NOT NULL, saved_at timestamptz NOT NULL DEFAULT now())', module);
    -- Work outside the document, such as an invoice or a payout, planned by a save.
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
    EXECUTE format('ALTER TABLE %s ADD COLUMN version integer NOT NULL DEFAULT 1, ADD COLUMN live_version integer NOT NULL DEFAULT 0, ADD COLUMN live_written_by xid8', tab);
    EXECUTE format('CREATE TRIGGER named BEFORE INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION documents.named(%L)', tab, documents.key_of(tab));
    EXECUTE format('CREATE TRIGGER live BEFORE UPDATE OF %s ON %s FOR EACH ROW EXECUTE FUNCTION documents.live_written()',
        (SELECT string_agg(quote_ident(c), ', ') FROM unnest(live || '{live_version}') AS c), tab);
    EXECUTE format('CREATE TRIGGER version BEFORE INSERT OR UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION documents.next_version(%L)', tab, live);
    EXECUTE format('GRANT UPDATE (version, live_version) ON %s TO %I', tab,
        (SELECT relnamespace::regnamespace || '_app' FROM pg_class WHERE oid = tab));
END $$;

-- One line in a migration: SELECT documents.is_part('shop.reviews', 'shop.products', 'product_id');
CREATE FUNCTION documents.is_part(tab regclass, of_document regclass, via name, live boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE format('CREATE TRIGGER touch AFTER INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION documents.touch(%L, %L, %L, %L)',
        tab, (SELECT format('%I.%I', relnamespace::regnamespace, relname) FROM pg_class WHERE oid = of_document), via, CASE WHEN live THEN 'live_version' ELSE 'version' END, documents.key_of(of_document));
END $$;

-- One line for a table that no person edits: SELECT documents.is_no_document('shop.rates', 'Only the nightly import writes it');
CREATE FUNCTION documents.is_no_document(tab regclass, reason text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF trim(reason) = '' THEN RAISE EXCEPTION 'Say why % is no document', tab; END IF;
    EXECUTE format('COMMENT ON TABLE %s IS %L', tab, 'No document: ' || reason);
END $$;
COMMIT;
