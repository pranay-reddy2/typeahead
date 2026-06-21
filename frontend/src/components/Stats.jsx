import { useEffect, useState } from 'react'
import { RefreshCw, Zap } from 'lucide-react'
import { batchBuffer, } from '../hooks/useTypeahead'
import { RANDOM_POOL } from '../lib/config'
import { API_BASE } from '../lib/config'

export default function Stats({ cacheStats }) {
  const [bufferStats, setBufferStats] = useState(batchBuffer.stats())
  const [logs, setLogs] = useState([
    { type: 'info', msg: 'System initialized. 54 queries indexed.' },
    { type: 'info', msg: 'Trie nodes: 436 | Hashmap keys: 435' },
    { type: 'info', msg: 'LRU Cache: 200 slots, TTL=300s' },
    { type: 'success', msg: 'Ready. Type to search, press Enter to submit.' },
  ])

  useEffect(() => {
    const unsub = batchBuffer.subscribe(stats => setBufferStats(stats))
    return unsub
  }, [])

  const addLog = (msg, type = 'info') => {
    const ts = new Date().toLocaleTimeString()
    setLogs(prev => [...prev.slice(-60), { type, msg: `[${ts}] ${msg}` }])
  }

  const addRandom = (n) => {
    for (let i = 0; i < n; i++) {
      const q = RANDOM_POOL[Math.floor(Math.random() * RANDOM_POOL.length)]
      batchBuffer.add(q)
    }
    addLog(`Added ${n} random search events [buffer: ${batchBuffer.events.length}/${batchBuffer.THRESHOLD}]`)
  }

  const triggerFlush = async () => {
    // Try real API
    try {
      const res = await fetch(`${API_BASE}/v1/batch/flush`, { method: 'POST', signal: AbortSignal.timeout(1000) })
      if (res.ok) {
        const d = await res.json()
        addLog(`✅ Backend flush: ${d.flushed} events, ${d.unique_queries} queries updated`, 'success')
        return
      }
    } catch {}
    // Local flush
    const result = batchBuffer.flush()
    if (result) {
      addLog(`✅ Batch flush #${result.flushNum}: ${result.events} events → ${result.unique} queries`, 'success')
      addLog(`   Updated: ${Object.keys(result.counts).slice(0,5).join(', ')}`, 'success')
    } else {
      addLog('Buffer is empty — nothing to flush', 'warn')
    }
  }

  const fill = () => {
    addRandom(batchBuffer.THRESHOLD - batchBuffer.events.length)
    addLog('Buffer filled to threshold — flush triggered automatically', 'warn')
  }

  const logColors = { info: '#5b8dee', warn: '#f5c842', success: '#2dd4a4', err: '#f06b6b' }

  return (
    <div>
      <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 20, color: '#fff' }}>System Stats</h2>

      {/* Stat cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 24 }}>
        {[
          { num: cacheStats.hits, label: 'Cache Hits', color: 'var(--green)' },
          { num: `${(cacheStats.hitRate * 100).toFixed(1)}%`, label: 'Hit Rate', color: 'var(--accent)' },
          { num: cacheStats.size, label: 'Cache Entries', color: 'var(--accent2)' },
          { num: bufferStats.bufferSize, label: 'Buffer Queue', color: 'var(--yellow)' },
          { num: bufferStats.flushCount, label: 'Total Flushes', color: 'var(--green)' },
          { num: bufferStats.totalFlushed, label: 'Events Flushed', color: 'var(--muted)' },
        ].map(({ num, label, color }) => (
          <div key={label} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '18px 20px' }}>
            <div style={{ fontSize: 26, fontWeight: 800, color, marginBottom: 4 }}>{num}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Buffer progress */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 18, marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
          <span style={{ fontWeight: 700 }}>Batch Buffer</span>
          <span style={{ color: 'var(--muted)' }}>{bufferStats.bufferSize} / {bufferStats.threshold} events</span>
        </div>
        <div style={{ height: 8, background: 'var(--surface2)', borderRadius: 4, overflow: 'hidden' }}>
          <div style={{
            height: '100%', borderRadius: 4, transition: 'width 0.3s ease',
            background: bufferStats.bufferSize > 40 ? 'var(--red)' : bufferStats.bufferSize > 20 ? 'var(--yellow)' : 'var(--green)',
            width: `${Math.min((bufferStats.bufferSize / bufferStats.threshold) * 100, 100)}%`,
          }} />
        </div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
          Auto-flush at {bufferStats.threshold} events · Write-Around cache strategy
        </div>
      </div>

      {/* Controls */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        {[
          { label: '+ 10 events', fn: () => addRandom(10) },
          { label: '+ Fill buffer', fn: fill, style: { background: 'var(--surface2)', border: '1px solid var(--border)', color: 'var(--text)' } },
          { label: '⚡ Flush now', fn: triggerFlush, style: { background: 'var(--yellow)', color: '#000' } },
        ].map(({ label, fn, style: s }) => (
          <button key={label} onClick={fn} style={{
            padding: '8px 16px', border: 'none', borderRadius: 8,
            background: 'var(--accent)', color: '#fff',
            fontSize: 13, fontWeight: 700, cursor: 'pointer',
            fontFamily: 'Inter, sans-serif', ...s,
          }}>{label}</button>
        ))}
      </div>

      {/* Log */}
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Event Log</div>
      <div style={{
        background: '#06080a', border: '1px solid var(--border)', borderRadius: 10,
        padding: '14px 16px', height: 240, overflowY: 'auto',
        fontFamily: 'JetBrains Mono, monospace', fontSize: 12, lineHeight: 1.9,
      }}>
        {logs.map((l, i) => (
          <div key={i} style={{ color: logColors[l.type] ?? '#8892a4' }}>{l.msg}</div>
        ))}
      </div>

      {/* Cache table */}
      <div style={{ marginTop: 24, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', background: 'var(--surface2)', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 700 }}>Cache Configuration</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <tbody>
            {[
              ['Strategy', 'Write-Around (populate on read, not write)'],
              ['Eviction', 'LRU — least recently used key removed first'],
              ['TTL', '300 seconds (5 minutes)'],
              ['Capacity', '200 entries (demo) / 1M+ in production (Redis)'],
              ['Key format', '{engine}:{prefix} e.g. trie:fac'],
              ['Invalidation', 'On search submit — all prefix keys for query deleted'],
            ].map(([k, v]) => (
              <tr key={k} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: '9px 14px', fontWeight: 600, color: 'var(--muted)', width: '35%' }}>{k}</td>
                <td style={{ padding: '9px 14px' }}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
