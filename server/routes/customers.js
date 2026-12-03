const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');
const { authMiddleware } = require('../authMiddleware');
const { generateDemoDataset } = require('../data/demoData');
const {
  BillingError, billingTransaction, clean, customerProfile, customerSegment, findByPhone, invoiceNumber,
  isSampleCustomer, money, normalizePhone, realCustomers, sampleCustomers
} = require('../services/customerBilling');

const router = express.Router();
router.use(authMiddleware);

const escapeRegex = value => value.replace(/[.*+?^$\{}()|[\]\\]/g, '\\$&');
const shopDate = date => new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);

function groupSales(sales) {
  const grouped = new Map();
  for (const sale of sales) {
    if (!grouped.has(sale.customerId)) grouped.set(sale.customerId, []);
    grouped.get(sale.customerId).push(sale);
  }
  return grouped;
}

function productBreakdown(sales) {
  const products = new Map();
  for (const sale of sales) {
    for (const item of sale.items || []) {
      if (item.productId?.startsWith('payment:')) continue;
      const name = item.name || 'Item';
      const product = products.get(name) || { name, count: 0, totalSpend: 0 };
      product.count += item.qty ?? 1;
      product.totalSpend += (item.price || 0) * (item.qty ?? 1);
      products.set(name, product);
    }
  }
  return [...products.values()];
}

// GET /api/customers - All customers for shop with search, filter, and optional pagination
router.get('/', async (req, res) => {
  try {
    const { segment, status, search, page, limit, paginated, sort, real } = req.query;
    const filter = { shopId: req.shopId, ...(real === 'true' ? realCustomers : {}) };
    if (typeof search === 'string' && search.trim()) {
      const pattern = new RegExp(escapeRegex(search.trim()), 'i');
      const normalized = normalizePhone(search);
      filter.$or = ['name', 'phone', 'city', 'id'].map(field => ({ [field]: pattern }));
      if (normalized) filter.$or.push({ normalizedPhone: normalized });
    }

    const [customers, summaries] = await Promise.all([
      db.customers.find(filter).lean(),
      db.sales.aggregate([
        { $match: { shopId: req.shopId, customerId: { $type: 'string' } } },
        { $group: { _id: '$customerId', totalSpent: { $sum: '$amount' }, totalTransactions: { $sum: 1 }, lastVisit: { $max: '$timestamp' } } }
      ])
    ]);
    const byId = new Map(summaries.map(({ _id, ...summary }) => [_id, summary]));
    const list = customers.map(customer => {
      const summary = byId.get(customer.id);
      if (!summary) return customerProfile(customer, []);
      const customerType = customerSegment(summary);
      return {
        ...customer,
        ...summary,
        isDemo: isSampleCustomer(customer),
        totalSpent: money(summary.totalSpent),
        averageOrderValue: money(summary.totalSpent / summary.totalTransactions),
        customerType,
        status: customerType === 'Inactive' ? 'Inactive' : 'Active'
      };
    }).filter(customer =>
      (!segment || segment === 'all' || customer.customerType === segment)
      && (!status || status === 'all' || customer.status === status)
    ).sort((a, b) => {
      const order = sort === 'recent' ? (b.lastVisit || 0) - (a.lastVisit || 0) : b.totalSpent - a.totalSpent;
      return order || b.createdAt - a.createdAt || a.id.localeCompare(b.id);
    });

    const total = list.length;
    res.setHeader('X-Total-Count', total);
    if (paginated === 'true' || (page && limit)) {
      const pageNum = Math.max(1, Math.floor(Number(page)) || 1);
      const limitNum = Math.max(1, Math.floor(Number(limit)) || 20);
      const offset = (pageNum - 1) * limitNum;
      return res.json({ customers: list.slice(offset, offset + limitNum), total, page: pageNum, totalPages: Math.ceil(total / limitNum) });
    }
    res.json(list);
  } catch (err) {
    console.error('Get customers error:', err);
    res.status(500).json({ error: 'Failed to retrieve customers' });
  }
});

const segmentRules = [
  { segment: 'High Value', color: '#a855f7', criteria: 'Purchased in the last 14 days, with lifetime spend of at least ₹4,500 or at least 12 orders', action: 'Offer early access to festival discounts' },
  { segment: 'Regular', color: '#10b981', criteria: 'Purchased in the last 14 days, with 3 or more orders and below the High Value thresholds', action: 'Offer staple combos on repeat visits' },
  { segment: 'New', color: '#3b82f6', criteria: 'No purchases yet, or 1–2 orders with a purchase in the last 14 days and spend below ₹4,500', action: 'Offer a welcome discount on the next visit' },
  { segment: 'At Risk', color: '#fbbf24', criteria: 'Last purchase was 15–45 days ago', action: 'Send a friendly reminder' },
  { segment: 'Inactive', color: '#94a3b8', criteria: 'Last purchase was more than 45 days ago', action: 'Offer a return-visit promotion or follow up on credit' }
];

// GET /api/customers/analytics - Metrics based on linked customer invoices
router.get('/analytics', async (req, res) => {
  try {
    const shopId = req.shopId;
    const sample = req.query.sample === 'true';
    const records = await db.customers.find({ shopId, ...(sample ? sampleCustomers : realCustomers) }).lean();
    const sales = await db.sales.find({
      shopId, customerId: { $in: records.map(c => c.id) }, ...(sample ? {} : { isDemo: { $ne: true } })
    })
      .select('customerId amount method items timestamp').lean();
    const grouped = groupSales(sales);
    const customers = records.map(customer => customerProfile(customer, grouped.get(customer.id) || []));
    const segmentationRules = segmentRules.map(rule => ({
      ...rule, count: customers.filter(customer => customer.customerType === rule.segment).length
    }));
    const counts = Object.fromEntries(segmentationRules.map(({ segment, count }) => [segment, count]));
    const totalCustomers = customers.length;
    const totalCustomerRevenue = money(sales.reduce((sum, sale) => sum + sale.amount, 0));
    const summary = {
      totalCustomers,
      activeCustomers: customers.filter(c => c.lastVisit && !['At Risk', 'Inactive'].includes(c.customerType)).length,
      newCustomers: counts.New,
      regularCustomers: counts.Regular,
      highValueCustomers: counts['High Value'],
      atRiskCustomers: counts['At Risk'],
      inactiveCustomers: counts.Inactive,
      totalCustomerRevenue,
      totalTransactions: sales.length,
      averageCustomerSpend: totalCustomers ? money(totalCustomerRevenue / totalCustomers) : 0,
      averageOrderValue: sales.length ? money(totalCustomerRevenue / sales.length) : 0,
      averageTxPerCustomer: totalCustomers ? (sales.length / totalCustomers).toFixed(1) : '0',
      totalCreditOutstanding: money(customers.reduce((sum, customer) => sum + (customer.totalCredit || 0), 0))
    };

    const topCustomers = field => [...customers].filter(c => c.totalTransactions > 0)
      .sort((a, b) => b[field] - a[field]).slice(0, 10)
      .map(c => ({ id: c.id, name: c.name, totalSpent: c.totalSpent, transactions: c.totalTransactions, segment: c.customerType }));
    const payments = new Map([
      ['cash', { name: 'Cash', value: 0, count: 0, color: '#10b981' }],
      ['upi', { name: 'UPI / Digital', value: 0, count: 0, color: '#3b82f6' }],
      ['card', { name: 'Card', value: 0, count: 0, color: '#f59e0b' }],
      ['udhaar', { name: 'Udhaar (Credit)', value: 0, count: 0, color: '#f43f5e' }]
    ]);
    const months = new Map();
    const activity = new Map();
    const monthFor = date => {
      const month = shopDate(date).slice(0, 7);
      if (!months.has(month)) months.set(month, { month, newCustomers: 0, revenue: 0 });
      return months.get(month);
    };
    for (const customer of customers) {
      if (customer.createdAt) monthFor(customer.createdAt).newCustomers++;
    }
    for (const sale of sales) {
      if (sale.timestamp) {
        const month = monthFor(sale.timestamp);
        month.revenue += sale.amount;

        const date = new Date(shopDate(sale.timestamp));
        date.setUTCDate(date.getUTCDate() - date.getUTCDay());
        const week = date.toISOString().slice(0, 10);
        const period = activity.get(week) || { date: week, transactions: 0, revenue: 0, customers: new Set() };
        period.transactions++;
        period.revenue += sale.amount;
        period.customers.add(sale.customerId);
        activity.set(week, period);
      }
      const payment = payments.get(sale.method);
      if (payment) {
        payment.value += sale.amount;
        payment.count++;
      }
    }

    // Include months with zero sales or registrations between recorded months.
    const monthKeys = [...months.keys()].sort();
    if (monthKeys.length) {
      const cursor = new Date(monthKeys[0] + '-01');
      const end = new Date(monthKeys.at(-1) + '-01');
      while (cursor <= end) {
        monthFor(cursor);
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      }
    }
    let cumulativeCustomers = 0;
    const monthlyCustomers = [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).map(month => {
      cumulativeCustomers += month.newCustomers;
      return { ...month, revenue: money(month.revenue), totalCustomers: cumulativeCustomers };
    });

    res.json({
      summary,
      charts: {
        topRevenueCustomers: topCustomers('totalSpent'),
        topFrequentCustomers: topCustomers('totalTransactions'),
        activityOverTime: [...activity.values()].sort((a, b) => a.date.localeCompare(b.date))
          .map(({ customers: visitors, ...period }) => ({ ...period, activeCustomersCount: visitors.size })),
        paymentDistribution: [...payments.values()].map(payment => ({ ...payment, value: money(payment.value) })),
        topProductsPurchased: productBreakdown(sales).sort((a, b) => b.count - a.count).slice(0, 8)
          .map(p => ({ name: p.name, unitsSold: p.count, revenue: money(p.totalSpend) })),
        segmentationBreakdown: segmentationRules.map(({ segment, count, color }) => ({ name: segment, count, color })),
        monthlyCustomers
      },
      segmentationRules
    });
  } catch (err) {
    console.error('Customer analytics error:', err);
    res.status(500).json({ error: 'Failed to calculate customer analytics' });
  }
});

// GET /api/customers/:id/details - Full customer details & purchase history
router.get('/:id/details', async (req, res) => {
  try {
    const shopId = req.shopId;
    const customer = await db.customers.findOne({ id: req.params.id, shopId }).lean();
    if (!customer) return res.status(404).json({ error: 'Customer not found' });

    const sales = await db.sales.find({ shopId, customerId: customer.id }).sort({ timestamp: -1 }).lean();
    const profile = customerProfile(customer, sales);
    res.json({
      customer: profile,
      sales: sales.map(sale => ({ ...sale, invoiceNumber: invoiceNumber(sale) })),
      topPurchasedProducts: productBreakdown(sales).sort((a, b) => b.totalSpend - a.totalSpend),
      paymentMethods: [...new Set(sales.map(sale => sale.method))],
      totalOrders: profile.totalTransactions,
      calculatedSpent: profile.totalSpent
    });
  } catch (err) {
    console.error('Customer details error:', err);
    res.status(500).json({ error: 'Failed to retrieve customer details' });
  }
});

// POST /api/customers/seed-demo and /seed-30-demo - Populate sample demo customers + sales + payments
const seedDemoHandler = async (req, res) => {
  try {
    const { products, customers, sales, payments } = generateDemoDataset(req.shopId);

    // 1. Ensure products exist so items are referenceable
    for (const p of products) {
      const exists = await db.products.findOne({ id: p.id, shopId: req.shopId });
      if (!exists) {
        await db.products.create(p);
      }
    }

    // 2. Insert or update 30 customers avoiding duplicate IDs
    let insertedCount = 0;
    for (const c of customers) {
      c.isDemo = true;
      const existing = await db.customers.findOne({ id: c.id, shopId: req.shopId });
      if (existing) {
        await db.customers.updateOne(
          { id: c.id, shopId: req.shopId },
          { $set: c }
        );
      } else {
        await db.customers.create(c);
        insertedCount++;
      }
    }

    // 3. Populate sales for these customers
    for (const s of sales) {
      s.isDemo = true;
      const existingSale = await db.sales.findOne({ id: s.id, shopId: req.shopId });
      if (!existingSale) {
        await db.sales.create(s);
      }
    }

    // 4. Populate payments
    if (payments && payments.length > 0) {
      for (const pay of payments) {
        const existingPay = await db.payments.findOne({ id: pay.id, shopId: req.shopId });
        if (existingPay) {
          await db.payments.updateOne({ id: pay.id, shopId: req.shopId }, { $set: pay });
        } else {
          await db.payments.create(pay);
        }
      }
    }

    res.json({
      success: true,
      count: customers.length,
      inserted: insertedCount,
      paymentsCount: payments ? payments.length : 0,
      message: 'Sample demo customer records loaded successfully.'
    });
  } catch (err) {
    console.error('Seed demo error:', err);
    res.status(500).json({ error: 'Failed to seed sample customer records', details: err.message });
  }
};

// POST /api/customers/seed-demo and legacy /seed-30-demo
router.post('/seed-demo', seedDemoHandler);
router.post('/seed-30-demo', seedDemoHandler);

async function customerPhone(shopId, value, currentId, session, sample = false) {
  if (value == null || (typeof value === 'string' && !value.trim())) return '';
  const phone = normalizePhone(value);
  if (!phone) throw new BillingError(400, 'Enter a valid 10-digit mobile number');
  if (sample) return phone;
  const existing = await findByPhone(shopId, phone, session);
  if (existing && existing.id !== currentId) throw new BillingError(409, 'A customer with this mobile number already exists');
  return phone;
}

function customerWriteError(err, res, message) {
  if (err instanceof BillingError) return res.status(err.status).json({ error: err.message });
  if (err.code === 11000) return res.status(409).json({ error: 'A customer with this mobile number already exists' });
  if (err.name === 'ValidationError') return res.status(400).json({ error: 'Invalid customer details' });
  console.error(message, err);
  res.status(500).json({ error: message });
}

// POST /api/customers - Add customer
router.post('/', async (req, res) => {
  try {
    const { name, phone, city, customerType, status, totalCredit } = req.body;
    if (!clean(name)) throw new BillingError(400, 'Customer name is required');
    const customer = await billingTransaction(async session => {
      const normalized = await customerPhone(req.shopId, phone, null, session);
      const totalDue = Number(totalCredit ?? 0);
      const amountPaid = Number(req.body.amountPaid ?? 0);
      const purchaseDate = req.body.lastVisit ? new Date(req.body.lastVisit) : undefined;
      if (!Number.isFinite(totalDue) || totalDue < 0 || !Number.isFinite(amountPaid) || amountPaid < 0) {
        throw new BillingError(400, 'Customer amounts must be valid nonnegative numbers');
      }
      if (purchaseDate && Number.isNaN(purchaseDate.getTime())) throw new BillingError(400, 'Invalid purchase date');
      const hasImport = req.body.amountPaid !== undefined;
      const record = new db.customers({
        id: uuidv4(), shopId: req.shopId, name: clean(name),
        phone: normalized, normalizedPhone: normalized || undefined,
        city: clean(city) || undefined, customerType, status,
        totalCredit: money(totalDue),
        ...(hasImport && {
          amountPaid: money(amountPaid),
          importedPaid: money(amountPaid),
          importedSpent: money(amountPaid + totalDue),
          importedLastVisit: purchaseDate,
          lastVisit: purchaseDate,
          paymentStatus: !totalDue ? 'Paid' : amountPaid > 0 ? 'Partially Paid' : 'Pending'
        })
      });
      return record.save({ session });
    });
    res.status(201).json(customer);
  } catch (err) {
    customerWriteError(err, res, 'Failed to create customer');
  }
});

// PUT /api/customers/:id - Update customer
router.put('/:id', async (req, res) => {
  try {
    const updated = await billingTransaction(async session => {
      const customer = await db.customers.findOne({ id: req.params.id, shopId: req.shopId }).session(session);
      if (!customer) throw new BillingError(404, 'Customer not found');

      if (req.body.name !== undefined) {
        if (!clean(req.body.name)) throw new BillingError(400, 'Customer name is required');
        customer.name = clean(req.body.name);
      }
      if (req.body.phone !== undefined) {
        const sample = isSampleCustomer(customer);
        const phone = await customerPhone(req.shopId, req.body.phone, customer.id, session, sample);
        customer.phone = phone;
        customer.normalizedPhone = !sample && phone ? phone : undefined;
      }
      if (req.body.city !== undefined) customer.city = clean(req.body.city);
      if (req.body.customerType) customer.customerType = req.body.customerType;
      if (req.body.status) customer.status = req.body.status;
      if (req.body.totalCredit !== undefined) customer.totalCredit = Math.max(0, Number(req.body.totalCredit) || 0);
      return customer.save({ session });
    });
    res.json(updated);
  } catch (err) {
    customerWriteError(err, res, 'Failed to update customer');
  }
});

// PUT /api/customers/:id/pay-credit - Customer pays udhaar
router.put('/:id/pay-credit', async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new BillingError(400, 'Amount must be positive');
    const result = await billingTransaction(async session => {
      const customer = await db.customers.findOne({ id: req.params.id, shopId: req.shopId }).session(session);
      if (!customer) throw new BillingError(404, 'Customer not found');
      const amountReceived = money(Math.min(customer.totalCredit || 0, amount));
      customer.totalCredit = money(customer.totalCredit - amountReceived);
      customer.amountPaid = money((customer.amountPaid || 0) + amountReceived);
      customer.paymentStatus = customer.totalCredit ? 'Partially Paid' : 'Paid';
      await customer.save({ session });
      return { success: true, newCredit: customer.totalCredit, amountReceived };
    });
    res.json(result);
  } catch (err) {
    customerWriteError(err, res, 'Failed to record credit payment');
  }
});

// DELETE /api/customers/:id - Delete customer
router.delete('/:id', async (req, res) => {
  try {
    const result = await db.customers.findOneAndDelete({ id: req.params.id, shopId: req.shopId });
    if (!result) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json({ success: true, message: 'Customer removed successfully' });
  } catch (err) {
    console.error('Delete customer error:', err);
    res.status(500).json({ error: 'Failed to delete customer' });
  }
});

module.exports = router;
