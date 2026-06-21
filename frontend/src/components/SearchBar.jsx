import { useState, useRef, useEffect, useCallback } from 'react'
import { Search, X, TrendingUp } from 'lucide-react'
import { getIcon } from '../lib/config'

function highlight(text, prefix) {
  if (!prefix) return <span>{text}</span>
  const i = text.toLowerCase().indexOf(prefix.toLowerCase())
  if (i === -1) return <span>{text}</span>
  return (
    <span>
      {text.slice(0, i)}
      <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{text.slice(i, i + prefix.length)}</span>
      {text.slice(i + prefix.length)}
    </span>
  )
}

export default function SearchBar({ onSuggest, onSubmit, engine, onEngineChange, trending }) {
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selectedIdx, setSelectedIdx] = useState(-1)
  const [cached, setCached] = useState(false)
  const debounceRef = useRef(null)
  const inputRef = useRef(null)
  const dropRef = useRef(null)

  const runSearch = useCallback(async (q) => {
    setLoading(true)
    const results = await onSuggest(q)
    setSuggestions(results)
    setLoading(false)
    setOpen(true)
    setSelectedIdx(-1)
  }, [onSuggest])

  const handleInput = (e) => {
    const q = e.target.value
    setQuery(q)
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => runSearch(q), 200)
  }

  const handleFocus = () => {
    if (query === '') {
      setOpen(true)
      setSuggestions([])
    } else {
      runSearch(query)
    }
  }

  const select = (q) => {
    setQuery(q)
    setOpen(false)
    onSubmit(q)
  }

  const clear = () => {
    setQuery('')
    setSuggestions([])
    setOpen(false)
    inputRef.current?.focus()
  }

  const handleKey = (e) => {
    if (!open) return
    const items = suggestions.length ? suggestions : []
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const next = Math.min(selectedIdx + 1, items.length - 1)
      setSelectedIdx(next)
      if (items[next]) setQuery(items[next].query)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIdx(Math.max(selectedIdx - 1, -1))
    } else if (e.key === 'Enter') {
      setOpen(false)
      onSubmit(query)
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  useEffect(() => {
    const handler = (e) => {
      if (!dropRef.current?.contains(e.target) && !inputRef.current?.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const showTrending = open && query === '' && trending.length > 0
  const showSuggestions = open && query !== '' && suggestions.length > 0
  const showEmpty = open && query !== '' && !loading && suggestions.length === 0

  return (
    <div style={{ position: 'relative', width: '100%', maxWidth: 640, margin: '0 auto' }}>
      {/* Input row */}
      <div className="search-box" style={{
        display: 'flex', alignItems: 'center', gap: 10,
        background: 'var(--surface)', border: '1.5px solid var(--border)',
        borderRadius: 14, padding: '0 14px',
        boxShadow: open ? '0 0 0 3px rgba(91,141,238,0.14)' : 'none',
        borderColor: open ? 'var(--accent)' : 'var(--border)',
        transition: 'all 0.2s',
      }}>
        <Search size={18} color="var(--muted)" style={{ flexShrink: 0 }} />
        <input
          ref={inputRef}
          value={query}
          onChange={handleInput}
          onFocus={handleFocus}
          onKeyDown={handleKey}
          placeholder="Search anything..."
          autoComplete="off"
          spellCheck={false}
          style={{
            flex: 1, background: 'none', border: 'none', outline: 'none',
            padding: '15px 0', fontSize: 16, color: 'var(--text)',
            fontFamily: 'Inter, sans-serif',
          }}
        />
        {loading && (
          <div style={{ width: 16, height: 16, border: '2px solid var(--border)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 0.6s linear infinite', flexShrink: 0 }} />
        )}
        {query && !loading && (
          <button onClick={clear} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)', display: 'flex', padding: 4 }}>
            <X size={16} />
          </button>
        )}
        {/* Engine toggle */}
        <div style={{ display: 'flex', gap: 3, background: 'var(--bg)', borderRadius: 8, padding: 3, flexShrink: 0 }}>
          {['both', 'trie', 'hashmap'].map(e => (
            <button key={e} onClick={() => onEngineChange(e)} style={{
              padding: '3px 10px', borderRadius: 6, border: 'none',
              background: engine === e ? 'var(--accent)' : 'none',
              color: engine === e ? '#fff' : 'var(--muted)',
              fontSize: 11, fontWeight: 700, cursor: 'pointer',
              textTransform: 'uppercase', letterSpacing: '0.05em',
              transition: 'all 0.15s', fontFamily: 'Inter, sans-serif',
            }}>
              {e}
            </button>
          ))}
        </div>
      </div>

      {/* Dropdown */}
      {(showTrending || showSuggestions || showEmpty) && (
        <div ref={dropRef} style={{
          position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0,
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 12, overflow: 'hidden', zIndex: 100,
          boxShadow: '0 16px 48px rgba(0,0,0,0.5)',
        }}>
          {/* Header */}
          <div style={{
            padding: '7px 16px', fontSize: 11, textTransform: 'uppercase',
            letterSpacing: '0.1em', color: 'var(--muted)',
            background: 'var(--surface2)', borderBottom: '1px solid var(--border)',
            display: 'flex', justifyContent: 'space-between',
          }}>
            <span>{showTrending ? '🔥 Trending now' : `Suggestions for "${query}"`}</span>
            <span>{showSuggestions ? `${suggestions.length} results` : ''}</span>
          </div>

          {/* Trending */}
          {showTrending && trending.slice(0, 6).map((t, i) => (
            <div key={t.query} onClick={() => select(t.query)} style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 16px', cursor: 'pointer',
              transition: 'background 0.1s',
            }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(91,141,238,0.08)'}
              onMouseLeave={e => e.currentTarget.style.background = 'none'}
            >
              <TrendingUp size={14} color="var(--yellow)" />
              <span style={{ flex: 1, fontSize: 14 }}>{t.query}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{t.count} searches</span>
            </div>
          ))}

          {/* Suggestions */}
          {showSuggestions && suggestions.map((s, i) => (
            <div key={s.query} onClick={() => select(s.query)} style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 16px', cursor: 'pointer',
              background: selectedIdx === i ? 'rgba(91,141,238,0.1)' : 'none',
              transition: 'background 0.1s',
            }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(91,141,238,0.08)'}
              onMouseLeave={e => e.currentTarget.style.background = selectedIdx === i ? 'rgba(91,141,238,0.1)' : 'none'}
            >
              <span style={{ width: 20, textAlign: 'center', fontSize: 15 }}>{getIcon(s.query)}</span>
              <span style={{ flex: 1, fontSize: 14 }}>{highlight(s.query, query)}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'JetBrains Mono, monospace' }}>
                {Number(s.score).toFixed(2)}
              </span>
            </div>
          ))}

          {/* Empty */}
          {showEmpty && (
            <div style={{ padding: '16px', fontSize: 14, color: 'var(--muted)', textAlign: 'center' }}>
              No suggestions for "{query}"
            </div>
          )}

          {/* Footer */}
          <div style={{
            padding: '6px 16px', fontSize: 11, color: 'var(--muted)',
            borderTop: '1px solid var(--border)',
            display: 'flex', justifyContent: 'space-between',
          }}>
            <span>engine: {engine}</span>
            <span style={{ display: 'flex', gap: 12 }}>
              <span>↑↓ navigate</span>
              <span>↵ select</span>
              <span>esc close</span>
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
