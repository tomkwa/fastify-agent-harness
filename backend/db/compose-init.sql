\set ON_ERROR_STOP on
\i /opt/starter-db/00-roles.sql
\i /opt/starter-db/01-documents.sql
\getenv orders_password ORDERS_PASSWORD
\getenv billing_password BILLING_PASSWORD
ALTER ROLE orders_app PASSWORD :'orders_password';
ALTER ROLE billing_app PASSWORD :'billing_password';
\i /opt/starter-db/migrations/billing/001-invoices.sql
\i /opt/starter-db/migrations/billing/002-saving.sql
\i /opt/starter-db/migrations/orders/001-orders.sql
\i /opt/starter-db/migrations/orders/002-order-discount.sql
\i /opt/starter-db/migrations/orders/003-saving.sql
