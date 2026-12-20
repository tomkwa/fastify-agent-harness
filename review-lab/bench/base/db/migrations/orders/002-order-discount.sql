BEGIN;
SET LOCAL ROLE orders_owner;
ALTER TABLE orders.orders
    ADD COLUMN original_amount_cents integer CHECK (original_amount_cents > 0),
    ADD COLUMN discount_pct smallint CHECK (discount_pct BETWEEN 0 AND 50);

UPDATE orders.orders SET original_amount_cents = amount_cents, discount_pct = 0;

ALTER TABLE orders.orders
    ALTER COLUMN original_amount_cents SET NOT NULL,
    ALTER COLUMN discount_pct SET NOT NULL;
COMMIT;
