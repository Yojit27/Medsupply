# MedSupply


**Live demo:** https://medsupply-h648.onrender.com
> First load may take ~1 minute on the free tier.

**AI-Powered Medicine Supply Intelligence Platform**

> **Simulated Data Notice:** All facility profiles, stock levels, 90-day consumption histories, batch expiry dates, inter-facility travel times, and supplier lead times in this application are **100% simulated** from a fixed deterministic seed for demonstration and testing purposes. Do not use for clinical or real-world medical procurement decisions.

---

## Architecture

MedSupply runs as a single Node.js + Express service (`server.js`) serving both a hardened JSON API (`/api/*`, `/health`) and a static, CSP-strict, WCAG AA–accessible frontend (`public/`).

```text
Browser (public/)
  ├── index.html, styles.css (no inline scripts/styles)
  └── js/ (api.js, charts.js, views.js, main.js)
        │  fetch /api/*
        ▼
Express App (src/app.js)
  ├── Security: Helmet (strict CSP), 20kb JSON body limit, express-rate-limit, Zod validation
  ├── GET /health
  └── /api/* (src/routes/api.js)
        ├── Supply Store (src/store/supplyStore.js) ──► Seed Generator (src/data/seedData.js)
        ├── Pure Intelligence Engine (src/engine/)
        │     ├── forecast.js       (30d Weighted Moving Average + 21d linear trend)
        │     ├── expiry.js         (FEFO classification & day-by-day waste simulation)
        │     ├── redistribution.js (Donor safety stock, transit & usability checks)
        │     └── procurement.js    (Net lead-time coverage gap sizing)
        └── Explainability Service (src/services/explainService.js)
              └── Deterministic engine template + optional Gemini rephrasing with fallback
```

---

## How the Engine Works

All modules in `src/engine/` are pure functions taking explicit data and a reference timestamp (`now`):

1. **Demand Forecasting (`src/engine/forecast.js`)**: Computes a 30-day linearly weighted moving average (recent days weighted higher) plus a 21-day ordinary least-squares trend adjustment, clamped `>= 0`.
2. **Expiry-Aware FEFO Simulation (`src/engine/expiry.js`)**: Quarantines batches whose expiry date is on or before today (`daysUntilExpiry <= 0`), sorts usable batches earliest-expiry-first (**FEFO**), and simulates day-by-day consumption to compute **effective days to stockout**, **units expiring unused**, and a 14-day projection trajectory.
3. **Inter-Facility Redistribution (`src/engine/redistribution.js`)**: Matches at-risk recipient facilities with surplus donors while enforcing three invariants:
   - Donor retains at least its required safety stock (`ceil(dailyDemand * safetyDays)`).
   - Transit time is strictly shorter than recipient days to stockout (`travelDays < daysToStockout`).
   - Donated FEFO batches remain usable after transit and can be consumed by the recipient before expiry.
4. **Procurement Planning (`src/engine/procurement.js`)**: Orders only the net coverage gap over `supplierLeadTimeDays + targetCoverageDays`, subtracting usable non-wasted stock and pending recommended transfers.

### Built-in Demo Scenario (Medicine X)
- **Facility A** starts with **5 vials** of Medicine X (~4.0 days of stock at ~1.25 vials/day).
- **Facility B** starts with **100 vials** (including 55 vials expiring in 18 days, of which ~28 would expire unused at Facility B's burn rate).
- MedSupply recommends transferring FEFO vials from Facility B to Facility A (1-day transit), preventing Facility A's stockout and reducing expiry waste at Facility B.

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service readiness check (`{ status: "ok", simulated: true }`). |
| `GET` | `/api/inventory` | Facilities, medicines, batch-level FEFO breakdown, and KPIs. |
| `GET` | `/api/predictions` | Per-(facility, medicine) WMA/trend forecasts, 14-day series, and procurement plan. |
| `GET` | `/api/transfers` | Active recommended transfers and approved/rejected decision history. |
| `POST` | `/api/transfers/:id/approve` | Executes FEFO batch transfer in memory and recomputes stock & forecasts. |
| `POST` | `/api/transfers/:id/reject` | Marks a recommended transfer rejected until simulation reset. |
| `POST` | `/api/reset` | Resets all inventory, transfers, and forecasts back to the fixed seed. |
| `POST` | `/api/explain` | Body `{ type, id }`. Returns plain-English explanation from engine metrics; uses `GEMINI_API_KEY` to rephrase when configured and falls back to the template on any error. |

---

## Local Setup & Testing

```bash
npm install
npm start
```

Run the automated test suite (`node --test` + `supertest`):

```bash
npm test
```

### Environment Variables (`.env.example`)
- `PORT` — HTTP port (default `3000`; set automatically on Render).
- `GEMINI_API_KEY` — Optional; enables Gemini natural-language rephrasing in `POST /api/explain`. Never committed or exposed to clients.
- `GEMINI_MODEL` — Optional Gemini model name (default `gemini-2.5-flash`).
- `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` — API rate limiting thresholds.

---

## Render Deployment

`render.yaml` configures a single Node web service running `npm install` and `npm start` with health checks on `/health`.

---

## Limitations

- **In-memory persistence**: Approved/rejected transfers persist in process memory and reset on service restart or `POST /api/reset`.
- **Single-echelon transfers**: Recommendations evaluate direct facility-to-facility transfers without multi-hop routing or cold-chain capacity constraints.
- **Simulated demand**: Consumption histories use a fixed-seed synthetic series rather than live EHR/dispensing feeds.
