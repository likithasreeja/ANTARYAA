// Copies a Counter POS bill into the owner's account, so it shows in
// Customers CRM and Product Analytics.
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');

const { billingTransaction, invoiceNumber, isSampleCustomer, persistPurchase, resolveBuyer } = require('./customerBilling');

const escapeRegex = value => value.replace(/[.*+?^$\{}()|[\]\\]/g, '\\$&');
const exactName = value => new RegExp('^' + escapeRegex(value) + '$', 'i');

async function findPosShop(shopId) {
  if (shopId) return db.shops.findOne({ id: shopId });

  // The standalone terminal can still use its configured shop.
  const phone = (process.env.POS_SHOP_PHONE || '').trim();
  if (phone) return db.shops.findOne({ phone });
  if (process.env.NODE_ENV === 'production') return null;

  const name = (process.env.POS_SHOP_NAME || 'Ratnadeep').trim();
  const matches = await db.shops.find({ name: exactName(name) }).limit(2);
  return matches.length === 1 ? matches[0] : null;
}

// `product` is the live store product, with `quantity` already reduced by this bill.
async function syncProduct(shopId, product, qtySold, session) {
  const id = `LIVE-${product.sku || product.id}`;
  const existing = await db.products.findOne({ shopId, $or: [{ id }, { name: product.name }] }).session(session);

  if (!existing) {
    const record = new db.products({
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
    return record.save({ session });
  }

  // Products copied from the live store mirror its stock; the owner's own products are reduced.
  existing.quantity = existing.id === id
    ? Number(product.quantity)
    : Math.max(0, existing.quantity - qtySold);
  return existing.save({ session });
}

function accountReceipt(shop, sale) {
  return {
    synced: true, shopName: shop.name, customerName: sale.customerName || null,
    invoiceNumber: invoiceNumber(sale), invoiceId: sale.id, customerId: sale.customerId,
    analytics: sale.analytics, isDemo: sale.isDemo
  };
}

// lines: [{ product, qty }]
async function syncPosSale({ shop, lines, amount, paymentMode, buyer, requestId, receipt }) {
  if (!lines.length) return { synced: false, reason: 'No items billed' };
  return billingTransaction(async session => {
    const existing = await db.sales.findOne({ shopId: shop.id, requestId }).session(session);
    if (existing) return accountReceipt(shop, existing);

    const customer = await resolveBuyer(shop.id, buyer, session);
    const items = [];
    for (const { product, qty } of lines) {
      const saved = await syncProduct(shop.id, product, qty, session);
      items.push({
        productId: saved.id, name: saved.name, qty, unit: saved.unit,
        price: Number(product.selling_price), costPrice: Number(product.cost_price), category: product.category
      });
    }

    const mode = String(paymentMode).toLowerCase();
    const id = uuidv4();
    const sale = new db.sales({
      id, requestId, shopId: shop.id, amount, counterReceipt: receipt,
      invoiceNumber: 'INV-' + id.toUpperCase(), isDemo: isSampleCustomer(customer),
      method: ['upi', 'card', 'udhaar'].includes(mode) ? mode : 'cash',
      items, customerId: customer?.id, customerName: customer?.name
    });
    await sale.save({ session });
    await persistPurchase(customer, sale, session);
    return accountReceipt(shop, sale);
  });
}

module.exports = { findPosShop, syncPosSale, accountReceipt };
