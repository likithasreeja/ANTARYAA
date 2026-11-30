import { useState, useEffect, useCallback } from 'react';
import { IndianRupee, TrendingUp, TrendingDown, Plus, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { useStore } from '../context/StoreContext';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export default function MyMoney() {
  const { showToast } = useStore();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('overview');
  const [customExpenses, setCustomExpenses] = useState([
    { id: 'exp-1', title: 'Shop Rent — Monthly', amount: 14000, date: '01/11/2026', category: 'Fixed Expense' },
    { id: 'exp-2', title: 'Electricity & Cold Fridge Bill', amount: 3850, date: '10/11/2026', category: 'Utilities' },
    { id: 'exp-3', title: 'Counter 1 & 2 Staff Salary Advance', amount: 12000, date: '15/11/2026', category: 'Staff' },
  ]);
  const [newExpTitle, setNewExpTitle] = useState('');
  const [newExpAmount, setNewExpAmount] = useState('');

  const loadData = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/live/overview`);
      setData(await res.json());
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadData();
    const t = setInterval(loadData, 5000);
    return () => clearInterval(t);
  }, [loadData]);

  const addExpense = (e) => {
    e.preventDefault();
    if (!newExpTitle.trim() || !Number(newExpAmount)) return;
    setCustomExpenses((prev) => [
      { id: `exp-${Date.now()}`, title: newExpTitle.trim(), amount: Number(newExpAmount), date: new Date().toLocaleDateString('en-IN'), category: 'Shop Expense' },
      ...prev,
    ]);
    setNewExpTitle('');
    setNewExpAmount('');
    showToast('Expense recorded in Cashbook', 'success');
  };

  if (!data) return <div style={{ padding: 32, color: 'var(--text-primary)' }}>Loading Live Cashbook...</div>;

  const { kpis, recentSales = [], recentMovements = [] } = data;
  const restockExpenses = recentMovements
    .filter((m) => m.movement_type === 'IN')
    .slice(0, 10)
    .map((m) => ({
      id: `stk-${m.id}`,
      title: `Stock-In: ${m.product_name} (+${m.quantity_change})`,
      amount: Math.round(Number(m.quantity_change) * 110),
      date: new Date(m.created_at).toLocaleDateString('en-IN'),
      category: 'Inventory Purchase',
    }));

  const allExpenses = [...customExpenses, ...restockExpenses];
  const totalExpenses = allExpenses.reduce((s, e) => s + Number(e.amount), 0);
  const netCashflow = Math.max(0, kpis.total60dRevenue - totalExpenses);

  return (
    <div style={{ padding: '20px 24px 90px', maxWidth: 1200, margin: '0 auto', color: 'var(--text-primary)' }}>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>Money &amp; Live Cashbook</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
          Synced with Counter 1 &amp; Counter 2 live sales and Owner inventory stock-in
        </p>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 22 }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
            <span>Today's Cash &amp; UPI Inflow</span><TrendingUp size={16} color="#10b981" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#10b981', marginTop: 6 }}>₹{kpis.todayRevenue.toLocaleString('en-IN')}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>Profit today: ₹{kpis.todayProfit.toLocaleString('en-IN')}</div>
        </div>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
            <span>60-Day Total Revenue</span><IndianRupee size={16} color="#60a5fa" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: 6 }}>₹{kpis.total60dRevenue.toLocaleString('en-IN')}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>Across Counter 1 &amp; Counter 2</div>
        </div>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
            <span>Recorded Expenses &amp; Stock-In</span><TrendingDown size={16} color="#f87171" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#f87171', marginTop: 6 }}>₹{totalExpenses.toLocaleString('en-IN')}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>Net Cashflow: ₹{netCashflow.toLocaleString('en-IN')}</div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
        <button onClick={() => setTab('overview')} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer', fontWeight: 700, background: tab === 'overview' ? '#f97316' : 'var(--bg-card)', color: '#fff' }}>
          Live Counter Inflow ({recentSales.length})
        </button>
        <button onClick={() => setTab('expenses')} style={{ padding: '8px 16px', borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer', fontWeight: 700, background: tab === 'expenses' ? '#f97316' : 'var(--bg-card)', color: '#fff' }}>
          Expenses &amp; Stock Purchases ({allExpenses.length})
        </button>
      </div>

      {tab === 'overview' ? (
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {recentSales.map((s) => (
            <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: 10, background: 'var(--bg-secondary)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ArrowUpRight size={18} color="#10b981" />
                <div>
                  <div style={{ fontWeight: 700 }}>{s.counter_id} • {s.customer_name}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {new Date(s.created_at).toLocaleString()} • {s.payment_mode}
                  </div>
                </div>
              </div>
              <div style={{ fontWeight: 800, color: '#10b981' }}>+₹{s.total_amount}</div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: 18 }}>
          <form onSubmit={addExpense} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <input value={newExpTitle} onChange={(e) => setNewExpTitle(e.target.value)} placeholder="Expense description (e.g. Distributor Transport)" style={{ flex: 2, minWidth: 200, padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
            <input type="number" value={newExpAmount} onChange={(e) => setNewExpAmount(e.target.value)} placeholder="Amount (₹)" style={{ flex: 1, minWidth: 120, padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
            <button type="submit" style={{ padding: '9px 16px', borderRadius: 10, border: 'none', background: '#f97316', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Plus size={16} /> Add Expense
            </button>
          </form>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {allExpenses.map((e) => (
              <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: 10, background: 'var(--bg-secondary)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <ArrowDownRight size={18} color="#f87171" />
                  <div>
                    <div style={{ fontWeight: 700 }}>{e.title}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{e.date} • {e.category}</div>
                  </div>
                </div>
                <div style={{ fontWeight: 800, color: '#f87171' }}>-₹{Number(e.amount).toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
