BEGIN;
SET LOCAL ROLE billing_owner;
SELECT documents.is_module('billing');
SELECT documents.is_document('billing.invoices');
COMMIT;
