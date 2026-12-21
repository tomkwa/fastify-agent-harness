import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { brief } from './brief.ts';

void test('new provider method gets the owner contract and an existing example without consumer internals', () => {
  const b = brief('billing', 'getInvoiceAmount');
  assert.match(b, /Billing\.issue\(input: InvoiceInput\): Promise<void>/);
  assert.match(b, /issueInvoice\.test\.ts/);
  assert.match(b, /billing\/src\/operations\/issue\/execute\.ts/);
  assert.doesNotMatch(b, /packages\/orders|REUSE:/);
  assert.ok(b.length < 2200);
});

void test('existing method suggests reuse within its owner and from a dependent module', () => {
  assert.match(brief('orders', 'place'), /REUSE: place already exists/);
  assert.match(brief('orders', 'issue'), /REUSE: @app\/billing already exposes issue/);
});

void test('provider before caller, with only the public surface of the provider', () => {
  const b = brief('orders', 'invoiceTotal', 'billing');
  assert.match(b, /Public @app\/billing: Billing\.issue/);
  assert.match(b, /in billing first/);
  assert.doesNotMatch(b, /billing\/src\/infrastructure|billing\.invoices/);
});

void test('unknown, self and reverse dependencies cannot produce a normal implementation brief', () => {
  for (const dep of ['other', 'billing', 'orders']) {
    assert.throws(() => brief('billing', 'total', dep), /FACTORY-001/);
  }
  for (const invalid of ['..', 'constructor', '__proto__', 'absent', 'orders;echo']) {
    assert.throws(() => brief(invalid, 'place'), /FACTORY-002/);
  }
  assert.throws(() => brief('orders', '../malformed'), /FACTORY-002/);
});

void test('the exact reference and section chosen for each task exist in the pinned snapshot', () => {
  for (const b of [
    brief('billing', 'issue'),
    brief('billing', 'amount'),
    brief('orders', 'total', 'billing'),
  ]) {
    const [, path, section] = /before coding: (docs\/addy\/.+?) — (.+)\./.exec(b);
    const file = readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
    assert.ok(file.includes(' ' + section));
  }
});
