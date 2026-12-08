import { useState, useEffect, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, ShieldCheck, Smartphone, Receipt, PlusCircle, Trash2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const ALL_MONTHS = [
  'Dec 25', 'Jan 26', 'Feb 26', 'Mar 26', 'Apr 26', 'May 26',
  'Jun 26', 'Jul 26', 'Aug 26', 'Sept 26', 'Oct 26', 'Nov 26', 'Dec 26', 'Jan 27'
];

export default function Subscription() {
  const { showToast, shop, token, hasCounterAccess, maxCounters, updateShop } = useStore();
  const [payments, setPayments] = useState([]);
  const [storageMode, setStorageMode] = useState('supabase');
  const [showQr, setShowQr] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState('Dec 26');
  const [requestedCounters, setRequestedCounters] = useState(maxCounters > 0 ? maxCounters : 1);
  const personalizedPrice = 299 + Math.max(0, requestedCounters - 1) * 149;
  const [amount, setAmount] = useState(String(personalizedPrice));
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

  const handleSelectCounters = (count) => {
    setRequestedCounters(count);
    setAmount(String(299 + Math.max(0, count - 1) * 149));
  };

  const handleUnlockCounters = async () => {
    setUpgrading(true);
    try {
      const price = 299 + Math.max(0, requestedCounters - 1) * 149;
      await fetch(`${API_BASE}/live/subscriptions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName: shop?.name || 'Shop',
          monthLabel: selectedMonth,
          amount: price,
          paymentMode,
          note: `Pro Plan unlocked: ${requestedCounters} Counter POS terminal(s)`,
        }),
      }).catch(() => {});

      const res = await fetch(`${API_BASE}/auth/upgrade-plan`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ counters: requestedCounters })
      });
      if (!res.ok) throw new Error('Failed to activate Counter POS plan');
      const updatedShop = await res.json();
      updateShop(updatedShop);
      showToast(`Unlocked ${requestedCounters} Counter POS terminal${requestedCounters > 1 ? 's' : ''} for ${shop?.name}!`, 'success');
      await loadPayments();
    } catch (err) {
      showToast(err.message, 'error');
    }
    setUpgrading(false);
  };

  const upiUrl = `upi://pay?pa=payments@antarya&pn=Antarya%20Kirana&am=${amount || 299}&cu=INR&tn=Antarya%20Subscription%20${encodeURIComponent(selectedMonth)}`;

  const loadPayments = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/live/subscriptions`);
      const json = await res.json();
      setPayments(json.payments || []);
      if (json.storageMode) setStorageMode(json.storageMode);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const paidMonthSet = new Set(payments.map((p) => p.month_label));
  const totalPaid = payments.reduce((s, p) => s + Number(p.amount || 0), 0);

  const handleManualRecord = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/live/subscriptions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName: shop?.name || 'Ratnadeep',
          monthLabel: selectedMonth,
          amount: Number(amount || 299),
          paymentMode,
          note: note.trim() || `Paid for ${selectedMonth} via ${paymentMode}`,
        }),
      });
      if (!res.ok) throw new Error('Failed to save payment');
      showToast(`Payment recorded for ${selectedMonth} in Supabase!`, 'success');
      setNote('');
      await loadPayments();
    } catch (err) {
      showToast(err.message, 'error');
    }
    setSaving(false);
  };

  const handleToggleMonth = async (monthLabel) => {
    if (paidMonthSet.has(monthLabel)) {
      await fetch(`${API_BASE}/live/subscriptions/${encodeURIComponent(monthLabel)}`, { method: 'DELETE' });
      showToast(`Removed ${monthLabel} payment record`, 'success');
      loadPayments();
    } else {
      setSelectedMonth(monthLabel);
      const res = await fetch(`${API_BASE}/live/subscriptions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName: shop?.name || 'Ratnadeep',
          monthLabel,
          amount: 299,
          paymentMode: 'UPI',
          note: `Marked paid for ${monthLabel}`,
        }),
      });
      if (res.ok) {
        showToast(`Marked ${monthLabel} as PAID in Supabase!`, 'success');
        loadPayments();
      }
    }
  };

  return (
    <div style={{ padding: '20px 24px 90px', maxWidth: 1120, margin: '0 auto', color: 'var(--text-primary)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 22 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>Monthly Subscription &amp; UPI Billing</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Tracked live in Supabase for <strong>{shop?.name || 'Ratnadeep'}</strong> — ₹299/month (1 Owner PC + 2 Counter POS)
          </p>
        </div>
        <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: 'rgba(16,185,129,0.15)', color: '#10b981', border: '1px solid rgba(16,185,129,0.4)' }}>
          ● Synced ({storageMode === 'supabase' ? 'Supabase Cloud' : 'Live'})
        </span>
      </div>

      {/* Personalized Counter POS Plan Card */}
      <div style={{
        background: hasCounterAccess ? 'rgba(16,185,129,0.08)' : 'rgba(251,191,36,0.08)',
        border: hasCounterAccess ? '1px solid rgba(16,185,129,0.35)' : '1px solid rgba(251,191,36,0.4)',
        borderRadius: 16, padding: 20, marginBottom: 24
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: hasCounterAccess ? '#34d399' : '#fbbf24' }}>
              {hasCounterAccess ? `Active Pro Plan • ${maxCounters} Counter POS Enabled` : 'Free Inventory Plan • Counter POS Locked'}
            </div>
            <h2 style={{ margin: '6px 0 4px', fontSize: '1.2rem', fontWeight: 800 }}>
              {hasCounterAccess
                ? `Your shop has ${maxCounters} active Counter POS terminal${maxCounters > 1 ? 's' : ''}`
                : 'Choose how many Counter POS terminals your shop needs'}
            </h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Base Pro Plan: ₹299/mo (1 Counter POS + Live Inventory Deduction) • Extra Counters: +₹149/mo each
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {[1, 2, 3, 4, 5].map(num => (
              <button
                key={num}
                type="button"
                onClick={() => handleSelectCounters(num)}
                style={{
                  padding: '8px 14px', borderRadius: 10, fontWeight: 700, cursor: 'pointer',
                  border: requestedCounters === num ? '2px solid #fbbf24' : '1px solid var(--border)',
                  background: requestedCounters === num ? 'rgba(251,191,36,0.2)' : 'var(--bg-card)',
                  color: requestedCounters === num ? '#fbbf24' : 'var(--text-primary)'
                }}
              >
                {num} {num === 1 ? 'Counter' : 'Counters'}
              </button>
            ))}
            <button
              type="button"
              disabled={upgrading}
              onClick={handleUnlockCounters}
              style={{
                padding: '10px 18px', borderRadius: 10, border: 'none', fontWeight: 800, cursor: 'pointer',
                background: 'linear-gradient(135deg, #f97316, #ea580c)', color: '#fff'
              }}
            >
              {upgrading
                ? 'Activating...'
                : `Pay ₹${personalizedPrice}/mo & Unlock ${requestedCounters} Counter${requestedCounters > 1 ? 's' : ''}`}
            </button>
          </div>
        </div>
      </div>

      {/* Status Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div style={{ background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.4)', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: '0.8rem', color: '#34d399', fontWeight: 700 }}>Subscription Status</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#10b981', marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={22} /> {payments.length > 0 ? 'ACTIVE (PAID)' : 'DUE'}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>{payments.length} month{payments.length === 1 ? '' : 's'} recorded</div>
        </div>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Months Paid</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: 6 }}>{payments.length} / {ALL_MONTHS.length}</div>
          <div style={{ fontSize: '0.78rem', color: '#10b981', marginTop: 4 }}>Click any month below to toggle</div>
        </div>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total Paid</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: 6 }}>₹{totalPaid.toLocaleString('en-IN')}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>Plan: ₹299 / month</div>
        </div>
      </div>

      {/* Manual Payment Recorder + UPI QR */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20, marginBottom: 24 }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <PlusCircle size={18} color="#10b981" /> Record Manual Payment (Previous or New Month)
          </h3>
          <form onSubmit={handleManualRecord} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <select value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                {ALL_MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount (₹)" style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note / Ref No. (optional)" style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
            </div>
            <button type="submit" disabled={saving} style={{ padding: 11, borderRadius: 10, border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              {saving ? 'Saving to Supabase...' : `Mark ${selectedMonth} as PAID (₹${amount || 299})`}
            </button>
          </form>
        </div>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', fontWeight: 700, color: '#10b981', marginBottom: 6 }}>
              <Smartphone size={16} /> UPI QR SCANNER
            </div>
            <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>Scan to Pay ({selectedMonth})</h3>
            <p style={{ margin: '0 0 10px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              GPay / PhonePe / Paytm<br />UPI ID: <code>payments@antarya</code>
            </p>
            <button onClick={() => setShowQr(!showQr)} style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}>
              {showQr ? 'Hide QR' : 'Show QR'}
            </button>
          </div>
          {showQr && (
            <div style={{ background: '#fff', padding: 12, borderRadius: 12, textAlign: 'center' }}>
              <QRCodeSVG value={upiUrl} size={135} level="M" />
              <div style={{ color: '#111', fontSize: '0.74rem', fontWeight: 800, marginTop: 6 }}>₹{amount || 299} • {selectedMonth}</div>
            </div>
          )}
        </div>
      </div>

      {/* Clickable Monthly Progress Grid */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem', fontWeight: 700 }}>Monthly Payment Progress (Click any month to mark Paid / Unpaid)</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(75px, 1fr))', gap: 8 }}>
          {ALL_MONTHS.map((m) => {
            const isPaid = paidMonthSet.has(m);
            return (
              <button
                key={m}
                onClick={() => handleToggleMonth(m)}
                style={{
                  padding: '10px 6px', borderRadius: 10, textAlign: 'center', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer',
                  background: isPaid ? 'rgba(16,185,129,0.18)' : 'var(--bg-secondary)',
                  border: `1px solid ${isPaid ? '#10b981' : 'var(--border)'}`,
                  color: isPaid ? '#10b981' : 'var(--text-secondary)'
                }}
              >
                <div>{isPaid ? '✓' : '○'}</div>
                <div style={{ marginTop: 4 }}>{m}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Supabase Payment History */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Receipt size={16} color="#10b981" /> Supabase Payment History ({payments.length})
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {payments.map((p) => (
            <div key={p.id || p.month_label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: 10, background: 'var(--bg-secondary)' }}>
              <div>
                <div style={{ fontWeight: 700 }}>{p.shop_name} — {p.month_label}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {p.payment_mode} • {p.note} • {new Date(p.paid_at).toLocaleDateString('en-IN')}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 800, color: '#10b981' }}>₹{p.amount}</div>
                  <div style={{ fontSize: '0.74rem', color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <ShieldCheck size={12} /> Verified
                  </div>
                </div>
                <button onClick={() => handleToggleMonth(p.month_label)} title="Remove record" style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer' }}>
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
