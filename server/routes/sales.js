const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');
const { authMiddleware } = require('../authMiddleware');
const {
  BillingError, billingTransaction, clean, invoiceNumber, isSampleCustomer, money, persistPurchase,
  resolveBuyer, validateBuyer
} = require('../services/customerBilling');

const router = express.Router();
router.use(authMiddleware);


function saleResponse(sale) {
  return {
    id: sale.id,
    shopId: sale.shopId,
    invoiceNumber: invoiceNumber(sale),
    total: sale.amount,
    paymentType: sale.method,
    createdAt: sale.timestamp,
    items: sale.items,
    customerId: sale.customerId,
    analytics: sale.analytics,
    isDemo: sale.isDemo,
    paymentId: sale.paymentId,
    customerName: sale.customerName
  };
}

async function recordItems(shopId, items, session) {
  const processed = [];
  for (const item of items) {
    const productId = clean(item?.productId);
    const name = clean(item?.productName || item?.name);
    const qty = Number(item?.quantity ?? item?.qty ?? 1);
    if (!Number.isFinite(qty) || qty <= 0 || (!productId && !name)) {
      throw new BillingError(400, 'Each sale item needs a product and a positive quantity');
    }

    let product;
    if (productId) {
      product = await db.products.findOne({ shopId, $or: [{ id: productId }, { name: productId }] }).session(session);
    }
    if (!product && name) product = await db.products.findOne({ shopId, name }).session(session);

    const inputPrice = item.price ?? product?.sellingPrice;
    const price = typeof inputPrice === 'number' || clean(inputPrice) ? Number(inputPrice) : NaN;
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(qty * price)) {
      throw new BillingError(400, 'Each sale item needs a valid price');
    }

    processed.push({
      productId: product?.id || productId || uuidv4(),
      name: product?.name || name || productId,
      qty,
      price,
      unit: product?.unit || clean(item.unit),
      costPrice: product?.costPrice,
      category: product?.category
    });

    if (product) {
      product.quantity = Math.max(0, product.quantity - qty);
      await product.save({ session });
    }
  }
  return processed;
}

// POST /api/sales - Record a new sale
router.post('/', async (req, res) => {
  try {
    const { items, paymentId } = req.body;
    const requestId = clean(req.body.requestId);
    const shopId = req.shopId;
    if (req.body.requestId !== undefined && (!requestId || requestId.length > 128)) {
      throw new BillingError(400, 'Invalid checkout request ID');
    }
    if (paymentId !== undefined && (typeof paymentId !== 'string' || !paymentId.trim())) {
      throw new BillingError(400, 'Invalid payment ID');
    }

    let method = clean(req.body.paymentType || req.body.paymentMethod || 'cash').toLowerCase();
    if (method === 'credit') method = 'udhaar';
    if (method === 'online') method = 'upi';
    if (!['cash', 'upi', 'udhaar', 'card'].includes(method)) {
      throw new BillingError(400, 'Unsupported payment method');
    }
    if (!Array.isArray(items) || !items.length) throw new BillingError(400, 'Sale items are required');

    const buyer = validateBuyer(req.body);
    if (method === 'udhaar' && !buyer.id && !buyer.phone) {
      throw new BillingError(400, 'Select or enter a customer for an Udhaar bill');
    }

    const id = uuidv4();
    const result = await billingTransaction(async session => {
      if (requestId) {
        const existing = await db.sales.findOne({ shopId, requestId }).session(session);
        if (existing) return { sale: existing, duplicate: true };
      }

      let payment;
      if (paymentId) {
        payment = await db.payments.findOne({ shopId, id: paymentId }).session(session);
        if (!payment) throw new BillingError(404, 'Payment not found for this sale');
        if (payment.saleId) {
          const existing = await db.sales.findOne({ shopId, id: payment.saleId }).session(session);
          if (existing) return { sale: existing, duplicate: true };
          throw new BillingError(409, 'Payment is already linked to another sale');
        }
        if (method !== 'upi' || payment.purpose !== 'checkout' || !['Paid', 'Successful'].includes(payment.status)) {
          throw new BillingError(409, 'This checkout payment has not been completed');
        }
        if (payment.customerId && payment.customerId !== 'walk-in' && !payment.customerId.startsWith('CUST-GUEST-')
            && payment.customerId !== buyer.id) {
          throw new BillingError(409, 'The payment is linked to a different customer');
        }
      }

      const customer = await resolveBuyer(shopId, buyer, session);
      const processed = await recordItems(shopId, items, session);
      const amount = money(processed.reduce((sum, item) => sum + item.qty * item.price, 0));
      if (!Number.isFinite(amount)) throw new BillingError(400, 'Invalid bill total');
      if (payment && money(Number(payment.amountPaid)) !== amount) {
        throw new BillingError(409, 'The paid amount does not match the bill total');
      }

      const sale = new db.sales({
        id, shopId, paymentId: payment?.id, requestId: requestId || undefined, invoiceNumber: 'INV-' + id.toUpperCase(),
        customerId: customer?.id, customerName: customer?.name,
        method, items: processed, amount, isDemo: isSampleCustomer(customer)
      });
      await sale.save({ session });
      await persistPurchase(customer, sale, session);

      if (payment) {
        payment.saleId = sale.id;
        payment.invoiceNumber = sale.invoiceNumber;
        if (customer) {
          payment.customerId = customer.id;
          payment.customerName = customer.name;
          payment.customerPhone = customer.phone;
        }
        await payment.save({ session });
      }
      return { sale, duplicate: false };
    });
    res.status(result.duplicate ? 200 : 201).json({ ...saleResponse(result.sale), duplicate: result.duplicate });
  } catch (err) {
    if (err instanceof BillingError) return res.status(err.status).json({ error: err.message });
    console.error('Sale error:', err);
    res.status(500).json({ error: 'Could not record the sale' });
  }
});

// GET /api/sales - Get sales history
router.get('/', async (req, res) => {
  try {
    const { date, limit } = req.query;
    
    let query = { shopId: req.shopId };
    if (date) {
      const startDate = new Date(date);
      const endDate = new Date(date);
      endDate.setDate(endDate.getDate() + 1);
      query.timestamp = { $gte: startDate, $lt: endDate };
    }

    let salesQuery = db.sales.find(query).sort({ timestamp: -1 });
    if (limit) {
      salesQuery = salesQuery.limit(Number(limit));
    }

    const sales = await salesQuery;
    
    res.json(sales.map(saleResponse));
  } catch (err) {
    console.error('Get sales error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/sales/today
router.get('/today', async (req, res) => {
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    const startDate = new Date(todayStr);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 1);

    const sales = await db.sales.find({ 
      shopId: req.shopId,
      timestamp: { $gte: startDate, $lt: endDate }
    });

    const totalSales = sales.reduce((sum, s) => sum + s.amount, 0);
    const totalTransactions = sales.length;
    const cashSales = sales.filter(s => s.method === 'cash').reduce((sum, s) => sum + s.amount, 0);
    const creditSales = sales.filter(s => s.method === 'udhaar').reduce((sum, s) => sum + s.amount, 0);

    const mappedSales = sales.map(saleResponse);

    res.json({
      date: todayStr,
      totalSales,
      totalTransactions,
      cashSales,
      creditSales,
      sales: mappedSales
    });
  } catch (err) {
    console.error('Get today sales error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/sales/summary - Weekly/Monthly summary
router.get('/summary', async (req, res) => {
  try {
    // A simplified summary using finding all sales. 
    // In production with lots of a sales, this should use MongoDB aggregates.
    const sales = await db.sales.find({ shopId: req.shopId });
    const now = new Date();

    // Map legacy structure for aggregation
    const mappedSales = sales.map(s => ({
      total: s.amount,
      createdAt: s.timestamp.toISOString(),
      paymentType: s.method
    }));

    // Today
    const today = now.toISOString().split('T')[0];
    const todaySales = mappedSales.filter(s => s.createdAt.startsWith(today));

    // Yesterday
    const yesterday = new Date(now - 86400000).toISOString().split('T')[0];
    const yesterdaySales = mappedSales.filter(s => s.createdAt.startsWith(yesterday));

    // This week (last 7 days)
    const weekAgo = new Date(now - 7 * 86400000);
    const weekSales = mappedSales.filter(s => new Date(s.createdAt) >= weekAgo);

    // This month
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthSales = mappedSales.filter(s => s.createdAt.startsWith(monthStart));

    // Daily breakdown for last 7 days
    const dailyBreakdown = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now - i * 86400000);
      const dateStr = d.toISOString().split('T')[0];
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
      const daySales = mappedSales.filter(s => s.createdAt.startsWith(dateStr));
      
      dailyBreakdown.push({
        date: dateStr,
        day: dayName,
        total: daySales.reduce((sum, s) => sum + s.total, 0),
        count: daySales.length
      });
    }

    // Recent sales (last 5)
    const recentSales = sales
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, 5)
      .map(s => ({
        amount: s.amount,
        method: s.method,
        items: s.items,
        timestamp: s.timestamp.toISOString()
      }));

    res.json({
      today: {
        total: todaySales.reduce((sum, s) => sum + s.total, 0),
        count: todaySales.length,
        cash: todaySales.filter(s => s.paymentType === 'cash').reduce((sum, s) => sum + s.total, 0),
        udhaar: todaySales.filter(s => s.paymentType === 'udhaar').reduce((sum, s) => sum + s.total, 0)
      },
      yesterday: {
        total: yesterdaySales.reduce((sum, s) => sum + s.total, 0)
      },
      thisWeek: {
        total: weekSales.reduce((sum, s) => sum + s.total, 0),
        count: weekSales.length
      },
      thisMonth: {
        total: monthSales.reduce((sum, s) => sum + s.total, 0),
        count: monthSales.length
      },
      dailyBreakdown,
      recentSales
    });
  } catch (err) {
    console.error('Summary error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
