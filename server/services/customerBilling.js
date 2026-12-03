const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');
const { demoCustomerIds } = require('../data/demoData');

class BillingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const clean = value => typeof value === 'string' ? value.trim() : '';
const realCustomers = { isDemo: { $ne: true }, id: { $nin: demoCustomerIds } };
const sampleCustomers = { $or: [{ isDemo: true }, { id: { $in: demoCustomerIds } }] };
const isSampleCustomer = customer => !!customer && (customer.isDemo || demoCustomerIds.includes(customer.id));
function invoiceNumber(sale) {
  if (sale.invoiceNumber) return sale.invoiceNumber;
  const id = String(sale.id);
  // Keep the invoice number that older Quick Sale receipts used.
  const legacyId = /^[a-f0-9]{8}-/i.test(id) ? id.slice(0, 8) : id;
  return `INV-${legacyId.toUpperCase()}`;
}
const money = value => Math.round((value + Number.EPSILON) * 100) / 100;

function normalizePhone(value) {
  const phone = clean(value).replace(/[\s().-]/g, '');
  const match = /^(?:(?:\+?91)|0)?(\d{10})$/.exec(phone);
  return match ? match[1] : '';
}

function validateBuyer({ customerId, customerName, customerPhone, customerCity }) {
  if (customerId != null && typeof customerId !== 'string') throw new BillingError(400, 'Invalid customer ID');
  const id = clean(customerId);
  if (id) return { id };
  if ([customerName, customerPhone, customerCity].some(value => value != null && typeof value !== 'string')) {
    throw new BillingError(400, 'Invalid customer details');
  }
  const name = clean(customerName);
  const city = clean(customerCity);
  const phone = normalizePhone(customerPhone);
  if ((!name || /^walk[ -]?in( customer)?$/i.test(name)) && !customerPhone && !city) return {};
  if (!name || /^walk[ -]?in( customer)?$/i.test(name) || !phone) {
    throw new BillingError(400, 'Enter a customer name and a valid 10-digit mobile number, select an existing customer, or choose walk-in');
  }
  return { name, phone, city };
}

async function findByPhone(shopId, phone, session) {
  const indexed = await db.customers.findOne({ shopId, ...realCustomers, normalizedPhone: phone }).session(session);
  if (indexed) return indexed;

  // Match older phone formats without assigning an invoice to a same-name customer.
  const separator = '[\\s().-]*';
  const legacyPattern = new RegExp(`^${separator}(?:(?:\\+?9${separator}1|0)${separator})?${phone.split('').join(separator)}${separator}$`);
  return db.customers.findOne({
    shopId,
    ...realCustomers,
    normalizedPhone: { $exists: false },
    phone: legacyPattern
  }).sort({ createdAt: 1, _id: 1 }).session(session);
}

async function resolveBuyer(shopId, buyer, session) {
  if (buyer.id) {
    const customer = await db.customers.findOne({ shopId, id: buyer.id }).session(session);
    if (!customer) throw new BillingError(404, 'Customer not found in this shop');
    return customer;
  }
  if (!buyer.phone) return null;

  const existing = await findByPhone(shopId, buyer.phone, session);
  const customer = existing || new db.customers({ id: uuidv4(), shopId });
  customer.name = buyer.name;
  customer.phone = buyer.phone;
  customer.normalizedPhone = buyer.phone;
  if (buyer.city) customer.city = buyer.city;
  return customer;
}

function purchaseSummary(sales) {
  const totalTransactions = sales.length;
  let totalSpent = 0;
  let lastVisit = null;
  for (const sale of sales) {
    totalSpent += sale.amount;
    if (!lastVisit || sale.timestamp > lastVisit) lastVisit = sale.timestamp;
  }
  return {
    totalTransactions,
    totalSpent: money(totalSpent),
    averageOrderValue: totalTransactions ? money(totalSpent / totalTransactions) : 0,
    lastVisit
  };
}

function customerSegment({ totalTransactions, totalSpent, lastVisit }, now = Date.now()) {
  if (!lastVisit) return 'New';
  const days = Math.floor((now - lastVisit) / 86400000);
  if (days > 45) return 'Inactive';
  if (days > 14) return 'At Risk';
  if (totalSpent >= 4500 || totalTransactions >= 12) return 'High Value';
  return totalTransactions <= 2 ? 'New' : 'Regular';
}

function customerProfile(customer, sales) {
  const summary = purchaseSummary(sales);
  const customerType = customerSegment(summary);
  return { ...customer, ...summary, isDemo: isSampleCustomer(customer), customerType, status: customerType === 'Inactive' ? 'Inactive' : 'Active' };
}

async function persistPurchase(customer, sale, session, { creditDelta, paidDelta } = {}) {
  if (!customer) return;
  const sales = await db.sales.find({ shopId: sale.shopId, customerId: customer.id })
    .select('amount timestamp').session(session).lean();
  const summary = purchaseSummary(sales);
  const past = sales.filter(entry => !entry._id.equals(sale._id));
  const segment = customerSegment(summary);
  sale.analytics = {
    customerCreated: customer.isNew,
    purchaseCount: summary.totalTransactions,
    segment,
    previousSegment: past.length ? customerSegment(purchaseSummary(past)) : undefined
  };
  customer.set({
    ...summary,
    customerType: segment,
    status: 'Active',
    totalCredit: money(Math.max(0, (customer.totalCredit || 0) + (creditDelta ?? (sale.method === 'udhaar' ? sale.amount : 0)))),
    amountPaid: money((customer.amountPaid || 0) + (paidDelta ?? (sale.method === 'udhaar' ? 0 : sale.amount)))
  });
  customer.paymentStatus = customer.totalCredit > 0 ? 'Pending' : 'Paid';
  await customer.save({ session });
  await sale.save({ session });
}

async function billingTransaction(work) {
  await Promise.all([db.customers.init(), db.sales.init(), db.payments.init(), db.products.init()]);
  // Concurrent first purchases of the same mobile can hit the unique index
  // before MongoDB marks the conflict retryable. Reread after the winner commits.
  for (let attempt = 0; ; attempt++) {
    try {
      return await mongoose.connection.transaction(work);
    } catch (error) {
      if (error.code !== 11000 || attempt >= 2) throw error;
    }
  }
}

module.exports = {
  BillingError, billingTransaction, clean, customerProfile, customerSegment, findByPhone, invoiceNumber,
  isSampleCustomer, money, normalizePhone, persistPurchase, realCustomers, resolveBuyer, sampleCustomers, validateBuyer
};
