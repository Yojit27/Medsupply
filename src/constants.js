/**
 * Centralized named constants for MedSupply configuration, simulation,
 * forecasting engine, transport limits, caching, and HTTP security.
 * @module constants
 */

export const MS_PER_DAY = 86_400_000;
export const SIMULATION_SEED = 20261210;

export const HISTORY_DAYS = 90;
export const WMA_WINDOW_DAYS = 30;
export const TREND_WINDOW_DAYS = 21;
export const TREND_LOOKBACK_DAYS = 7;
export const TREND_PROJECTION_DAYS = 3.5;

export const FORECAST_HORIZON_DAYS = 14;
export const EXPIRING_SOON_DAYS = 30;
export const MAX_SIMULATION_DAYS = 365;
export const STOCK_EPSILON = 1e-6;

export const CRITICAL_RUNWAY_DAYS = 5;
export const AT_RISK_RUNWAY_DAYS = 7;
export const RECIPIENT_RUNWAY_FLOOR_DAYS = 7;
export const RECIPIENT_LEAD_TIME_BUFFER_DAYS = 2;
export const SAFETY_WARNING_BUFFER_DAYS = 2;
export const TREND_THRESHOLD_PER_DAY = 0.005;

export const DEFAULT_TRANSFER_CAPACITY_UNITS = 25;
export const ROUTE_TRANSPORT_LIMITS = {
  'fac-a': {
    'fac-a': { travelDays: 0, capacityUnits: 0 },
    'fac-b': { travelDays: 1, capacityUnits: 25 },
    'fac-c': { travelDays: 2, capacityUnits: 15 }
  },
  'fac-b': {
    'fac-a': { travelDays: 1, capacityUnits: 25 },
    'fac-b': { travelDays: 0, capacityUnits: 0 },
    'fac-c': { travelDays: 2, capacityUnits: 20 }
  },
  'fac-c': {
    'fac-a': { travelDays: 2, capacityUnits: 15 },
    'fac-b': { travelDays: 2, capacityUnits: 20 },
    'fac-c': { travelDays: 0, capacityUnits: 0 }
  }
};

export const DEFAULT_PORT = 3000;
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const GEMINI_TIMEOUT_MS = 4000;
export const GEMINI_TEMPERATURE = 0.2;
export const GEMINI_MAX_OUTPUT_TOKENS = 220;

export const EXPLAIN_CACHE_MAX_ENTRIES = 128;
export const EXPLAIN_CACHE_TTL_MS = 10 * 60 * 1000;

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
export const DEFAULT_RATE_LIMIT_MAX = 120;
export const EXPLAIN_RATE_LIMIT_MAX = 30;
export const JSON_BODY_LIMIT = '20kb';

export const API_CACHE_MAX_AGE_SECONDS = 15;
export const STATIC_ASSET_MAX_AGE = '30d';
export const ASSET_VERSION = '20261210-1';
