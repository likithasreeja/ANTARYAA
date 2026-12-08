import { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { useStore } from '../context/StoreContext';
import { Check, Plus, Minus, ShoppingBag, ArrowLeft, Search, QrCode } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { generateInvoice, downloadInvoice } from '../utils/generateInvoice';
import { trackEvent } from '../utils/analytics';
import { checkoutExperimentVariant, newEventId, subscribeToCheckoutVariant, trackCheckoutExposure, trackProductEvent, trackSavedBill } from '../utils/productAnalytics';
import { useProductSearch } from '../utils/useProductSearch';
import PaymentQRModal from '../components/PaymentQRModal';

export default function QuickSale() {
  const { shop, showToast, notifySale, refreshAll } = useStore();
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [saleItems, setSaleItems] = useState([]);
  const [showResult, setShowResult] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [manualSearch, setManualSearch] = useState('');
  const [lastCompletedSale, setLastCompletedSale] = useState(null);

  // Credit state
  const [showCredit, setShowCredit] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [buyerMode, setBuyerMode] = useState('walk-in');
  const [customerId, setCustomerId] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerCity, setCustomerCity] = useState('');
  const [retrySale, setRetrySale] = useState(null);
  const buyerSearchInput = useRef(null);
  const submitting = useRef(false);
  const checkoutAttempt = useRef(null);
  const assignedVariant = useSyncExternalStore(subscribeToCheckoutVariant, checkoutExperimentVariant);
  // Local development only: Vite replaces import.meta.env.DEV with false in every build.
  const [previewChoice, setPreviewChoice] = useState(null);
  const previewVariant = import.meta.env.DEV ? previewChoice : null;
  const variant = checkoutAttempt.current ? checkoutAttempt.current.checkout_variant : previewVariant || assignedVariant;

  const abandonCheckout = (exitType) => {
    const attempt = checkoutAttempt.current;
    if (!attempt) return;
    checkoutAttempt.current = null;
    if (attempt.preview) return;
    trackProductEvent('Checkout Abandoned', {
      ...attempt, duration_ms: Math.round(performance.now() - attempt.startedAt), exit_type: exitType
    }, attempt.checkout_id);
  };

  useEffect(() => {
    const abandonOnExit = () => { if (!submitting.current) abandonCheckout('navigation'); };
    window.addEventListener('pagehide', abandonOnExit);
    return () => {
      window.removeEventListener('pagehide', abandonOnExit);
      abandonOnExit();
    };
  }, []);

  useProductSearch(manualSearch, products, 'quick_sale');

  useEffect(() => {
    api.getProducts().then(setProducts).catch(console.error);
    api.getCustomers().then(setCustomers).catch(() => showToast('Could not load the customer list', 'error'));
  }, []);

  const startCheckout = (product) => {
    if (checkoutAttempt.current) return;
    const checkout_id = newEventId();
    checkoutAttempt.current = { checkout_id, checkout_variant: variant, startedAt: performance.now(), preview: Boolean(previewVariant) };
    // A preview cart is billed normally but reports no checkout attempt, so it never enters the experiment.
    if (previewVariant) return;
    const price = product.sellingPrice;
    const amountRange = price <= 100 ? '0-100' : price <= 500 ? '101-500' : price <= 1000 ? '501-1000' : '1000+';
    trackEvent('checkout_started', { item_count: 1, amount_range: amountRange });
    const experimentKey = trackCheckoutExposure(checkout_id, variant);
    if (experimentKey) checkoutAttempt.current.experiment_key = experimentKey;
    trackProductEvent('Sale Started', { checkout_id, checkout_variant: variant }, checkout_id);
  };

  const selectProduct = (product) => {
    startCheckout(product);
    const checkout_id = checkoutAttempt.current?.preview ? undefined : checkoutAttempt.current?.checkout_id;
    const productFields = { product_id: product.id, product_category: product.category, surface: 'quick_sale' };
    trackProductEvent('Product Viewed', productFields);
    trackProductEvent('Product Added To Cart', { ...productFields, checkout_id, quantity: 1 });
    setSaleItems(items => {
      const existing = items.find(item => item.productId === product.id);
      if (existing) {
        const quantity = existing.quantity + 1;
        return items.map(item => item === existing
          ? { ...item, quantity, itemTotal: quantity * item.price }
          : item);
      }
      return [...items, {
        productId: product.id, productName: product.name, quantity: 1,
        unit: product.unit, price: product.sellingPrice, itemTotal: product.sellingPrice
      }];
    });
    setShowResult(true);
    setShowManual(false);
    setManualSearch('');
  };

  const updateQty = (productId, delta) => {
    setSaleItems(prev => prev.map(item => {
      if (item.productId === productId) {
        const newQty = Math.max(0.5, item.quantity + delta);
        return { ...item, quantity: newQty, itemTotal: newQty * item.price };
      }
      return item;
    }));
  };

  const removeItem = (productId) => {
    const updated = saleItems.filter(i => i.productId !== productId);
    setSaleItems(updated);
    if (updated.length === 0) {
      abandonCheckout('empty_cart');
      setShowResult(false);
    }
  };

  const total = Math.round((saleItems.reduce((sum, i) => sum + i.itemTotal, 0) + Number.EPSILON) * 100) / 100;
  const selectedCustomer = customers.find(customer => customer.id === customerId);
  const search = customerSearch.trim().toLowerCase();
  const digits = search.replace(/\D/g, '').slice(-10);
  const matchingCustomers = customers.filter(customer =>
    customer.name.toLowerCase().includes(search)
    || (digits && customer.phone?.replace(/\D/g, '').includes(digits)));
  const testCustomerOptions = selectedCustomer && !matchingCustomers.includes(selectedCustomer)
    ? [selectedCustomer, ...matchingCustomers]
    : matchingCustomers;
  const buyer = buyerMode === 'existing' ? { customerId }
    : buyerMode === 'new' ? { customerName: customerName.trim(), customerPhone: customerPhone.trim(), customerCity: customerCity.trim() }
    : {};
  const validBuyer = buyerMode === 'walk-in' || (buyerMode === 'existing' && !!selectedCustomer)
    || (buyerMode === 'new' && !!buyer.customerName && !/^walk[ -]?in( customer)?$/i.test(buyer.customerName)
      && /^(?:(?:\+?91)|0)?\d{10}$/.test(buyer.customerPhone.replace(/[\s().-]/g, '')));

  const startBuyerSelection = () => {
    const attempt = checkoutAttempt.current;
    if (!attempt?.experiment_key || attempt.buyerSelectionStartedAt !== undefined) return;
    attempt.buyerSelectionStartedAt = performance.now();
  };

  const selectSavedCustomer = id => {
    setCustomerId(id);
    const attempt = checkoutAttempt.current;
    if (!id || !attempt?.experiment_key || attempt.buyerSelectionStartedAt === undefined) return;
    trackProductEvent('Checkout Buyer Selected', {
      checkout_id: attempt.checkout_id,
      checkout_variant: attempt.checkout_variant,
      experiment_key: attempt.experiment_key,
      surface: 'quick_sale',
      duration_ms: Math.round(performance.now() - attempt.buyerSelectionStartedAt)
    }, attempt.checkout_id);
  };

  const clearBuyer = () => {
    setBuyerMode('walk-in');
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerCity('');
    setCustomerSearch('');
    setShowCredit(false);
  };

  const cartEmpty = saleItems.length === 0;
  const choosePreview = choice => {
    if (cartEmpty) setPreviewChoice(choice);
  };

  const submitSale = async payload => {
    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      const recorded = await api.recordSale(payload);
      const attempt = checkoutAttempt.current;
      checkoutAttempt.current = null;
      const duration = attempt ? Math.round(performance.now() - attempt.startedAt) : undefined;
      const quantity = recorded.items.reduce((n, item) => n + item.qty, 0);
      trackSavedBill(recorded, attempt?.preview ? { quantity } : { ...attempt, duration_ms: duration, quantity });
      setRetrySale(null);
      setLastCompletedSale({
        shop,
        invoiceId: recorded.id,
        items: recorded.items,
        total: recorded.total,
        method: recorded.paymentType.toUpperCase(),
        customerName: recorded.customerName || 'Walk-in Customer',
        invoiceNo: recorded.invoiceNumber,
        date: recorded.createdAt
      });
      setSuccess(recorded.paymentType.toUpperCase());
      notifySale();
      void refreshAll();
      api.getProducts().then(setProducts).catch(console.error);
      api.getCustomers().then(setCustomers).catch(console.error);
      if (!recorded.duplicate) {
        trackEvent('sale_created', {
          sale_id: recorded.id, amount: recorded.total,
          payment_method: recorded.paymentType, item_count: recorded.items.length
        });
      }
    } catch (err) {
      if (!checkoutAttempt.current?.preview) trackProductEvent('Bill Save Failed', checkoutAttempt.current, payload.requestId);
      setRetrySale(payload.paymentId || !err.status || err.status >= 500 ? payload : null);
      showToast(err.message || 'Sale failed', 'error');
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const completeSale = (paymentType, paymentId) => {
    if (submitting.current) return;
    void submitSale({ ...buyer, items: saleItems, paymentType, paymentId, requestId: crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(4)).join('-') });
  };

  if (success) {
    return (
      <div className="page" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '85vh', background: 'var(--bg-primary)', padding: '20px' }}>
        <div className="animate-in" style={{ textAlign: 'center', width: '100%', maxWidth: 360 }}>
          <div style={{ width: 100, height: 100, borderRadius: '50%', background: 'rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
            <Check size={48} color="#10b981" />
          </div>
          <h1 style={{ fontSize: '2rem', marginBottom: 8 }}>Sale Recorded!</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '1.2rem', marginBottom: 32 }}>₹{lastCompletedSale.total.toLocaleString('en-IN')} via {success}</p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <button
              className="btn btn-primary"
              onClick={() => { trackProductEvent('Invoice Viewed', { invoice_id: lastCompletedSale.invoiceId, surface: 'quick_sale' }); generateInvoice(lastCompletedSale); }}
              style={{ padding: '16px', fontSize: '1.05rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, background: '#10b981', boxShadow: '0 4px 14px rgba(16,185,129,0.3)' }}
            >
              <span>🖨️ Print Receipt / Invoice</span>
            </button>

            <button
              className="btn btn-secondary"
              onClick={() => downloadInvoice(lastCompletedSale).then(() => trackProductEvent('Invoice Viewed', { invoice_id: lastCompletedSale.invoiceId, surface: 'quick_sale' })).catch(err => showToast(err.message || 'Could not create the bill PDF', 'error'))}
              style={{ padding: '14px', fontSize: '1rem' }}
            >
              ⬇️ Download Bill (PDF)
            </button>

            <button
              className="btn btn-secondary"
              onClick={() => {
                setSuccess(false); setShowResult(false); setSaleItems([]); clearBuyer();
              }}
              style={{ padding: '14px', fontSize: '1rem' }}
            >
              Start New Sale
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ paddingTop: 16 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <button className="btn btn-ghost" onClick={() => navigate('/dashboard')} style={{ padding: 8, width: 40, height: 40, borderRadius: '50%', background: 'var(--glass)' }}>
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 className="page-title" style={{ fontSize: '1.4rem', marginBottom: 2 }}>New Sale</h1>
          <p className="page-subtitle" style={{ fontSize: '0.8rem' }}>Fast checkout</p>
        </div>
      </div>

      {import.meta.env.DEV && (
        <fieldset disabled={!cartEmpty} style={{ border: '1px dashed var(--glass-border)', borderRadius: '1rem', padding: '10px 14px', marginBottom: 16, display: 'grid', gap: 6, fontSize: '0.85rem' }}>
          <legend style={{ padding: '0 6px', color: 'var(--text-secondary)' }}>Checkout preview (local development only)</legend>
          {[[null, 'Off (PostHog assignment)'], ['control', 'Control (two-step buyer selection)'], ['test', 'Test (single buyer selector)']].map(([choice, label]) => (
            <label key={label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="radio" name="checkout-preview" checked={previewChoice === choice} onChange={() => choosePreview(choice)} />
              {label}
            </label>
          ))}
          <small style={{ color: 'var(--text-secondary)' }}>
            {cartEmpty ? 'Preview carts are billed normally and stay out of the checkout experiment.' : 'Empty the cart to switch.'}
          </small>
        </fieldset>
      )}

      {/* Product Selection */}
      {(showManual || !showResult) && !loading && !retrySale && !showQRModal && (
        <div className="animate-in" style={{ position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', borderRadius: '1rem', padding: '0 16px', marginBottom: 16 }}>
             <Search size={20} color="var(--text-muted)" />
             <input type="text" placeholder="Search products..." value={manualSearch} onChange={e => setManualSearch(e.target.value)} autoFocus style={{ flex: 1, background: 'transparent', border: 'none', color: 'white', padding: '16px 12px', fontSize: '1rem', outline: 'none' }} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, maxHeight: '60vh', overflowY: 'auto' }}>
            {products.filter(p => p.name.toLowerCase().includes(manualSearch.toLowerCase())).map(p => (
                <button key={p.id} type="button" onClick={() => selectProduct(p)}
                  className="hover-scale" style={{ background: 'var(--bg-card)', color: 'inherit', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '1rem', padding: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', cursor: 'pointer' }}>
                  <span style={{ width: 48, height: 48, borderRadius: '12px', background: 'var(--glass)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12, fontSize: '1.2rem', fontWeight: 700 }}>
                    {p.name[0]}
                  </span>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 4 }}>{p.name}</span>
                  <span style={{ color: 'var(--primary)', fontWeight: 800 }}>₹{p.sellingPrice}</span>
                </button>
            ))}
          </div>

          {showResult && (
            <button className="btn btn-ghost btn-full" onClick={() => setShowManual(false)} style={{ marginTop: 20 }}>Cancel</button>
          )}
        </div>
      )}

      {/* Shopping Cart Result */}
      {showResult && (
        <div className="animate-in" style={{ position: 'relative' }}>
          <fieldset disabled={loading || !!retrySale || showQRModal} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--glass-border)', borderRadius: '1.5rem', padding: 20, marginBottom: 20 }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                 <ShoppingBag size={20} color="var(--primary)" />
                 <span style={{ fontWeight: 700, fontSize: '1.1rem' }}>Current Order</span>
              </div>
              <button onClick={() => setShowManual(true)} style={{ background: 'var(--glass)', border: 'none', color: 'white', padding: '6px 12px', borderRadius: '1rem', fontSize: '0.8rem', fontWeight: 600 }}>+ Add Item</button>
            </div>

            {/* Items */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 20 }}>
              {saleItems.map((item) => (
                <div key={item.productId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ flex: 1 }}>
                     <div style={{ fontWeight: 600, fontSize: '1rem' }}>{item.productName}</div>
                     <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>₹{item.price}/{item.unit}</div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', background: 'var(--glass)', borderRadius: '2rem', padding: 4 }}>
                      <button onClick={() => item.quantity <= 0.5 ? removeItem(item.productId) : updateQty(item.productId, -0.5)} style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--bg-primary)', border: 'none', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Minus size={14}/></button>
                      <span style={{ width: 32, textAlign: 'center', fontWeight: 700, fontSize: '0.9rem' }}>{item.quantity}</span>
                      <button onClick={() => updateQty(item.productId, 1)} style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--bg-primary)', border: 'none', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Plus size={14}/></button>
                    </div>
                    <div style={{ width: 60, textAlign: 'right', fontWeight: 800, fontSize: '1.05rem', color: 'var(--primary)' }}>₹{item.itemTotal}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Total */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.03)', padding: 16, borderRadius: '1rem' }}>
              <span style={{ fontSize: '1rem', color: 'var(--text-secondary)' }}>Total Amount</span>
              <span style={{ fontSize: '1.8rem', fontWeight: 900, color: 'white' }}>₹{total.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="card" onFocusCapture={startBuyerSelection} onPointerDownCapture={startBuyerSelection}
            style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
            {variant === 'test' && customers.length > 0 && (
              <input ref={buyerSearchInput} type="search" className="input" aria-label="Find customer" placeholder="Search by name or mobile number"
                value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} />
            )}
            <label htmlFor="sale-customer-mode">Bill for</label>
            {variant === 'test' ? (
              <select id="sale-customer-mode" className="input" value={buyerMode === 'existing' ? customerId : buyerMode} onChange={e => {
                const value = e.target.value;
                const selectingCustomer = !['walk-in', 'new'].includes(value);
                setBuyerMode(selectingCustomer ? 'existing' : value);
                if (selectingCustomer) selectSavedCustomer(value);
                else setCustomerId('');
                setShowCredit(false);
              }}>
                <option value="walk-in">Walk-in customer</option>
                <option value="new">Enter customer details</option>
                <optgroup label="Existing customers">
                  {testCustomerOptions.map(customer => (
                    <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ' · ' + customer.phone : ''}</option>
                  ))}
                </optgroup>
              </select>
            ) : (
            <select id="sale-customer-mode" className="input" value={buyerMode} onChange={e => {
              setBuyerMode(e.target.value);
              setShowCredit(false);
            }}>
              <option value="walk-in">Walk-in customer</option>
              <option value="existing">Existing customer</option>
              <option value="new">Enter customer details</option>
            </select>
            )}
            {variant === 'test' && search && matchingCustomers.length === 0 && (
              <small role="status">No saved customers match your search.</small>
            )}
            {buyerMode === 'existing' && variant !== 'test' && <>
              <input className="input" aria-label="Find customer" placeholder="Search by name or mobile number"
                value={customerSearch} onChange={e => { setCustomerSearch(e.target.value); setCustomerId(''); }} />
              <select className="input" aria-label="Select customer" value={customerId} onChange={e => selectSavedCustomer(e.target.value)}>
                <option value="">Select a customer</option>
                {matchingCustomers.map(customer => (
                  <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ' ? ' + customer.phone : ''}</option>
                ))}
              </select>
            </>}
            {buyerMode === 'new' && <>
              <input className="input" value={customerName} onChange={e => setCustomerName(e.target.value)}
                placeholder="Customer name" aria-label="Customer name" required />
              <input className="input" type="tel" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)}
                placeholder="10-digit mobile number" aria-label="Mobile number" autoComplete="off" required />
              <input className="input" value={customerCity} onChange={e => setCustomerCity(e.target.value)}
                placeholder="City or area (optional)" aria-label="City or area" />
              <small style={{ color: 'var(--text-secondary)' }}>An existing mobile number links the bill to that customer.</small>
            </>}
          </div>

          {/* Checkout Buttons */}
          <button
            onClick={() => setShowQRModal(true)}
            disabled={!validBuyer || total <= 0}
            style={{
              width: '100%',
              background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
              color: 'white',
              border: 'none',
              padding: '18px',
              borderRadius: '1rem',
              fontWeight: 800,
              fontSize: '1.15rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              marginBottom: 12,
              boxShadow: '0 4px 14px rgba(2, 132, 199, 0.4)'
            }}
          >
            <QrCode size={22} /> Pay via UPI QR
          </button>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
             <button onClick={() => completeSale('cash')} disabled={!validBuyer} style={{ background: '#10b981', color: 'white', border: 'none', padding: 18, borderRadius: '1rem', fontWeight: 800, fontSize: '1.05rem' }}>Paid Cash</button>
             <button onClick={() => completeSale('upi')} disabled={!validBuyer} style={{ background: '#3b82f6', color: 'white', border: 'none', padding: 18, borderRadius: '1rem', fontWeight: 800, fontSize: '1.05rem' }}>Paid UPI</button>
          </div>
          <button
            onClick={() => {
              if (buyerMode === 'walk-in') {
                if (variant === 'test' && buyerSearchInput.current) {
                  buyerSearchInput.current.focus();
                } else {
                  setBuyerMode(variant === 'test' ? 'new' : 'existing');
                }
                showToast('Select or enter a customer for Udhaar', 'warning');
              } else if (validBuyer) setShowCredit(true);
            }}
            disabled={buyerMode !== 'walk-in' && !validBuyer}
            style={{ width: '100%', background: 'rgba(245,158,11,0.15)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.3)', padding: 16, borderRadius: '1rem', fontWeight: 800, fontSize: '1.05rem' }}
          >Customer Credit (Udhaar)</button>
          {showCredit && validBuyer && buyerMode !== 'walk-in' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <button className="btn btn-primary" onClick={() => completeSale('udhaar')}>
                Confirm ₹{total.toLocaleString('en-IN')} Credit
              </button>
              <button className="btn btn-ghost" onClick={() => setShowCredit(false)}>Cancel</button>
            </div>
          )}
          <button className="btn btn-ghost btn-full" onClick={() => { abandonCheckout('discard'); setShowResult(false); setSaleItems([]); clearBuyer(); }} style={{ marginTop: 16 }}>Discard Order</button>
          </fieldset>
          {retrySale && (
            <button className="btn btn-primary btn-full" disabled={loading} onClick={() => submitSale(retrySale)}>
              {loading ? 'Saving bill…' : 'Retry saving this bill'}
            </button>
          )}
          <PaymentQRModal
            isOpen={showQRModal}
            onClose={() => setShowQRModal(false)}
            customerId={buyerMode === 'existing' ? selectedCustomer?.id : undefined}
            customerName={buyerMode === 'existing' ? selectedCustomer?.name : buyer.customerName}
            customerPhone={buyerMode === 'existing' ? selectedCustomer?.phone : buyer.customerPhone}
            initialAmount={total}
            purpose="checkout"
            checkoutAnalytics={checkoutAttempt.current}
            onSuccess={(payment) => {
              if (!payment?.id || !['Paid', 'Successful'].includes(payment.status)) return;
              setShowQRModal(false);
              completeSale('upi', payment.id);
            }}
          />
        </div>
      )}
    </div>
  );
}
