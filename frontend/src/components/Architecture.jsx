export default function Architecture() {
  const nfrs = [
    ['Read latency p99','<100ms','Redis cache + CDN + browser cache — 96% absorbed','✅'],
    ['Availability','99.99%','Master-slave replication, Redis Sentinel failover','✅'],
    ['Peak QPS','60,000','3-layer cache, consistent hashing, stateless API','✅'],
    ['Durability','No event loss','Kafka at-least-once, WAL on Trie master','✅'],
    ['Consistency','Eventual','W=1, R=1, N=3 — AP system (CAP theorem)','✅'],
    ['Freshness','<1hr stale','Hourly batch flush: Kafka → Spark → Trie','✅'],
  ]

  const apis = [
    ['GET','/v1/suggestions/{prefix}?engine=trie|hashmap|both','Suggestions, cache-first'],
    ['GET','/v1/trending','Trending (60-min sliding window)'],
    ['POST','/v1/search','Log search event → batch buffer'],
    ['POST','/v1/batch/flush','Manual flush trigger'],
    ['GET','/v1/benchmark/{prefix}','Latency benchmark both engines'],
    ['GET','/v1/stats','Cache + buffer + engine health'],
  ]

  const choices = [
    ['Trie + Hashmap together','Trie = source of truth (compact, prefix-native). Hashmap (Redis) = cache (O(1) lookup). Best of both worlds.'],
    ['Eventual consistency','W=1, R=1, N=3 → lowest latency, highest availability. Stale suggestions by ≤1hr is totally acceptable.'],
    ['Batch writes (not real-time)','60K QPS × real-time trie updates = infeasible. Hourly Spark batch is industry standard (Google, Bing).'],
    ['Write-Around cache','Batch flushes do not populate cache. Lazy-fill on first read avoids cache thrashing on 1M+ prefix invalidations.'],
    ['Range sharding for Trie','All "fac*" sub-prefixes co-located on same shard. No scatter-gather needed per query.'],
    ['Consistent hashing for Redis','Adding Redis nodes remaps only 1/N keys — no full reshard. Essential for horizontal scaling.'],
  ]

  return (
    <div>
      <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 6, color: '#fff' }}>System Architecture</h2>
      <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 20 }}>Full read + write path, replication, sharding, and caching layers.</p>

      {/* Arch diagram */}
      <div style={{
        background: '#060809', border: '1px solid var(--border)', borderRadius: 10,
        padding: '20px 24px', fontFamily: 'JetBrains Mono, monospace', fontSize: 12.5,
        lineHeight: 2.0, whiteSpace: 'pre', overflowX: 'auto', marginBottom: 28,
        color: '#c9d1d9',
      }}>
        {[
          ['#79c0ff','USER BROWSER'],
          ['#c9d1d9',"User types \"fac\" → debounce 200ms → GET /v1/suggestions/fac?engine=both"],
          ['#c9d1d9','          │'],
          ['#56d364','CDN EDGE CACHE ──► HIT: return cached JSON (L1, TTL=1hr for common prefixes)'],
          ['#c9d1d9','          │ MISS'],
          ['#56d364','LOAD BALANCER (Round Robin across stateless API servers)'],
          ['#c9d1d9','          │'],
          ['#56d364','SUGGESTION API (FastAPI, stateless)'],
          ['#c9d1d9','          │'],
          ['#c9d1d9','    ┌─────┴──────┐'],
          ['#d2a8ff','REDIS CACHE    TRIE STORE (sharded, 4 nodes by prefix range)'],
          ['#c9d1d9','(LRU, TTL=5m)  HIT: instant │ MISS: query trie O(L)'],
          ['#c9d1d9',''],
          ['#e3b341','WRITE PATH (async)'],
          ['#c9d1d9','POST /v1/search → KAFKA → SPARK (1hr) → TRIE BUILDER → cache invalidation'],
          ['#c9d1d9',''],
          ['#c9d1d9','MASTER TRIE NODE'],
          ['#56d364','  ├──► REPLICA 1  (async, seconds lag)'],
          ['#56d364','  ├──► REPLICA 2'],
          ['#56d364','  └──► REPLICA 3'],
          ['#c9d1d9',''],
          ['#e3b341','CONSISTENCY: W=1, R=1, N=3 → Eventual (AP, CAP theorem)'],
          ['#e3b341','SHARDING: Range-based (Trie) | Consistent Hashing (Redis)'],
          ['#e3b341','CACHE: Write-Around | LRU eviction | 3-layer (Browser→CDN→Redis)'],
        ].map(([color, text], i) => (
          <span key={i} style={{ color, display: 'block' }}>{text}</span>
        ))}
      </div>

      {/* NFR table */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Non-Functional Requirements</div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'var(--surface2)' }}>
                {['NFR','Target','How','Status'].map(h => (
                  <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {nfrs.map(([nfr, target, how, status]) => (
                <tr key={nfr} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '9px 14px', fontWeight: 600 }}>{nfr}</td>
                  <td style={{ padding: '9px 14px', fontFamily: 'JetBrains Mono, monospace', color: 'var(--accent)', fontSize: 12 }}>{target}</td>
                  <td style={{ padding: '9px 14px', color: 'var(--muted)', fontSize: 12 }}>{how}</td>
                  <td style={{ padding: '9px 14px', color: 'var(--green)' }}>{status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* API table */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>API Reference</div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'var(--surface2)' }}>
                {['Method','Endpoint','Purpose'].map(h => (
                  <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, textTransform: 'uppercase', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {apis.map(([method, ep, purpose]) => (
                <tr key={ep} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '9px 14px' }}><span style={{ background: 'rgba(91,141,238,0.15)', color: 'var(--accent)', padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700 }}>{method}</span></td>
                  <td style={{ padding: '9px 14px', fontFamily: 'JetBrains Mono, monospace', fontSize: 12, color: '#a5d6ff' }}>{ep}</td>
                  <td style={{ padding: '9px 14px', color: 'var(--muted)' }}>{purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Design choices */}
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Design Choices & Tradeoffs</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {choices.map(([title, desc]) => (
            <div key={title} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: 16 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6, color: 'var(--accent2)' }}>{title}</div>
              <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>{desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
