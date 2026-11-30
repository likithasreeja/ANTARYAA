require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

const EXPANDED_CATALOG = [
  // DAIRY (Multiple Brands: Amul, Mother Dairy, Britannia, Milky Mist, Go)
  { sku: 'DAI-001', name: 'Mother Dairy Full Cream Milk (1L)', category: 'Dairy', emoji: '🥛', unit: 'pouch', cost_price: 59, selling_price: 66, quantity: 65, min_stock: 25 },
  { sku: 'DAI-002', name: 'Amul Gold Full Cream Milk (500ml)', category: 'Dairy', emoji: '🥛', unit: 'pouch', cost_price: 30, selling_price: 34, quantity: 80, min_stock: 30 },
  { sku: 'DAI-003', name: 'Amul Malai Fresh Paneer (200g)', category: 'Dairy', emoji: '🧀', unit: 'pack', cost_price: 78, selling_price: 92, quantity: 45, min_stock: 15 },
  { sku: 'DAI-004', name: 'Mother Dairy Malai Paneer (200g)', category: 'Dairy', emoji: '🧀', unit: 'pack', cost_price: 76, selling_price: 90, quantity: 40, min_stock: 15 },
  { sku: 'DAI-005', name: 'Milky Mist Fresh Paneer (200g)', category: 'Dairy', emoji: '🧀', unit: 'pack', cost_price: 82, selling_price: 98, quantity: 35, min_stock: 12 },
  { sku: 'DAI-006', name: 'Amul Processed Cheese Slices (200g)', category: 'Dairy', emoji: '🧀', unit: 'pack', cost_price: 125, selling_price: 145, quantity: 50, min_stock: 15 },
  { sku: 'DAI-007', name: 'Britannia Cheese Block (200g)', category: 'Dairy', emoji: '🧀', unit: 'pack', cost_price: 122, selling_price: 142, quantity: 40, min_stock: 12 },
  { sku: 'DAI-008', name: 'Go Mozzarella Pizza Cheese (200g)', category: 'Dairy', emoji: '🧀', unit: 'pack', cost_price: 118, selling_price: 138, quantity: 32, min_stock: 10 },
  { sku: 'DAI-009', name: 'Amul Masti Dahi Cup (400g)', category: 'Dairy', emoji: '🥣', unit: 'cup', cost_price: 30, selling_price: 36, quantity: 60, min_stock: 20 },
  { sku: 'DAI-010', name: 'Mother Dairy Classic Curd (400g)', category: 'Dairy', emoji: '🥣', unit: 'cup', cost_price: 29, selling_price: 35, quantity: 55, min_stock: 20 },
  { sku: 'DAI-011', name: 'Amul Masti Spiced Buttermilk / Chaas (200ml)', category: 'Dairy', emoji: '🥛', unit: 'pack', cost_price: 12, selling_price: 15, quantity: 110, min_stock: 30 },

  // AERATED DRINKS & BEVERAGES (Multiple Companies & Sizes)
  { sku: 'BEV-001', name: 'Coca-Cola Can (300ml)', category: 'Aerated Drinks', emoji: '🥤', unit: 'can', cost_price: 32, selling_price: 40, quantity: 90, min_stock: 25 },
  { sku: 'BEV-002', name: 'Coca-Cola Family Bottle (2.25L)', category: 'Aerated Drinks', emoji: '🥤', unit: 'bottle', cost_price: 82, selling_price: 99, quantity: 55, min_stock: 18 },
  { sku: 'BEV-003', name: 'Pepsi Cold Drink (750ml)', category: 'Aerated Drinks', emoji: '🥤', unit: 'bottle', cost_price: 34, selling_price: 42, quantity: 85, min_stock: 25 },
  { sku: 'BEV-004', name: 'Pepsi Party Pack (2.25L)', category: 'Aerated Drinks', emoji: '🥤', unit: 'bottle', cost_price: 80, selling_price: 98, quantity: 50, min_stock: 15 },
  { sku: 'BEV-005', name: 'Thums Up Strong (750ml)', category: 'Aerated Drinks', emoji: '🥤', unit: 'bottle', cost_price: 35, selling_price: 45, quantity: 95, min_stock: 25 },
  { sku: 'BEV-006', name: 'Thums Up Jumbo (2.25L)', category: 'Aerated Drinks', emoji: '🥤', unit: 'bottle', cost_price: 84, selling_price: 100, quantity: 48, min_stock: 15 },
  { sku: 'BEV-007', name: 'Sprite Lemon-Lime (750ml)', category: 'Aerated Drinks', emoji: '🥤', unit: 'bottle', cost_price: 34, selling_price: 42, quantity: 80, min_stock: 25 },
  { sku: 'BEV-008', name: 'Sprite Family Pack (1.25L)', category: 'Aerated Drinks', emoji: '🥤', unit: 'bottle', cost_price: 58, selling_price: 70, quantity: 60, min_stock: 20 },
  { sku: 'BEV-009', name: 'Fanta Orange (750ml)', category: 'Aerated Drinks', emoji: '🍊', unit: 'bottle', cost_price: 34, selling_price: 42, quantity: 70, min_stock: 20 },
  { sku: 'BEV-010', name: 'Limca Lime & Lemoni (750ml)', category: 'Aerated Drinks', emoji: '🍋', unit: 'bottle', cost_price: 34, selling_price: 42, quantity: 65, min_stock: 20 },
  { sku: 'BEV-011', name: 'Maaza Mango Drink (1.2L)', category: 'Aerated Drinks', emoji: '🥭', unit: 'bottle', cost_price: 62, selling_price: 75, quantity: 75, min_stock: 20 },
  { sku: 'BEV-012', name: 'Real Mixed Fruit Juice (1L)', category: 'Beverages', emoji: '🧃', unit: 'pack', cost_price: 96, selling_price: 120, quantity: 55, min_stock: 18 },

  // SNACKS & NAMKEEN (~20 Varieties)
  { sku: 'SNK-001', name: 'Lays Classic Salted Chips (50g)', category: 'Snacks', emoji: '🥔', unit: 'pack', cost_price: 16, selling_price: 20, quantity: 140, min_stock: 40 },
  { sku: 'SNK-002', name: 'Lays India Magic Masala (50g)', category: 'Snacks', emoji: '🥔', unit: 'pack', cost_price: 16, selling_price: 20, quantity: 150, min_stock: 40 },
  { sku: 'SNK-003', name: 'Lays American Style Cream & Onion (50g)', category: 'Snacks', emoji: '🥔', unit: 'pack', cost_price: 16, selling_price: 20, quantity: 120, min_stock: 35 },
  { sku: 'SNK-004', name: 'Kurkure Masala Munch (82g)', category: 'Snacks', emoji: '🌶️', unit: 'pack', cost_price: 16, selling_price: 20, quantity: 135, min_stock: 40 },
  { sku: 'SNK-005', name: 'Kurkure Green Chutney Rajasthani (82g)', category: 'Snacks', emoji: '🌶️', unit: 'pack', cost_price: 16, selling_price: 20, quantity: 100, min_stock: 30 },
  { sku: 'SNK-006', name: 'Haldiram Moong Dal Namkeen (200g)', category: 'Snacks', emoji: '🥨', unit: 'pack', cost_price: 48, selling_price: 58, quantity: 85, min_stock: 25 },
  { sku: 'SNK-007', name: 'Haldiram Khatta Meetha (200g)', category: 'Snacks', emoji: '🥨', unit: 'pack', cost_price: 44, selling_price: 54, quantity: 90, min_stock: 25 },
  { sku: 'SNK-008', name: 'Haldiram Navratan Mixture (200g)', category: 'Snacks', emoji: '🥨', unit: 'pack', cost_price: 46, selling_price: 56, quantity: 80, min_stock: 25 },
  { sku: 'SNK-009', name: 'Bikaji Bikaneri Bhujia (400g)', category: 'Snacks', emoji: '🥨', unit: 'pack', cost_price: 92, selling_price: 112, quantity: 65, min_stock: 20 },
  { sku: 'SNK-010', name: 'Bingo Mad Angles Achaari Masti (72g)', category: 'Snacks', emoji: '🔺', unit: 'pack', cost_price: 16, selling_price: 20, quantity: 110, min_stock: 30 },
  { sku: 'SNK-011', name: 'Britannia Good Day Butter Cookies (200g)', category: 'Snacks', emoji: '🍪', unit: 'pack', cost_price: 32, selling_price: 40, quantity: 105, min_stock: 30 },
  { sku: 'SNK-012', name: 'Britannia Bourbon Chocolate Biscuit (150g)', category: 'Snacks', emoji: '🍪', unit: 'pack', cost_price: 30, selling_price: 38, quantity: 95, min_stock: 25 },
  { sku: 'SNK-013', name: 'Britannia Marie Gold (250g)', category: 'Snacks', emoji: '🍪', unit: 'pack', cost_price: 28, selling_price: 35, quantity: 110, min_stock: 30 },
  { sku: 'SNK-014', name: 'Cadbury Oreo Vanilla Creme (120g)', category: 'Snacks', emoji: '🍪', unit: 'pack', cost_price: 28, selling_price: 35, quantity: 90, min_stock: 25 },
  { sku: 'SNK-015', name: 'Parle Hide & Seek Chocolate Chip (120g)', category: 'Snacks', emoji: '🍪', unit: 'pack', cost_price: 29, selling_price: 35, quantity: 85, min_stock: 25 },
  { sku: 'SNK-016', name: 'Parle Monaco Salted Biscuits (200g)', category: 'Snacks', emoji: '🍪', unit: 'pack', cost_price: 26, selling_price: 32, quantity: 95, min_stock: 25 },
  { sku: 'SNK-017', name: 'Sunfeast YiPPee Magic Masala Noodles (4-Pack)', category: 'Instant Food', emoji: '🍜', unit: 'pack', cost_price: 46, selling_price: 56, quantity: 75, min_stock: 20 },
  { sku: 'SNK-018', name: 'ACT II Butter Lovers Popcorn (90g)', category: 'Snacks', emoji: '🍿', unit: 'pack', cost_price: 28, selling_price: 35, quantity: 80, min_stock: 20 },

  // FRESH VEGETABLES (12 Types)
  { sku: 'VEG-001', name: 'Fresh Potato / Aloo (1kg)', category: 'Vegetables', emoji: '🥔', unit: 'kg', cost_price: 24, selling_price: 32, quantity: 120, min_stock: 35 },
  { sku: 'VEG-002', name: 'Fresh Onion / Pyaz (1kg)', category: 'Vegetables', emoji: '🧅', unit: 'kg', cost_price: 32, selling_price: 42, quantity: 110, min_stock: 35 },
  { sku: 'VEG-003', name: 'Fresh Hybrid Tomato / Tamatar (1kg)', category: 'Vegetables', emoji: '🍅', unit: 'kg', cost_price: 34, selling_price: 45, quantity: 85, min_stock: 25 },
  { sku: 'VEG-004', name: 'Green Chilli / Hari Mirch (250g)', category: 'Vegetables', emoji: '🌶️', unit: 'pack', cost_price: 14, selling_price: 20, quantity: 55, min_stock: 15 },
  { sku: 'VEG-005', name: 'Fresh Ginger / Adrak (250g)', category: 'Vegetables', emoji: '🫚', unit: 'pack', cost_price: 28, selling_price: 38, quantity: 50, min_stock: 15 },
  { sku: 'VEG-006', name: 'Fresh Garlic / Lahsun (250g)', category: 'Vegetables', emoji: '🧄', unit: 'pack', cost_price: 42, selling_price: 55, quantity: 48, min_stock: 15 },
  { sku: 'VEG-007', name: 'Fresh Carrot / Gajar (500g)', category: 'Vegetables', emoji: '🥕', unit: 'pack', cost_price: 22, selling_price: 30, quantity: 60, min_stock: 18 },
  { sku: 'VEG-008', name: 'Fresh Cauliflower / Phool Gobhi (1 pc)', category: 'Vegetables', emoji: '🥦', unit: 'pc', cost_price: 28, selling_price: 38, quantity: 45, min_stock: 15 },
  { sku: 'VEG-009', name: 'Fresh Ladyfinger / Bhindi (500g)', category: 'Vegetables', emoji: '🫛', unit: 'pack', cost_price: 26, selling_price: 36, quantity: 50, min_stock: 15 },
  { sku: 'VEG-010', name: 'Green Capsicum / Shimla Mirch (500g)', category: 'Vegetables', emoji: '🫑', unit: 'pack', cost_price: 30, selling_price: 42, quantity: 45, min_stock: 15 },
  { sku: 'VEG-011', name: 'Fresh Spinach / Palak Bunch', category: 'Vegetables', emoji: '🥬', unit: 'bunch', cost_price: 15, selling_price: 22, quantity: 40, min_stock: 15 },
  { sku: 'VEG-012', name: 'Fresh Coriander / Dhania Bunch', category: 'Vegetables', emoji: '🌿', unit: 'bunch', cost_price: 8, selling_price: 15, quantity: 60, min_stock: 20 },

  // FRESH FRUITS (8 Types)
  { sku: 'FRT-001', name: 'Robusta Banana / Kela (1 Dozen)', category: 'Fruits', emoji: '🍌', unit: 'dozen', cost_price: 42, selling_price: 55, quantity: 55, min_stock: 15 },
  { sku: 'FRT-002', name: 'Shimla Red Apple (1kg)', category: 'Fruits', emoji: '🍎', unit: 'kg', cost_price: 135, selling_price: 165, quantity: 45, min_stock: 12 },
  { sku: 'FRT-003', name: 'Nagpur Juicy Oranges (1kg)', category: 'Fruits', emoji: '🍊', unit: 'kg', cost_price: 68, selling_price: 88, quantity: 50, min_stock: 15 },
  { sku: 'FRT-004', name: 'Fresh Pomegranate / Anar (1kg)', category: 'Fruits', emoji: '🫐', unit: 'kg', cost_price: 145, selling_price: 180, quantity: 38, min_stock: 12 },
  { sku: 'FRT-005', name: 'Ripe Papaya / Papita (1 pc)', category: 'Fruits', emoji: '🥭', unit: 'pc', cost_price: 45, selling_price: 60, quantity: 35, min_stock: 10 },
  { sku: 'FRT-006', name: 'Green Seedless Grapes (500g)', category: 'Fruits', emoji: '🍇', unit: 'pack', cost_price: 52, selling_price: 68, quantity: 42, min_stock: 12 },
  { sku: 'FRT-007', name: 'Fresh Guava / Amrood (1kg)', category: 'Fruits', emoji: '🍐', unit: 'kg', cost_price: 55, selling_price: 72, quantity: 40, min_stock: 12 },
  { sku: 'FRT-008', name: 'Fresh Watermelon / Tarbooz (1 pc)', category: 'Fruits', emoji: '🍉', unit: 'pc', cost_price: 58, selling_price: 78, quantity: 30, min_stock: 10 },

  // HOUSEHOLD STAPLES, WHEAT, RICE, TAMARIND & PULSES
  { sku: 'STP-001', name: 'Pillsbury Chakki Fresh Atta (5kg)', category: 'Grains & Staples', emoji: '🌾', unit: 'pack', cost_price: 228, selling_price: 260, quantity: 85, min_stock: 25 },
  { sku: 'STP-002', name: 'Daawat Rozana Super Basmati Rice (5kg)', category: 'Grains & Staples', emoji: '🍚', unit: 'pack', cost_price: 395, selling_price: 455, quantity: 70, min_stock: 20 },
  { sku: 'STP-003', name: 'Sona Masoori Everyday Rice (5kg)', category: 'Grains & Staples', emoji: '🍚', unit: 'pack', cost_price: 285, selling_price: 330, quantity: 80, min_stock: 25 },
  { sku: 'STP-004', name: 'Seedless Tamarind / Imli (500g)', category: 'Essentials', emoji: '🟤', unit: 'pack', cost_price: 88, selling_price: 110, quantity: 55, min_stock: 15 },
  { sku: 'STP-005', name: 'Tata Sampann Moong Dal (1kg)', category: 'Pulses & Dal', emoji: '🫘', unit: 'kg', cost_price: 138, selling_price: 162, quantity: 75, min_stock: 20 },
  { sku: 'STP-006', name: 'Tata Sampann Chana Dal (1kg)', category: 'Pulses & Dal', emoji: '🫘', unit: 'kg', cost_price: 98, selling_price: 118, quantity: 80, min_stock: 20 },
  { sku: 'STP-007', name: 'Rajdhani Besan / Gram Flour (1kg)', category: 'Grains & Staples', emoji: '🌾', unit: 'pack', cost_price: 92, selling_price: 112, quantity: 70, min_stock: 20 },
  { sku: 'STP-008', name: 'Thick Poha / Flattened Rice (1kg)', category: 'Grains & Staples', emoji: '🍚', unit: 'pack', cost_price: 54, selling_price: 68, quantity: 85, min_stock: 25 },
  { sku: 'STP-009', name: 'Organic Jaggery / Desi Gud (1kg)', category: 'Essentials', emoji: '🍯', unit: 'pack', cost_price: 72, selling_price: 90, quantity: 60, min_stock: 18 },

  // SPICES & MASALAS (MDH & Everest)
  { sku: 'SPC-001', name: 'Everest Tikhalal Red Chilli Powder (200g)', category: 'Spices', emoji: '🌶️', unit: 'pack', cost_price: 86, selling_price: 105, quantity: 75, min_stock: 20 },
  { sku: 'SPC-002', name: 'MDH Dhania / Coriander Powder (200g)', category: 'Spices', emoji: '🌿', unit: 'pack', cost_price: 64, selling_price: 80, quantity: 80, min_stock: 20 },
  { sku: 'SPC-003', name: 'Everest Garam Masala (100g)', category: 'Spices', emoji: '🫙', unit: 'pack', cost_price: 76, selling_price: 94, quantity: 85, min_stock: 25 },
  { sku: 'SPC-004', name: 'Whole Cumin Seeds / Jeera (200g)', category: 'Spices', emoji: '🌱', unit: 'pack', cost_price: 115, selling_price: 140, quantity: 65, min_stock: 18 },
  { sku: 'SPC-005', name: 'Mustard Seeds / Rai Small (200g)', category: 'Spices', emoji: '⚫', unit: 'pack', cost_price: 38, selling_price: 48, quantity: 75, min_stock: 20 },
  { sku: 'SPC-006', name: 'Everest Hing / Asafoetida (50g)', category: 'Spices', emoji: '🫙', unit: 'jar', cost_price: 78, selling_price: 95, quantity: 60, min_stock: 18 },
  { sku: 'SPC-007', name: 'MDH Chunky Chaat Masala (100g)', category: 'Spices', emoji: '✨', unit: 'pack', cost_price: 68, selling_price: 84, quantity: 70, min_stock: 20 },
  { sku: 'SPC-008', name: 'Everest Sambhar Masala (100g)', category: 'Spices', emoji: '🍲', unit: 'pack', cost_price: 66, selling_price: 82, quantity: 65, min_stock: 20 },
];

async function main() {
  const { data: existing } = await sb.from('antarya_products').select('sku');
  const existingSkus = new Set((existing || []).map((x) => x.sku));
  const toInsert = EXPANDED_CATALOG.filter((p) => !existingSkus.has(p.sku));

  if (toInsert.length > 0) {
    const { error } = await sb.from('antarya_products').insert(toInsert);
    if (error) throw error;
    console.log(`Inserted ${toInsert.length} new Indian grocery SKUs into Supabase!`);
  } else {
    console.log('All expanded SKUs already exist in Supabase.');
  }

  const { data: all } = await sb.from('antarya_products').select('*').order('id');
  const totalVal = all.reduce((s, p) => s + Number(p.quantity) * Number(p.cost_price), 0);
  console.log(`Total Live SKUs: ${all.length} | Total Inventory Value (at CP): ₹${Math.round(totalVal).toLocaleString('en-IN')}`);

  // Also save master CSV for user testing
  const csvHeaders = 'sku,name,category,costPrice,sellingPrice,quantity,minStock,unit';
  const csvRows = all.map((p) => `${p.sku},"${p.name}","${p.category}",${p.cost_price},${p.selling_price},${p.quantity},${p.min_stock},${p.unit}`);
  const outPath = path.join(__dirname, '..', '..', 'test_datasets', 'master_indian_grocery_catalog.csv');
  fs.writeFileSync(outPath, [csvHeaders, ...csvRows].join('\n'), 'utf8');
  console.log('Saved master CSV to:', outPath);
}

main().catch((e) => { console.error(e); process.exit(1); });
