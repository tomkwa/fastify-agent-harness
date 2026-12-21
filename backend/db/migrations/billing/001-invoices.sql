BEGIN;
SET LOCAL ROLE billing_owner;
-- No cross-schema FK. The owning module validates the order through its contract.
CREATE TABLE billing.invoices (
    order_id text PRIMARY KEY,
    amount_cents integer NOT NULL CHECK (amount_cents > 0)
);
COMMIT;
