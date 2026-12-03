const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { test } = require('node:test');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
// Keep this suite local even when server/.env contains external service credentials.
process.env.SUPABASE_URL = '';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.UPI_MERCHANT_VPA = 'billing-test@example';
const { app } = require('./index');
const { db } = require('./db');

test('checkout commits linked invoices, stock and CRM data to MongoDB', async () => {
  const mongo = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: { downloadDir: path.join(__dirname, '.cache', 'mongodb-binaries') }
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';

  async function request(route, { token, body, method = body ? 'POST' : 'GET', status = 200 } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(base + route, { headers, method, body: JSON.stringify(body) });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }

  const credentials = { phone: '9700000091', password: 'Antarya-Test-123!' };
  const register = details => request('/auth/register', {
    body: { name: 'Billing integration test', ownerName: 'Test owner', ...details },
    status: 201
  });

  try {
    await mongoose.connect(mongo.getUri());
    const owner = await register(credentials);
    let { token } = owner;
    const items = [{ productId: 'rice', productName: 'Rice', quantity: 1, price: 500 }];
    await db.products.create({ id: 'rice', shopId: owner.shop.id, name: 'Rice', quantity: 20, unit: 'kg', costPrice: 250, sellingPrice: 500 });
    const productStock = async () => (await db.products.findOne({ shopId: owner.shop.id, id: 'rice' })).quantity;
    const bill = (body, status = 201) => request('/sales', {
      token, body: { requestId: randomUUID(), items, ...body }, status
    });
    const profile = id => request('/customers/' + id + '/details', { token });
    const analytics = () => request('/customers/analytics', { token });

    const payment = await request('/payments', {
      token, body: { amount: 500, customerName: 'Ravi', customerPhone: '9876543210', purpose: 'checkout' }, status: 201
    });
    const firstCheckout = {
      paymentType: 'upi', paymentId: payment.id, customerName: 'Ravi',
      customerPhone: '+91 98765-43210', customerCity: 'Pune', requestId: randomUUID()
    };
    await bill(firstCheckout, 409);
    assert.equal((await analytics()).summary.totalCustomers, 0);
    assert.equal(await productStock(), 20);
    await request('/payments/' + payment.id + '/status', { token, method: 'PUT', body: { status: 'Paid' } });
    const first = await bill(firstCheckout);
    assert.equal(first.total, 500);
    assert.equal(first.paymentId, payment.id);
    assert.deepEqual(first.analytics, { customerCreated: true, purchaseCount: 1, segment: 'New' });
    assert.ok(first.invoiceNumber);
    assert.equal((await bill({ ...firstCheckout, requestId: randomUUID() }, 200)).id, first.id);
    const id = first.customerId;
    assert.equal((await profile(id)).customer.totalTransactions, 1);

    const second = await bill({
      paymentType: 'cash', items: [{ ...items[0], quantity: 2 }],
      customerName: 'Ravi Kumar', customerPhone: '09876543210'
    });
    assert.equal(second.customerId, id);
    assert.deepEqual(second.analytics, { customerCreated: false, purchaseCount: 2, segment: 'New', previousSegment: 'New' });
    let details = await profile(id);
    assert.equal(details.customer.totalSpent, 1500);
    assert.equal(details.customer.averageOrderValue, 750);
    assert.equal(details.customer.totalTransactions, 2);
    assert.equal(details.customer.name, 'Ravi Kumar');
    assert.equal(details.customer.city, 'Pune');

    const credit = await bill({ paymentType: 'udhaar', customerId: id });
    details = await profile(id);
    assert.equal(details.customer.totalCredit, 500);
    assert.equal(details.customer.customerType, 'Regular');
    assert.deepEqual(new Set(details.paymentMethods), new Set(['upi', 'cash', 'udhaar']));
    assert.ok(details.sales.some(sale => sale.invoiceNumber === credit.invoiceNumber && sale.items[0].qty === 1));
    assert.equal(await productStock(), 16);

    const walkIn = await bill({ paymentType: 'cash' });
    assert.equal(walkIn.customerId, undefined);
    assert.equal((await request('/customers', { token })).length, 1);
    await bill({
      customerName: 'Failed', customerPhone: '9087654321',
      items: [...items, { name: 'Invalid item', price: 30, qty: -1 }]
    }, 400);
    assert.equal(await productStock(), 15, 'invalid second item rolls back the first item stock change');
    assert.equal((await request('/customers', { token })).length, 1);

    const repeat = { customerId: id, requestId: randomUUID(), items };
    const duplicate = await Promise.all([0, 1].map(async () => {
      const response = await fetch(base + '/sales', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(repeat)
      });
      return { status: response.status, sale: await response.json() };
    }));
    assert.deepEqual(duplicate.map(result => result.status).sort(), [200, 201]);
    assert.equal(duplicate[0].sale.id, duplicate[1].sale.id);
    assert.equal(await productStock(), 14);

    const unstockedItems = [{ name: 'Loose Rice', qty: 1, price: 500 }];
    const concurrent = await Promise.all([
      bill({ customerName: 'Asha', customerPhone: '+91 96666 11111', items: unstockedItems }),
      bill({ customerName: 'Asha', customerPhone: '9666611111', items: unstockedItems })
    ]);
    assert.equal(concurrent[0].customerId, concurrent[1].customerId);
    assert.equal((await profile(concurrent[0].customerId)).customer.totalTransactions, 2);
    assert.equal(await productStock(), 14);

    const otherOwner = await register({ ...credentials, phone: '9700000092' });
    await request('/sales', { token: otherOwner.token, body: { items, customerId: id }, status: 404 });
    const otherSale = await request('/sales', {
      token: otherOwner.token, body: { items, customerName: 'Other Ravi', customerPhone: '9876543210' }, status: 201
    });
    assert.notEqual(otherSale.customerId, id);
    await db.customers.create({ id: 'legacy', shopId: owner.shop.id, name: 'Legacy', phone: '+91 (96444) 33333' });
    assert.equal((await bill({ customerName: 'Legacy', customerPhone: '9644433333' })).customerId, 'legacy');

    await mongoose.disconnect();
    await mongoose.connect(mongo.getUri());
    ({ token } = await request('/auth/login', { body: credentials }));
    details = await profile(id);
    assert.equal(details.totalOrders, 4);
    assert.equal(details.customer.totalSpent, 2500);
    assert.equal(details.customer.averageOrderValue, 625);
    assert.equal(details.customer.totalCredit, 500);
    assert.equal(details.sales.find(sale => sale.id === first.id).invoiceNumber, first.invoiceNumber);

    await request('/customers/seed-demo', { token, body: {} });
    const crm = await analytics();
    assert.equal(crm.summary.totalCustomers, 3);
    assert.equal(crm.summary.totalCustomerRevenue, 4000);
    assert.equal(crm.summary.totalTransactions, 7);
    assert.equal(crm.summary.totalCreditOutstanding, 500);
    assert.equal(crm.charts.monthlyCustomers.at(-1).totalCustomers, 3);
    assert.equal(crm.charts.monthlyCustomers.reduce((sum, month) => sum + month.revenue, 0), 4000);
    assert.equal(crm.charts.topProductsPurchased[0].name, 'Rice');
    assert.equal((await request('/sales', { token })).find(sale => sale.id === first.id).customerId, id);

    await db.sales.updateMany({ shopId: owner.shop.id, customerId: id }, { $set: { timestamp: new Date(Date.now() - 30 * 86400000) } });
    assert.equal((await profile(id)).customer.customerType, 'At Risk');
    await db.sales.updateMany({ shopId: owner.shop.id, customerId: id }, { $set: { timestamp: new Date(Date.now() - 46 * 86400000) } });
    assert.equal((await profile(id)).customer.customerType, 'Inactive');
    await bill({ customerId: id, items: [{ ...items[0], quantity: 5 }] });
    assert.equal((await profile(id)).customer.customerType, 'High Value');

    // Counter POS links its local receipt to the authenticated owner's MongoDB invoice.
    const posBody = {
      requestId: randomUUID(), customerId: id, paymentMode: 'Udhaar',
      items: [{ productId: 4, qty: 1 }]
    };
    const counterBill = await request('/live/bill', { token, body: posBody });
    assert.equal(counterBill.account.synced, true);
    assert.equal(counterBill.account.customerId, id);
    const replay = await request('/live/bill', { token, body: posBody });
    assert.deepEqual(replay.sale, counterBill.sale);
    assert.equal((await profile(id)).customer.totalCredit, 500 + counterBill.sale.total_amount);
    assert.ok((await profile(id)).sales.some(sale => sale.invoiceNumber === counterBill.account.invoiceNumber));
    const secondPosBill = {
      ...posBody, requestId: randomUUID(), customerId: undefined,
      customerName: 'Counter buyer', customerPhone: '9066600012', paymentMode: 'Cash'
    };
    const savedMethod = db.sales.prototype.save;
    db.sales.prototype.save = function (...args) {
      if (this.counterReceipt) throw new Error('Injected CRM write failure');
      return savedMethod.apply(this, args);
    };
    try {
      const pending = await request('/live/bill', { token, body: secondPosBill, status: 503 });
      assert.equal(pending.counterSaved, true);
      assert.equal(await db.customers.countDocuments({ shopId: owner.shop.id, normalizedPhone: '9066600012' }), 0);
    } finally {
      db.sales.prototype.save = savedMethod;
    }
    const liveStock = async () => (await request('/live/products')).products.find(product => product.id === 4).quantity;
    const alreadyDeducted = await liveStock();
    const retried = await request('/live/bill', { token, body: secondPosBill });
    assert.equal(retried.account.synced, true);
    assert.equal(await liveStock(), alreadyDeducted, 'retry leaves stock deducted exactly once');
    assert.equal((await profile(retried.account.customerId)).totalOrders, 1);

    const samples = await request('/customers/analytics?sample=true', { token });
    assert.equal(samples.summary.totalCustomers, 30);
    assert.equal(samples.summary.totalCustomerRevenue, 4000);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await mongo.stop();
  }
});
