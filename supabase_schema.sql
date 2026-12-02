-- Run this in your Supabase SQL Editor (Project: Antarya_Product Analytics / pxsjvhoaotkgmgmvpiqw)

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

CREATE POLICY allow_all_products ON public.antarya_products FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY allow_all_sales ON public.antarya_sales FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY allow_all_movements ON public.antarya_stock_movements FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY allow_all_events ON public.antarya_analytics_events FOR ALL USING (true) WITH CHECK (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.antarya_products;
ALTER PUBLICATION supabase_realtime ADD TABLE public.antarya_sales;
ALTER PUBLICATION supabase_realtime ADD TABLE public.antarya_stock_movements;
ALTER PUBLICATION supabase_realtime ADD TABLE public.antarya_analytics_events;
