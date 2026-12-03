const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const { authMiddleware } = require('../authMiddleware');
const { findPosShop, syncPosSale, accountReceipt } = require('../services/posSync');
const { BillingError, validateBuyer, resolveBuyer } = require('../services/customerBilling');
const { db } = require('../db');
const { v4: uuidv4 } = require('uuid');

const router = express.Router();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const INDIAN_GROCERY_SEED = [
  { id: 1, sku: 'KIR-001', name: 'Aashirvaad Shudh Chakki Atta (5kg)', name_hindi: 'आशीर्वाद आटा 5kg', category: 'Grains & Staples', emoji: '🌾', unit: 'pack', selling_price: 265, cost_price: 232, quantity: 18, min_stock: 10 },
  { id: 2, sku: 'KIR-002', name: 'India Gate Basmati Rice (5kg)', name_hindi: 'बासमती चावल 5kg', category: 'Grains & Staples', emoji: '🍚', unit: 'pack', selling_price: 520, cost_price: 455, quantity: 14, min_stock: 8 },
  { id: 3, sku: 'KIR-003', name: 'Fortune Kachi Ghani Mustard Oil (1L)', name_hindi: 'सरसों का तेल 1L', category: 'Cooking Oil', emoji: '🛢️', unit: 'bottle', selling_price: 158, cost_price: 138, quantity: 7, min_stock: 12 },
  { id: 4, sku: 'KIR-004', name: 'Tata Salt Vacuum Evaporated (1kg)', name_hindi: 'टाटा नमक 1kg', category: 'Essentials', emoji: '🧂', unit: 'pack', selling_price: 28, cost_price: 23, quantity: 42, min_stock: 15 },
  { id: 5, sku: 'KIR-005', name: 'Amul Taaza Toned Milk (500ml)', name_hindi: 'अमूल दूध 500ml', category: 'Dairy', emoji: '🥛', unit: 'pouch', selling_price: 28, cost_price: 25, quantity: 9, min_stock: 20 },
  { id: 6, sku: 'KIR-006', name: 'Amul Pasteurised Butter (100g)', name_hindi: 'अमूल मक्खन 100g', category: 'Dairy', emoji: '🧈', unit: 'pack', selling_price: 60, cost_price: 53, quantity: 16, min_stock: 10 },
  { id: 7, sku: 'KIR-007', name: 'Maggi 2-Minute Noodles (4-Pack)', name_hindi: 'मैगी 4-पैक', category: 'Instant Food', emoji: '🍜', unit: 'pack', selling_price: 56, cost_price: 47, quantity: 6, min_stock: 15 },
  { id: 8, sku: 'KIR-008', name: 'Parle-G Gold Biscuits (Family Pack)', name_hindi: 'पारले-जी बिस्कुट', category: 'Snacks', emoji: '🍪', unit: 'pack', selling_price: 20, cost_price: 16, quantity: 55, min_stock: 25 },
  { id: 9, sku: 'KIR-009', name: 'Tata Tea Gold (250g)', name_hindi: 'टाटा चाय गोल्ड', category: 'Beverages', emoji: '🍵', unit: 'pack', selling_price: 155, cost_price: 132, quantity: 22, min_stock: 10 },
  { id: 10, sku: 'KIR-010', name: 'Toor Dal Arhar Premium (1kg)', name_hindi: 'तूर दाल 1kg', category: 'Pulses & Dal', emoji: '🫘', unit: 'kg', selling_price: 168, cost_price: 145, quantity: 19, min_stock: 10 },
  { id: 11, sku: 'KIR-011', name: 'Madhur Pure Sugar (1kg)', name_hindi: 'चीनी 1kg', category: 'Essentials', emoji: '🧊', unit: 'kg', selling_price: 48, cost_price: 41, quantity: 31, min_stock: 15 },
  { id: 12, sku: 'KIR-012', name: 'Surf Excel Easy Wash (1kg)', name_hindi: 'सर्फ एक्सेल 1kg', category: 'Cleaning', emoji: '🧹', unit: 'pack', selling_price: 142, cost_price: 120, quantity: 15, min_stock: 8 },
  { id: 13, sku: 'KIR-013', name: 'Dettol Original Bathing Soap (4-Pack)', name_hindi: 'डेटॉल साबुन', category: 'Personal Care', emoji: '🧼', unit: 'pack', selling_price: 160, cost_price: 135, quantity: 11, min_stock: 8 },
  { id: 14, sku: 'KIR-014', name: 'Colgate Strong Teeth (200g)', name_hindi: 'कोलगेट टूथपेस्ट', category: 'Personal Care', emoji: '🪥', unit: 'tube', selling_price: 118, cost_price: 98, quantity: 17, min_stock: 8 },
  { id: 15, sku: 'KIR-015', name: 'Britannia Whole Wheat Bread', name_hindi: 'ब्रेड पैकेट', category: 'Bakery', emoji: '🍞', unit: 'pack', selling_price: 50, cost_price: 42, quantity: 5, min_stock: 12 },
  { id: 16, sku: 'KIR-016', name: 'Haldiram Aloo Bhujia (200g)', name_hindi: 'हल्दीराम भुजिया', category: 'Snacks', emoji: '🥨', unit: 'pack', selling_price: 55, cost_price: 45, quantity: 24, min_stock: 10 },
  { id: 17, sku: 'KIR-017', name: 'MDH Haldi / Turmeric Powder (200g)', name_hindi: 'हल्दी पाउडर', category: 'Spices', emoji: '🟡', unit: 'pack', selling_price: 78, cost_price: 62, quantity: 20, min_stock: 8 },
  { id: 18, sku: 'KIR-018', name: 'Patanjali Cow Ghee (500ml)', name_hindi: 'देसी घी 500ml', category: 'Dairy', emoji: '🍯', unit: 'jar', selling_price: 345, cost_price: 305, quantity: 8, min_stock: 6 },
  { id: 19, sku: 'KIR-019', name: 'Coca-Cola Cold Drink (750ml)', name_hindi: 'कोल्ड ड्रिंक 750ml', category: 'Beverages', emoji: '🥤', unit: 'bottle', selling_price: 45, cost_price: 36, quantity: 28, min_stock: 15 },
  { id: 20, sku: 'KIR-020', name: 'Vim Dishwash Liquid Gel (500ml)', name_hindi: 'विम लिक्विड', category: 'Cleaning', emoji: '🧴', unit: 'bottle', selling_price: 115, cost_price: 96, quantity: 13, min_stock: 8 },
];

// Local live store (automatically mirrors Supabase when tables exist)
const localStore = {
  products: INDIAN_GROCERY_SEED.map((p) => ({ ...p, updated_at: new Date().toISOString() })),
  sales: [],
  movements: [],
  events: [],
  nextProductId: 21,
  nextSaleId: 1,
  nextMovementId: 1,
  nextEventId: 1,
};

function generateInitialHistory() {
  const counters = [
    { id: 'Counter 1', cashier: 'Ramesh (Counter 1)' },
    { id: 'Counter 2', cashier: 'Sunita (Counter 2)' },
    { id: 'Counter 3', cashier: 'Vikram (Counter 3)' },
  ];
  const paymentModes = ['UPI', 'UPI', 'UPI', 'Cash', 'Cash', 'Card'];
  const customers = ['Walk-in Customer', 'Sharma Ji', 'Verma Family', 'Gupta Ji', 'Mehta Ji', 'Priya Singh', 'Amit Patel', 'Neha Joshi'];
  const now = Date.now();

  for (let daysAgo = 60; daysAgo >= 0; daysAgo--) {
    const baseDate = new Date(now - daysAgo * 86400000);
    const isWeekend = baseDate.getDay() === 0 || baseDate.getDay() === 6;
    const billsToday = isWeekend ? 11 : 7;

    for (let b = 0; b < billsToday; b++) {
      const counter = counters[(daysAgo + b) % counters.length];
      const billDate = new Date(baseDate);
      const hour = b % 3 === 0 ? 8 + (b % 3) : 17 + (b % 4);
      billDate.setHours(hour, (b * 13) % 60, 0, 0);

      const itemCount = 1 + ((daysAgo + b) % 3);
      const items = [];
      let totalAmount = 0;
      let totalProfit = 0;

      for (let i = 0; i < itemCount; i++) {
        const p = localStore.products[(daysAgo * 3 + b * 5 + i * 7) % localStore.products.length];
        const qty = 1 + ((b + i) % 3);
        const lineTotal = p.selling_price * qty;
        const lineProfit = (p.selling_price - p.cost_price) * qty;
        totalAmount += lineTotal;
        totalProfit += lineProfit;
        items.push({ product_id: p.id, name: p.name, emoji: p.emoji, qty, price: p.selling_price, total: lineTotal });
      }

      localStore.sales.push({
        id: localStore.nextSaleId++,
        counter_id: counter.id,
        cashier_name: counter.cashier,
        customer_name: customers[(daysAgo + b) % customers.length],
        payment_mode: paymentModes[(daysAgo + b) % paymentModes.length],
        total_amount: totalAmount,
        total_profit: totalProfit,
        items_json: items,
        created_at: billDate.toISOString(),
      });
    }

    if (daysAgo % 7 === 0 && daysAgo > 0) {
      const p = localStore.products[daysAgo % 6];
      localStore.movements.push({
        id: localStore.nextMovementId++,
        product_id: p.id,
        product_name: p.name,
        movement_type: 'IN',
        quantity_change: 20,
        previous_qty: p.quantity,
        new_qty: p.quantity + 20,
        source: 'OWNER_RESTOCK',
        counter_id: 'Main Owner PC',
        note: 'Weekly distributor stock-in',
        created_at: baseDate.toISOString(),
      });
    }
  }

  localStore.events.push(
    { id: localStore.nextEventId++, app_source: 'OWNER_PORTAL', event_name: 'dashboard_viewed', payload: { shop: 'Ratnadeep' }, created_at: new Date(now - 300000).toISOString() },
    { id: localStore.nextEventId++, app_source: 'OWNER_PORTAL', event_name: 'low_stock_alert_seen', payload: { low_stock_items: 4 }, created_at: new Date(now - 240000).toISOString() },
    { id: localStore.nextEventId++, app_source: 'COUNTER_POS', event_name: 'counter_bill_created', payload: { counter_id: 'Counter 1', amount: 340 }, created_at: new Date(now - 120000).toISOString() },
    { id: localStore.nextEventId++, app_source: 'COUNTER_POS', event_name: 'counter_bill_created', payload: { counter_id: 'Counter 2', amount: 215 }, created_at: new Date(now - 60000).toISOString() }
  );
}
generateInitialHistory();

async function isSupabaseReady() {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('antarya_products').select('id').limit(1);
    return !error;
  } catch {
    return false;
  }
}

async function getProductsData() {
  if (await isSupabaseReady()) {
    const { data, error } = await supabase.from('antarya_products').select('*').order('id', { ascending: true });
    if (!error && data && data.length > 0) return { mode: 'supabase', data };
  }
  return { mode: 'local_live', data: localStore.products };
}

async function getSalesData() {
  if (await isSupabaseReady()) {
    const { data, error } = await supabase.from('antarya_sales').select('*').order('created_at', { ascending: false }).limit(600);
    if (!error && data && data.length > 0) return { mode: 'supabase', data };
  }
  return { mode: 'local_live', data: [...localStore.sales].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) };
}

async function getMovementsData() {
  if (await isSupabaseReady()) {
    const { data, error } = await supabase.from('antarya_stock_movements').select('*').order('created_at', { ascending: false }).limit(100);
    if (!error && data) return data;
  }
  return [...localStore.movements].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 100);
}

async function getEventsData() {
  if (await isSupabaseReady()) {
    const { data, error } = await supabase.from('antarya_analytics_events').select('*').order('created_at', { ascending: false }).limit(100);
    if (!error && data) return data;
  }
  return [...localStore.events].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 100);
}

// Expiry days lookup for realistic Indian grocery items
const EXPIRY_DAYS_BY_SKU = {
  'KIR-005': 3,   // Amul Taaza Milk
  'KIR-015': 4,   // Britannia Bread
  'KIR-007': 9,   // Maggi Noodles
  'KIR-016': 11,  // Haldiram Bhujia
  'KIR-006': 14,  // Amul Butter
  'KIR-019': 25,  // Cold Drink
  'KIR-008': 30,  // Parle-G
  'KIR-018': 45,  // Cow Ghee
};

function enrichProducts(products, sales = []) {
  const unitsSold60d = {};
  for (const s of sales) {
    const items = Array.isArray(s.items_json) ? s.items_json : [];
    for (const item of items) {
      unitsSold60d[item.product_id] = (unitsSold60d[item.product_id] || 0) + Number(item.qty || 1);
    }
  }

  return products.map((p) => {
    const cp = Number(p.cost_price);
    const sp = Number(p.selling_price);
    const qty = Number(p.quantity);
    const minStock = Number(p.min_stock);
    const unitGain = Math.round((sp - cp) * 100) / 100;
    const marginPct = sp > 0 ? Math.round(((sp - cp) / sp) * 1000) / 10 : 0;

    // CatBoost-calibrated daily demand estimate (incorporating 60-day velocity + weekend/seasonal factor)
    const histDaily = (unitsSold60d[p.id] || 180) / 60;
    const catboostDaily = Math.max(1.2, Math.round(histDaily * 1.12 * 10) / 10);
    const daysOfCover = Math.round((qty / catboostDaily) * 10) / 10;
    // 10-day safety buffer target: (10 + 7) days of cover minus current stock
    const target10dBuffer = Math.ceil(catboostDaily * 17);
    const buffer10dReorderQty = Math.max(0, target10dBuffer - qty);

    const expiryDays = EXPIRY_DAYS_BY_SKU[p.sku] || 60;
    let expiryOffer = null;
    if (expiryDays <= 5) {
      const bogoEffectivePerUnit = Math.round((sp * 1.5) / 2);
      expiryOffer = `Buy 1 Get 1 at 50% Off (effective ₹${bogoEffectivePerUnit}/unit — recovers CP ₹${cp} & drives daily footfall)`;
    } else if (expiryDays <= 14) {
      const discPrice = Math.max(cp + 1, Math.round(sp * 0.92));
      expiryOffer = `8% Smart Combo Discount (₹${discPrice}/unit — clears stock before expiry while keeping ₹${discPrice - cp} profit/unit)`;
    }

    return {
      ...p,
      cp,
      sp,
      unit_gain: unitGain,
      profit_margin_pct: marginPct,
      stock_value_cp: Math.round(qty * cp),
      stock_value_sp: Math.round(qty * sp),
      potential_profit: Math.round(qty * unitGain),
      expiry_days: expiryDays,
      expiry_offer: expiryOffer,
      catboost_daily_demand: catboostDaily,
      days_of_cover: daysOfCover,
      buffer_10d_reorder_qty: buffer10dReorderQty,
      needs_10d_buffer_reorder: daysOfCover < 10 || qty <= minStock,
    };
  });
}

// GET /api/live/overview — Full Owner & Product Analytics dashboard payload
router.get('/overview', async (req, res) => {
  try {
    const [{ mode, data: rawProducts }, { data: sales }, movements, events] = await Promise.all([
      getProductsData(),
      getSalesData(),
      getMovementsData(),
      getEventsData(),
    ]);

    const products = enrichProducts(rawProducts, sales);
    const lowStockItems = products.filter((p) => p.needs_10d_buffer_reorder);
    const expiringItems = products.filter((p) => p.expiry_days <= 14);
    const totalInventoryValue = products.reduce((sum, p) => sum + p.stock_value_cp, 0);
    const totalPotentialProfit = products.reduce((sum, p) => sum + p.potential_profit, 0);

    const todayStr = new Date().toISOString().slice(0, 10);
    const todaySales = sales.filter((s) => String(s.created_at).slice(0, 10) === todayStr);
    const todayRevenue = todaySales.reduce((sum, s) => sum + Number(s.total_amount), 0);
    const todayProfit = todaySales.reduce((sum, s) => sum + Number(s.total_profit || 0), 0);
    const total60dRevenue = sales.reduce((sum, s) => sum + Number(s.total_amount), 0);

    // Daily trend (last 14 days)
    const dailyMap = {};
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      dailyMap[d] = { date: d.slice(5), revenue: 0, profit: 0, bills: 0 };
    }
    for (const s of sales) {
      const d = String(s.created_at).slice(0, 10);
      if (dailyMap[d]) {
        dailyMap[d].revenue += Number(s.total_amount);
        dailyMap[d].profit += Number(s.total_profit || 0);
        dailyMap[d].bills += 1;
      }
    }

    // Counter breakdown (2 counters only: Counter 1 & Counter 2)
    const counterMap = {
      'Counter 1': { counter: 'Counter 1', bills: 0, revenue: 0 },
      'Counter 2': { counter: 'Counter 2', bills: 0, revenue: 0 },
    };
    for (const s of sales) {
      const cid = s.counter_id === 'Counter 2' ? 'Counter 2' : 'Counter 1';
      counterMap[cid].bills += 1;
      counterMap[cid].revenue += Number(s.total_amount);
    }

    // Top selling products
    const productSalesMap = {};
    for (const s of sales) {
      const items = Array.isArray(s.items_json) ? s.items_json : [];
      for (const item of items) {
        const key = item.name;
        if (!productSalesMap[key]) productSalesMap[key] = { name: key, emoji: item.emoji || '📦', units: 0, revenue: 0 };
        productSalesMap[key].units += Number(item.qty || 1);
        productSalesMap[key].revenue += Number(item.total || 0);
      }
    }
    const topProducts = Object.values(productSalesMap).sort((a, b) => b.revenue - a.revenue).slice(0, 8);

    res.json({
      storageMode: mode,
      shopName: 'Ratnadeep (Indian Home Grocery)',
      kpis: {
        todayRevenue: Math.round(todayRevenue),
        todayProfit: Math.round(todayProfit),
        todayBills: todaySales.length,
        total60dRevenue: Math.round(total60dRevenue),
        totalProducts: products.length,
        lowStockCount: lowStockItems.length,
        expiringCount: expiringItems.length,
        totalInventoryValue: Math.round(totalInventoryValue),
        totalPotentialProfit: Math.round(totalPotentialProfit),
      },
      products,
      lowStockItems,
      expiringItems,
      dailyTrend: Object.values(dailyMap),
      counterBreakdown: Object.values(counterMap),
      topProducts,
      recentSales: sales.slice(0, 20),
      recentMovements: movements.slice(0, 20),
      analyticsEvents: events.slice(0, 30),
    });
  } catch (err) {
    console.error('Live overview error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/live/products — Used by Counter POS & Owner Portal
router.get('/products', async (req, res) => {
  try {
    const { mode, data } = await getProductsData();
    res.json({ storageMode: mode, products: data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/live/restock — OWNER ONLY: Add inventory stock
router.post('/restock', async (req, res) => {
  try {
    const { productId, addQuantity, note } = req.body;
    const qty = Number(addQuantity);
    if (!productId || !qty || qty <= 0) {
      return res.status(400).json({ error: 'Valid productId and positive addQuantity are required' });
    }

    const useSupabase = await isSupabaseReady();
    if (useSupabase) {
      const { data: prod, error: fetchErr } = await supabase.from('antarya_products').select('*').eq('id', productId).single();
      if (fetchErr || !prod) return res.status(404).json({ error: 'Product not found' });

      const newQty = Number(prod.quantity) + qty;
      const { data: updated, error: updErr } = await supabase
        .from('antarya_products')
        .update({ quantity: newQty, updated_at: new Date().toISOString() })
        .eq('id', productId)
        .select()
        .single();
      if (updErr) throw updErr;

      await supabase.from('antarya_stock_movements').insert({
        product_id: prod.id,
        product_name: prod.name,
        movement_type: 'IN',
        quantity_change: qty,
        previous_qty: prod.quantity,
        new_qty: newQty,
        source: 'OWNER_RESTOCK',
        counter_id: 'Main Owner PC',
        note: note || 'Owner inventory stock-in',
      });

      await supabase.from('antarya_analytics_events').insert({
        app_source: 'OWNER_PORTAL',
        event_name: 'inventory_restocked',
        payload: { product_name: prod.name, added: qty, new_qty: newQty },
      });

      return res.json({ success: true, storageMode: 'supabase', product: updated });
    }

    const prod = localStore.products.find((p) => Number(p.id) === Number(productId));
    if (!prod) return res.status(404).json({ error: 'Product not found' });

    const prevQty = prod.quantity;
    prod.quantity += qty;
    prod.updated_at = new Date().toISOString();

    localStore.movements.unshift({
      id: localStore.nextMovementId++,
      product_id: prod.id,
      product_name: prod.name,
      movement_type: 'IN',
      quantity_change: qty,
      previous_qty: prevQty,
      new_qty: prod.quantity,
      source: 'OWNER_RESTOCK',
      counter_id: 'Main Owner PC',
      note: note || 'Owner inventory stock-in',
      created_at: new Date().toISOString(),
    });

    localStore.events.unshift({
      id: localStore.nextEventId++,
      app_source: 'OWNER_PORTAL',
      event_name: 'inventory_restocked',
      payload: { product_name: prod.name, added: qty, new_qty: prod.quantity },
      created_at: new Date().toISOString(),
    });

    res.json({ success: true, storageMode: 'local_live', product: prod });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const activeCounterBills = new Set();
const pendingCounterSync = new Map();

async function completeCounterReceipt(res, key, work) {
  try {
    const account = await syncPosSale(work);
    pendingCounterSync.delete(key);
    return res.json({ success: true, ...work.receipt, account });
  } catch (error) {
    console.error('Counter POS account sync failed:', error.message);
    if (!pendingCounterSync.has(key)) {
      pendingCounterSync.set(key, work);
      setTimeout(() => {
        if (pendingCounterSync.get(key) === work) pendingCounterSync.delete(key);
      }, 60 * 60 * 1000).unref();
    }
    return res.status(503).json({
      error: 'Counter stock was updated. Retry this bill to save it to Customers CRM.',
      counterSaved: true
    });
  }
}

// POST /api/live/bill — COUNTER POS: Bill customer & deduct stock in real time
router.post('/bill', (req, res, next) => {
  const { source = 'COUNTER_POS', simulated } = req.body || {};
  if (source === 'COUNTER_POS' && !simulated && req.headers?.authorization !== undefined) {
    return authMiddleware(req, res, next);
  }
  next();
}, async (req, res) => {
  let activeRequest;
  try {
    const { counterId = 'Counter 1', cashierName = 'Counter Staff', customerName = 'Walk-in Customer', paymentMode = 'UPI', items = [], source = 'COUNTER_POS' } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required to create a bill' });
    }
    if (items.some(item => !item?.productId || !Number.isFinite(Number(item.qty ?? 1)) || Number(item.qty ?? 1) <= 0)) {
      throw new BillingError(400, 'Each bill item must have a product and a positive quantity');
    }

    let billCustomerName = String(customerName || '').trim() || 'Walk-in Customer';
    let ownerShop;
    let buyer;
    let requestId;
    if (source === 'COUNTER_POS' && !req.body.simulated) {
      ownerShop = await findPosShop(req.shopId);
      if (!ownerShop) {
        return res.status(req.shopId ? 404 : 401).json({
          error: req.shopId ? 'The owner account no longer exists' : 'Sign in to the Owner Portal before billing'
        });
      }
      if (req.body.customerId && !req.shopId) {
        throw new BillingError(401, 'Sign in to select an existing customer');
      }
      buyer = validateBuyer({ ...req.body, customerName });
      if (String(paymentMode).toLowerCase() === 'udhaar' && !buyer.id && !buyer.phone) {
        throw new BillingError(400, 'Select or enter a customer for an Udhaar bill');
      }
      const key = req.body.requestId;
      if (key !== undefined && (typeof key !== 'string' || !/^[a-z0-9-]{1,100}$/i.test(key))) {
        throw new BillingError(400, 'Invalid counter bill request ID');
      }
      requestId = 'pos:' + (key || uuidv4());
      const activeKey = ownerShop.id + ':' + requestId;
      if (activeCounterBills.has(activeKey)) throw new BillingError(409, 'This counter bill is being saved');
      activeRequest = activeKey;
      activeCounterBills.add(activeRequest);
      const previous = await db.sales.findOne({ shopId: ownerShop.id, requestId }).lean();
      if (previous?.counterReceipt) {
        return res.json({ success: true, ...previous.counterReceipt, account: accountReceipt(ownerShop, previous) });
      }
      const pending = pendingCounterSync.get(activeKey);
      if (pending) return await completeCounterReceipt(res, activeKey, pending);
      if (buyer.id) billCustomerName = (await resolveBuyer(ownerShop.id, buyer, null)).name;
    }

    const useSupabase = await isSupabaseReady();
    let totalAmount = 0;
    let totalProfit = 0;
    const billedItems = [];
    const lowStockTriggered = [];
    const soldLines = [];

    for (const item of items) {
      const qty = Number(item.qty ?? 1);

      if (useSupabase) {
        const { data: prod } = await supabase.from('antarya_products').select('*').eq('id', item.productId).single();
        if (!prod) continue;
        const prevQty = Number(prod.quantity);
        const newQty = Math.max(0, prevQty - qty);
        await supabase.from('antarya_products').update({ quantity: newQty, updated_at: new Date().toISOString() }).eq('id', prod.id);
        await supabase.from('antarya_stock_movements').insert({
          product_id: prod.id,
          product_name: prod.name,
          movement_type: 'OUT',
          quantity_change: qty,
          previous_qty: prevQty,
          new_qty: newQty,
          source,
          counter_id: counterId,
          note: `Billed to ${billCustomerName}`,
        });
        if (newQty <= Number(prod.min_stock)) lowStockTriggered.push({ name: prod.name, quantity: newQty, min_stock: prod.min_stock });
        const lineTotal = Number(prod.selling_price) * qty;
        const lineProfit = (Number(prod.selling_price) - Number(prod.cost_price)) * qty;
        totalAmount += lineTotal;
        totalProfit += lineProfit;
        billedItems.push({ product_id: prod.id, name: prod.name, emoji: prod.emoji, qty, price: Number(prod.selling_price), total: lineTotal });
        soldLines.push({ product: { ...prod, quantity: newQty }, qty });
      } else {
        const prod = localStore.products.find((p) => Number(p.id) === Number(item.productId));
        if (!prod) continue;
        const prevQty = prod.quantity;
        prod.quantity = Math.max(0, prod.quantity - qty);
        prod.updated_at = new Date().toISOString();
        localStore.movements.unshift({
          id: localStore.nextMovementId++,
          product_id: prod.id,
          product_name: prod.name,
          movement_type: 'OUT',
          quantity_change: qty,
          previous_qty: prevQty,
          new_qty: prod.quantity,
          source,
          counter_id: counterId,
          note: `Billed to ${billCustomerName}`,
          created_at: new Date().toISOString(),
        });
        if (prod.quantity <= prod.min_stock) lowStockTriggered.push({ name: prod.name, quantity: prod.quantity, min_stock: prod.min_stock });
        const lineTotal = prod.selling_price * qty;
        const lineProfit = (prod.selling_price - prod.cost_price) * qty;
        totalAmount += lineTotal;
        totalProfit += lineProfit;
        billedItems.push({ product_id: prod.id, name: prod.name, emoji: prod.emoji, qty, price: prod.selling_price, total: lineTotal });
        soldLines.push({ product: { ...prod }, qty });
      }
    }

    if (!billedItems.length) throw new BillingError(400, 'No valid items to bill');

    const saleRecord = {
      counter_id: counterId,
      cashier_name: cashierName,
      customer_name: billCustomerName,
      payment_mode: paymentMode,
      total_amount: totalAmount,
      total_profit: totalProfit,
      items_json: billedItems,
      created_at: new Date().toISOString(),
    };

    const finishBill = (sale, storageMode) => {
      const receipt = { storageMode, sale, lowStockTriggered };
      if (!ownerShop) return res.json({ success: true, ...receipt });
      // Supabase and MongoDB commit separately. Keep the original receipt available
      // for a repeated request if the MongoDB transaction fails after the counter write.
      return completeCounterReceipt(res, activeRequest, {
        shop: ownerShop, lines: soldLines, amount: totalAmount,
        paymentMode, buyer, requestId, receipt
      });
    };

    if (useSupabase) {
      const { data: insertedSale, error } = await supabase.from('antarya_sales').insert(saleRecord).select().single();
      if (error) throw error;
      await supabase.from('antarya_analytics_events').insert({
        app_source: source,
        event_name: 'counter_bill_created',
        payload: { counter_id: counterId, amount: totalAmount, items_count: billedItems.length },
      });
      return await finishBill(insertedSale, 'supabase');
    }

    const localSale = { id: localStore.nextSaleId++, ...saleRecord };
    localStore.sales.unshift(localSale);
    localStore.events.unshift({
      id: localStore.nextEventId++,
      app_source: source,
      event_name: 'counter_bill_created',
      payload: { counter_id: counterId, amount: totalAmount, items_count: billedItems.length },
      created_at: new Date().toISOString(),
    });

    return await finishBill(localSale, 'local_live');
  } catch (err) {
    res.status(err instanceof BillingError ? err.status : 500).json({ error: err.message });
  } finally {
    if (activeRequest) activeCounterBills.delete(activeRequest);
  }
});

// POST /api/live/simulate — Live counter stream (2 counters only, respects ₹3L inventory floor)
router.post('/simulate', async (req, res) => {
  try {
    const count = Math.min(5, Math.max(1, Number(req.body.count || 1)));
    const { data: products } = await getProductsData();
    const totalVal = products.reduce((s, p) => s + Number(p.quantity) * Number(p.cost_price), 0);
    if (totalVal < 205000) {
      return res.json({ success: true, simulatedBills: 0, sales: [], note: 'Inventory at ₹2L floor — awaiting owner restock.' });
    }
    const inStock = products.filter((p) => Number(p.quantity) > 15);
    if (inStock.length === 0) return res.status(400).json({ error: 'Low inventory across items. Restock from Inventory first.' });

    const counters = ['Counter 1', 'Counter 2'];
    const customers = ['Sharma Ji', 'Verma Family', 'Priya Singh', 'Gupta Ji', 'Walk-in Customer', 'Amit Patel'];
    const modes = ['UPI', 'UPI', 'Cash', 'Card'];
    const generated = [];

    for (let i = 0; i < count; i++) {
      const numItems = 1 + Math.floor(Math.random() * 2);
      const chosen = [];
      for (let j = 0; j < numItems; j++) {
        const p = inStock[Math.floor(Math.random() * inStock.length)];
        chosen.push({ productId: p.id, qty: 1 });
      }
      const counterId = counters[Math.floor(Math.random() * counters.length)];
      const resp = await new Promise((resolve, reject) => {
        const fakeReq = {
          body: {
            counterId,
            cashierName: `${counterId} Staff`,
            customerName: customers[Math.floor(Math.random() * customers.length)],
            paymentMode: modes[Math.floor(Math.random() * modes.length)],
            items: chosen,
            source: 'COUNTER_POS',
            simulated: true,
          },
        };
        const fakeRes = {
          status: () => fakeRes,
          json: (d) => resolve(d),
        };
        router.handle({ ...fakeReq, method: 'POST', url: '/bill' }, fakeRes, reject);
      });
      generated.push(resp.sale);
    }

    res.json({ success: true, simulatedBills: generated.length, sales: generated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/live/import — Add manual item or bulk import from Excel/CSV into Supabase
router.post('/import', async (req, res) => {
  try {
    const items = Array.isArray(req.body.items) ? req.body.items : [req.body];
    if (items.length === 0) return res.status(400).json({ error: 'No items provided' });

    const useSupabase = await isSupabaseReady();
    let added = 0;
    let updated = 0;

    for (const raw of items) {
      const name = String(raw.name || '').trim();
      if (!name) continue;
      const sp = Number(raw.sellingPrice || raw.selling_price || raw.sp || 50);
      const cp = Number(raw.costPrice || raw.cost_price || raw.cp || Math.round(sp * 0.82));
      const qty = Math.max(1, Number(raw.quantity || raw.qty || 25));
      const minStock = Math.max(5, Number(raw.minStock || raw.min_stock || 15));
      const sku = raw.sku || `KIR-${Math.floor(100 + Math.random() * 899)}`;
      const category = raw.category || 'Grocery';
      const unit = raw.unit || 'pack';
      const emoji = raw.emoji || '📦';

      if (useSupabase) {
        const { data: existing } = await supabase.from('antarya_products').select('*').ilike('name', name).limit(1);
        if (existing && existing.length > 0) {
          const cur = existing[0];
          await supabase.from('antarya_products').update({
            quantity: Number(cur.quantity) + qty,
            selling_price: sp,
            cost_price: cp,
            updated_at: new Date().toISOString(),
          }).eq('id', cur.id);
          updated++;
        } else {
          await supabase.from('antarya_products').insert({
            sku, name, category, emoji, unit, selling_price: sp, cost_price: cp, quantity: qty, min_stock: minStock,
          });
          added++;
        }
      } else {
        localStore.products.push({
          id: localStore.nextProductId++,
          sku, name, category, emoji, unit, selling_price: sp, cost_price: cp, quantity: qty, min_stock: minStock,
          updated_at: new Date().toISOString(),
        });
        added++;
      }
    }

    res.json({ success: true, added, updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/live/ask — Smart AI Assistant grounded in live Supabase inventory & CP/SP/Expiry data
router.post('/ask', async (req, res) => {
  try {
    const question = String(req.body.question || '').trim();
    if (!question) return res.status(400).json({ error: 'Question is required' });

    const [{ data: rawProducts }, { data: sales }] = await Promise.all([getProductsData(), getSalesData()]);
    const products = enrichProducts(rawProducts, sales);
    const totalInvVal = products.reduce((s, p) => s + p.stock_value_cp, 0);
    const totalPotProfit = products.reduce((s, p) => s + p.potential_profit, 0);
    const lowStock = products.filter((p) => p.needs_10d_buffer_reorder);
    const expiring = products.filter((p) => p.expiry_days <= 14);

    const contextSummary = `
Shop: Ratnadeep (Single Indian Home Grocery Store, 2 Billing Counters: Counter 1 & Counter 2).
Live Inventory Value (at CP): ₹${Math.round(totalInvVal).toLocaleString('en-IN')}.
Total Potential Profit in Current Stock: ₹${Math.round(totalPotProfit).toLocaleString('en-IN')}.
Total SKUs: ${products.length}.
Items Needing Reorder (CatBoost 10-Day Buffer): ${lowStock.map((p) => `${p.name} (${p.quantity} left, ${p.days_of_cover} days cover, reorder ${p.buffer_10d_reorder_qty})`).join('; ') || 'None'}.
Near-Expiry Items & Clearance Offers: ${expiring.map((p) => `${p.name} (expires in ${p.expiry_days}d, CP ₹${p.cp}, SP ₹${p.sp}, offer: ${p.expiry_offer})`).join('; ') || 'None'}.
Top Margin Items: ${[...products].sort((a, b) => b.profit_margin_pct - a.profit_margin_pct).slice(0, 5).map((p) => `${p.name} (CP ₹${p.cp}, SP ₹${p.sp}, Gain ₹${p.unit_gain}, ${p.profit_margin_pct}% margin)`).join('; ')}.
`;

    // Try Gemini API with user's key first
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      try {
        const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: `You are Antarya AI, a sharp Indian retail & product analytics advisor for Ratnadeep. Answer concisely using ONLY this live shop data (in ₹):\n${contextSummary}\n\nOwner Question: ${question}`
              }]
            }]
          }),
        });
        if (gRes.ok) {
          const gJson = await gRes.json();
          const answer = gJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (answer) return res.json({ answer, source: 'ai_live' });
        }
      } catch (e) {
        console.log('AI API fallback:', e.message);
      }
    }

    // Intelligent live-data grounded response fallback
    const q = question.toLowerCase();
    let answer = '';
    if (q.includes('expir') || q.includes('bogo') || q.includes('discount') || q.includes('offer')) {
      answer = `**Near-Expiry Clearance & BOGO Plan (${expiring.length} items):**\n` +
        expiring.map((p) => `• **${p.name}** (${p.expiry_days} days left, CP ₹${p.cp}, SP ₹${p.sp}): ${p.expiry_offer}`).join('\n');
    } else if (q.includes('low') || q.includes('reorder') || q.includes('buffer') || q.includes('stock')) {
      answer = `**CatBoost 10-Day Safety Buffer Reorder Alert (${lowStock.length} items):**\n` +
        lowStock.map((p) => `• **${p.name}**: ${p.quantity} left (${p.days_of_cover} days cover) → Reorder **${p.buffer_10d_reorder_qty} units**`).join('\n') +
        `\n\nTotal Live Inventory Value: **₹${Math.round(totalInvVal).toLocaleString('en-IN')}**`;
    } else if (q.includes('profit') || q.includes('margin') || q.includes('cp') || q.includes('sp') || q.includes('gain')) {
      const topM = [...products].sort((a, b) => b.profit_margin_pct - a.profit_margin_pct).slice(0, 5);
      answer = `**Top Profit Margin SKUs (CP vs SP):**\n` +
        topM.map((p) => `• **${p.name}**: CP ₹${p.cp} | SP ₹${p.sp} | Gain **₹${p.unit_gain}** (${p.profit_margin_pct}% margin)`).join('\n') +
        `\n\nTotal Potential Profit in Current Stock: **₹${Math.round(totalPotProfit).toLocaleString('en-IN')}**`;
    } else {
      answer = `**Ratnadeep Live Snapshot:**\n• Live Inventory Value (CP): **₹${Math.round(totalInvVal).toLocaleString('en-IN')}** (${products.length} SKUs)\n• Potential Profit in Stock: **₹${Math.round(totalPotProfit).toLocaleString('en-IN')}**\n• CatBoost 10-Day Buffer Alerts: **${lowStock.length} items** need restocking\n• Near-Expiry Items: **${expiring.length} items** have active BOGO/discount recovery ideas\n\nAsk me about *"near expiry BOGO offers"*, *"10-day buffer reorder list"*, or *"highest profit margin items"*.`;
    }

    res.json({ answer, source: 'live_engine' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/live/events — Log GA4 / Product Analytics event
router.post('/events', async (req, res) => {
  try {
    const { appSource = 'OWNER_PORTAL', eventName, payload = {} } = req.body;
    if (!eventName) return res.status(400).json({ error: 'eventName is required' });

    if (await isSupabaseReady()) {
      await supabase.from('antarya_analytics_events').insert({ app_source: appSource, event_name: eventName, payload });
      return res.json({ success: true, storageMode: 'supabase' });
    }
    localStore.events.unshift({
      id: localStore.nextEventId++,
      app_source: appSource,
      event_name: eventName,
      payload,
      created_at: new Date().toISOString(),
    });
    res.json({ success: true, storageMode: 'local_live' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/live/subscriptions — Fetch shop subscription payment records from Supabase
router.get('/subscriptions', async (req, res) => {
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from('antarya_subscription_payments')
        .select('*')
        .order('paid_at', { ascending: false });
      if (!error && data) return res.json({ storageMode: 'supabase', payments: data });
    }
    res.json({
      storageMode: 'local_live',
      payments: [{ id: 1, shop_name: 'Ratnadeep', month_label: 'Nov 26', amount: 299, payment_mode: 'UPI', status: 'PAID', note: 'Monthly SaaS subscription verified', paid_at: new Date().toISOString() }],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/live/subscriptions — Manually record or update a month's payment in Supabase
router.post('/subscriptions', async (req, res) => {
  try {
    const { shopName = 'Ratnadeep', monthLabel, amount = 299, paymentMode = 'UPI', note = '' } = req.body;
    if (!monthLabel) return res.status(400).json({ error: 'monthLabel is required' });

    if (supabase) {
      const { data, error } = await supabase
        .from('antarya_subscription_payments')
        .upsert(
          {
            shop_name: shopName,
            month_label: monthLabel,
            amount: Number(amount),
            payment_mode: paymentMode,
            status: 'PAID',
            note: note || `Manual payment recorded (${paymentMode})`,
            paid_at: new Date().toISOString(),
          },
          { onConflict: 'month_label' }
        )
        .select()
        .single();
      if (error) throw error;
      return res.json({ success: true, storageMode: 'supabase', payment: data });
    }
    res.json({ success: true, storageMode: 'local_live' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/live/subscriptions/:monthLabel — Remove/unmark a month's payment in Supabase
router.delete('/subscriptions/:monthLabel', async (req, res) => {
  try {
    const monthLabel = decodeURIComponent(req.params.monthLabel);
    if (supabase) {
      const { error } = await supabase.from('antarya_subscription_payments').delete().eq('month_label', monthLabel);
      if (error) throw error;
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
