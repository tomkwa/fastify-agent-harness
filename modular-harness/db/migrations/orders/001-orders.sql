BEGIN;
SET LOCAL ROLE orders_owner;
CREATE TABLE orders.orders (
    id text PRIMARY KEY,
    amount_cents integer NOT NULL CHECK (amount_cents > 0)
);
COMMIT;
