require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Client } = require('pg');
const { createClient } = require('@supabase/supabase-js');

const PROJECT_ID = 'pxsjvhoaotkgmgmvpiqw';
const DB_PASSWORD = process.env.SUPABASE_DB_PASSWORD || '';
const SUPABASE_URL = process.env.SUPABASE_URL || `https://${PROJECT_ID}.supabase.co`;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.antarya_products (
  id SERIAL PRIMARY KEY,
  sku TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_hindi TEXT DEFAULT '',
  category TEXT NOT NULL,
  emoji TEXT DEFAULT '📦',
  unit TEXT DEFAULT 'pc',
  selling_price NUMERIC(10,2) NOT NULL,
  cost_price NUMERIC(10,2) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 10,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.antarya_sales (
  id SERIAL PRIMARY KEY,
  counter_id TEXT NOT NULL DEFAULT 'Counter 1',
  cashier_name TEXT DEFAULT 'Staff',
  customer_name TEXT DEFAULT 'Walk-in Customer',
  payment_mode TEXT NOT NULL DEFAULT 'UPI',
  total_amount NUMERIC(10,2) NOT NULL,
  total_profit NUMERIC(10,2) NOT NULL DEFAULT 0,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.antarya_stock_movements (
  id SERIAL PRIMARY KEY,
  product_id INTEGER REFERENCES public.antarya_products(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('IN', 'OUT')),
  quantity_change INTEGER NOT NULL,
  previous_qty INTEGER NOT NULL,
  new_qty INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'OWNER_RESTOCK',
  counter_id TEXT,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.antarya_analytics_events (
  id SERIAL PRIMARY KEY,
  app_source TEXT NOT NULL DEFAULT 'OWNER_PORTAL',
  event_name TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.antarya_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.antarya_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.antarya_stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.antarya_analytics_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'antarya_products' AND policyname = 'allow_all_products') THEN
    CREATE POLICY allow_all_products ON public.antarya_products FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'antarya_sales' AND policyname = 'allow_all_sales') THEN
    CREATE POLICY allow_all_sales ON public.antarya_sales FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'antarya_stock_movements' AND policyname = 'allow_all_movements') THEN
    CREATE POLICY allow_all_movements ON public.antarya_stock_movements FOR ALL USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'antarya_analytics_events' AND policyname = 'allow_all_events') THEN
    CREATE POLICY allow_all_events ON public.antarya_analytics_events FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.antarya_products;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.antarya_sales;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.antarya_stock_movements;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.antarya_analytics_events;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
`;

const INDIAN_GROCERY_PRODUCTS = [
  { sku: 'KIR-001', name: 'Aashirvaad Shudh Chakki Atta (5kg)', name_hindi: 'आशीर्वाद आटा 5kg', category: 'Grains & Staples', emoji: '🌾', unit: 'pack', selling_price: 265, cost_price: 232, quantity: 18, min_stock: 10 },
  { sku: 'KIR-002', name: 'India Gate Basmati Rice (5kg)', name_hindi: 'बासमती चावल 5kg', category: 'Grains & Staples', emoji: '🍚', unit: 'pack', selling_price: 520, cost_price: 455, quantity: 14, min_stock: 8 },
  { sku: 'KIR-003', name: 'Fortune Kachi Ghani Mustard Oil (1L)', name_hindi: 'सरसों का तेल 1L', category: 'Cooking Oil', emoji: '🛢️', unit: 'bottle', selling_price: 158, cost_price: 138, quantity: 7, min_stock: 12 },
  { sku: 'KIR-004', name: 'Tata Salt Vacuum Evaporated (1kg)', name_hindi: 'टाटा नमक 1kg', category: 'Essentials', emoji: '🧂', unit: 'pack', selling_price: 28, cost_price: 23, quantity: 42, min_stock: 15 },
  { sku: 'KIR-005', name: 'Amul Taaza Toned Milk (500ml)', name_hindi: 'अमूल दूध 500ml', category: 'Dairy', emoji: '🥛', unit: 'pouch', selling_price: 28, cost_price: 25, quantity: 9, min_stock: 20 },
  { sku: 'KIR-006', name: 'Amul Pasteurised Butter (100g)', name_hindi: 'अमूल मक्खन 100g', category: 'Dairy', emoji: '🧈', unit: 'pack', selling_price: 60, cost_price: 53, quantity: 16, min_stock: 10 },
  { sku: 'KIR-007', name: 'Maggi 2-Minute Noodles (4-Pack)', name_hindi: 'मैगी 4-पैक', category: 'Instant Food', emoji: '🍜', unit: 'pack', selling_price: 56, cost_price: 47, quantity: 6, min_stock: 15 },
  { sku: 'KIR-008', name: 'Parle-G Gold Biscuits (Family Pack)', name_hindi: 'पारले-जी बिस्कुट', category: 'Snacks', emoji: '🍪', unit: 'pack', selling_price: 20, cost_price: 16, quantity: 55, min_stock: 25 },
  { sku: 'KIR-009', name: 'Tata Tea Gold (250g)', name_hindi: 'टाटा चाय गोल्ड', category: 'Beverages', emoji: '🍵', unit: 'pack', selling_price: 155, cost_price: 132, quantity: 22, min_stock: 10 },
  { sku: 'KIR-010', name: 'Toor Dal Arhar Premium (1kg)', name_hindi: 'तूर दाल 1kg', category: 'Pulses & Dal', emoji: '🫘', unit: 'kg', selling_price: 168, cost_price: 145, quantity: 19, min_stock: 10 },
  { sku: 'KIR-011', name: 'Madhur Pure Sugar (1kg)', name_hindi: 'चीनी 1kg', category: 'Essentials', emoji: '🧊', unit: 'kg', selling_price: 48, cost_price: 41, quantity: 31, min_stock: 15 },
  { sku: 'KIR-012', name: 'Surf Excel Easy Wash (1kg)', name_hindi: 'सर्फ एक्सेल 1kg', category: 'Cleaning', emoji: '🧹', unit: 'pack', selling_price: 142, cost_price: 120, quantity: 15, min_stock: 8 },
  { sku: 'KIR-013', name: 'Dettol Original Bathing Soap (4-Pack)', name_hindi: 'डेटॉल साबुन', category: 'Personal Care', emoji: '🧼', unit: 'pack', selling_price: 160, cost_price: 135, quantity: 11, min_stock: 8 },
  { sku: 'KIR-014', name: 'Colgate Strong Teeth (200g)', name_hindi: 'कोलगेट टूथपेस्ट', category: 'Personal Care', emoji: '🪥', unit: 'tube', selling_price: 118, cost_price: 98, quantity: 17, min_stock: 8 },
  { sku: 'KIR-015', name: 'Britannia Whole Wheat Bread', name_hindi: 'ब्रेड पैकेट', category: 'Bakery', emoji: '🍞', unit: 'pack', selling_price: 50, cost_price: 42, quantity: 5, min_stock: 12 },
  { sku: 'KIR-016', name: 'Haldiram Aloo Bhujia (200g)', name_hindi: 'हल्दीराम भुजिया', category: 'Snacks', emoji: '🥨', unit: 'pack', selling_price: 55, cost_price: 45, quantity: 24, min_stock: 10 },
  { sku: 'KIR-017', name: 'MDH Haldi / Turmeric Powder (200g)', name_hindi: 'हल्दी पाउडर', category: 'Spices', emoji: '🟡', unit: 'pack', selling_price: 78, cost_price: 62, quantity: 20, min_stock: 8 },
  { sku: 'KIR-018', name: 'Patanjali Cow Ghee (500ml)', name_hindi: 'देसी घी 500ml', category: 'Dairy', emoji: '🍯', unit: 'jar', selling_price: 345, cost_price: 305, quantity: 8, min_stock: 6 },
  { sku: 'KIR-019', name: 'Coca-Cola Cold Drink (750ml)', name_hindi: 'कोल्ड ड्रिंक 750ml', category: 'Beverages', emoji: '🥤', unit: 'bottle', selling_price: 45, cost_price: 36, quantity: 28, min_stock: 15 },
  { sku: 'KIR-020', name: 'Vim Dishwash Liquid Gel (500ml)', name_hindi: 'विम लिक्विड', category: 'Cleaning', emoji: '🧴', unit: 'bottle', selling_price: 115, cost_price: 96, quantity: 13, min_stock: 8 },
];

async function connectPg() {
  const candidates = [
    `postgresql://postgres.${PROJECT_ID}:${encodeURIComponent(DB_PASSWORD)}@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres`,
    `postgresql://postgres.${PROJECT_ID}:${encodeURIComponent(DB_PASSWORD)}@aws-1-ap-northeast-1.pooler.supabase.com:6543/postgres`,
  ];

  for (const connStr of candidates) {
    const client = new Client({ connectionString: connStr, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000 });
    try {
      await client.connect();
      console.log('Connected to Postgres via:', connStr.replace(encodeURIComponent(DB_PASSWORD), '***'));
      return client;
    } catch (err) {
      console.log('Connection attempt failed:', err.message);
    }
  }
  throw new Error('Could not connect to Supabase Postgres directly.');
}

async function seedData(supabase) {
  const { data: existing } = await supabase.from('antarya_products').select('id').limit(1);
  if (existing && existing.length > 0) {
    console.log('Products already seeded, skipping initial seed.');
    return;
  }

  console.log('Seeding 20 Indian home grocery SKUs...');
  const { data: products, error: prodErr } = await supabase
    .from('antarya_products')
    .insert(INDIAN_GROCERY_PRODUCTS)
    .select();
  if (prodErr) throw prodErr;

  console.log(`Inserted ${products.length} products. Generating 60 days of multi-counter historical sales...`);

  const counters = [
    { id: 'Counter 1', cashier: 'Ramesh (Counter 1)' },
    { id: 'Counter 2', cashier: 'Sunita (Counter 2)' },
    { id: 'Counter 3', cashier: 'Vikram (Counter 3)' },
  ];
  const paymentModes = ['UPI', 'UPI', 'UPI', 'Cash', 'Cash', 'Card'];
  const customerNames = ['Walk-in Customer', 'Sharma Ji', 'Verma Family', 'Gupta Ji', 'Mehta Ji', 'Priya Singh', 'Amit Patel', 'Neha Joshi', 'Walk-in Customer'];

  const salesBatch = [];
  const movementsBatch = [];
  const now = Date.now();

  for (let daysAgo = 60; daysAgo >= 0; daysAgo--) {
    const date = new Date(now - daysAgo * 86400000);
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
    const billsToday = isWeekend ? 10 + Math.floor(Math.random() * 6) : 6 + Math.floor(Math.random() * 5);

    for (let b = 0; b < billsToday; b++) {
      const counter = counters[Math.floor(Math.random() * counters.length)];
      const hour = b % 3 === 0 ? 8 + Math.floor(Math.random() * 3) : 17 + Math.floor(Math.random() * 4);
      const billDate = new Date(date);
      billDate.setHours(hour, Math.floor(Math.random() * 60), Math.floor(Math.random() * 60));

      const itemCount = 1 + Math.floor(Math.random() * 4);
      const picked = [];
      let totalAmount = 0;
      let totalProfit = 0;

      for (let i = 0; i < itemCount; i++) {
        const p = products[Math.floor(Math.random() * products.length)];
        const qty = 1 + Math.floor(Math.random() * 3);
        const lineTotal = Number(p.selling_price) * qty;
        const lineProfit = (Number(p.selling_price) - Number(p.cost_price)) * qty;
        totalAmount += lineTotal;
        totalProfit += lineProfit;
        picked.push({
          product_id: p.id,
          name: p.name,
          emoji: p.emoji,
          qty,
          price: Number(p.selling_price),
          total: lineTotal,
        });
      }

      salesBatch.push({
        counter_id: counter.id,
        cashier_name: counter.cashier,
        customer_name: customerNames[Math.floor(Math.random() * customerNames.length)],
        payment_mode: paymentModes[Math.floor(Math.random() * paymentModes.length)],
        total_amount: totalAmount,
        total_profit: totalProfit,
        items_json: picked,
        created_at: billDate.toISOString(),
      });
    }

    // Weekly owner restocks
    if (daysAgo % 7 === 0 && daysAgo > 0) {
      const restockItems = products.slice(0, 6);
      for (const p of restockItems) {
        const added = 15 + Math.floor(Math.random() * 15);
        movementsBatch.push({
          product_id: p.id,
          product_name: p.name,
          movement_type: 'IN',
          quantity_change: added,
          previous_qty: p.quantity,
          new_qty: p.quantity + added,
          source: 'OWNER_RESTOCK',
          counter_id: 'Main Owner PC',
          note: 'Weekly distributor stock-in',
          created_at: date.toISOString(),
        });
      }
    }
  }

  // Insert sales in chunks of 100
  for (let i = 0; i < salesBatch.length; i += 100) {
    const { error } = await supabase.from('antarya_sales').insert(salesBatch.slice(i, i + 100));
    if (error) throw error;
  }

  if (movementsBatch.length > 0) {
    const { error } = await supabase.from('antarya_stock_movements').insert(movementsBatch);
    if (error) throw error;
  }

  // Seed initial analytics events
  await supabase.from('antarya_analytics_events').insert([
    { app_source: 'OWNER_PORTAL', event_name: 'dashboard_viewed', payload: { section: 'overview' } },
    { app_source: 'OWNER_PORTAL', event_name: 'low_stock_alert_seen', payload: { low_stock_count: 4 } },
    { app_source: 'COUNTER_POS', event_name: 'counter_bill_created', payload: { counter_id: 'Counter 1', amount: 420 } },
    { app_source: 'COUNTER_POS', event_name: 'counter_bill_created', payload: { counter_id: 'Counter 2', amount: 285 } },
  ]);

  console.log(`Seeded ${salesBatch.length} historical sales and ${movementsBatch.length} restock logs successfully!`);
}

async function main() {
  const pgClient = await connectPg();
  try {
    console.log('Running schema migration...');
    await pgClient.query(SCHEMA_SQL);
    console.log('Schema & Realtime publication ready!');
  } finally {
    await pgClient.end();
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY);
  await seedData(supabase);
  console.log('All Supabase setup complete!');
}

main().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
