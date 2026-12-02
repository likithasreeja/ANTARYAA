require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Client } = require('pg');

const pw = encodeURIComponent(process.env.SUPABASE_DB_PASSWORD || '');
const client = new Client({
  connectionString: `postgresql://postgres.pxsjvhoaotkgmgmvpiqw:${pw}@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres`,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  await client.connect();
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.antarya_subscription_payments (
      id SERIAL PRIMARY KEY,
      shop_name TEXT NOT NULL DEFAULT 'Ratnadeep',
      month_label TEXT UNIQUE NOT NULL,
      amount NUMERIC(10,2) NOT NULL DEFAULT 299,
      payment_mode TEXT NOT NULL DEFAULT 'UPI',
      status TEXT NOT NULL DEFAULT 'PAID',
      note TEXT DEFAULT '',
      paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE public.antarya_subscription_payments ENABLE ROW LEVEL SECURITY;
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'antarya_subscription_payments' AND policyname = 'allow_all_subs') THEN
        CREATE POLICY allow_all_subs ON public.antarya_subscription_payments FOR ALL USING (true) WITH CHECK (true);
      END IF;
    END $$;
    INSERT INTO public.antarya_subscription_payments (shop_name, month_label, amount, payment_mode, status, note)
    VALUES ('Ratnadeep', 'Nov 26', 299, 'UPI', 'PAID', 'Monthly SaaS subscription verified')
    ON CONFLICT (month_label) DO NOTHING;
  `);
  console.log('Supabase antarya_subscription_payments ready & seeded with Nov 26!');
  await client.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
