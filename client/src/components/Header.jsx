import { useNavigate } from 'react-router-dom';
import { Search, ShoppingCart, Plus, Sparkles, Bell, Calendar, Lock } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useState, useEffect } from 'react';

export default function Header() {
  const navigate = useNavigate();
  const { shop, hasCounterAccess, abVersion, setAbVersion } = useStore();
  const [timeStr, setTimeStr] = useState('');

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setTimeStr(now.toLocaleDateString('en-IN', {
        weekday: 'short', day: 'numeric', month: 'short'
      }) + ' • ' + now.toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit'
      }));
    };
    update();
    const id = setInterval(update, 30000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="desktop-header">
      {/* Left: Store Title & Live Clock */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'white', fontFamily: 'var(--font-display)' }}>
            {shop?.name || 'Ratnadeep'}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>
            <Calendar size={12} color="var(--text-muted)" />
            <span>{timeStr}</span>
          </div>
        </div>
      </div>

      {/* Middle: AI Search / Ask Input Trigger */}
      <div 
        onClick={() => navigate('/ask')}
        style={{
          flex: 1, maxWidth: 460, margin: '0 24px',
          background: 'rgba(255, 255, 255, 0.06)', border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '1.2rem', padding: '9px 18px', display: 'flex', alignItems: 'center', gap: 10,
          cursor: 'pointer', transition: 'all 0.2s ease', color: 'var(--text-secondary)',
          boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.2)'
        }}
        onMouseOver={e => e.currentTarget.style.borderColor = 'rgba(255,107,53,0.4)'}
        onMouseOut={e => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)'}
      >
        <Sparkles size={16} color="var(--accent)" />
        <span style={{ fontSize: '0.85rem', flex: 1 }}>Ask AI anything or search shop inventory...</span>
        <span style={{ fontSize: '0.68rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(255,255,255,0.08)', color: 'var(--text-muted)', fontWeight: 600 }}>
          Ask AI
        </span>
      </div>

      {/* Right: A/B Version Switcher & Quick Action Buttons */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', background: 'rgba(255,255,255,0.06)',
          border: '1px solid rgba(255,255,255,0.14)', borderRadius: '10px', padding: '3px'
        }}>
          <button
            type="button"
            onClick={() => setAbVersion('A')}
            style={{
              padding: '5px 10px', borderRadius: '7px', border: 'none', cursor: 'pointer',
              fontSize: '0.75rem', fontWeight: 700,
              background: abVersion === 'A' ? '#f59e0b' : 'transparent',
              color: abVersion === 'A' ? '#111827' : 'var(--text-secondary)'
            }}
          >
            Ver A (Basic)
          </button>
          <button
            type="button"
            onClick={() => setAbVersion('B')}
            style={{
              padding: '5px 10px', borderRadius: '7px', border: 'none', cursor: 'pointer',
              fontSize: '0.75rem', fontWeight: 700,
              background: abVersion === 'B' ? '#10b981' : 'transparent',
              color: abVersion === 'B' ? '#052e16' : 'var(--text-secondary)'
            }}
          >
            Ver B (Full)
          </button>
        </div>
        <button
          onClick={() => navigate('/add-stock')}
          className="btn btn-secondary btn-sm"
          style={{ padding: '9px 14px', borderRadius: '12px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <Plus size={16} /> Add Stock
        </button>

        {hasCounterAccess ? (
          <button
            onClick={() => navigate('/sale')}
            className="btn btn-primary btn-sm"
            style={{ padding: '9px 18px', borderRadius: '12px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 6, boxShadow: '0 4px 15px rgba(255,107,53,0.35)' }}
          >
            <ShoppingCart size={16} /> New Sale
          </button>
        ) : (
          <button
            onClick={() => navigate('/subscription')}
            className="btn btn-secondary btn-sm"
            style={{ padding: '9px 14px', borderRadius: '12px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 6, color: '#fbbf24', border: '1px solid rgba(251,191,36,0.4)', background: 'rgba(251,191,36,0.12)' }}
          >
            <Lock size={15} /> Add Counter (Pro)
          </button>
        )}
      </div>
    </header>
  );
}
