require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { createClient } = require('@supabase/supabase-js');
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

const KEEP_LOW_SKUS = new Set(['KIR-005', 'KIR-007', 'KIR-015', 'DAI-008']);

async function main() {
  const { data } = await sb.from('antarya_products').select('id, sku, quantity, cost_price, min_stock');
  const currentVal = data.reduce((s, p) => s + Number(p.quantity) * Number(p.cost_price), 0);
  const targetVal = 265000; // ₹2.65 Lakhs (right in 2-3L range)
  const factor = targetVal / Math.max(1, currentVal);

  let newVal = 0;
  for (const p of data) {
    let newQty;
    let newMin;
    if (KEEP_LOW_SKUS.has(p.sku)) {
      newQty = 6 + (p.id % 5);
      newMin = 15;
    } else {
      newQty = Math.max(18, Math.round(Number(p.quantity) * factor));
      newMin = Math.min(12, Math.max(5, Math.floor(newQty * 0.4)));
    }
    await sb.from('antarya_products').update({ quantity: newQty, min_stock: newMin }).eq('id', p.id);
    newVal += newQty * Number(p.cost_price);
  }
  console.log(`Scaled ${data.length} SKUs! New Live Inventory Value (at CP): ₹${Math.round(newVal).toLocaleString('en-IN')}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
