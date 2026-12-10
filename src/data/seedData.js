/**
 * Fixed-seed simulated dataset generator for MedSupply.
 * All facility names, stock levels, consumption histories, batch expiry dates,
 * travel times, transport capacities, and supplier lead times are simulated.
 * @module data/seedData
 */

import {
  HISTORY_DAYS,
  MS_PER_DAY,
  ROUTE_TRANSPORT_LIMITS,
  SIMULATION_SEED
} from '../constants.js';
import { DEMAND_PROFILES, FACILITIES, MEDICINES } from './catalog.js';
import { BATCH_SPECS } from './batches.js';
import { createPrng } from './prng.js';

/**
 * Compute an ISO date string (YYYY-MM-DD) offset by whole days from reference date.
 * @param {Date} baseDate - Reference date.
 * @param {number} offsetDays - Integer day offset (negative = past, positive = future).
 * @returns {string} ISO date string (YYYY-MM-DD).
 */
export function addDaysIso(baseDate, offsetDays) {
  const utcStart = Date.UTC(
    baseDate.getUTCFullYear(),
    baseDate.getUTCMonth(),
    baseDate.getUTCDate()
  );
  const target = new Date(utcStart + Math.round(offsetDays) * MS_PER_DAY);
  return target.toISOString().slice(0, 10);
}

/**
 * Generate a deterministic 90-day daily consumption series.
 * @param {() => number} rng - Seeded PRNG.
 * @param {number} baseDemand - Baseline daily consumption.
 * @param {number} trendPerDay - Daily linear drift across 90 days.
 * @param {number} jitter - Symmetric random noise amplitude.
 * @returns {number[]} 90 daily consumption values.
 */
function buildConsumptionHistory(rng, baseDemand, trendPerDay, jitter) {
  const history = [];
  for (let day = 0; day < HISTORY_DAYS; day += 1) {
    const weekdayWave = Math.sin((day / 7) * Math.PI * 2) * (jitter * 0.35);
    const noise = (rng() - 0.5) * 2 * jitter;
    const raw = baseDemand + trendPerDay * (day - 45) + weekdayWave + noise;
    history.push(Math.max(0, Number(raw.toFixed(2))));
  }
  return history;
}

/**
 * Build deterministic 90-day Medicine X consumption for Facility A (~1.25/day)
 * or Facility B (~1.5/day).
 * @param {() => number} rng - Seeded PRNG.
 * @param {number} baseRate - Target daily rate.
 * @param {number} halfStep - Alternation offset for final 14 days.
 * @returns {number[]} 90 daily consumption values.
 */
function buildAnchoredHistory(rng, baseRate, halfStep) {
  const history = [];
  for (let day = 0; day < HISTORY_DAYS; day += 1) {
    const noise = (rng() - 0.5) * 0.18;
    history.push(Math.max(0.5, Number((baseRate + noise).toFixed(2))));
  }
  for (let i = HISTORY_DAYS - 14; i < HISTORY_DAYS; i += 1) {
    history[i] =
      i % 2 === 0
        ? Number((baseRate - halfStep).toFixed(2))
        : Number((baseRate + halfStep).toFixed(2));
  }
  return history;
}

/**
 * Generate consumption history map for all facilities and medicines.
 * @param {() => number} rng - Seeded PRNG.
 * @returns {Record<string, Record<string, number[]>>} Consumption map.
 */
function buildAllConsumption(rng) {
  const consumptionHistory = {};
  for (const facility of FACILITIES) {
    consumptionHistory[facility.id] = {};
    for (const medicine of MEDICINES) {
      if (facility.id === 'fac-a' && medicine.id === 'med-x') {
        consumptionHistory[facility.id][medicine.id] = buildAnchoredHistory(rng, 1.25, 0.05);
      } else if (facility.id === 'fac-b' && medicine.id === 'med-x') {
        consumptionHistory[facility.id][medicine.id] = buildAnchoredHistory(rng, 1.5, 0.05);
      } else {
        const [base, trend, jitter] = DEMAND_PROFILES[facility.id][medicine.id];
        consumptionHistory[facility.id][medicine.id] = buildConsumptionHistory(
          rng,
          base,
          trend,
          jitter
        );
      }
    }
  }
  return consumptionHistory;
}

/**
 * Create a fresh copy of the simulated MedSupply dataset relative to `now`.
 * @param {Date} [now=new Date()] - Reference "today" date for relative batch expiries.
 * @returns {object} Fresh simulated supply state.
 */
export function createSeedData(now = new Date()) {
  const rng = createPrng(SIMULATION_SEED);
  const travelTimesDays = {};
  for (const [fromId, routes] of Object.entries(ROUTE_TRANSPORT_LIMITS)) {
    travelTimesDays[fromId] = {};
    for (const [toId, route] of Object.entries(routes)) {
      travelTimesDays[fromId][toId] = route.travelDays;
    }
  }

  return {
    isSimulated: true,
    seed: SIMULATION_SEED,
    generatedAt: now.toISOString(),
    facilities: FACILITIES.map((f) => ({ ...f, coords: { ...f.coords } })),
    medicines: MEDICINES.map((m) => ({ ...m })),
    travelTimesDays,
    routeLimits: structuredClone(ROUTE_TRANSPORT_LIMITS),
    consumptionHistory: buildAllConsumption(rng),
    batches: BATCH_SPECS.map((spec) => ({
      id: spec.id,
      facilityId: spec.facilityId,
      medicineId: spec.medicineId,
      quantity: spec.quantity,
      expiryDate: addDaysIso(now, spec.expiryOffsetDays)
    }))
  };
}
