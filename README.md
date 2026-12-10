# MedSupply

**Live demo:** https://medsupply-h648.onrender.com
> First load may take ~1 minute on the free tier.

**AI-Powered Medicine Supply Intelligence Platform**

> **Simulated Data Notice:** All facility profiles, stock levels, 90-day consumption histories, batch expiry dates, inter-facility travel times, transport capacities, and supplier lead times in this application are **100% simulated** from a fixed deterministic seed (`20261210`) for demonstration and testing purposes. Do not use for clinical or real-world medical procurement decisions.

---

## Feature Mapping

| Core Feature                                 | Engine / Service File(s)                                                                      | API Endpoint(s)                                                                           | UI Page                                                |
| :------------------------------------------- | :-------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------- | :----------------------------------------------------- |
| **1. Predict medicine stockouts**            | [forecast.js](src/engine/forecast.js), [index.js](src/engine/index.js)                        | `GET /api/predictions`                                                                    | **Dashboard** & **Predictions** (`#predictions`)       |
| **2. Flag expiring stock & batch actions**   | [expiry.js](src/engine/expiry.js), [expiryActions.js](src/engine/expiryActions.js)            | `GET /api/inventory`, `GET /api/predictions`                                              | **Inventory** (`#inventory`) & **Expiry** (`#expiry`)  |
| **3. Recommend inter-facility transfers**    | [redistribution.js](src/engine/redistribution.js), [supplyStore.js](src/store/supplyStore.js) | `GET /api/transfers`, `POST /api/transfers/:id/approve`, `POST /api/transfers/:id/reject` | **Dashboard** & **Redistribution** (`#redistribution`) |
| **4. Plan net-gap procurement**              | [procurement.js](src/engine/procurement.js)                                                   | `GET /api/predictions`                                                                    | **Procurement** (`#procurement`)                       |
| **5. Explain every recommendation ("Why?")** | [explainService.js](src/services/explainService.js), [lruCache.js](src/services/lruCache.js)  | `POST /api/explain`                                                                       | **Why?** modal on every recommendation                 |

---

## Architecture & Efficiency

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full module diagram and caching lifecycle.

- **Single-service deployment**: Express (`server.js`) serves the hardened JSON API, `/health` probe (zero engine work), and versioned static assets (`public/`) with gzip compression (`compression`).
- **In-memory engine caching**: `supplyStore` evaluates the pure supply network once at startup and recomputes only on state mutations (`approve`, `reject`, `reset`), emitting `ETag` + `Cache-Control` headers (`304 Not Modified` on conditional GETs).
- **Gemini explainability with bounded LRU+TTL cache**: `POST /api/explain` names the affected facility, cause, and suggested action from engine metrics; when `GEMINI_API_KEY` is configured, it rephrases via Gemini with a `4000ms` timeout, caches results in a bounded LRU+TTL cache, and falls back cleanly to the deterministic template on any error.

---

## How the Engine Works

1. **Demand Forecasting (`src/engine/forecast.js`)**: 30-day linearly weighted moving average + 21-day OLS linear trend adjustment, clamped `>= 0`.
2. **Expiry & Batch Actions (`src/engine/expiry.js`, `src/engine/expiryActions.js`)**: Quarantines expired batches (`daysUntilExpiry <= 0`), runs FEFO consumption simulation, and assigns each at-risk batch an action (`Quarantine & Dispose`, `Transfer`, `Reduce Next Order`, or `Use First`).
3. **Inter-Facility Redistribution (`src/engine/redistribution.js`)**: Enforces donor safety stock retention, arrival strictly before stockout (`travelDays < daysToStockout`), post-transit batch usability before expiry, and route transport capacity limits.
4. **Procurement Planning (`src/engine/procurement.js`)**: Orders only the net coverage gap over `supplierLeadTimeDays + targetCoverageDays`, subtracting usable non-wasted stock and pending recommended transfers.

### Built-in Demo Scenario (Medicine X)

- **Facility A** starts with **5 vials** of Medicine X (~4 days of stock at ~1.26 vials/day).
- **Facility B** starts with **100 vials** (including 55 vials expiring in 18 days, of which 28 would expire unused at Facility B's burn rate).
- MedSupply recommends transferring **13 vials** FEFO from Facility B to Facility A (1-day transit, 25-vial route capacity), preventing Facility A's stockout while preserving Facility B's safety stock.

---

## Local Setup, Linting & Testing

```bash
npm install
npm run lint
npm test
npm start
```

### Environment Variables (`.env.example`)

- `PORT` — HTTP port (default `3000`; set automatically on Render).
- `GEMINI_API_KEY` — Optional; enables Gemini rephrasing in `POST /api/explain`. Never committed or exposed to clients.
- `GEMINI_MODEL` — Optional Gemini model identifier (default `gemini-2.5-flash`).
- `GEMINI_TIMEOUT_MS` — Optional timeout for Gemini calls (default `4000`).
- `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` — API rate limiting thresholds.

---

## Render Deployment

`render.yaml` configures a single Node web service running `npm install` and `npm start` with health checks on `/health`.

---

## Limitations

- **In-memory persistence**: Approved/rejected transfers persist in process memory and reset on service restart or `POST /api/reset`.
- **Single-echelon transfers**: Direct facility-to-facility transfers only (no multi-hop routing or cold-chain volume modeling).
- **Simulated demand**: Consumption histories use a fixed-seed synthetic series rather than live EHR/dispensing feeds.
