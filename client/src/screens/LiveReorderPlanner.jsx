import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrainCircuit, AlertTriangle, Sparkles, ArrowRight, TrendingUp, CalendarClock } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export default function LiveReorderPlanner() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadPlanner = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/live/overview`);
      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlanner();
  }, [loadPlanner]);

  if (loading || !data) {
    return <div style={{ padding: 32, color: 'var(--text-primary)' }}>Loading CatBoost Inventory Planner...</div>;
  }

  const { products, lowStockItems, expiringItems = [], kpis } = data;

  return (
    <div style={{ padding: '20px 24px 90px', maxWidth: 1320, margin: '0 auto', color: 'var(--text-primary)' }}>
      <div style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <BrainCircuit size={22} color="#8b5cf6" />
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>CatBoost Inventory Planner (10-Day Safety Buffer)</h1>
        </div>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Predicts exact stockout timelines using 60-day velocity, keeps a 10-day safety buffer, and generates BOGO/discount recovery plans for near-expiry items.
        </p>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Live Stock Value (at CP)</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 6 }}>₹{kpis.totalInventoryValue.toLocaleString('en-IN')}</div>
          <div style={{ fontSize: '0.78rem', color: '#10b981', marginTop: 4 }}>Potential Profit: ₹{(kpis.totalPotentialProfit || 0).toLocaleString('en-IN')}</div>
        </div>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Below 10-Day Safety Buffer</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 6, color: '#f87171' }}>{lowStockItems.length} SKUs</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>Reorder recommended before stockout</div>
        </div>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Near-Expiry Clearance Opportunities</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 6, color: '#fbbf24' }}>{expiringItems.length} SKUs</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>BOGO / smart discount to recover CP</div>
        </div>
      </div>

      {/* Near-Expiry BOGO & Smart Discount Recovery Section */}
      {expiringItems.length > 0 && (
        <div style={{ background: 'rgba(251, 191, 36, 0.08)', border: '1px solid rgba(251, 191, 36, 0.35)', borderRadius: 14, padding: 20, marginBottom: 24 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 800, color: '#fbbf24', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={18} /> Expiry Protection: BOGO &amp; Smart Discount Ideas (Recover CP + Boost Footfall)
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
            {expiringItems.map((item) => (
              <div key={item.id} style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginBottom: 6 }}>
                  <span>{item.emoji} {item.name}</span>
                  <span style={{ color: '#f87171', fontSize: '0.8rem' }}>{item.expiry_days} days left</span>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 8 }}>
                  Stock: <strong>{item.quantity}</strong> • CP: <strong>₹{item.cp}</strong> • SP: <strong>₹{item.sp}</strong> • Gain: <strong>₹{item.unit_gain}</strong>
                </div>
                <div style={{ fontSize: '0.82rem', color: '#fde68a', background: 'rgba(251,191,36,0.1)', padding: '8px 10px', borderRadius: 8 }}>
                  💡 {item.expiry_offer}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CatBoost 10-Day Buffer Forecast Table */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 20 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          <CalendarClock size={18} color="#60a5fa" /> CatBoost Demand Forecast &amp; 10-Day Buffer Schedule
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                <th style={{ padding: '10px 8px' }}>Item</th>
                <th style={{ padding: '10px 8px' }}>Current Stock</th>
                <th style={{ padding: '10px 8px' }}>CatBoost Daily Sales</th>
                <th style={{ padding: '10px 8px' }}>Days of Cover</th>
                <th style={{ padding: '10px 8px' }}>10-Day Buffer Order</th>
                <th style={{ padding: '10px 8px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {[...products].sort((a, b) => a.days_of_cover - b.days_of_cover).map((p) => (
                <tr key={p.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '10px 8px', fontWeight: 600 }}>{p.emoji} {p.name}</td>
                  <td style={{ padding: '10px 8px' }}>{p.quantity} {p.unit}</td>
                  <td style={{ padding: '10px 8px' }}><TrendingUp size={13} color="#10b981" /> {p.catboost_daily_demand}/day</td>
                  <td style={{ padding: '10px 8px', fontWeight: 800, color: p.days_of_cover < 10 ? '#f87171' : '#10b981' }}>
                    {p.days_of_cover} days
                  </td>
                  <td style={{ padding: '10px 8px', fontWeight: 700 }}>
                    {p.buffer_10d_reorder_qty > 0 ? `+${p.buffer_10d_reorder_qty} ${p.unit}` : 'Sufficient'}
                  </td>
                  <td style={{ padding: '10px 8px' }}>
                    <button
                      onClick={() => navigate(`/stock?highlight=${p.id}`)}
                      style={{
                        padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)',
                        background: p.needs_10d_buffer_reorder ? '#f97316' : 'var(--bg-secondary)',
                        color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4
                      }}
                    >
                      {p.needs_10d_buffer_reorder ? <><AlertTriangle size={12} /> Restock in Inventory</> : 'View in Inventory'} <ArrowRight size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
