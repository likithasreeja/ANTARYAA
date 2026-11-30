import { useState } from 'react';
import { Send, Sparkles, Bot, User } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const QUICK_PROMPTS = [
  'Which items are expiring soon and what BOGO / discount should I run?',
  'Which items need restocking under the 10-day CatBoost safety buffer?',
  'Show my highest profit margin items (CP vs SP & Gain)',
  'Give me a complete live inventory & profit snapshot for Ratnadeep',
];

export default function AskAnything() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello! I am Antarya AI, connected directly to **Ratnadeep\'s live Supabase inventory**. Ask me about stock levels, CP/SP profit margins, 10-day CatBoost reorder plans, or near-expiry BOGO/discount ideas.'
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendQuestion = async (qText) => {
    const question = (qText || input).trim();
    if (!question || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: question }]);
    setInput('');
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/live/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      const json = await res.json();
      setMessages((prev) => [...prev, { role: 'assistant', text: json.answer || json.error || 'Could not generate answer.' }]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', text: 'Connection error while fetching live store insights.' }]);
    }
    setLoading(false);
  };

  return (
    <div style={{ padding: '20px 24px 90px', maxWidth: 960, margin: '0 auto', color: 'var(--text-primary)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <Sparkles size={22} color="#8b5cf6" />
        <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>Ask Anything — Live Store AI</h1>
      </div>
      <p style={{ margin: '0 0 18px', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
        Connected to your live inventory, CP/SP margins, expiry tracker, and 2-counter billing data.
      </p>

      {/* Quick Prompt Chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            onClick={() => sendQuestion(q)}
            style={{
              padding: '7px 12px', borderRadius: 999, border: '1px solid var(--border)',
              background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '0.8rem', cursor: 'pointer'
            }}
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Container */}
      <div style={{
        background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16,
        padding: 18, minHeight: 380, maxHeight: 520, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 14
      }}>
        {messages.map((m, idx) => (
          <div key={idx} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
            <div style={{
              maxWidth: '82%', padding: '12px 15px', borderRadius: 14, whiteSpace: 'pre-wrap', lineHeight: 1.5, fontSize: '0.9rem',
              background: m.role === 'user' ? '#2563eb' : 'var(--bg-secondary)',
              color: m.role === 'user' ? '#fff' : 'var(--text-primary)',
              border: m.role === 'user' ? 'none' : '1px solid var(--border)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', opacity: 0.75, marginBottom: 4, fontWeight: 700 }}>
                {m.role === 'user' ? <><User size={13} /> Owner</> : <><Bot size={13} /> Antarya AI</>}
              </div>
              {m.text}
            </div>
          </div>
        ))}
        {loading && <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Analyzing live inventory &amp; sales...</div>}
      </div>

      {/* Input Bar */}
      <form onSubmit={(e) => { e.preventDefault(); sendQuestion(); }} style={{ display: 'flex', gap: 10 }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about stock, CP/SP profit, expiring items, or 10-day reorder plan..."
          style={{ flex: 1, padding: '12px 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-primary)', fontSize: '0.92rem' }}
        />
        <button
          type="submit"
          disabled={loading}
          style={{ padding: '0 20px', borderRadius: 12, border: 'none', background: '#8b5cf6', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <Send size={16} /> Ask
        </button>
      </form>
    </div>
  );
}
