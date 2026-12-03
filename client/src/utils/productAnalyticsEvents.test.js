import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsProperties, billingEvents } from './productAnalyticsEvents.js';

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
