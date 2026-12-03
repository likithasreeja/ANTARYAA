import { trackInventoryLevels, trackProductEvent } from '../utils/productAnalytics';
import { useProductSearch } from '../utils/useProductSearch';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search, Download, Upload, Plus, QrCode, AlertTriangle, Sparkles, CheckCircle2, X
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { parseStockSheet, STOCK_SHEET_ACCEPT } from '../utils/stockSheet';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export default function MyStock() {
  const { showToast } = useStore();
  const [searchParams] = useSearchParams();
  const highlightId = searchParams.get('highlight');

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all | low | expiring
  const [restockInputs, setRestockInputs] = useState({});
  const [showManualModal, setShowManualModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrMode, setQrMode] = useState('existing'); // 'existing' | 'new'
  const [qrCodeVal, setQrCodeVal] = useState('');
  const [qrSearchExisting, setQrSearchExisting] = useState('');
  const [qrSelectedExistingId, setQrSelectedExistingId] = useState('');
  const [qrExistingAddQty, setQrExistingAddQty] = useState('20');
  const [qrCameraStatus, setQrCameraStatus] = useState('Starting camera...');
  const [qrNewForm, setQrNewForm] = useState({
    name: '', category: 'Grains & Staples', quantity: '25', cp: '', sp: '', mfgDate: '', expiryDate: '', minStock: '15'
  });
  const [manualForm, setManualForm] = useState({ name: '', category: 'Grains & Staples', cp: '', sp: '', quantity: '', minStock: '25' });
  const fileRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);

  const loadInventory = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/live/overview`);
      const json = await res.json();
      setProducts(json.products || []);
      trackInventoryLevels(json.products, 'catalog');
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInventory();
    const t = setInterval(loadInventory, 5000);
    return () => clearInterval(t);
  }, [loadInventory]);

  useEffect(() => {
    if (highlightId && products.length > 0) {
      const el = document.getElementById(`stock-row-${highlightId}`);
      const product = products.find(p => String(p.id) === String(highlightId));
      if (product) trackProductEvent('Product Viewed', { product_id: String(product.id), product_category: product.category, surface: 'catalog' }, 'stock-view-' + highlightId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightId, products.length]);

  const handleRestock = async (productId, name) => {
    const qty = Number(restockInputs[productId] || 0);
    if (!qty || qty <= 0) {
      showToast('Enter a valid quantity to add', 'error');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/live/restock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, addQuantity: qty, note: 'Owner Inventory Stock-In' }),
      });
      if (!res.ok) throw new Error('Restock failed');
      trackProductEvent('Inventory Updated', { product_id: String(productId), quantity: qty, surface: 'catalog' });
      showToast(`Added +${qty} units to ${name}`, 'success');
      setRestockInputs((prev) => ({ ...prev, [productId]: '' }));
      loadInventory();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleExcelImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { products: parsed } = await parseStockSheet(file);
      if (!parsed || parsed.length === 0) {
        showToast('No valid rows found in sheet', 'error');
        return;
      }
      const res = await fetch(`${API_BASE}/live/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: parsed }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Import failed');
      showToast(`Imported ${json.added} new + updated ${json.updated} items from ${file.name}!`, 'success');
      loadInventory();
    } catch (err) {
      showToast(err.message || 'Excel import failed', 'error');
    }
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/live/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [manualForm] }),
      });
      if (!res.ok) throw new Error('Failed to add item');
      showToast(`Added ${manualForm.name} to live inventory!`, 'success');
      setManualForm({ name: '', category: 'Grains & Staples', cp: '', sp: '', quantity: '', minStock: '25' });
      setShowManualModal(false);
      loadInventory();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleExportCsv = () => {
    const headers = ['SKU', 'Item Name', 'Category', 'CP (Rs)', 'SP (Rs)', 'Unit Gain (Rs)', 'Margin %', 'Live Qty', 'Days Cover (CatBoost)', '10d Buffer Reorder', 'Expiry Days', 'Smart Offer'];
    const rows = products.map((p) => [
      p.sku, `"${p.name}"`, `"${p.category}"`, p.cp, p.sp, p.unit_gain, p.profit_margin_pct,
      p.quantity, p.days_of_cover, p.buffer_10d_reorder_qty, p.expiry_days, `"${p.expiry_offer || 'Standard Pricing'}"`
    ].join(','));
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Ratnadeep_LiveInventory_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported live inventory CSV!', 'success');
  };

  const stopQrCamera = useCallback(() => {
    if (scanTimerRef.current) { clearInterval(scanTimerRef.current); scanTimerRef.current = null; }
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    if (!showQrModal) {
      stopQrCamera();
      return;
    }
    let cancelled = false;
    (async () => {
      setQrCameraStatus('Opening camera...');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        if ('BarcodeDetector' in window) {
          const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'qr_code', 'upc_a'] });
          setQrCameraStatus('Camera active — point at barcode/QR code.');
          scanTimerRef.current = setInterval(async () => {
            try {
              if (!videoRef.current) return;
              const codes = await detector.detect(videoRef.current);
              if (codes && codes.length > 0) {
                const raw = codes[0].rawValue;
                setQrCodeVal(raw);
                const match = products.find((p) => p.sku.toUpperCase() === raw.toUpperCase());
                if (match) {
                  setQrMode('existing');
                  setQrSelectedExistingId(String(match.id));
                  setQrSearchExisting(match.name);
                  showToast(`Scanned existing SKU: ${match.name}`, 'success');
                } else {
                  setQrMode('new');
                  showToast(`Scanned new code: ${raw} — fill item details below`, 'success');
                }
              }
            } catch {}
          }, 800);
        } else {
          setQrCameraStatus('Camera active — choose Existing or New Item below.');
        }
      } catch {
        setQrCameraStatus('Camera unavailable or permission denied — you can still enter code & details below.');
      }
    })();
    return () => { cancelled = true; stopQrCamera(); };
  }, [showQrModal, products, showToast, stopQrCamera]);

  const handleQrExistingSubmit = async (e) => {
    e.preventDefault();
    const id = Number(qrSelectedExistingId);
    const qty = Number(qrExistingAddQty);
    if (!id || !qty || qty <= 0) {
      showToast('Select an existing item and valid quantity', 'error');
      return;
    }
    const prod = products.find((p) => Number(p.id) === id);
    const res = await fetch(`${API_BASE}/live/restock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: id, addQuantity: qty, note: `QR/Barcode Scan Restock (${qrCodeVal || prod?.sku || ''})` }),
    });
    if (res.ok) {
      showToast(`Added +${qty} units to ${prod?.name || 'item'}!`, 'success');
      setShowQrModal(false);
      loadInventory();
    } else {
      showToast('Failed to restock item', 'error');
    }
  };

  const handleQrNewSubmit = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API_BASE}/live/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{
          sku: qrCodeVal.trim() || undefined,
          name: qrNewForm.name,
          category: qrNewForm.category,
          cp: Number(qrNewForm.cp),
          sp: Number(qrNewForm.sp),
          quantity: Number(qrNewForm.quantity),
          minStock: Number(qrNewForm.minStock || 15),
        }]
      }),
    });
    if (res.ok) {
      showToast(`Added new item "${qrNewForm.name}" to Supabase inventory!`, 'success');
      setQrNewForm({ name: '', category: 'Grains & Staples', quantity: '25', cp: '', sp: '', mfgDate: '', expiryDate: '', minStock: '15' });
      setQrCodeVal('');
      setShowQrModal(false);
      loadInventory();
    } else {
      showToast('Failed to add new item', 'error');
    }
  };

  useProductSearch(search, products, 'catalog');

  const filtered = products.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.toLowerCase().includes(search.toLowerCase()) || p.category.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (filter === 'low') return p.needs_10d_buffer_reorder;
    if (filter === 'expiring') return p.expiry_days <= 14;
    return true;
  });

  const lowCount = products.filter((p) => p.needs_10d_buffer_reorder).length;
  const expCount = products.filter((p) => p.expiry_days <= 14).length;

  return (
    <div style={{ padding: '20px 24px 90px', maxWidth: 1320, margin: '0 auto', color: 'var(--text-primary)' }}>
      {/* Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>Inventory Management</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
            {products.length} Live SKUs synced with Counter 1 &amp; Counter 2 • Track CP, SP, Gain, Expiry &amp; CatBoost 10-Day Buffer
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button onClick={() => setShowQrModal(true)} style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <QrCode size={16} color="#60a5fa" /> Scan QR / Barcode
          </button>
          <button onClick={() => fileRef.current?.click()} style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Upload size={16} color="#10b981" /> Import Excel / CSV
          </button>
          <input ref={fileRef} type="file" accept={STOCK_SHEET_ACCEPT} style={{ display: 'none' }} onChange={handleExcelImport} />
          <button onClick={handleExportCsv} style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Download size={16} color="#a78bfa" /> Export CSV
          </button>
          <button onClick={() => setShowManualModal(true)} style={{ padding: '8px 14px', borderRadius: 10, border: 'none', background: '#f97316', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Plus size={16} /> Add Item
          </button>
        </div>
      </div>

      {/* Search & Filter Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 18, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 240, position: 'relative' }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-secondary)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item name, SKU (KIR-001), or category..."
            style={{ width: '100%', padding: '9px 12px 9px 36px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)' }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {[
            { id: 'all', label: `All Items (${products.length})` },
            { id: 'low', label: `10-Day Buffer Alerts (${lowCount})` },
            { id: 'expiring', label: `Near Expiry / BOGO (${expCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              style={{
                padding: '8px 14px', borderRadius: 999, border: '1px solid var(--border)', cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem',
                background: filter === tab.id ? '#fff' : 'var(--bg-card)',
                color: filter === tab.id ? '#111' : 'var(--text-primary)'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory Table */}
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, overflowX: 'auto' }}>
        {loading ? (
          <div style={{ padding: 32, textAlign: 'center' }}>Loading live inventory...</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                <th style={{ padding: '12px 10px' }}>SKU / Item</th>
                <th style={{ padding: '12px 10px' }}>CP / SP</th>
                <th style={{ padding: '12px 10px' }}>Gain &amp; Margin</th>
                <th style={{ padding: '12px 10px' }}>Live Stock</th>
                <th style={{ padding: '12px 10px' }}>CatBoost (10d Buffer)</th>
                <th style={{ padding: '12px 10px' }}>Expiry &amp; Clearance Idea</th>
                <th style={{ padding: '12px 10px' }}>Restock Qty</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const isHighlighted = String(p.id) === String(highlightId);
                return (
                  <tr
                    key={p.id}
                    id={`stock-row-${p.id}`}
                    style={{
                      borderBottom: '1px solid rgba(255,255,255,0.06)',
                      background: isHighlighted ? 'rgba(249, 115, 22, 0.16)' : 'transparent',
                      transition: 'background 0.3s'
                    }}
                  >
                    <td style={{ padding: '12px 10px' }}>
                      <div style={{ fontWeight: 700 }}>{p.emoji} {p.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{p.sku} • {p.category}</div>
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      <div>CP: <strong>₹{p.cp}</strong></div>
                      <div style={{ color: '#10b981' }}>SP: <strong>₹{p.sp}</strong></div>
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      <div style={{ fontWeight: 700, color: '#34d399' }}>+₹{p.unit_gain}/unit</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{p.profit_margin_pct}% margin</div>
                    </td>
                    <td style={{ padding: '12px 10px', fontWeight: 800, color: p.needs_10d_buffer_reorder ? '#f87171' : '#10b981' }}>
                      {p.quantity} {p.unit}
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 400 }}>Val: ₹{p.stock_value_cp.toLocaleString('en-IN')}</div>
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      <div style={{ fontWeight: 700, color: p.days_of_cover < 10 ? '#f87171' : '#60a5fa' }}>
                        {p.days_of_cover} days left
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                        {p.catboost_daily_demand}/day • {p.buffer_10d_reorder_qty > 0 ? `Order +${p.buffer_10d_reorder_qty}` : 'Buffer OK'}
                      </div>
                    </td>
                    <td style={{ padding: '12px 10px', maxWidth: 260 }}>
                      {p.expiry_offer ? (
                        <div style={{ fontSize: '0.76rem', color: '#fbbf24', display: 'flex', gap: 5 }}>
                          <Sparkles size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span><strong>{p.expiry_days}d left:</strong> {p.expiry_offer}</span>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <CheckCircle2 size={13} color="#10b981" /> {p.expiry_days}d shelf life
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px 10px' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="number"
                          min="1"
                          placeholder={p.buffer_10d_reorder_qty > 0 ? String(p.buffer_10d_reorder_qty) : 'Qty'}
                          value={restockInputs[p.id] || ''}
                          onChange={(e) => setRestockInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                          style={{ width: 68, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                        />
                        <button
                          onClick={() => handleRestock(p.id, p.name)}
                          style={{ padding: '6px 10px', borderRadius: 8, border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.78rem' }}
                        >
                          Add
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Camera QR / Barcode Scanner Modal (Existing vs New Item with CP/SP/Profit/Mfg/Expiry) */}
      {showQrModal && (() => {
        const cpNum = Number(qrNewForm.cp || 0);
        const spNum = Number(qrNewForm.sp || 0);
        const qtyNum = Number(qrNewForm.quantity || 0);
        const unitProfit = spNum - cpNum;
        const totalProfit = unitProfit * qtyNum;
        const marginPct = spNum > 0 ? Math.round((unitProfit / spNum) * 1000) / 10 : 0;
        const matchingExisting = products.filter((p) =>
          p.name.toLowerCase().includes(qrSearchExisting.toLowerCase()) || p.sku.toLowerCase().includes(qrSearchExisting.toLowerCase())
        ).slice(0, 30);

        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, padding: 20, width: '100%', maxWidth: 520, maxHeight: '92vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>📷 Scan QR / Barcode for Inventory</h3>
                <button onClick={() => setShowQrModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-primary)', cursor: 'pointer' }}><X size={18} /></button>
              </div>

              {/* Live Camera Preview */}
              <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: 180, background: '#000', borderRadius: 10, objectFit: 'cover', border: '2px solid #2563eb', marginBottom: 8 }} />
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: 12 }}>{qrCameraStatus}</div>

              {/* Scanned Code Input */}
              <input
                value={qrCodeVal}
                onChange={(e) => setQrCodeVal(e.target.value)}
                placeholder="Scanned Barcode / SKU (optional, auto-filled by camera)"
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', marginBottom: 12, fontSize: '0.85rem' }}
              />

              {/* Does this item already exist? */}
              <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: 8 }}>Does this item already exist in inventory?</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
                <button type="button" onClick={() => setQrMode('existing')} style={{ padding: '9px', borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer', fontWeight: 700, background: qrMode === 'existing' ? '#2563eb' : 'var(--bg-secondary)', color: '#fff' }}>
                  Yes — Existing Item
                </button>
                <button type="button" onClick={() => setQrMode('new')} style={{ padding: '9px', borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer', fontWeight: 700, background: qrMode === 'new' ? '#10b981' : 'var(--bg-secondary)', color: '#fff' }}>
                  No — Add New Item
                </button>
              </div>

              {qrMode === 'existing' ? (
                <form onSubmit={handleQrExistingSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <input
                    value={qrSearchExisting}
                    onChange={(e) => setQrSearchExisting(e.target.value)}
                    placeholder="Search existing item by name or SKU..."
                    style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  />
                  <select
                    required
                    value={qrSelectedExistingId}
                    onChange={(e) => setQrSelectedExistingId(e.target.value)}
                    style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  >
                    <option value="">Select Existing Product...</option>
                    {matchingExisting.map((p) => (
                      <option key={p.id} value={p.id}>{p.sku} — {p.name} (Stock: {p.quantity} | CP ₹{p.cp} / SP ₹{p.sp})</option>
                    ))}
                  </select>
                  <input
                    required
                    type="number"
                    min="1"
                    value={qrExistingAddQty}
                    onChange={(e) => setQrExistingAddQty(e.target.value)}
                    placeholder="Number of items to add"
                    style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  />
                  <button type="submit" style={{ padding: 11, borderRadius: 10, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                    Add Stock to Existing Item
                  </button>
                </form>
              ) : (
                <form onSubmit={handleQrNewSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <input required placeholder="New Item Name (e.g. Amul Kool Kesar 200ml)" value={qrNewForm.name} onChange={(e) => setQrNewForm({ ...qrNewForm, name: e.target.value })} style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input placeholder="Category (Dairy, Snacks...)" value={qrNewForm.category} onChange={(e) => setQrNewForm({ ...qrNewForm, category: e.target.value })} style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                    <input required type="number" min="1" placeholder="Number of Items (Qty)" value={qrNewForm.quantity} onChange={(e) => setQrNewForm({ ...qrNewForm, quantity: e.target.value })} style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Mfg Date</label>
                      <input type="date" value={qrNewForm.mfgDate} onChange={(e) => setQrNewForm({ ...qrNewForm, mfgDate: e.target.value })} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Expiry Date</label>
                      <input type="date" value={qrNewForm.expiryDate} onChange={(e) => setQrNewForm({ ...qrNewForm, expiryDate: e.target.value })} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input required type="number" placeholder="Cost Price — CP (₹)" value={qrNewForm.cp} onChange={(e) => setQrNewForm({ ...qrNewForm, cp: e.target.value })} style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                    <input required type="number" placeholder="Selling Price — SP (₹)" value={qrNewForm.sp} onChange={(e) => setQrNewForm({ ...qrNewForm, sp: e.target.value })} style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                  </div>

                  {/* Live Calculated Profit Box */}
                  <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.35)', fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Unit Profit: <strong style={{ color: unitProfit >= 0 ? '#10b981' : '#f87171' }}>₹{unitProfit}</strong> ({marginPct}%)</span>
                    <span>Total Batch Profit: <strong style={{ color: totalProfit >= 0 ? '#10b981' : '#f87171' }}>₹{totalProfit}</strong></span>
                  </div>

                  <button type="submit" style={{ padding: 11, borderRadius: 10, border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                    Save New Item to Live Inventory
                  </button>
                </form>
              )}
            </div>
          </div>
        );
      })()}

      {/* Manual Add Item Modal */}
      {showManualModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, padding: 20, width: '100%', maxWidth: 440 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Add New Grocery Item</h3>
              <button onClick={() => setShowManualModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-primary)', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleManualAdd} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input required placeholder="Item Name (e.g. Dabur Honey 500g)" value={manualForm.name} onChange={(e) => setManualForm({ ...manualForm, name: e.target.value })} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              <input placeholder="Category (e.g. Essentials)" value={manualForm.category} onChange={(e) => setManualForm({ ...manualForm, category: e.target.value })} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <input required type="number" placeholder="Cost Price (CP ₹)" value={manualForm.cp} onChange={(e) => setManualForm({ ...manualForm, cp: e.target.value })} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                <input required type="number" placeholder="Selling Price (SP ₹)" value={manualForm.sp} onChange={(e) => setManualForm({ ...manualForm, sp: e.target.value })} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <input required type="number" placeholder="Opening Stock Qty" value={manualForm.quantity} onChange={(e) => setManualForm({ ...manualForm, quantity: e.target.value })} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                <input required type="number" placeholder="Min Stock Alert" value={manualForm.minStock} onChange={(e) => setManualForm({ ...manualForm, minStock: e.target.value })} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </div>
              <button type="submit" style={{ padding: 11, borderRadius: 10, border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>Save to Live Inventory</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
