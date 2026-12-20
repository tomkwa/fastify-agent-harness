-- Bootstrap for a NEW development or test database, once, as cluster admin.
-- Credentials are assigned by the disposable runner or Compose init script.
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

CREATE ROLE orders_owner NOLOGIN;
CREATE ROLE billing_owner NOLOGIN;
CREATE ROLE orders_app LOGIN;
CREATE ROLE billing_app LOGIN;

CREATE SCHEMA orders AUTHORIZATION orders_owner;
CREATE SCHEMA billing AUTHORIZATION billing_owner;
REVOKE ALL ON SCHEMA orders, billing FROM PUBLIC;
GRANT USAGE ON SCHEMA orders TO orders_app;
GRANT USAGE ON SCHEMA billing TO billing_app;

ALTER ROLE orders_app SET search_path = pg_catalog, orders;
ALTER ROLE billing_app SET search_path = pg_catalog, billing;

-- Defaults belong to the role that actually executes CREATE, not the schema.
-- Runtime can read and insert records, but cannot create or change tables.
ALTER DEFAULT PRIVILEGES FOR ROLE orders_owner IN SCHEMA orders
    GRANT SELECT, INSERT ON TABLES TO orders_app;
ALTER DEFAULT PRIVILEGES FOR ROLE orders_owner IN SCHEMA orders
    GRANT USAGE, SELECT ON SEQUENCES TO orders_app;
ALTER DEFAULT PRIVILEGES FOR ROLE orders_owner
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE billing_owner IN SCHEMA billing
    GRANT SELECT, INSERT ON TABLES TO billing_app;
ALTER DEFAULT PRIVILEGES FOR ROLE billing_owner IN SCHEMA billing
    GRANT USAGE, SELECT ON SEQUENCES TO billing_app;
ALTER DEFAULT PRIVILEGES FOR ROLE billing_owner
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
COMMIT;
