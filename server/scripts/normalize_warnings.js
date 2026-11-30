require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { createClient } = require('@supabase/supabase-js');
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

const KEEP_LOW_SKUS = new Set(['KIR-005', 'KIR-007', 'KIR-015', 'DAI-008']);

async function main() {
  const { data } = await sb.from('antarya_products').select('id, sku, quantity, min_stock');
  let fixed = 0;
  for (const p of data) {
    if (KEEP_LOW_SKUS.has(p.sku)) continue;
    if (Number(p.quantity) < 55 || Number(p.quantity) <= Number(p.min_stock)) {
      await sb.from('antarya_products')
        .update({ quantity: 65 + (p.id % 35), min_stock: Math.min(Number(p.min_stock), 25) })
        .eq('id', p.id);
      fixed++;
    }
  }
  console.log(`Topped up ${fixed} items in Supabase so only 4 realistic items are in warning!`);
}

main().catch((e) => { console.error(e); process.exit(1); });
