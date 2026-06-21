import { useState } from 'react'
import { TrendingUp, Zap } from 'lucide-react'
import { SIMULATE_POOL } from '../lib/config'

export default function Trending({ trending, onSimulate, onBurst }) {
  const [simulating, setSimulating] = useState(null)

  const handleSim = async (q) => {
    setSimulating(q)
    onSimulate(q, 10)
    setTimeout(() => setSimulating(null), 500)
  }

  const medals = ['🥇','🥈','🥉']

  return (
    <div>
      <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 6, color: '#fff' }}>Trending Searches</h2>
      <p style={{ color: 'var(--muted)', marginBottom: 20, fontSize: 14 }}>
        60-minute sliding window. Counts decay over time. In production: Spark Streaming over Kafka every 5 minutes.
      </p>

      {/* Trending grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10, marginBottom: 28 }}>
        {trending.map((t, i) => (
          <div key={t.query} onClick={() => {}} style={{
            background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: 10, padding: '14px 16px', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 10, transition: 'all 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.background = 'var(--surface2)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.background = 'var(--surface)' }}
          >
            <span style={{ fontSize: 16, width: 24, textAlign: 'center' }}>{medals[i] ?? `#${i+1}`}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{t.query}</div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{t.count} searches · last 60m</div>
            </div>
            <TrendingUp size={14} color={i < 3 ? 'var(--yellow)' : 'var(--muted)'} />
          </div>
        ))}
      </div>

      {/* Simulate */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>Simulate Search Events</div>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 14 }}>
          Click any query to add 10 searches — watch it climb the rankings.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {SIMULATE_POOL.map(q => (
            <button key={q} onClick={() => handleSim(q)} style={{
              padding: '6px 14px', borderRadius: 20, border: '1px solid var(--border)',
              background: simulating === q ? 'var(--accent)' : 'var(--surface2)',
              color: simulating === q ? '#fff' : 'var(--text)',
              fontSize: 12, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
              transition: 'all 0.15s',
            }}>
              +10 "{q}"
            </button>
          ))}
        </div>
        <button onClick={onBurst} style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '8px 18px', background: 'var(--yellow)', color: '#000',
          border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700,
          cursor: 'pointer', fontFamily: 'Inter, sans-serif',
        }}>
          <Zap size={14} /> Burst 100 random events
        </button>
      </div>

      {/* How it works */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', background: 'var(--surface2)', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 700 }}>
          How Trending Works
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              {['Component','This Demo','Production'].map(h => (
                <th key={h} style={{ padding: '8px 14px', textAlign: 'left', fontSize: 11, textTransform: 'uppercase', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ['Ingestion','In-memory array','Kafka (millions/sec)'],
              ['Aggregation','JS Counter + time prune','Spark Streaming, 5-min batches'],
              ['Storage','React state','Redis ZADD, decaying scores'],
              ['Serving','React component','CDN-cached edge responses'],
              ['Window','Sliding 60-min','Configurable, geo-specific'],
            ].map(([c, d, p]) => (
              <tr key={c} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: '8px 14px', fontWeight: 600 }}>{c}</td>
                <td style={{ padding: '8px 14px', color: 'var(--muted)' }}>{d}</td>
                <td style={{ padding: '8px 14px', color: 'var(--green)' }}>{p}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
