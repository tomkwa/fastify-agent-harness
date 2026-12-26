BEGIN;
SET LOCAL ROLE orders_owner;
SELECT documents.is_module('orders');
SELECT documents.is_document('orders.orders');
ALTER TABLE orders.orders ADD COLUMN note text NOT NULL DEFAULT '';
GRANT UPDATE (note) ON orders.orders TO orders_app;

-- An older order may still miss its invoice. Billing accepts the invoices it already has.
INSERT INTO orders.effects (id, document, name, input)
SELECT gen_random_uuid(), 'orders/' || id, 'issueInvoice', jsonb_build_object('orderId', id, 'payableCents', amount_cents)
FROM orders.orders;
COMMIT;
