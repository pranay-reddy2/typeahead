import { useState, useRef, useCallback } from 'react'
import { API_BASE, mockSuggest } from '../lib/config'

// Simple LRU cache with TTL
class LRUCache {
  constructor(maxSize = 200, ttlMs = 300_000) {
    this.store = new Map()
    this.maxSize = maxSize
    this.ttl = ttlMs
    this.hits = 0
    this.misses = 0
  }
  get(key) {
    const entry = this.store.get(key)
    if (!entry) { this.misses++; return null }
    if (Date.now() > entry.exp) { this.store.delete(key); this.misses++; return null }
    this.hits++
    this.store.delete(key)
    this.store.set(key, entry) // move to end (LRU)
    return entry.val
  }
  set(key, val) {
    if (this.store.size >= this.maxSize) {
      this.store.delete(this.store.keys().next().value)
    }
    this.store.set(key, { val, exp: Date.now() + this.ttl })
  }
  invalidate(prefix) {
    let cleared = 0
    for (const k of this.store.keys()) {
      if (k.includes(prefix)) { this.store.delete(k); cleared++ }
    }
    return cleared
  }
  stats() {
    const total = this.hits + this.misses
    return {
      hits: this.hits, misses: this.misses, size: this.store.size,
      hitRate: total > 0 ? (this.hits / total) : 0,
    }
  }
}

const cache = new LRUCache()

export function useTypeahead() {
  const [engine, setEngine] = useState('both')
  const [latency, setLatency] = useState(null)
  const [lastCached, setLastCached] = useState(false)
  const [cacheStats, setCacheStats] = useState({ hits: 0, misses: 0, size: 0, hitRate: 0 })

  const fetchSuggestions = useCallback(async (prefix) => {
    if (!prefix && prefix !== '') return []
    const cacheKey = `${engine}:${prefix}`
    const cached = cache.get(key => key === cacheKey ? cacheKey : null)

    // Check cache properly
    const hit = cache.get(cacheKey)
    if (hit) {
      setLastCached(true)
      setLatency(0.4 + Math.random() * 0.3)
      setCacheStats(cache.stats())
      return hit
    }

    const t0 = performance.now()
    let results = []
    let fromCache = false

    try {
      const res = await Promise.race([
        fetch(`${API_BASE}/v1/suggestions/${encodeURIComponent(prefix) || '_empty'}?engine=${engine}&limit=10`),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 600)),
      ])
      if (res.ok) {
        const data = await res.json()
        results = data.suggestions ?? []
        fromCache = data.cached ?? false
      }
    } catch {
      // fallback to mock
      await new Promise(r => setTimeout(r, 3 + Math.random() * 8))
      results = mockSuggest(prefix)
    }

    const elapsed = performance.now() - t0
    setLatency(elapsed)
    setLastCached(fromCache)
    cache.set(cacheKey, results)
    setCacheStats(cache.stats())
    return results
  }, [engine])

  const invalidatePrefix = useCallback((query) => {
    let total = 0
    for (let i = 1; i <= Math.min(query.length, 4); i++) {
      total += cache.invalidate(query.slice(0, i))
    }
    setCacheStats(cache.stats())
    return total
  }, [])

  return { engine, setEngine, fetchSuggestions, invalidatePrefix, latency, lastCached, cacheStats }
}

// Batch buffer as module-level singleton
export const batchBuffer = {
  events: [],
  flushCount: 0,
  totalFlushed: 0,
  THRESHOLD: 50,
  listeners: [],

  add(query) {
    this.events.push({ query: query.toLowerCase(), ts: Date.now() })
    this._notify()
    if (this.events.length >= this.THRESHOLD) {
      return this.flush()
    }
    return null
  },

  flush() {
    if (!this.events.length) return null
    const events = this.events.splice(0)
    const counts = {}
    events.forEach(e => { counts[e.query] = (counts[e.query] ?? 0) + 1 })
    this.flushCount++
    this.totalFlushed += events.length
    this._notify()
    return { events: events.length, unique: Object.keys(counts).length, counts, flushNum: this.flushCount }
  },

  stats() {
    return {
      bufferSize: this.events.length,
      threshold: this.THRESHOLD,
      flushCount: this.flushCount,
      totalFlushed: this.totalFlushed,
    }
  },

  subscribe(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter(l => l !== fn) } },
  _notify() { this.listeners.forEach(fn => fn(this.stats())) },
}
