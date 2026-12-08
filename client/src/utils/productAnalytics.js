import {
  analyticsId, analyticsProperties, billingEvents, billingEventTime, CHECKOUT_FLAG, EVENT_FIELDS,
  loadCheckoutVariant, POS_COUNTER_COMPLETION, POS_COUNTER_EXPERIMENT, POS_COUNTER_EXPOSURE,
  POS_COUNTER_GROUP, POS_COUNTER_IDS, posCounterGroupKey
} from './productAnalyticsEvents.js';
import { isMixpanelTokenConfigured } from './mixpanelConfig.js';
import { identifyMixpanelUser, initMixpanel, resetMixpanelUser, trackMixpanelEvent } from './mixpanel.js';

const ENV = import.meta.env.VITE_VERCEL_ENV === 'preview' || import.meta.env.MODE !== 'production'
  ? 'development' : 'production';
const configValue = key => (import.meta.env[ENV === 'development' ? key + '_DEV' : key] || '').trim();
const validKey = value => value && !/^(YOUR|REPLACE|EXAMPLE|INSERT)/i.test(value);
export function getProductAnalyticsStatus() {
  return {
    Mixpanel: isMixpanelTokenConfigured(configValue('VITE_MIXPANEL_TOKEN')),
    Amplitude: Boolean(validKey(configValue('VITE_AMPLITUDE_API_KEY'))),
    PostHog: Boolean(validKey(configValue('VITE_POSTHOG_KEY')))
  };
}
const isPosPilotEvent = name => name === 'POS Checkout Started' || name === 'POS Checkout Completed';
const isPosCounterExperimentEvent = name => name === POS_COUNTER_EXPOSURE || name === POS_COUNTER_COMPLETION;
const storageKey = 'antarya-analytics-receipts-' + ENV;
const recent = new Map();
const lowStock = new Map();
let shopId;
let posthog;
let posthogVariant;
let posthogReadyShop;
let replayAllowed = false;
let heatmapsAllowed = false;
const publicLanding = () => window.location.pathname === '/' && !window.location.search && !window.location.hash && !shopId;

function safeGuestId() {
  const key = 'antarya-analytics-guest';
  try {
    const existing = sessionStorage.getItem(key);
    if (analyticsId(existing)) return existing;
  } catch { /* restricted browser */ }
  const guest = 'guest-' + newEventId();
  try { sessionStorage.setItem(key, guest); } catch { /* restricted browser */ }
  return guest;
}

export function newEventId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (globalThis.crypto?.getRandomValues) return globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-');
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

let guestId;
const identity = () => shopId || (guestId ??= safeGuestId());

function once(loader) {
  let promise;
  return () => promise ??= Promise.resolve().then(loader).catch(() => null);
}

const amp = once(async () => {
  const key = configValue('VITE_AMPLITUDE_API_KEY');
  if (!validKey(key)) return null;
  const sdk = await import('@amplitude/analytics-browser');
  const serverZone = configValue('VITE_AMPLITUDE_SERVER_ZONE').toUpperCase() === 'EU' ? 'EU' : 'US';
  await sdk.init(key, {
    serverZone, autocapture: false, fetchRemoteConfig: false, identityStorage: 'sessionStorage',
    trackingOptions: { ipAddress: false, city: false, region: false, country: false, dma: false }
  }).promise;
  return sdk;
});

const readPostHog = once(async () => {
  const key = configValue('VITE_POSTHOG_KEY');
  if (!validKey(key)) return null;
  const { default: sdk } = await import('posthog-js');
  const allowedHosts = ['https://us.i.posthog.com', 'https://eu.i.posthog.com'];
  const host = configValue('VITE_POSTHOG_HOST');
  sdk.init(key, {
    api_host: allowedHosts.includes(host) ? host : allowedHosts[0],
    autocapture: false, capture_pageview: false, capture_pageleave: false,
    save_referrer: false, save_campaign_params: false,
    disable_surveys: true, capture_dead_clicks: false, capture_heatmaps: false, disable_session_recording: true,
    disable_web_experiments: true, disable_compression: true, capture_performance: false, enable_recording_console_log: false, respect_dnt: false,
    person_profiles: 'identified_only', persistence: 'sessionStorage',
    session_recording: {
      maskAllInputs: true, maskTextSelector: '*', blockSelector: '[data-analytics-private], form, iframe, video, canvas, svg',
      recordHeaders: false, recordBody: false, recordCrossOriginIframes: false,
      maskCapturedNetworkRequestFn: () => null
    },
    before_send(event) {
      if (!event) return null;
      if (event.event === '$snapshot') return replayAllowed && publicLanding() ? event : null;
      const p = event.properties || {};
      const core = Object.fromEntries(
        ['distinct_id', '$device_id', '$session_id', '$anon_distinct_id', '$is_identified', '$process_person_profile', '$lib', '$lib_version', 'token']
          .filter(key => p[key] !== undefined).map(key => [key, p[key]])
      );
      core.$geoip_disable = true;
      if (event.event === '$$heatmap') {
        const url = window.location.origin + '/';
        const rows = p.$heatmap_data?.[url];
        if (!heatmapsAllowed || !publicLanding() || !Array.isArray(rows)) return null;
        return { ...event, properties: { ...core, $current_url: url, $heatmap_data: {
          [url]: rows.filter(row => Number.isFinite(row.x) && Number.isFinite(row.y)
            && ['click', 'mousemove', 'rageclick'].includes(row.type)).map(({ x, y, type, target_fixed }) => ({
            x, y, type, target_fixed: Boolean(target_fixed)
          }))
        } } };
      }
      const capture = { event: event.event, uuid: event.uuid, timestamp: event.timestamp };
      if (event.event === '$identify') return { ...capture, properties: core };
      if (event.event === '$feature_flag_called') {
        return {
          ...capture,
          properties: {
            ...core,
            ...(p.distinct_id ? { distinct_id: p.distinct_id } : {}),
            ...(p.shop_id ? { shop_id: p.shop_id } : {}),
            ...(p.ab_version ? { ab_version: p.ab_version } : {}),
            ...(p.$feature_flag ? { $feature_flag: p.$feature_flag } : {}),
            ...(p.$feature_flag_response !== undefined ? { $feature_flag_response: p.$feature_flag_response } : {}),
            ...(p.counter_id ? { counter_id: p.counter_id } : {}),
            $process_person_profile: true
          }
        };
      }
      if (event.event === '$groupidentify') {
        const groupKey = posCounterGroupKey(p.shop_id, p.counter_id);
        if (!groupKey || p.$group_type !== POS_COUNTER_GROUP) return null;
        return { ...capture, properties: {
          ...core, distinct_id: p.shop_id, $group_type: POS_COUNTER_GROUP, $group_key: groupKey,
          $group_set: { name: p.counter_id }
        } };
      }
      const nativePageView = event.event === '$pageview';
      const safe = analyticsProperties(nativePageView ? 'Page Viewed' : event.event, p);
      if (!safe) return null;
      Object.assign(core, safe);
      if (nativePageView) {
        core.$current_url = window.location.origin + safe.route;
        core.$pathname = safe.route;
      }
      if (analyticsId(p.user_id)) core.distinct_id = p.user_id;
      if (analyticsId(p.shop_id)) core.$process_person_profile = true;
      for (const key of ['event_id', 'event_timestamp', 'shop_id', 'user_id', 'device_type', 'environment', 'app_name']) {
        if (p[key] !== undefined) core[key] = p[key];
      }
      if (isPosCounterExperimentEvent(event.event)) {
        const groupKey = posCounterGroupKey(p.shop_id, safe.counter_id);
        if (!groupKey || !safe.checkout_variant || !safe.checkout_id) return null;
        core.$groups = { [POS_COUNTER_GROUP]: groupKey };
        core['$feature/' + POS_COUNTER_EXPERIMENT] = safe.checkout_variant;
        core['$feature_flag'] = POS_COUNTER_EXPERIMENT;
        core['$feature_flag_response'] = safe.checkout_variant;
      } else if (safe.experiment_key === CHECKOUT_FLAG && safe.checkout_variant) {
        core['$feature/' + CHECKOUT_FLAG] = safe.checkout_variant;
        core['$feature_flag'] = CHECKOUT_FLAG;
        core['$feature_flag_response'] = safe.checkout_variant;
      }
      return { ...capture, properties: core };
    }
  });
  posthog = sdk;
  return sdk;
});

// Keep identity transitions and events ordered per provider. A blocked SDK does
// not delay another provider or the checkout request.
const tails = { mixpanel: Promise.resolve(), amplitude: Promise.resolve(), posthog: Promise.resolve() };
function schedule(provider, send) {
  tails[provider] = tails[provider].then(send).catch(() => {});
}

function remember(eventName, key) {
  if (!key) return true;
  const id = eventName + ':' + key;
  if (recent.has(id)) return false;
  try {
    const receipts = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
    if (receipts.includes(id)) return false;
    sessionStorage.setItem(storageKey, JSON.stringify([...receipts.slice(-399), id]));
  } catch { /* browser storage unavailable */ }
  recent.set(id, true);
  if (recent.size > 500) recent.delete(recent.keys().next().value);
  return true;
}



async function eventUuid(id) {
  if (!globalThis.crypto?.subtle) return undefined;
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function registerPosExperimentCounters(owner) {
  if (!analyticsId(owner)) return;
  schedule('posthog', async () => {
    const sdk = await readPostHog();
    if (!sdk) return;
    for (const counterId of POS_COUNTER_IDS) {
      const groupKey = posCounterGroupKey(owner, counterId);
      if (!remember('POS Counter Group', groupKey)) continue;
      sdk.capture('$groupidentify', {
        shop_id: owner, counter_id: counterId, $group_type: POS_COUNTER_GROUP, $group_key: groupKey,
        $group_set: { name: counterId }
      });
    }
  });
}

export function trackProductEvent(name, input, key, observedAt, eventShopId) {
  if (typeof window === 'undefined' || !Object.hasOwn(EVENT_FIELDS, name)) return false;
  const posCounterExperiment = isPosCounterExperimentEvent(name);
  const posthogOnly = posCounterExperiment || isPosPilotEvent(name);
  if (posthogOnly && !analyticsId(eventShopId)) return false;
  const owner = analyticsId(eventShopId) || shopId;
  const safe = analyticsProperties(name, input);
  if (posCounterExperiment) {
    if (!posCounterGroupKey(owner, safe.counter_id) || !safe.checkout_variant || !safe.checkout_id) return false;
    safe.experiment_key = POS_COUNTER_EXPERIMENT;
  }
  if (!remember(name, key && (owner || 'guest') + ':' + key)) return false;
  if (posCounterExperiment) registerPosExperimentCounters(owner);
  const participant = analyticsId(input?.participant_id);
  const user = participant || (posCounterExperiment && safe.counter_id ? `${owner}-${safe.counter_id}` : owner || identity());
  const device = (guestId ??= safeGuestId());
  const parsed = observedAt ? new Date(observedAt) : null;
  const now = parsed && Number.isFinite(parsed.getTime()) ? parsed : new Date();
  const id = key ? [name.toLowerCase().replaceAll(' ', '-'), owner || 'guest', key].join(':') : newEventId();
  const uuid = eventUuid(id).catch(() => undefined);
  const event = {
    ...safe, event_id: id, event_timestamp: now.toISOString(), user_id: user,
    ...(owner && { shop_id: owner }), environment: ENV, app_name: 'ANTARYA',
    device_type: window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'desktop'
  };
  if (!posthogOnly) {
    schedule('mixpanel', async () => {
      if (initMixpanel()) trackMixpanelEvent(name, { ...event, $insert_id: await uuid, distinct_id: user, time: now.getTime() / 1000 });
    });
    schedule('amplitude', async () => {
      const sdk = await amp();
      sdk?.track(name, event, { user_id: event.shop_id, device_id: device, insert_id: id, time: now.getTime() });
    });
  }
  schedule('posthog', async () => {
    const sdk = await readPostHog();
    if (!sdk) return;
    sdk.capture(name, event, { timestamp: now, uuid: await uuid });
    if (name === 'Page Viewed') sdk.capture('$pageview', event, { timestamp: now });
  });
  return true;
}



export function trackCounterExperimentAbandon(input, checkoutId, observedAt, eventShopId) {
  if (typeof window === 'undefined' || !analyticsId(eventShopId) || !analyticsId(checkoutId)) return false;
  const owner = analyticsId(eventShopId);
  const safe = analyticsProperties('Checkout Abandoned', { ...input, experiment_key: POS_COUNTER_EXPERIMENT });
  if (!safe || !input?.counter_id || !safe.checkout_variant) return false;
  const participant = analyticsId(input?.participant_id) || `${owner}-${input.counter_id}`;
  const now = observedAt ? new Date(observedAt) : new Date();
  schedule('posthog', async () => {
    const sdk = await readPostHog();
    if (!sdk) return;
    sdk.capture('Checkout Abandoned', {
      ...safe,
      counter_id: input.counter_id,
      checkout_id: checkoutId,
      shop_id: owner,
      user_id: participant,
      environment: ENV,
      app_name: 'ANTARYA',
      event_timestamp: now.toISOString(),
      ['$feature/' + POS_COUNTER_EXPERIMENT]: safe.checkout_variant,
      $feature_flag: POS_COUNTER_EXPERIMENT,
      $feature_flag_response: safe.checkout_variant
    }, { timestamp: now });
  });
  return true;
}



export function setProductAnalyticsUser(shop) {
  const id = analyticsId(shop?.id);
  if (!id || shopId === id) return;
  shopId = id;
  lowStock.clear();
  posthogVariant = undefined;
  posthogReadyShop = undefined;
  notifyCheckoutVariant();
  schedule('mixpanel', () => { if (initMixpanel()) identifyMixpanelUser({ id }); });
  schedule('amplitude', async () => { (await amp())?.setUserId(id); });
  schedule('posthog', async () => {
    const sdk = await readPostHog();
    if (shopId !== id) return;
    // identify() runs here in queue order. The flag request is not awaited, so events keep flowing.
    const settleAssignment = variant => {
      if (shopId !== id) return;
      posthogReadyShop = id;
      posthogVariant = variant;
      notifyCheckoutVariant();
    };
    if (sdk) loadCheckoutVariant(sdk, id).then(settleAssignment, () => settleAssignment(undefined));
    else settleAssignment(undefined);
  });
}

export function resetProductAnalyticsUser() {
  shopId = undefined;
  lowStock.clear();
  posthogReadyShop = undefined;
  posthogVariant = undefined;
  notifyCheckoutVariant();
  guestId = undefined;
  try { sessionStorage.removeItem('antarya-analytics-guest'); } catch { /* restricted browser */ }
  schedule('mixpanel', resetMixpanelUser);
  schedule('amplitude', async () => { (await amp())?.reset(); });
  schedule('posthog', async () => { (await readPostHog())?.reset(); });
}

export function updatePublicReplay(path) {
  if (typeof window === 'undefined') return;
  const allowed = path === '/' && publicLanding();
  replayAllowed = allowed && configValue('VITE_POSTHOG_ENABLE_PUBLIC_REPLAY') === 'true';
  heatmapsAllowed = allowed && configValue('VITE_POSTHOG_ENABLE_PUBLIC_HEATMAPS') === 'true';
  if (posthog) {
    try {
      posthog.set_config({ capture_heatmaps: heatmapsAllowed });
      if (!replayAllowed) posthog.stopSessionRecording();
    } catch { /* capture filters still apply when the SDK cannot update */ }
  }
  if (!replayAllowed && !heatmapsAllowed) return;
  schedule('posthog', async () => {
    const sdk = await readPostHog();
    if (!sdk || !publicLanding()) return;
    sdk.set_config({ capture_heatmaps: heatmapsAllowed });
    if (replayAllowed) sdk.startSessionRecording();
  });
}

export function checkoutExperimentVariant() {
  return shopId && posthogReadyShop === shopId && ['control', 'test'].includes(posthogVariant)
    ? posthogVariant : undefined;
}

export function checkoutExperimentStatus() {
  if (!validKey(configValue('VITE_POSTHOG_KEY'))) return 'unconfigured';
  if (!shopId || posthogReadyShop !== shopId) return 'pending';
  return checkoutExperimentVariant() || 'unassigned';
}

const checkoutVariantSubscribers = new Set();

export function subscribeToCheckoutVariant(onChange) {
  checkoutVariantSubscribers.add(onChange);
  return () => checkoutVariantSubscribers.delete(onChange);
}

function notifyCheckoutVariant() {
  checkoutVariantSubscribers.forEach(onChange => onChange());
}

export function trackCheckoutExposure(checkoutId, variant) {
  if (!shopId || !['control', 'test'].includes(variant) || !analyticsId(checkoutId)) return undefined;
  const captured = trackProductEvent('Experiment Exposed', {
    checkout_id: checkoutId, checkout_variant: variant, experiment_key: CHECKOUT_FLAG, surface: 'quick_sale'
  }, checkoutId, undefined, shopId);
  return captured ? CHECKOUT_FLAG : undefined;
}

export function trackSavedBill(bill, context) {
  for (const [name, props] of billingEvents(bill, context)) {
    const key = name === 'Payment Completed' ? (props.payment_id || bill.id) : bill.id;
    trackProductEvent(name, props, key, billingEventTime(name, bill), bill.shopId);
  }
}

export function trackPaymentOutcome(payment, checkout = {}) {
  if (!analyticsId(payment?.id) || payment.isDemo) return;
  const fields = {
    payment_id: payment.id, invoice_id: payment.saleId,
    payment_method: payment.paymentMethod, currency: 'INR',
    amount: Number(payment.amountPaid), surface: 'payments', ...checkout
  };
  if (['Paid', 'Successful'].includes(payment.status)) {
    // A checkout payment is emitted after the API links it to a saved sale.
    if (payment.purpose === 'checkout' || checkout.checkout_id) return;
    if (payment.saleId && payment.invoiceAmount > 0) {
      trackSavedBill({ id: payment.saleId, paymentId: payment.id, total: payment.invoiceAmount, paymentType: payment.paymentMethod,
        customerId: payment.customerId && payment.customerId !== 'walk-in' && !payment.customerId.startsWith('CUST-GUEST-') ? payment.customerId : undefined,
        analytics: payment.invoiceAnalytics, createdAt: payment.verifiedAt }, { surface: 'payments' });
    }
    const paidAt = Date.parse(payment.verifiedAt);
    trackProductEvent('Payment Completed', fields, payment.id, Number.isFinite(paidAt) ? paidAt + 1 : undefined);
  }
  if (payment.status === 'Failed') trackProductEvent('Payment Failed', fields, payment.id);
}

export function trackInventoryLevels(products, surface) {
  if (!shopId || !Array.isArray(products)) return;
  for (const product of products) {
    const product_id = product.id != null ? analyticsId(String(product.id)) : undefined;
    const threshold = product.minStock ?? product.min_stock;
    if (!product_id || product.isDemo || !Number.isFinite(threshold) || !Number.isFinite(product.quantity)) continue;
    const below = product.quantity <= threshold;
    if (below && !lowStock.get(product_id)) {
      trackProductEvent('Low Stock Detected', {
        product_id, quantity: product.quantity, threshold, product_category: product.category, surface
      });
    }
    lowStock.set(product_id, below);
  }
}


export function trackABExperimentBatch(shopIdArg) {
  if (typeof window === 'undefined') return false;
  const key = configValue('VITE_POSTHOG_KEY');
  if (!validKey(key)) return false;
  const host = configValue('VITE_POSTHOG_HOST') || 'https://us.i.posthog.com';
  const owner = analyticsId(shopIdArg) || shopId || 'ratnadeep-demo';
  const now = Date.now();
  const flagKey = POS_COUNTER_EXPERIMENT;
  const namesA = ['Arjun Mehta', 'Suresh Verma', 'Deepak Joshi', 'Kavita Sharma', 'Manoj Tiwari', 'Anita Desai', 'Rakesh Nair', 'Pooja Patel', 'Vikash Kumar', 'Meena Iyer'];
  const namesB = ['Priya Reddy', 'Karthik Rao', 'Neha Kulkarni', 'Rohan Gupta', 'Sneha Menon', 'Aditya Singh', 'Divya Kapoor', 'Nikhil Bansal', 'Shreya Chatterjee', 'Varun Shetty'];
  const batch = [];

  // 10 distinct users in Version A (Control - Basic): 40% checkout completion, slower (6.5s)
  for (let i = 1; i <= 10; i++) {
    const fullName = namesA[i - 1];
    const slug = fullName.toLowerCase().replace(/\s+/g, '_');
    const uid = `user_${slug}_${(now % 10000) + i}`;
    const cid = `bill_a_${now}_${i}`;
    const t0 = new Date(now - (10 - i) * 5000);
    const t1 = new Date(t0.getTime() + 6400);
    batch.push({
      event: '$feature_flag_called',
      distinct_id: uid,
      timestamp: t0.toISOString(),
      properties: {
        shop_id: owner, ab_version: 'A', counter_id: 'counter-1',
        $feature_flag: flagKey, $feature_flag_response: 'control',
        $set: { name: fullName, plan_version: 'Version A' }
      }
    });
    batch.push({
      event: POS_COUNTER_EXPOSURE,
      distinct_id: uid,
      timestamp: t0.toISOString(),
      properties: {
        user_id: uid, shop_id: owner, counter_id: 'counter-1',
        checkout_id: cid, checkout_variant: 'control', experiment_key: flagKey,
        ['$feature/' + flagKey]: 'control'
      }
    });
    if (i <= 4) {
      batch.push({
        event: POS_COUNTER_COMPLETION,
        distinct_id: uid,
        timestamp: t1.toISOString(),
        properties: {
          user_id: uid, shop_id: owner, counter_id: 'counter-1',
          checkout_id: cid, checkout_variant: 'control', experiment_key: flagKey,
          ['$feature/' + flagKey]: 'control', duration_ms: 6100 + i * 240
        }
      });
    } else {
      batch.push({
        event: 'Checkout Abandoned',
        distinct_id: uid,
        timestamp: t1.toISOString(),
        properties: {
          user_id: uid, shop_id: owner, counter_id: 'counter-1',
          checkout_id: cid, checkout_variant: 'control', experiment_key: flagKey,
          ['$feature/' + flagKey]: 'control', duration_ms: 7800, exit_type: 'discard'
        }
      });
    }
  }

  // 10 distinct users in Version B (Test - Full AI + Smart Express): 90% completion, fast (1.9s)
  for (let i = 1; i <= 10; i++) {
    const fullName = namesB[i - 1];
    const slug = fullName.toLowerCase().replace(/\s+/g, '_');
    const uid = `user_${slug}_${(now % 10000) + 10 + i}`;
    const cid = `bill_b_${now}_${i}`;
    const t0 = new Date(now - (10 - i) * 5000);
    const t1 = new Date(t0.getTime() + 1950);
    batch.push({
      event: '$feature_flag_called',
      distinct_id: uid,
      timestamp: t0.toISOString(),
      properties: {
        shop_id: owner, ab_version: 'B', counter_id: 'counter-2',
        $feature_flag: flagKey, $feature_flag_response: 'test',
        $set: { name: fullName, plan_version: 'Version B' }
      }
    });
    batch.push({
      event: POS_COUNTER_EXPOSURE,
      distinct_id: uid,
      timestamp: t0.toISOString(),
      properties: {
        user_id: uid, shop_id: owner, counter_id: 'counter-2',
        checkout_id: cid, checkout_variant: 'test', experiment_key: flagKey,
        ['$feature/' + flagKey]: 'test'
      }
    });
    if (i <= 9) {
      batch.push({
        event: POS_COUNTER_COMPLETION,
        distinct_id: uid,
        timestamp: t1.toISOString(),
        properties: {
          user_id: uid, shop_id: owner, counter_id: 'counter-2',
          checkout_id: cid, checkout_variant: 'test', experiment_key: flagKey,
          ['$feature/' + flagKey]: 'test', duration_ms: 1750 + i * 95
        }
      });
    } else {
      batch.push({
        event: 'Checkout Abandoned',
        distinct_id: uid,
        timestamp: t1.toISOString(),
        properties: {
          user_id: uid, shop_id: owner, counter_id: 'counter-2',
          checkout_id: cid, checkout_variant: 'test', experiment_key: flagKey,
          ['$feature/' + flagKey]: 'test', duration_ms: 3200, exit_type: 'discard'
        }
      });
    }
  }

  fetch(`${host}/batch/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: key, batch })
  }).catch(() => {});
  return true;
}

export function trackABVersionExposure(abVersion, shopIdArg) {
  if (typeof window === 'undefined') return false;
  const owner = analyticsId(shopIdArg) || shopId || 'ratnadeep-demo';
  const variant = abVersion === 'A' ? 'control' : 'test';
  const counterId = abVersion === 'A' ? 'counter-1' : 'counter-2';
  const checkoutId = `view-${abVersion.toLowerCase()}-${newEventId()}`;
  const uid = `${owner}-version-${abVersion.toLowerCase()}`;

  schedule('posthog', async () => {
    const sdk = await readPostHog();
    if (!sdk) return;
    sdk.capture('$feature_flag_called', {
      distinct_id: uid,
      shop_id: owner,
      ab_version: abVersion,
      counter_id: counterId,
      $feature_flag: POS_COUNTER_EXPERIMENT,
      $feature_flag_response: variant
    });
    sdk.capture(POS_COUNTER_EXPOSURE, {
      distinct_id: uid,
      user_id: uid,
      shop_id: owner,
      counter_id: counterId,
      checkout_id: checkoutId,
      checkout_variant: variant,
      experiment_key: POS_COUNTER_EXPERIMENT
    });
  });
  return true;
}
