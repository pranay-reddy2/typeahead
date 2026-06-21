"""
Search Typeahead System - Backend API  v2.1
FastAPI + Redis (Sorted Sets, Lists, Hash)

All config via environment variables — nothing hardcoded.
"""

import os, time, heapq, threading, collections, json
from typing import Optional

from fastapi import FastAPI, Query, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import redis

# ─────────────────────────────────────────────────────────────────────
# CONFIG  — every value from env, with safe defaults
# ─────────────────────────────────────────────────────────────────────

REDIS_HOST        = os.getenv("REDIS_HOST",         "redis")
REDIS_PORT        = int(os.getenv("REDIS_PORT",      "6379"))
ALLOWED_ORIGINS   = os.getenv("ALLOWED_ORIGINS",    "*").split(",")
CACHE_TTL         = int(os.getenv("CACHE_TTL",       "300"))
TREND_TTL         = int(os.getenv("TREND_TTL",       "3600"))
TOP_K             = int(os.getenv("TOP_K",           "10"))
BATCH_SIZE        = int(os.getenv("BATCH_SIZE",      "50"))
APP_VERSION       = os.getenv("APP_VERSION",         "2.1.0")

# ─────────────────────────────────────────────────────────────────────
# FASTAPI APP
# ─────────────────────────────────────────────────────────────────────

app = FastAPI(title="Search Typeahead API", version=APP_VERSION)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────────────────────────────────
# REDIS CONNECTION
# ─────────────────────────────────────────────────────────────────────

def make_redis_client() -> redis.Redis:
    return redis.Redis(
        host=REDIS_HOST,
        port=REDIS_PORT,
        decode_responses=True,
        socket_connect_timeout=3,
        socket_timeout=2,
        retry_on_timeout=True,
    )

try:
    rdb = make_redis_client()
    rdb.ping()
    REDIS_OK = True
    print(f"[REDIS] Connected → {REDIS_HOST}:{REDIS_PORT}")
except Exception as e:
    rdb = None
    REDIS_OK = False
    print(f"[REDIS] Unavailable ({e}) — using in-memory fallback")


# ─────────────────────────────────────────────────────────────────────
# TRIE  (in-memory, source of truth)
# ─────────────────────────────────────────────────────────────────────

class TrieNode:
    __slots__ = ("children", "top_k")
    def __init__(self):
        self.children: dict[str, "TrieNode"] = {}
        self.top_k:    list[tuple[float, str]] = []   # min-heap (score, query)


class Trie:
    """
    Prefix tree. Pre-computes top-k at every ancestor node on insert.
    Lookup: O(L)  |  Insert: O(L × k)  |  k = TOP_K from env
    """
    def __init__(self, k: int = TOP_K):
        self.root  = TrieNode()
        self.k     = k
        self._lock = threading.RLock()

    def insert(self, query: str, score: float):
        with self._lock:
            node = self.root
            for ch in query.lower():
                node = node.children.setdefault(ch, TrieNode())
                self._update(node, score, query)

    def _update(self, node: TrieNode, score: float, query: str):
        for i, (s, q) in enumerate(node.top_k):
            if q == query:
                if score > s:
                    node.top_k[i] = (score, query)
                    heapq.heapify(node.top_k)
                return
        if len(node.top_k) < self.k:
            heapq.heappush(node.top_k, (score, query))
        elif score > node.top_k[0][0]:
            heapq.heapreplace(node.top_k, (score, query))

    def search(self, prefix: str) -> list[dict]:
        node = self.root
        for ch in prefix.lower():
            if ch not in node.children:
                return []
            node = node.children[ch]
        return [
            {"query": q, "score": round(s, 4), "source": "trie"}
            for s, q in sorted(node.top_k, key=lambda x: -x[0])
        ]

    def size(self) -> int:
        def _count(n): return 1 + sum(_count(c) for c in n.children.values())
        return _count(self.root)


# ─────────────────────────────────────────────────────────────────────
# HASHMAP ENGINE  (in-memory, mirrors Trie)
# ─────────────────────────────────────────────────────────────────────

class HashmapEngine:
    """
    prefix → sorted [(score, query)] list.
    O(1) lookup. More storage than Trie (no shared prefix nodes).
    k = TOP_K from env.
    """
    def __init__(self, k: int = TOP_K):
        self.k     = k
        self.store: dict[str, list[tuple[float, str]]] = {}
        self._lock = threading.RLock()

    def insert(self, query: str, score: float):
        with self._lock:
            q = query.lower()
            for i in range(1, len(q) + 1):
                pfx      = q[:i]
                existing = [(s, w) for s, w in self.store.get(pfx, []) if w != q]
                existing.append((score, q))
                existing.sort(key=lambda x: -x[0])
                self.store[pfx] = existing[: self.k]

    def search(self, prefix: str) -> list[dict]:
        return [
            {"query": q, "score": round(s, 4), "source": "hashmap"}
            for s, q in self.store.get(prefix.lower(), [])
        ]

    def size(self) -> int:
        return len(self.store)


# ─────────────────────────────────────────────────────────────────────
# REDIS CACHE  (L2 — wraps real Redis Sorted Sets)
# ─────────────────────────────────────────────────────────────────────

class RedisCache:
    """
    Key schema:
      suggest:{engine}:{prefix}  ZADD score member   TTL = CACHE_TTL
      trending:global            ZADD score member   TTL = TREND_TTL

    Falls back to in-memory dict if Redis is down.
    All TTLs read from env at runtime.
    """
    def __init__(self):
        self.hits   = 0
        self.misses = 0
        self._mem:  dict[str, tuple] = {}
        self._lock  = threading.Lock()

    # ── suggestions ────────────────────────────────────────────────

    def get_suggestions(self, engine: str, prefix: str) -> list[dict] | None:
        key = f"suggest:{engine}:{prefix}"
        if REDIS_OK:
            try:
                raw = rdb.zrevrange(key, 0, TOP_K - 1, withscores=True)
                if raw:
                    self.hits += 1
                    return [{"query": q, "score": round(s, 4), "source": engine}
                            for q, s in raw]
                self.misses += 1
                return None
            except Exception:
                pass
        return self._mem_get(key)

    def set_suggestions(self, engine: str, prefix: str, results: list[dict]):
        key = f"suggest:{engine}:{prefix}"
        if REDIS_OK and results:
            try:
                pipe = rdb.pipeline()
                pipe.delete(key)
                for r in results:
                    pipe.zadd(key, {r["query"]: r["score"]})
                pipe.expire(key, CACHE_TTL)
                pipe.execute()
                return
            except Exception:
                pass
        self._mem_set(key, results, CACHE_TTL)

    def invalidate_prefix(self, query: str) -> int:
        cleared = 0
        q = query.lower()
        if REDIS_OK:
            try:
                for i in range(1, len(q) + 1):
                    for eng in ("trie", "hashmap", "both"):
                        cleared += rdb.delete(f"suggest:{eng}:{q[:i]}")
                return cleared
            except Exception:
                pass
        with self._lock:
            for k in [k for k in self._mem if k.startswith("suggest:")]:
                del self._mem[k]; cleared += 1
        return cleared

    # ── trending ───────────────────────────────────────────────────

    def get_trending(self, limit: int) -> list[dict] | None:
        if REDIS_OK:
            try:
                raw = rdb.zrevrange("trending:global", 0, limit - 1, withscores=True)
                if raw:
                    self.hits += 1
                    return [{"query": q, "count": int(s),
                             "score": round(s / 1000, 4)} for q, s in raw]
                self.misses += 1
                return None
            except Exception:
                pass
        # In-memory fallback stores a {query: count} dict, not a list — convert
        # to the same shape the Redis path returns so callers never see the difference.
        entry = self._mem_get("trending:global")
        if not entry:
            return None
        sorted_items = sorted(entry.items(), key=lambda kv: -kv[1])
        return [{"query": q, "count": int(c), "score": round(c / 1000, 4)}
                for q, c in sorted_items]

    def record_trending(self, query: str, increment: float = 1.0):
        """Atomic ZINCRBY — no race conditions."""
        if REDIS_OK:
            try:
                rdb.zincrby("trending:global", increment, query.lower())
                rdb.expire("trending:global", TREND_TTL)
                return
            except Exception:
                pass
        with self._lock:
            data, exp = self._mem.get("trending:global", ({}, 0))
            data[query] = data.get(query, 0) + increment
            self._mem["trending:global"] = (data, time.time() + TREND_TTL)

    def invalidate_trending(self):
        if REDIS_OK:
            try: rdb.delete("trending:global"); return
            except Exception: pass
        self._mem.pop("trending:global", None)

    # ── stats ──────────────────────────────────────────────────────

    def stats(self) -> dict:
        total = self.hits + self.misses
        mem_info = {}
        if REDIS_OK:
            try:
                info = rdb.info("memory")
                mem_info = {
                    "used_memory_mb": round(info.get("used_memory", 0) / 1024 / 1024, 2),
                    "peak_memory_mb": round(info.get("used_memory_peak", 0) / 1024 / 1024, 2),
                }
            except Exception:
                pass
        return {
            "backend":  "redis" if REDIS_OK else "in-memory-fallback",
            "hits":     self.hits,
            "misses":   self.misses,
            "hit_rate": round(self.hits / total, 4) if total > 0 else 0,
            "ttl_suggestions_s": CACHE_TTL,
            "ttl_trending_s":    TREND_TTL,
            **mem_info,
        }

    # ── in-memory fallback ─────────────────────────────────────────

    def _mem_get(self, key: str):
        with self._lock:
            entry = self._mem.get(key)
            if entry and time.time() < entry[1]:
                self.hits += 1
                return entry[0]
            self.misses += 1
            return None

    def _mem_set(self, key: str, value, ttl: int):
        with self._lock:
            self._mem[key] = (value, time.time() + ttl)


# ─────────────────────────────────────────────────────────────────────
# SEARCH EVENT BUFFER  (Redis List — persistent queue)
# ─────────────────────────────────────────────────────────────────────

BUFFER_KEY = "search:events"

class SearchEventBuffer:
    """
    LPUSH events to Redis List on every search submit.
    Flush: LRANGE 0 -1, DEL, aggregate counts, update engines + scores.
    BATCH_SIZE read from env. Falls back to in-memory list.
    """
    def __init__(self):
        self.flush_count   = 0
        self.total_flushed = 0
        self._lock         = threading.Lock()
        self._mem_buf:     list[dict] = []

    def add(self, query: str, user_id: str) -> bool:
        event = json.dumps({"query": query.lower().strip(),
                            "user_id": user_id, "ts": time.time()})
        if REDIS_OK:
            try:
                length = rdb.lpush(BUFFER_KEY, event)
                return length >= BATCH_SIZE
            except Exception:
                pass
        with self._lock:
            self._mem_buf.append(json.loads(event))
            return len(self._mem_buf) >= BATCH_SIZE

    def flush(self) -> dict:
        events = []
        if REDIS_OK:
            try:
                pipe = rdb.pipeline()
                pipe.lrange(BUFFER_KEY, 0, -1)
                pipe.delete(BUFFER_KEY)
                raw, _ = pipe.execute()
                events = [json.loads(e) for e in raw]
            except Exception:
                pass
        if not events:
            with self._lock:
                events = self._mem_buf[:]
                self._mem_buf.clear()
        if not events:
            return {"flushed": 0, "unique_queries": 0,
                    "updated": [], "flush_number": self.flush_count}

        counts  = collections.Counter(e["query"] for e in events)
        updated = []
        for query, count in counts.items():
            current   = QUERY_SCORES.get(query, 0.0)
            new_score = current + count * 0.1
            QUERY_SCORES[query] = new_score
            trie_engine.insert(query, new_score)
            hashmap_engine.insert(query, new_score)
            if REDIS_OK:
                try: rdb.hset("query:scores", query, new_score)
                except Exception: pass
            updated.append(query)

        with self._lock:
            self.flush_count   += 1
            self.total_flushed += len(events)

        return {"flushed": len(events), "unique_queries": len(counts),
                "updated": updated[:10], "flush_number": self.flush_count}

    def stats(self) -> dict:
        buf_size = 0
        if REDIS_OK:
            try: buf_size = rdb.llen(BUFFER_KEY)
            except Exception: pass
        else:
            with self._lock:
                buf_size = len(self._mem_buf)
        return {"buffer_size": buf_size, "batch_size": BATCH_SIZE,
                "total_flushes": self.flush_count,
                "total_flushed": self.total_flushed,
                "storage": "redis-list" if REDIS_OK else "in-memory"}


# ─────────────────────────────────────────────────────────────────────
# INIT ENGINES
# ─────────────────────────────────────────────────────────────────────

trie_engine    = Trie(k=TOP_K)
hashmap_engine = HashmapEngine(k=TOP_K)
redis_cache    = RedisCache()
event_buffer   = SearchEventBuffer()
QUERY_SCORES: dict[str, float] = {}

SEED_DATA = [
    ("google", 9.5), ("youtube", 9.4), ("facebook", 9.2), ("gmail", 9.1),
    ("amazon", 9.0), ("instagram", 8.8), ("twitter", 8.6), ("netflix", 8.5),
    ("github", 8.3), ("stackoverflow", 8.1), ("chatgpt", 8.9), ("openai", 8.7),
    ("flipkart", 8.4), ("amazon prime", 8.2), ("myntra", 7.8), ("meesho", 7.5),
    ("youtube music", 8.0), ("spotify", 7.9), ("hotstar", 7.7), ("prime video", 7.6),
    ("google maps", 8.6), ("zomato", 7.8), ("swiggy", 7.7), ("uber", 7.5),
    ("bbc news", 7.3), ("times of india", 7.2), ("ndtv", 7.1),
    ("python tutorial", 7.5), ("javascript", 7.4), ("react js", 7.3),
    ("node js", 7.1), ("fastapi", 6.9), ("docker tutorial", 6.8),
    ("git commands", 6.7), ("sql tutorial", 6.6), ("typescript", 6.5),
    ("face cream", 7.0), ("yoga poses", 6.8), ("protein diet", 6.5),
    ("zerodha", 7.2), ("groww", 7.0), ("stock market", 6.9),
    ("ipl 2025", 8.0), ("cricket score", 7.8), ("nba highlights", 6.5),
    ("flight booking", 7.3), ("hotel booking", 7.1), ("visa application", 6.8),
    ("coursera", 6.9), ("udemy", 6.8), ("khan academy", 6.6),
    ("world cup 2026", 9.1), ("ipl final", 8.9), ("budget 2025", 8.7),
]

TRENDING_SEED = {
    "ipl final": 470, "world cup 2026": 380, "chatgpt": 350,
    "budget 2025": 290, "ipl 2025": 240, "cricket score": 180,
    "netflix": 150, "github": 120,
}

def seed():
    # Load persisted scores from Redis if available
    if REDIS_OK:
        try:
            saved = rdb.hgetall("query:scores")
            for q, s in saved.items():
                QUERY_SCORES[q] = float(s)
                trie_engine.insert(q, float(s))
                hashmap_engine.insert(q, float(s))
            if saved:
                print(f"[SEED] Loaded {len(saved)} queries from Redis")
        except Exception:
            pass

    # Seed base data (insert is idempotent — never lowers a score)
    for query, score in SEED_DATA:
        if query not in QUERY_SCORES:
            QUERY_SCORES[query] = score
        trie_engine.insert(query, QUERY_SCORES[query])
        hashmap_engine.insert(query, QUERY_SCORES[query])

    # Seed trending only on first run (when key doesn't exist yet)
    if REDIS_OK:
        try:
            if not rdb.exists("trending:global"):
                rdb.zadd("trending:global", TRENDING_SEED)
                rdb.expire("trending:global", TREND_TTL)
        except Exception:
            pass

    print(f"[SEED] {len(QUERY_SCORES)} queries | "
          f"Trie nodes: {trie_engine.size()} | "
          f"Hashmap keys: {hashmap_engine.size()} | "
          f"TOP_K={TOP_K} | CACHE_TTL={CACHE_TTL}s | BATCH_SIZE={BATCH_SIZE}")

seed()


# ─────────────────────────────────────────────────────────────────────
# PYDANTIC MODELS
# ─────────────────────────────────────────────────────────────────────

class SearchEvent(BaseModel):
    query:   str
    user_id: Optional[str] = "anon"


# ─────────────────────────────────────────────────────────────────────
# ROUTES
# ─────────────────────────────────────────────────────────────────────

@app.get("/")
def root():
    return {
        "service": "Search Typeahead API",
        "version": APP_VERSION,
        "redis":   "connected" if REDIS_OK else "fallback (in-memory)",
        "config": {
            "top_k":      TOP_K,
            "cache_ttl":  CACHE_TTL,
            "trend_ttl":  TREND_TTL,
            "batch_size": BATCH_SIZE,
        },
        "endpoints": [
            "GET  /v1/suggestions/{prefix}?engine=trie|hashmap|both&limit=10",
            "GET  /v1/trending?limit=10",
            "POST /v1/search",
            "POST /v1/batch/flush",
            "GET  /v1/benchmark/{prefix}?iterations=200",
            "GET  /v1/stats",
            "GET  /docs",
        ],
    }


@app.get("/v1/suggestions/{prefix}")
def get_suggestions(
    prefix: str,
    engine: str = Query(default="both", enum=["trie", "hashmap", "both"]),
    limit:  int = Query(default=TOP_K, ge=1, le=20),
):
    """
    Core typeahead endpoint.
    Read path: Redis ZREVRANGE → Trie/Hashmap → Redis ZADD + EXPIRE.
    """
    prefix = prefix.lower().strip()
    if not prefix:
        return {"prefix": prefix, "suggestions": [], "cached": False}

    cached = redis_cache.get_suggestions(engine, prefix)
    if cached:
        return {"prefix": prefix, "suggestions": cached[:limit],
                "cached": True, "engine": engine}

    if engine == "trie":
        results = trie_engine.search(prefix)[:limit]
    elif engine == "hashmap":
        results = hashmap_engine.search(prefix)[:limit]
    else:
        trie_r  = {r["query"]: r for r in trie_engine.search(prefix)}
        hash_r  = {r["query"]: r for r in hashmap_engine.search(prefix)}
        merged  = {**trie_r, **hash_r}
        results = sorted(merged.values(), key=lambda x: -x["score"])[:limit]

    redis_cache.set_suggestions(engine, prefix, results)
    return {"prefix": prefix, "suggestions": results,
            "cached": False, "engine": engine}


@app.get("/v1/trending")
def get_trending(limit: int = Query(default=TOP_K, ge=1, le=50)):
    """Trending via Redis ZREVRANGE on 'trending:global'. Scored by ZINCRBY."""
    results = redis_cache.get_trending(limit)
    return {
        "trending": (results or [])[:limit],
        "cached":   bool(results),
        "storage":  "redis-zset" if REDIS_OK else "fallback",
    }


@app.post("/v1/search")
def submit_search(event: SearchEvent, background_tasks: BackgroundTasks):
    """
    1. Redis ZINCRBY trending:global
    2. Redis LPUSH search:events
    3. Invalidate suggest:* cache keys for the query's prefixes (NOT trending)
    4. Auto-flush buffer when BATCH_SIZE reached
    """
    query = event.query.lower().strip()
    if not query:
        return {"status": "ignored"}

    redis_cache.record_trending(query)
    should_flush = event_buffer.add(query, event.user_id or "anon")
    if should_flush:
        background_tasks.add_task(_do_flush)

    cleared = redis_cache.invalidate_prefix(query)

    return {
        "status":          "logged",
        "query":           query,
        "buffer_size":     event_buffer.stats()["buffer_size"],
        "cache_cleared":   cleared,
        "flush_triggered": should_flush,
    }


def _do_flush():
    result = event_buffer.flush()
    print(f"[BATCH] flush #{result['flush_number']} — "
          f"{result['flushed']} events | {result['unique_queries']} queries")


@app.post("/v1/batch/flush")
def manual_flush():
    """Manually trigger batch aggregation (for demo/testing)."""
    return {"status": "flushed", **event_buffer.flush()}


@app.get("/v1/benchmark/{prefix}")
def benchmark(
    prefix:     str,
    iterations: int = Query(default=200, ge=10, le=1000),
):
    """
    Latency benchmark: Trie vs Hashmap vs Redis round-trip.
    Same /v1/suggestions API, three data paths measured.
    """
    prefix = prefix.lower().strip()

    def measure(fn, n: int) -> dict:
        lats = []
        for _ in range(n):
            t0 = time.perf_counter()
            fn(prefix)
            lats.append((time.perf_counter() - t0) * 1000)
        lats.sort()
        return {
            "avg_ms": round(sum(lats) / n, 4),
            "p50_ms": round(lats[n // 2], 4),
            "p99_ms": round(lats[int(n * 0.99)], 4),
            "min_ms": round(lats[0], 4),
            "max_ms": round(lats[-1], 4),
        }

    trie_stats = measure(trie_engine.search, iterations)
    hash_stats = measure(hashmap_engine.search, iterations)

    redis_stats = None
    if REDIS_OK:
        def _redis_get(p):
            rdb.zrevrange(f"suggest:both:{p}", 0, TOP_K - 1, withscores=True)
        redis_stats = measure(_redis_get, min(iterations, 200))

    return {
        "prefix":     prefix,
        "iterations": iterations,
        "top_k":      TOP_K,
        "trie":       {**trie_stats, "nodes": trie_engine.size()},
        "hashmap":    {**hash_stats, "keys":  hashmap_engine.size()},
        "redis":      redis_stats,
        "winner":     "hashmap" if hash_stats["avg_ms"] < trie_stats["avg_ms"] else "trie",
        "cache":      redis_cache.stats(),
    }


@app.get("/v1/stats")
def get_stats():
    """System health: Redis info, cache stats, buffer, engine sizes."""
    redis_info: dict = {"status": "connected" if REDIS_OK else "fallback"}
    if REDIS_OK:
        try:
            info = rdb.info()
            redis_info.update({
                "version":           info.get("redis_version"),
                "connected_clients": info.get("connected_clients"),
                "used_memory_mb":    round(info.get("used_memory", 0) / 1024 / 1024, 2),
                "total_commands":    info.get("total_commands_processed"),
                "uptime_seconds":    info.get("uptime_in_seconds"),
                "keyspace":          rdb.info("keyspace"),
            })
        except Exception as e:
            redis_info["error"] = str(e)

    return {
        "redis":   redis_info,
        "cache":   redis_cache.stats(),
        "buffer":  event_buffer.stats(),
        "engines": {
            "trie_nodes":      trie_engine.size(),
            "hashmap_keys":    hashmap_engine.size(),
            "indexed_queries": len(QUERY_SCORES),
        },
        "config": {
            "top_k":      TOP_K,
            "cache_ttl":  CACHE_TTL,
            "trend_ttl":  TREND_TTL,
            "batch_size": BATCH_SIZE,
            "redis_host": REDIS_HOST,
            "redis_port": REDIS_PORT,
        },
    }