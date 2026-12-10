# MedSupply Architecture

MedSupply is a single-service Node.js + Express application serving both a hardened JSON API (`/api/*`, `/health`) and a static, CSP-strict frontend (`public/`).

---

## 1. Module Boundaries

```text
server.js                      ── Loads .env (optional), config, and starts HTTP server
src/
├── constants.js               ── Centralized named constants (forecasting, transport, cache, security)
├── config.js                  ── Environment parsing & safe model identifier validation
├── app.js                     ── Express pipeline: Helmet CSP, gzip compression, /health, limiters, static, errors
├── data/
│   ├── prng.js                ── Mulberry32 deterministic PRNG
│   ├── catalog.js             ── Simulated facilities, 8 medicines, demand profiles, batch specs
│   └── seedData.js            ── Relative-to-today dataset generator (seed 20261210)
├── engine/                    ── Pure, side-effect-free supply intelligence functions
│   ├── forecast.js            ── 30-day WMA + 21-day OLS linear trend
│   ├── expiry.js              ── FEFO batch sorting, expired quarantine, waste simulation
│   ├── expiryActions.js       ── Per-batch actions (quarantine, transfer, reduce order, use first)
│   ├── redistribution.js      ── Safety stock, transit time, usability, & transport capacity checks
│   ├── procurement.js         ── Net gap sizing over supplier lead time + target coverage
│   └── index.js               ── Network evaluator (pre-indexed O(B + F·M) cell lookup)
├── store/
│   └── supplyStore.js         ── In-memory state + cached evaluation invalidated on approve/reject/reset
├── services/
│   ├── lruCache.js            ── Bounded LRU + TTL cache
│   └── explainService.js      ── Facility/cause/action template builder + cached Gemini rephraser
├── middleware/
│   ├── rateLimiter.js         ── express-rate-limit factory
│   ├── validate.js            ── Zod request validation schemas
│   └── errorHandler.js        ── Sanitized JSON errors (no stack traces)
└── routes/
    ├── health.js              ── Tiny GET /health probe (no engine work)
    └── api.js                 ── Conditional GET (ETag / 304) + POST mutations & /explain
```

---

## 2. Caching & Invalidation Lifecycle

1. **Engine Result Caching (`src/store/supplyStore.js`)**:
   - `evaluateSupplyNetwork()` runs once at startup and is cached in memory alongside a monotonic `version` counter.
   - Read requests (`GET /api/inventory`, `/api/predictions`, `/api/transfers`) read the cached snapshot with **zero engine recomputation**.
   - State mutations (`POST /api/transfers/:id/approve`, `/reject`, `/api/reset`) increment `version` and recompute once.
2. **HTTP Conditional Caching (`src/routes/api.js`, `src/app.js`)**:
   - `GET /api/*` emits weak ETags derived from `store.version` (`W/"inv-v<N>"`, `W/"pred-v<N>"`, `W/"txf-v<N>"`) and `Cache-Control: private, max-age=15, must-revalidate`. Matching `If-None-Match` headers return `304 Not Modified`; any mutation changes `version`, immediately invalidating ETags.
   - `public/` JS & CSS assets are served with versioned URLs (`?v=20261210-1`), `ETag`, and `Cache-Control: public, max-age=2592000, immutable`, while `index.html` uses `Cache-Control: no-cache`.
   - `compression()` applies gzip/deflate compression across API and static responses.
3. **Gemini Explanation Cache (`src/services/lruCache.js`, `src/services/explainService.js`)**:
   - Bounded LRU (`128` entries) with `10`-minute TTL keyed by `${version}:${type}:${id}:${model}:${hasKey}`.
   - Enforces a `4000ms` `AbortController` timeout and never blocks initial page rendering.

---

## 3. Security & Accessibility Controls

- **Security**: Helmet CSP (`script-src 'self'`, `style-src 'self'`, zero `'unsafe-inline'`), `20kb` JSON body limit, dual-tier rate limiting (stricter limit on `/api/explain`), Zod input validation, and `x-goog-api-key` header isolation.
- **Accessibility**: Skip-to-content link, semantic landmarks, WCAG AA color contrast (`>= 4.5:1`), toggleable text table alternative for the forecast chart, and native `<dialog>` focus management.
