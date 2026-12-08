export const CHECKOUT_FLAG = 'antarya-quick-sale-checkout-v2';
export const POS_COUNTER_EXPERIMENT = 'antarya-counter-pos-stable-v1';
export const POS_COUNTER_GROUP = 'pos_counter';
export const POS_COUNTER_IDS = ['counter-1', 'counter-2'];
export const POS_COUNTER_EXPOSURE = 'POS Counter Experiment Exposed';
export const POS_COUNTER_COMPLETION = 'POS Counter Experiment Completed';

export function posCounterGroupKey(shopId, counterId) {
  if (!analyticsId(shopId) || !POS_COUNTER_IDS.includes(counterId)) return undefined;
  return shopId + ':' + counterId;
}

export const EVENT_FIELDS = {
  'Page Viewed': ['route'],
  'User Signed Up': [],
  'User Logged In': [],
  'User Logged Out': [],
  'Dashboard Viewed': [],
  'Product Viewed': ['product_id', 'product_category', 'surface'],
  'Product Searched': ['product_id', 'product_category', 'result_count', 'query_length', 'surface'],
  'Product Added': ['product_id', 'product_category', 'quantity'],
  'Product Updated': ['product_id', 'product_category', 'quantity'],
  'Product Deleted': ['product_id', 'product_category'],
  'Inventory Updated': ['product_id', 'product_category', 'quantity', 'surface'],
  'Low Stock Detected': ['product_id', 'product_category', 'quantity', 'threshold', 'surface'],
  'Sale Started': ['checkout_id', 'checkout_variant'],
  'Product Added To Cart': ['checkout_id', 'product_id', 'product_category', 'quantity'],
  'Bill Generated': ['invoice_id', 'customer_id', 'payment_method', 'amount', 'currency', 'quantity', 'segment', 'purchase_count', 'checkout_id', 'checkout_variant', 'duration_ms', 'surface'],
  'Payment Completed': ['invoice_id', 'payment_id', 'payment_method', 'amount', 'currency', 'checkout_id', 'checkout_variant', 'surface'],
  'Payment Failed': ['payment_id', 'payment_method', 'surface'],
  'Udhaar Recorded': ['invoice_id', 'customer_id', 'amount', 'currency', 'checkout_id', 'checkout_variant'],
  'Invoice Viewed': ['invoice_id', 'payment_id', 'surface'],
  'Customer Created': ['customer_id', 'invoice_id', 'surface'],
  'Customer Profile Viewed': ['customer_id', 'segment', 'purchase_count'],
  'Customer Updated': ['customer_id', 'surface'],
  'Repeat Purchase': ['invoice_id', 'customer_id', 'amount', 'currency', 'purchase_count', 'segment'],
  'Customer Segmented': ['invoice_id', 'customer_id', 'segment', 'previous_segment', 'purchase_count'],
  'Daily Sales Viewed': ['surface'],
  'Revenue Report Viewed': ['surface'],
  'Customer Analytics Viewed': ['surface'],
  'Inventory Report Viewed': ['surface'],
  'Checkout Buyer Selected': ['checkout_id', 'checkout_variant', 'experiment_key', 'surface', 'duration_ms'],
  'Checkout Completed': ['checkout_id', 'invoice_id', 'checkout_variant', 'experiment_key', 'surface', 'duration_ms'],
  'POS Checkout Started': ['checkout_id', 'counter_id', 'checkout_variant', 'pilot_round'],
  'POS Checkout Completed': ['checkout_id', 'counter_id', 'checkout_variant', 'pilot_round', 'duration_ms'],
  [POS_COUNTER_EXPOSURE]: ['checkout_id', 'counter_id', 'checkout_variant', 'experiment_key'],
  [POS_COUNTER_COMPLETION]: ['checkout_id', 'counter_id', 'checkout_variant', 'experiment_key', 'duration_ms'],
  'Checkout Abandoned': ['checkout_id', 'checkout_variant', 'experiment_key', 'duration_ms', 'exit_type'],
  'Bill Save Failed': ['checkout_id', 'checkout_variant', 'experiment_key'],
  'Experiment Exposed': ['checkout_id', 'checkout_variant', 'experiment_key', 'surface'],
  'Analytics Connection Test': ['surface']
};

const routes = [
  '/', '/onboarding', '/dashboard', '/sale', '/stock', '/add-stock', '/money',
  '/customers', '/analytics', '/product-analytics', '/payments', '/inventory-planner',
  '/upload-planner', '/live-reorder-planner', '/analytics-setup', '/counter-pos.html',
  '/suggestions', '/decision-center', '/learning-engine', '/grow', '/complaints', '/ask', '/subscription'
];
const segments = ['New', 'Regular', 'High Value', 'At Risk', 'Inactive'];
const vocab = {
  route: [...routes, '/other'],
  payment_method: ['cash', 'upi', 'udhaar', 'card', 'bank_transfer'],
  segment: segments,
  previous_segment: segments,
  checkout_variant: ['control', 'test'],
  counter_id: POS_COUNTER_IDS,
  pilot_round: ['round-1', 'round-2'],
  currency: ['INR'],
  experiment_key: [CHECKOUT_FLAG, POS_COUNTER_EXPERIMENT],
  exit_type: ['discard', 'empty_cart', 'navigation'],
  surface: ['quick_sale', 'counter_pos', 'catalog', 'stock', 'dashboard', 'customers', 'payments', 'reports', 'analytics_setup', 'manual'],
  product_category: ['General', 'Staples', 'Grocery', 'Grains', 'Dairy', 'Snacks', 'Beverages', 'Personal Care', 'Household', 'Produce', 'Essentials', 'Frozen', 'Bakery', 'Other']
};
const numberFields = new Set(['amount', 'quantity', 'duration_ms', 'threshold', 'purchase_count', 'result_count', 'query_length']);
export function analyticsId(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,87}$/i.test(value) ? value : undefined;
}
export function analyticsRoute(path) {
  return routes.includes(path) ? path : '/other';
}
export function analyticsProperties(name, input = {}) {
  input = input ?? {};
  const fields = Object.hasOwn(EVENT_FIELDS, name) ? EVENT_FIELDS[name] : null;
  if (!fields) return null;
  const result = {};
  for (const key of fields) {
    let value = input[key];
    if (key === 'route') value = analyticsRoute(value);
    if (key === 'product_category' && value && !vocab[key].includes(value)) value = 'Other';
    if (Object.hasOwn(vocab, key) && vocab[key].includes(value)) result[key] = value;
    if (!Object.hasOwn(vocab, key) && key.endsWith('_id') && analyticsId(value)) result[key] = value;
    if (numberFields.has(key) && Number.isFinite(value) && value >= 0) result[key] = value;
  }
  return result;
}
// The shop's checkout variant, read from a flag evaluation requested after the shop is identified.
// posthog-js also reports an evaluation still in flight for the previous anonymous ID, and that
// answer belongs to a different identity.
export async function loadCheckoutVariant(sdk, id) {
  if (sdk.get_distinct_id() !== id) sdk.identify(id);
  const reload = await sdk.featureFlags?.reloadFeatureFlagsAsync?.();
  if (reload?.status !== 'loaded' || sdk.get_distinct_id() !== id) return undefined;
  const variant = sdk.getFeatureFlag(CHECKOUT_FLAG, { send_event: false });
  return vocab.checkout_variant.includes(variant) ? variant : undefined;
}

export const legacyProductEvents = {
  shop_registered: 'User Signed Up',
  login_completed: 'User Logged In',
  owner_dashboard_viewed: 'Dashboard Viewed',
  customer_viewed: 'Customer Profile Viewed',
  inventory_restocked: 'Inventory Updated',
  analytics_dashboard_viewed: 'Revenue Report Viewed',
  mixpanel_test_event: 'Analytics Connection Test'
};

export function billingEvents(bill, context = {}) {
  if (!analyticsId(bill?.id) || bill.isDemo) return [];
  const base = {
    invoice_id: bill.id, customer_id: bill.customerId, amount: bill.total, currency: 'INR',
    payment_method: bill.paymentType, segment: bill.analytics?.segment,
    purchase_count: bill.analytics?.purchaseCount, surface: 'quick_sale', ...context
  };
  const events = [['Bill Generated', base]];
  if (context.checkout_id) events.push(['Checkout Completed', base]);
  if (bill.paymentType === 'udhaar') events.push(['Udhaar Recorded', base]);
  else if (!bill.paymentId || bill.paymentType === 'upi' && base.surface === 'quick_sale') {
    events.push(['Payment Completed', { ...base, payment_id: bill.paymentId }]);
  }
  if (bill.analytics?.customerCreated) events.push(['Customer Created', base]);
  if (bill.analytics?.purchaseCount > 1) events.push(['Repeat Purchase', base]);
  if (base.segment && bill.analytics?.previousSegment !== base.segment) {
    events.push(['Customer Segmented', { ...base, previous_segment: bill.analytics?.previousSegment }]);
  }
  return events;
}

// Bill facts carry the saved sale's time. Checkout Completed keeps the browser clock that timed its
// exposure, so a device clock that differs from the API's cannot place completion before exposure.
export function billingEventTime(name, bill) {
  if (name === 'Checkout Completed') return undefined;
  const billTime = Date.parse(bill.createdAt);
  return Number.isFinite(billTime) && name === 'Payment Completed' ? billTime + 1 : bill.createdAt;
}
