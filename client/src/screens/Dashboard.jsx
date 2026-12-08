import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid
} from 'recharts';
import {
  AlertTriangle, PackagePlus, Play, Pause, RefreshCw, TrendingUp,
  Store, ExternalLink, Activity, IndianRupee, ShoppingBag, Layers, Lock
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { trackEvent } from '../utils/analytics';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export default function Dashboard() {
  const navigate = useNavigate();
  const { showToast, hasCounterAccess, maxCounters, abVersion } = useStore();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [autoSim, setAutoSim] = useState(false);
  const [restockQty, setRestockQty] = useState({});
  const [simulating, setSimulating] = useState(false);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/live/overview`);
      if (!res.ok) throw new Error('Failed to load live store data');
      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
    trackEvent('owner_dashboard_viewed', { app: 'OWNER_PORTAL' });
    // Live poll every 3 seconds so bills from Counter POS appear automatically
    const interval = setInterval(fetchOverview, 3000);
    return () => clearInterval(interval);
  }, [fetchOverview]);

  useEffect(() => {
    if (!autoSim) return;
    const timer = setInterval(async () => {
      try {
        await fetch(`${API_BASE}/live/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ count: 1 }),
        });
        fetchOverview();
      } catch (err) {
        console.error(err);
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [autoSim, fetchOverview]);

  const handleRestock = async (productId, productName, qtyOverride) => {
    const qty = Number(qtyOverride || restockQty[productId] || 20);
    if (!qty || qty <= 0) return;
    try {
      const res = await fetch(`${API_BASE}/live/restock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, addQuantity: qty, note: 'Owner PC Restock' }),
      });
      if (!res.ok) throw new Error('Restock failed');
      trackEvent('inventory_restocked', { product_name: productName, added: qty });
      showToast(`Added +${qty} stock to ${productName}`, 'success');
      setRestockQty((prev) => ({ ...prev, [productId]: '' }));
      fetchOverview();
    } catch (err) {
      showToast(err.message || 'Restock failed', 'error');
    }
  };

  const handleSimulate = async (count) => {
    setSimulating(true);
    try {
      const res = await fetch(`${API_BASE}/live/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count }),
      });
      if (!res.ok) throw new Error('Simulation failed');
      trackEvent('live_counter_sync', { bills: count });
      showToast(`Synced ${count} live counter bill${count > 1 ? 's' : ''}!`, 'success');
      fetchOverview();
    } catch (err) {
      showToast(err.message || 'Sync failed', 'error');
    }
    setSimulating(false);
  };

  if (loading || !data) {
    return (
      <div style={{ padding: 32, color: 'var(--text-primary)' }}>
        <h2>Loading Live Store Intelligence...</h2>
      </div>
    );
  }

  const { kpis, products, lowStockItems, dailyTrend, counterBreakdown, recentSales, analyticsEvents, storageMode, shopName } = data;

  return (
    <div style={{ padding: '20px 24px 80px', maxWidth: 1320, margin: '0 auto', color: 'var(--text-primary)' }}>
      {/* Header Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <Store size={22} color="#10b981" />
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, margin: 0 }}>{shopName}</h1>
            <span style={{
              fontSize: '0.75rem', fontWeight: 700, padding: '4px 10px', borderRadius: 999,
              background: storageMode === 'supabase' ? 'rgba(16,185,129,0.15)' : 'rgba(59,130,246,0.15)',
              color: storageMode === 'supabase' ? '#10b981' : '#60a5fa',
              border: `1px solid ${storageMode === 'supabase' ? 'rgba(16,185,129,0.4)' : 'rgba(59,130,246,0.4)'}`
            }}>
              ● LIVE ({storageMode === 'supabase' ? 'Supabase Cloud' : 'Live Sync Active'})
            </span>
          </div>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Main Owner PC — Add Inventory Stock, Monitor Multi-Counter Billing & Product Analytics
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            onClick={() => handleSimulate(1)}
            disabled={simulating}
            style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Activity size={16} color="#f59e0b" /> Sync Counter Sale
          </button>
        {hasCounterAccess ? (
          abVersion === 'A' ? (
            <a
              href="/counter-pos.html?counter=1"
              target="_blank"
              rel="noreferrer"
              style={{
                padding: '9px 14px', borderRadius: 10, background: '#f59e0b', color: '#111827',
                fontWeight: 700, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6
              }}
            >
              Counter 1 POS (Ver A Basic) <ExternalLink size={15} />
            </a>
          ) : (
            <>
            <button
              onClick={() => handleSimulate(5)}
              disabled={simulating}
              style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <TrendingUp size={16} color="#8b5cf6" /> Sync Rush-Hour Batch
            </button>
            <button
              onClick={() => setAutoSim(!autoSim)}
              style={{
                padding: '9px 14px', borderRadius: 10, border: 'none', fontWeight: 700, cursor: 'pointer',
                background: autoSim ? '#ef4444' : '#10b981', color: '#fff', display: 'flex', alignItems: 'center', gap: 6
              }}
            >
              {autoSim ? <><Pause size={16} /> Pause Live Stream</> : <><Play size={16} /> Live Counter Stream</>}
            </button>
            {Array.from({ length: maxCounters }, (_, idx) => idx + 1).map(counterNum => (
              <a
                key={counterNum}
                href={`/counter-pos.html?counter=${counterNum}`}
                target="_blank"
                rel="noreferrer"
                style={{
                  padding: '9px 14px', borderRadius: 10,
                  background: counterNum === 1 ? '#2563eb' : '#4f46e5',
                  color: '#fff', fontWeight: 700, textDecoration: 'none',
                  display: 'flex', alignItems: 'center', gap: 6
                }}
              >
                Counter {counterNum} POS <ExternalLink size={15} />
              </a>
            ))}
            </>
          )
        ) : (
          <button
            onClick={() => navigate('/subscription')}
            style={{
              padding: '9px 14px', borderRadius: 10, border: '1px solid rgba(251, 191, 36, 0.45)',
              background: 'rgba(251, 191, 36, 0.14)', color: '#fbbf24',
              fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
            }}
          >
            <Lock size={15} /> Add Counter POS (Pro)
          </button>
        )}
        </div>
      </div>

      {/* Low Stock Alert Banner — Realistic Warning with Direct Navigation to Inventory (Version B only) */}
      {abVersion !== 'A' && lowStockItems.length > 0 && (
        <div style={{
          background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.4)',
          borderRadius: 14, padding: 16, marginBottom: 24
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#f87171', fontWeight: 700, marginBottom: 10 }}>
            <AlertTriangle size={18} />
            CatBoost 10-Day Safety Buffer Warning: {lowStockItems.length} item{lowStockItems.length > 1 ? 's' : ''} below buffer — Review &amp; Restock in Inventory
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {[...lowStockItems].sort((a, b) => a.days_of_cover - b.days_of_cover).slice(0, 5).map((item) => (
              <div key={item.id} style={{
                display: 'flex', alignItems: 'center', gap: 10, background: 'var(--bg-card)',
                border: '1px solid rgba(239,68,68,0.3)', padding: '8px 12px', borderRadius: 10, fontSize: '0.85rem'
              }}>
                <span>{item.emoji} <strong>{item.name}</strong> ({item.quantity} left • {item.days_of_cover}d cover)</span>
                <button
                  onClick={() => navigate(`/stock?highlight=${item.id}`)}
                  style={{ padding: '4px 10px', borderRadius: 8, border: 'none', background: '#f97316', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.78rem' }}
                >
                  Go to Inventory →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            <span>Today's Live Revenue</span><IndianRupee size={16} color="#10b981" />
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: 6 }}>₹{kpis.todayRevenue.toLocaleString('en-IN')}</div>
          <div style={{ fontSize: '0.8rem', color: '#10b981', marginTop: 4 }}>{kpis.todayBills} bills across all counters</div>
        </div>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            <span>Today's Net Profit</span><TrendingUp size={16} color="#8b5cf6" />
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: 6 }}>₹{kpis.todayProfit.toLocaleString('en-IN')}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>60-Day Total: ₹{kpis.total60dRevenue.toLocaleString('en-IN')}</div>
        </div>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            <span>Live Inventory Value</span><Layers size={16} color="#3b82f6" />
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: 6 }}>₹{kpis.totalInventoryValue.toLocaleString('en-IN')}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>{kpis.totalProducts} Indian grocery SKUs</div>
        </div>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            <span>Low-Stock Alerts</span><AlertTriangle size={16} color={kpis.lowStockCount > 0 ? '#ef4444' : '#10b981'} />
          </div>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: 6, color: kpis.lowStockCount > 0 ? '#f87171' : '#10b981' }}>
            {kpis.lowStockCount}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4 }}>Auto-monitored in real time</div>
        </div>
      </div>

      {/* Charts Row: Historical 14-Day Trend + Multi-Counter Breakdown */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20, marginBottom: 24 }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 700 }}>Historical Sales & Profit Trend (Last 14 Days)</h3>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={dailyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="date" stroke="#9ca3af" fontSize={12} />
                <YAxis stroke="#9ca3af" fontSize={12} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} />
                <Area type="monotone" dataKey="revenue" stroke="#10b981" fill="rgba(16,185,129,0.2)" name="Revenue (₹)" />
                <Area type="monotone" dataKey="profit" stroke="#8b5cf6" fill="rgba(139,92,246,0.2)" name="Profit (₹)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '1rem', fontWeight: 700 }}>Multi-Counter Billing Performance (60 Days)</h3>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={counterBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="counter" stroke="#9ca3af" fontSize={12} />
                <YAxis stroke="#9ca3af" fontSize={12} />
                <Tooltip contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 8 }} />
                <Bar dataKey="revenue" fill="#3b82f6" radius={[6, 6, 0, 0]} name="Revenue (₹)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Owner-Only Inventory Management Table */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20, marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <PackagePlus size={18} color="#10b981" /> Live Store Inventory (Owner Stock-In Only)
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Quantities automatically decrease as Counter 1, 2, and 3 bill customers. Add new stock here.
            </p>
          </div>
          <button onClick={fetchOverview} style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-primary)', padding: '6px 10px', borderRadius: 8, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                <th style={{ padding: '10px 8px' }}>Item</th>
                <th style={{ padding: '10px 8px' }}>Category</th>
                <th style={{ padding: '10px 8px' }}>Price</th>
                <th style={{ padding: '10px 8px' }}>Live Stock</th>
                <th style={{ padding: '10px 8px' }}>Status</th>
                <th style={{ padding: '10px 8px' }}>Owner Restock</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => {
                const isLow = Number(p.quantity) <= Number(p.min_stock);
                return (
                  <tr key={p.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <td style={{ padding: '10px 8px', fontWeight: 600 }}>{p.emoji} {p.name}</td>
                    <td style={{ padding: '10px 8px', color: 'var(--text-secondary)' }}>{p.category}</td>
                    <td style={{ padding: '10px 8px' }}>₹{p.selling_price}</td>
                    <td style={{ padding: '10px 8px', fontWeight: 800, color: isLow ? '#f87171' : '#10b981' }}>
                      {p.quantity} {p.unit}
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <span style={{
                        padding: '3px 8px', borderRadius: 999, fontSize: '0.75rem', fontWeight: 700,
                        background: isLow ? 'rgba(239,68,68,0.15)' : 'rgba(16,185,129,0.15)',
                        color: isLow ? '#f87171' : '#10b981'
                      }}>
                        {isLow ? 'LOW STOCK' : 'HEALTHY'}
                      </span>
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="number"
                          min="1"
                          placeholder="+20"
                          value={restockQty[p.id] || ''}
                          onChange={(e) => setRestockQty((prev) => ({ ...prev, [p.id]: e.target.value }))}
                          style={{ width: 64, padding: '5px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                        />
                        <button
                          onClick={() => handleRestock(p.id, p.name)}
                          style={{ padding: '5px 10px', borderRadius: 8, border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.8rem' }}
                        >
                          Add Stock
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Row: Live Counter Bills + Product Analytics (GA4) Event Stream */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShoppingBag size={17} color="#3b82f6" /> Live Counter Billing Feed
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 300, overflowY: 'auto' }}>
            {recentSales.slice(0, 10).map((s) => (
              <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 10, background: 'var(--bg-secondary)', fontSize: '0.85rem' }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{s.counter_id} • {s.customer_name}</div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                    {(s.items_json || []).map((i) => `${i.emoji || ''} ${i.name} ×${i.qty}`).join(', ')}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 800, color: '#10b981' }}>₹{s.total_amount}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{s.payment_mode}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={17} color="#8b5cf6" /> Product Analytics (GA4) Event Stream
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
            {analyticsEvents.slice(0, 12).map((ev) => (
              <div key={ev.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 8, background: 'var(--bg-secondary)', fontSize: '0.82rem' }}>
                <div>
                  <span style={{ fontWeight: 700, color: ev.app_source === 'COUNTER_POS' ? '#60a5fa' : '#a78bfa' }}>[{ev.app_source}]</span>{' '}
                  <code>{ev.event_name}</code>
                </div>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                  {new Date(ev.created_at).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
