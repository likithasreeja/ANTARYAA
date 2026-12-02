// Copies a Counter POS bill into the owner's account, so it shows in
// Customers CRM and Product Analytics.
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');

const WALK_IN = 'walk-in customer';

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exactName = value => new RegExp(`^${escapeRegex(value)}$`, 'i');
const lastTenDigits = value => String(value || '').replace(/\D/g, '').slice(-10);

// The POS has no login, so the target account comes from configuration.
// Matching by shop name is for local use only: production needs POS_SHOP_PHONE.
async function findPosShop() {
  const phone = (process.env.POS_SHOP_PHONE || '').trim();
  if (phone) return db.shops.findOne({ phone });
  if (process.env.NODE_ENV === 'production') return null;

  const name = (process.env.POS_SHOP_NAME || 'Ratnadeep').trim();
  const matches = await db.shops.find({ name: exactName(name) }).limit(2);
  return matches.length === 1 ? matches[0] : null;
}

// `product` is the live store product, with `quantity` already reduced by this bill.
async function syncProduct(shopId, product, qtySold) {
  const id = `LIVE-${product.sku || product.id}`;
  const existing = await db.products.findOne({ shopId, $or: [{ id }, { name: product.name }] });

  if (!existing) {
    return db.products.create({
      id,
      shopId,
      name: product.name,
      nameHindi: product.name_hindi,
      emoji: product.emoji,
      sellingPrice: Number(product.selling_price),
      costPrice: Number(product.cost_price),
      unit: product.unit,
      category: product.category,
      quantity: Number(product.quantity),
      minStock: Number(product.min_stock)
    });
  }

  // Products copied from the live store mirror its stock; the owner's own products are reduced.
  existing.quantity = existing.id === id
    ? Number(product.quantity)
    : Math.max(0, existing.quantity - qtySold);
  return existing.save();
}

// Phone number identifies a customer; the name is used only when it can't clash.
async function findOrCreateCustomer(shopId, name, phone) {
  const digits = lastTenDigits(phone);
  const isNamed = Boolean(name) && name.toLowerCase() !== WALK_IN;
  if (!digits && !isNamed) return null;

  if (digits) {
    const withPhone = await db.customers.find({ shopId, phone: { $nin: ['', null] } });
    const match = withPhone.find(c => lastTenDigits(c.phone) === digits);
    if (match) return match;
  }

  if (isNamed) {
    const sameName = await db.customers.find({ shopId, name: exactName(name) });
    const withoutPhone = sameName.find(c => !c.phone);
    if (digits && withoutPhone) {
      withoutPhone.phone = digits;
      return withoutPhone;
    }
    if (!digits && sameName.length > 0) return withoutPhone || sameName[0];
  }

  return new db.customers({
    id: `CUST-${uuidv4().substring(0, 8)}`,
    shopId,
    name: isNamed ? name : `Customer ${digits.slice(-4)}`,
    phone: digits
  });
}

async function recordVisit(customer, amount) {
  customer.totalSpent = (customer.totalSpent || 0) + amount;
  customer.amountPaid = (customer.amountPaid || 0) + amount;
  customer.totalTransactions = (customer.totalTransactions || 0) + 1;
  customer.averageOrderValue = Math.round(customer.totalSpent / customer.totalTransactions);
  if (customer.totalSpent >= 4500 || customer.totalTransactions >= 12) customer.customerType = 'High Value';
  else if (customer.totalTransactions <= 2) customer.customerType = 'New';
  else customer.customerType = 'Regular';
  customer.status = 'Active';
  customer.lastVisit = new Date();
  await customer.save();
}

// lines: [{ product, qty }]
async function syncPosSale({ lines, amount, paymentMode, customerName, customerPhone }) {
  const shop = await findPosShop();
  if (!shop) return { synced: false, reason: 'No single owner account found for the Counter POS' };
  if (lines.length === 0) return { synced: false, reason: 'No items billed' };

  const items = [];
  for (const { product, qty } of lines) {
    const saved = await syncProduct(shop.id, product, qty);
    items.push({
      productId: saved.id,
      name: saved.name,
      qty,
      price: Number(product.selling_price),
      costPrice: Number(product.cost_price),
      category: product.category
    });
  }

  const customer = await findOrCreateCustomer(
    shop.id,
    String(customerName || '').trim(),
    customerPhone
  );
  if (customer) await recordVisit(customer, amount);

  const mode = String(paymentMode || '').toLowerCase();
  await db.sales.create({
    id: `POS-${uuidv4()}`,
    shopId: shop.id,
    amount,
    method: ['upi', 'card'].includes(mode) ? mode : 'cash',
    items,
    customerId: customer ? customer.id : undefined,
    customerName: customer ? customer.name : 'Walk-in Customer'
  });

  return { synced: true, shopName: shop.name, customerName: customer ? customer.name : null };
}

module.exports = { syncPosSale };
