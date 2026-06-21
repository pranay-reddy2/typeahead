import { useState, useCallback, useEffect } from 'react'
import SearchBar from './components/SearchBar'
import Trending from './components/Trending'
import Benchmark from './components/Benchmark'
import Stats from './components/Stats'
import Architecture from './components/Architecture'
import { useTypeahead, batchBuffer } from './hooks/useTypeahead'
import { TRENDING_INIT, SIMULATE_POOL } from './lib/config'

const TABS = [
  { id: 'search', label: '🔍 Search' },
  { id: 'trending', label: '🔥 Trending' },
  { id: 'benchmark', label: '⚡ Benchmark' },
  { id: 'stats', label: '📊 Stats' },
  { id: 'arch', label: '🏗️ Arch' },
]

export default function App() {
  const [tab, setTab] = useState('search')
  const { engine, setEngine, fetchSuggestions, invalidatePrefix, latency, lastCached, cacheStats } = useTypeahead()
  const [trending, setTrending] = useState(() =>
    Object.entries(TRENDING_INIT)
      .sort((a, b) => b[1] - a[1])
      .map(([query, count]) => ({ query, count }))
  )
  const [recentSearches, setRecentSearches] = useState([])
  const [submitLog, setSubmitLog] = useState([])

  const handleSuggest = useCallback(async (q) => {
    return await fetchSuggestions(q)
  }, [fetchSuggestions])

  const handleSubmit = useCallback((q) => {
    if (!q.trim()) return
    const cleared = invalidatePrefix(q)
    batchBuffer.add(q)

    // Update trending
    setTrending(prev => {
      const map = Object.fromEntries(prev.map(t => [t.query, t.count]))
      map[q] = (map[q] ?? 0) + 1
      return Object.entries(map).sort((a, b) => b[1] - a[1]).map(([query, count]) => ({ query, count }))
    })

    // Update recent
    setRecentSearches(prev => [q, ...prev.filter(s => s !== q)].slice(0, 8))

    const ts = new Date().toLocaleTimeString()
    setSubmitLog(prev => [
      ...prev.slice(-20),
      { ts, query: q, cleared, bufferSize: batchBuffer.events.length }
    ])
  }, [invalidatePrefix])

  const handleSimulate = useCallback((q, n) => {
    setTrending(prev => {
      const map = Object.fromEntries(prev.map(t => [t.query, t.count]))
      map[q] = (map[q] ?? 0) + n
      return Object.entries(map).sort((a, b) => b[1] - a[1]).map(([query, count]) => ({ query, count }))
    })
  }, [])

  const handleBurst = useCallback(() => {
    setTrending(prev => {
      const map = Object.fromEntries(prev.map(t => [t.query, t.count]))
      for (let i = 0; i < 100; i++) {
        const q = SIMULATE_POOL[Math.floor(Math.random() * SIMULATE_POOL.length)]
        map[q] = (map[q] ?? 0) + 1
      }
      return Object.entries(map).sort((a, b) => b[1] - a[1]).map(([query, count]) => ({ query, count }))
    })
  }, [])

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'Inter, sans-serif' }}>

      {/* Top nav */}
      <header style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', alignItems: 'center', padding: '0 24px' }}>
          <div style={{ fontWeight: 800, fontSize: 15, color: '#fff', marginRight: 32, padding: '14px 0', whiteSpace: 'nowrap' }}>
            🔍 Typeahead
          </div>
          <nav style={{ display: 'flex', gap: 2 }}>
            {TABS.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{
                padding: '15px 18px', background: 'none', border: 'none',
                borderBottom: `2px solid ${tab === t.id ? 'var(--accent)' : 'transparent'}`,
                color: tab === t.id ? 'var(--accent)' : 'var(--muted)',
                fontSize: 13, fontWeight: 600, cursor: 'pointer',
                transition: 'all 0.15s', fontFamily: 'Inter, sans-serif',
                whiteSpace: 'nowrap',
              }}>
                {t.label}
              </button>
            ))}
          </nav>
          {/* Status chips */}
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexShrink: 0 }}>
            {latency !== null && (
              <span style={{ ...chip, background: 'rgba(45,212,164,0.12)', color: 'var(--green)', border: '1px solid rgba(45,212,164,0.25)' }}>
                ⚡ {latency < 1 ? `${(latency).toFixed(2)}` : latency.toFixed(0)}ms
              </span>
            )}
            <span style={{ ...chip, background: lastCached ? 'rgba(91,141,238,0.12)' : 'rgba(167,139,250,0.12)', color: lastCached ? 'var(--accent)' : 'var(--accent2)', border: `1px solid ${lastCached ? 'rgba(91,141,238,0.25)' : 'rgba(167,139,250,0.25)'}` }}>
              {lastCached ? '💾 cached' : '🔄 fresh'}
            </span>
            <span style={{ ...chip, background: 'rgba(245,200,66,0.12)', color: 'var(--yellow)', border: '1px solid rgba(245,200,66,0.25)' }}>
              {(cacheStats.hitRate * 100).toFixed(0)}% hit rate
            </span>
          </div>
        </div>
      </header>

      {/* Page content */}
      <main style={{ maxWidth: 1100, margin: '0 auto', padding: '40px 24px' }}>

        {/* Search tab */}
        {tab === 'search' && (
          <div>
            {/* Hero */}
            <div style={{ textAlign: 'center', marginBottom: 40 }}>
              <h1 style={{ fontSize: 32, fontWeight: 800, color: '#fff', marginBottom: 8, letterSpacing: '-0.5px' }}>
                Search Typeahead System
              </h1>
              <p style={{ color: 'var(--muted)', marginBottom: 32, fontSize: 15 }}>
                Trie + Hashmap engines · LRU cache · Batch writes · Trending · 200ms debounce
              </p>
              <SearchBar
                onSuggest={handleSuggest}
                onSubmit={handleSubmit}
                engine={engine}
                onEngineChange={setEngine}
                trending={trending}
              />
            </div>

            {/* Recent searches + submit log */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginTop: 8 }}>
              {/* Recent */}
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', background: 'var(--surface2)', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 700 }}>
                  Recent Searches
                </div>
                <div style={{ padding: 12 }}>
                  {recentSearches.length === 0 ? (
                    <div style={{ color: 'var(--muted)', fontSize: 13, padding: '8px 4px' }}>No searches yet — try the search bar above</div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {recentSearches.map(s => (
                        <button key={s} onClick={() => handleSubmit(s)} style={{
                          padding: '5px 12px', borderRadius: 20,
                          background: 'var(--surface2)', border: '1px solid var(--border)',
                          color: 'var(--text)', fontSize: 12, cursor: 'pointer',
                          fontFamily: 'Inter, sans-serif',
                        }}>
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Submit log */}
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', background: 'var(--surface2)', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 700 }}>
                  Batch Write Log
                </div>
                <div style={{
                  height: 160, overflowY: 'auto', padding: '10px 14px',
                  fontFamily: 'JetBrains Mono, monospace', fontSize: 11, lineHeight: 1.9,
                }}>
                  {submitLog.length === 0 ? (
                    <span style={{ color: 'var(--muted)' }}>Submit a search to see batch events...</span>
                  ) : submitLog.map((l, i) => (
                    <div key={i} style={{ color: 'var(--green)' }}>
                      [{l.ts}] "{l.query}" → buffer [{l.bufferSize}/50]
                      {l.cleared > 0 && <span style={{ color: 'var(--yellow)' }}> · cache cleared ({l.cleared})</span>}
                    </div>
                  )).reverse()}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'trending' && (
          <Trending trending={trending} onSimulate={handleSimulate} onBurst={handleBurst} />
        )}
        {tab === 'benchmark' && <Benchmark />}
        {tab === 'stats' && <Stats cacheStats={cacheStats} />}
        {tab === 'arch' && <Architecture />}
      </main>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        :root {
          --bg: #0a0c12; --surface: #13161f; --surface2: #1a1e2e;
          --border: #252a3d; --accent: #5b8dee; --accent2: #a78bfa;
          --green: #2dd4a4; --yellow: #f5c842; --red: #f06b6b;
          --text: #dde4f0; --muted: #7a85a0;
        }
        body { background: var(--bg); }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: var(--surface); }
        ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }
      `}</style>
    </div>
  )
}

const chip = {
  padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600,
}
