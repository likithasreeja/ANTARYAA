import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsProperties, billingEvents, billingEventTime, CHECKOUT_FLAG, loadCheckoutVariant,
  POS_COUNTER_COMPLETION, POS_COUNTER_EXPERIMENT, POS_COUNTER_EXPOSURE, posCounterGroupKey } from './productAnalyticsEvents.js';

// Mirrors posthog-js: flag answers land in shared storage, and reloadFeatureFlagsAsync settles only
// for an evaluation requested after the call.
function fakePostHog(distinctId, storedVariant) {
  const sdk = {
    id: distinctId, stored: storedVariant, identified: [], reads: [], pending: [],
    get_distinct_id: () => sdk.id,
    identify(id) { sdk.identified.push(id); sdk.id = id; },
    getFeatureFlag(key, options) { sdk.reads.push([key, options]); return sdk.stored; },
    featureFlags: { reloadFeatureFlagsAsync: () => new Promise(resolve => sdk.pending.push({ distinctId: sdk.id, resolve })) },
    answer(variant, status = 'loaded') {
      if (status === 'loaded') sdk.stored = variant;
      sdk.pending.shift().resolve({ status });
    }
  };
  return sdk;
}

test('analytics projects a narrow schema with no contact info or URL parameters', () => {
  assert.deepEqual(analyticsProperties('Product Searched', {
    query: 'Name 9876543210', phone: '9876543210', result_count: 1, query_length: 15,
    product_id: 'P-10', product_category: 'private person name'
  }), { product_id: 'P-10', product_category: 'Other', result_count: 1, query_length: 15 });
  assert.deepEqual(analyticsProperties('Page Viewed', { route: '/sale?token=XYZ', url: 'secret' }), { route: '/other' });
  assert.deepEqual(analyticsProperties('Customer Created', { customer_id: 'owner@example.com', phone: '123' }), {});
  assert.equal(analyticsProperties('anything_else', {}), null);
});

test('billing events represent the stored bill, its payment case and actual customer state', () => {
  const bill = {
    id: 'INV-1', customerId: 'CUST-1', total: 1500, paymentType: 'udhaar',
    analytics: { segment: 'Regular', previousSegment: 'New', purchaseCount: 3 }
  };
  assert.deepEqual(billingEvents(bill, { checkout_id: 'checkout-1' }).map(([name]) => name), [
    'Bill Generated', 'Checkout Completed', 'Udhaar Recorded', 'Repeat Purchase', 'Customer Segmented'
  ]);
  assert.ok(billingEvents({ ...bill, paymentType: 'cash' }).some(([name]) => name === 'Payment Completed'));
  const upi = { ...bill, paymentType: 'upi', paymentId: 'PAY-1' };
  assert.equal(billingEvents(upi).find(([name]) => name === 'Payment Completed')[1].payment_id, 'PAY-1');
  assert.ok(!billingEvents(upi, { surface: 'payments' }).some(([name]) => name === 'Payment Completed'));
  assert.deepEqual(billingEvents({ ...bill, isDemo: true }), []);
});

test('checkout completion needs a checkout attempt and keeps the browser clock', () => {
  const bill = { id: 'INV-1', total: 42, paymentType: 'cash', createdAt: '2026-12-08T05:00:00.000Z' };
  assert.ok(!billingEvents(bill, { quantity: 1 }).some(([name]) => name === 'Checkout Completed'));
  const withAttempt = billingEvents(bill, {
    checkout_id: 'checkout-1', checkout_variant: 'test', experiment_key: CHECKOUT_FLAG, duration_ms: 900
  });
  assert.deepEqual(analyticsProperties('Checkout Completed', withAttempt.find(([name]) => name === 'Checkout Completed')[1]), {
    checkout_id: 'checkout-1', invoice_id: 'INV-1', checkout_variant: 'test',
    experiment_key: CHECKOUT_FLAG, surface: 'quick_sale', duration_ms: 900
  });
  assert.deepEqual(analyticsProperties('Checkout Completed', { experiment_key: 'antarya-quick-sale-checkout' }), {});
  // Exposure is stamped by the browser. Completion on the API clock could land before it.
  assert.equal(billingEventTime('Checkout Completed', bill), undefined);
  assert.equal(billingEventTime('Bill Generated', bill), bill.createdAt);
  assert.equal(billingEventTime('Payment Completed', bill), Date.parse(bill.createdAt) + 1);
});

test('buyer selection is timed with the experiment context and no customer information', () => {
  assert.deepEqual(analyticsProperties('Checkout Buyer Selected', {
    checkout_id: 'checkout-1', checkout_variant: 'test', experiment_key: CHECKOUT_FLAG,
    surface: 'quick_sale', duration_ms: 800, customer_id: 'CUST-1', search: '5550001001'
  }), { checkout_id: 'checkout-1', checkout_variant: 'test', experiment_key: CHECKOUT_FLAG, surface: 'quick_sale', duration_ms: 800 });
});

test('fixed POS experiment separates counters by shop and keeps pilot fields out of the exposure', () => {
  assert.equal(posCounterGroupKey('shop-1', 'counter-1'), 'shop-1:counter-1');
  assert.equal(posCounterGroupKey('shop-1', 'counter-2'), 'shop-1:counter-2');
  assert.notEqual(posCounterGroupKey('shop-1', 'counter-1'), posCounterGroupKey('shop-2', 'counter-1'));
  assert.equal(posCounterGroupKey('shop-1', 'counter-3'), undefined);
  assert.equal(posCounterGroupKey('owner@example.com', 'counter-1'), undefined);
  const fields = { checkout_id: 'pos-1', counter_id: 'counter-2', checkout_variant: 'test',
    experiment_key: POS_COUNTER_EXPERIMENT };
  assert.deepEqual(analyticsProperties(POS_COUNTER_EXPOSURE, {
    ...fields, pilot_round: 'round-2', customer_id: 'cust-1'
  }), fields);
  assert.deepEqual(analyticsProperties(POS_COUNTER_COMPLETION, { ...fields, duration_ms: 700 }),
    { ...fields, duration_ms: 700 });
});

test('the checkout variant comes from an evaluation requested for the signed-in shop', async () => {
  // Sign-in while the anonymous visitor's evaluation is still in flight.
  const sdk = fakePostHog('anonymous-visitor');
  let resolved = false;
  const loading = loadCheckoutVariant(sdk, 'shop-1').then(variant => { resolved = true; return variant; });
  assert.deepEqual(sdk.identified, ['shop-1']);
  assert.equal(sdk.pending[0].distinctId, 'shop-1');
  sdk.stored = 'test'; // the anonymous answer lands first
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resolved, false);
  sdk.answer('control');
  assert.equal(await loading, 'control');
  assert.deepEqual(sdk.reads, [[CHECKOUT_FLAG, { send_event: false }]]);

  // A reload in a tab that already holds the shop identity asks again without a second identify.
  const returning = fakePostHog('shop-1', 'control');
  const reloaded = loadCheckoutVariant(returning, 'shop-1');
  assert.deepEqual(returning.identified, []);
  returning.answer('test');
  assert.equal(await reloaded, 'test');
});

test('the checkout variant stays unresolved without a usable evaluation for the shop', async () => {
  for (const status of ['error', 'skipped', 'cancelled']) {
    const sdk = fakePostHog('shop-1', 'test');
    const loading = loadCheckoutVariant(sdk, 'shop-1');
    sdk.answer(undefined, status);
    assert.equal(await loading, undefined, status);
  }
  for (const value of [undefined, false, true, 'holdout']) {
    const sdk = fakePostHog('shop-1');
    const loading = loadCheckoutVariant(sdk, 'shop-1');
    sdk.answer(value);
    assert.equal(await loading, undefined, String(value));
  }
  const signedOut = fakePostHog('anonymous-visitor');
  const loading = loadCheckoutVariant(signedOut, 'shop-1');
  signedOut.id = 'next-visitor';
  signedOut.answer('test');
  assert.equal(await loading, undefined);
  const older = fakePostHog('shop-1', 'test');
  delete older.featureFlags.reloadFeatureFlagsAsync;
  assert.equal(await loadCheckoutVariant(older, 'shop-1'), undefined);
});
