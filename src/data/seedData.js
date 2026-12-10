/**
 * Fixed-seed simulated dataset for MedSupply.
 *
 * IMPORTANT: All facility names, stock levels, consumption histories, batch
 * expiry dates, travel times, and supplier lead times are 100% simulated.
 *
 * Includes 3 facilities, 8 medicines, 90 days of daily consumption, batches
 * with expiry dates relative to today, inter-facility travel times, and
 * supplier lead times. Specifically models Facility A having 5 units of
 * Medicine X (~4 days of stock) while Facility B holds 100 units with an
 * early-expiring batch that would partially expire unused.
 *
 * @module data/seedData
 */

import { createPrng } from './prng.js';

export const SIMULATION_SEED = 20261210;
export const MS_PER_DAY = 86_400_000;

/**
 * Compute an ISO date string (YYYY-MM-DD) offset by whole days from reference date.
 * @param {Date} baseDate - Reference date (defaults to current UTC date).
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
 * @param {number} trendPerDay - Daily linear drift across the 90 days.
 * @param {number} jitter - Symmetric random noise amplitude.
 * @returns {number[]} 90 daily consumption values (rounded to 2 decimals, >= 0).
 */
function buildConsumptionHistory(rng, baseDemand, trendPerDay, jitter) {
  const history = [];
  for (let day = 0; day < 90; day += 1) {
    const weekdayWave = Math.sin((day / 7) * Math.PI * 2) * (jitter * 0.35);
    const noise = (rng() - 0.5) * 2 * jitter;
    const raw = baseDemand + trendPerDay * (day - 45) + weekdayWave + noise;
    history.push(Math.max(0, Number(raw.toFixed(2))));
  }
  return history;
}

/**
 * Build the deterministic 90-day series for Facility A / Medicine X so that
 * weighted moving average + trend yields ~1.25 units/day (5 units => ~4 days).
 * @param {() => number} rng - Seeded PRNG.
 * @returns {number[]} 90 daily consumption values.
 */
function buildFacilityAMedXHistory(rng) {
  const history = [];
  for (let day = 0; day < 90; day += 1) {
    const noise = (rng() - 0.5) * 0.16;
    const val = 1.25 + noise;
    history.push(Math.max(0.5, Number(val.toFixed(2))));
  }
  // Anchor recent 14 days cleanly around 1.25/day with negligible drift
  for (let i = 76; i < 90; i += 1) {
    history[i] = i % 2 === 0 ? 1.2 : 1.3;
  }
  return history;
}

/**
 * Build the deterministic 90-day series for Facility B / Medicine X (~1.5 units/day).
 * @param {() => number} rng - Seeded PRNG.
 * @returns {number[]} 90 daily consumption values.
 */
function buildFacilityBMedXHistory(rng) {
  const history = [];
  for (let day = 0; day < 90; day += 1) {
    const noise = (rng() - 0.5) * 0.2;
    history.push(Math.max(0.5, Number((1.5 + noise).toFixed(2))));
  }
  for (let i = 76; i < 90; i += 1) {
    history[i] = i % 2 === 0 ? 1.45 : 1.55;
  }
  return history;
}

/**
 * Create a fresh copy of the simulated MedSupply dataset relative to `now`.
 * @param {Date} [now=new Date()] - Reference "today" date for relative batch expiries.
 * @returns {{
 *   isSimulated: boolean,
 *   seed: number,
 *   generatedAt: string,
 *   facilities: Array<object>,
 *   medicines: Array<object>,
 *   travelTimesDays: Record<string, Record<string, number>>,
 *   consumptionHistory: Record<string, Record<string, number[]>>,
 *   batches: Array<object>,
 *   transferDecisions: Record<string, string>
 * }} Fresh simulated state.
 */
export function createSeedData(now = new Date()) {
  const rng = createPrng(SIMULATION_SEED);

  const facilities = [
    {
      id: 'fac-a',
      name: 'Facility A — Metro Central Clinic',
      shortName: 'Facility A',
      region: 'Urban Core',
      coords: { x: 24, y: 72 }
    },
    {
      id: 'fac-b',
      name: 'Facility B — Harbor Regional Hub',
      shortName: 'Facility B',
      region: 'Coastal Port',
      coords: { x: 76, y: 26 }
    },
    {
      id: 'fac-c',
      name: 'Facility C — Highland District Hospital',
      shortName: 'Facility C',
      region: 'Northern Ridge',
      coords: { x: 50, y: 52 }
    }
  ];

  const medicines = [
    {
      id: 'med-x',
      name: 'Medicine X (Amoxicillin 500mg)',
      shortName: 'Medicine X',
      category: 'Antibiotic',
      unit: 'vials',
      supplierLeadTimeDays: 5,
      safetyDays: 7,
      targetCoverageDays: 14
    },
    {
      id: 'med-y',
      name: 'Insulin Glargine 100U',
      shortName: 'Insulin Glargine',
      category: 'Endocrine',
      unit: 'pens',
      supplierLeadTimeDays: 4,
      safetyDays: 7,
      targetCoverageDays: 14
    },
    {
      id: 'med-z',
      name: 'Epinephrine 1mg/mL',
      shortName: 'Epinephrine',
      category: 'Emergency',
      unit: 'ampoules',
      supplierLeadTimeDays: 4,
      safetyDays: 10,
      targetCoverageDays: 14
    },
    {
      id: 'med-4',
      name: 'Ceftriaxone 1g IV',
      shortName: 'Ceftriaxone',
      category: 'Antibiotic',
      unit: 'vials',
      supplierLeadTimeDays: 6,
      safetyDays: 7,
      targetCoverageDays: 14
    },
    {
      id: 'med-5',
      name: 'Oxytocin 10 IU',
      shortName: 'Oxytocin',
      category: 'Maternal',
      unit: 'ampoules',
      supplierLeadTimeDays: 5,
      safetyDays: 8,
      targetCoverageDays: 14
    },
    {
      id: 'med-6',
      name: 'Paracetamol IV 10mg/mL',
      shortName: 'Paracetamol IV',
      category: 'Analgesic',
      unit: 'bottles',
      supplierLeadTimeDays: 3,
      safetyDays: 6,
      targetCoverageDays: 14
    },
    {
      id: 'med-7',
      name: 'Salbutamol Nebulizer',
      shortName: 'Salbutamol',
      category: 'Respiratory',
      unit: 'vials',
      supplierLeadTimeDays: 4,
      safetyDays: 7,
      targetCoverageDays: 14
    },
    {
      id: 'med-8',
      name: 'Artemether-Lumefantrine',
      shortName: 'Artemether',
      category: 'Antimalarial',
      unit: 'packs',
      supplierLeadTimeDays: 7,
      safetyDays: 10,
      targetCoverageDays: 14
    }
  ];

  const travelTimesDays = {
    'fac-a': { 'fac-a': 0, 'fac-b': 1, 'fac-c': 2 },
    'fac-b': { 'fac-a': 1, 'fac-b': 0, 'fac-c': 2 },
    'fac-c': { 'fac-a': 2, 'fac-b': 2, 'fac-c': 0 }
  };

  // Demand parameters per facility & medicine: [baseDemand, trendPerDay, jitter]
  const demandProfiles = {
    'fac-a': {
      'med-y': [4.2, 0.02, 0.6],
      'med-z': [1.8, 0.005, 0.3],
      'med-4': [3.0, 0.01, 0.5],
      'med-5': [2.2, 0.008, 0.35],
      'med-6': [6.5, 0.015, 0.9],
      'med-7': [3.4, 0.004, 0.5],
      'med-8': [2.0, 0.012, 0.4]
    },
    'fac-b': {
      'med-y': [3.5, 0.004, 0.5],
      'med-z': [2.4, 0.002, 0.4],
      'med-4': [2.8, -0.005, 0.4],
      'med-5': [1.6, 0.0, 0.25],
      'med-6': [5.0, 0.005, 0.7],
      'med-7': [2.5, -0.004, 0.4],
      'med-8': [1.8, 0.002, 0.3]
    },
    'fac-c': {
      'med-x': [2.1, 0.005, 0.35],
      'med-y': [3.2, 0.015, 0.5],
      'med-z': [1.4, 0.004, 0.25],
      'med-4': [2.6, 0.01, 0.4],
      'med-5': [2.0, 0.01, 0.3],
      'med-6': [4.8, 0.01, 0.6],
      'med-7': [4.0, 0.018, 0.6],
      'med-8': [3.0, 0.015, 0.5]
    }
  };

  const consumptionHistory = {};
  for (const facility of facilities) {
    consumptionHistory[facility.id] = {};
    for (const medicine of medicines) {
      if (facility.id === 'fac-a' && medicine.id === 'med-x') {
        consumptionHistory[facility.id][medicine.id] = buildFacilityAMedXHistory(rng);
      } else if (facility.id === 'fac-b' && medicine.id === 'med-x') {
        consumptionHistory[facility.id][medicine.id] = buildFacilityBMedXHistory(rng);
      } else {
        const [base, trend, jitter] = demandProfiles[facility.id][medicine.id];
        consumptionHistory[facility.id][medicine.id] = buildConsumptionHistory(
          rng,
          base,
          trend,
          jitter
        );
      }
    }
  }

  // Batches with expiry dates relative to `now`
  const batchSpecs = [
    // Medicine X: REQUIRED CASE
    // Facility A has 5 units (~4 days of stock at ~1.25/day)
    { id: 'BAT-A-MX-01', facilityId: 'fac-a', medicineId: 'med-x', quantity: 5, expiryOffsetDays: 45 },
    // Facility B has 100 units with 55 expiring in 18 days (~28 unused at 1.5/day) + 45 long-dated
    { id: 'BAT-B-MX-01', facilityId: 'fac-b', medicineId: 'med-x', quantity: 55, expiryOffsetDays: 18 },
    { id: 'BAT-B-MX-02', facilityId: 'fac-b', medicineId: 'med-x', quantity: 45, expiryOffsetDays: 110 },
    // Facility C has steady supply
    { id: 'BAT-C-MX-01', facilityId: 'fac-c', medicineId: 'med-x', quantity: 26, expiryOffsetDays: 65 },

    // Insulin Glargine (med-y): Facility A tight (~5 days), B tight too -> needs procurement
    { id: 'BAT-A-MY-01', facilityId: 'fac-a', medicineId: 'med-y', quantity: 22, expiryOffsetDays: 50 },
    { id: 'BAT-B-MY-01', facilityId: 'fac-b', medicineId: 'med-y', quantity: 26, expiryOffsetDays: 42 },
    { id: 'BAT-C-MY-01', facilityId: 'fac-c', medicineId: 'med-y', quantity: 14, expiryOffsetDays: 38 },

    // Epinephrine (med-z): Facility A & B healthy, Facility C low with B having surplus expiring soon
    { id: 'BAT-A-MZ-01', facilityId: 'fac-a', medicineId: 'med-z', quantity: 32, expiryOffsetDays: 80 },
    { id: 'BAT-B-MZ-01', facilityId: 'fac-b', medicineId: 'med-z', quantity: 50, expiryOffsetDays: 20 },
    { id: 'BAT-B-MZ-02', facilityId: 'fac-b', medicineId: 'med-z', quantity: 40, expiryOffsetDays: 120 },
    { id: 'BAT-C-MZ-01', facilityId: 'fac-c', medicineId: 'med-z', quantity: 7, expiryOffsetDays: 60 },

    // Ceftriaxone (med-4): Facility C has an ALREADY EXPIRED batch + low usable stock; A has healthy surplus
    { id: 'BAT-A-M4-01', facilityId: 'fac-a', medicineId: 'med-4', quantity: 72, expiryOffsetDays: 75 },
    { id: 'BAT-B-M4-01', facilityId: 'fac-b', medicineId: 'med-4', quantity: 35, expiryOffsetDays: 55 },
    { id: 'BAT-C-M4-EXP', facilityId: 'fac-c', medicineId: 'med-4', quantity: 12, expiryOffsetDays: -4 },
    { id: 'BAT-C-M4-02', facilityId: 'fac-c', medicineId: 'med-4', quantity: 14, expiryOffsetDays: 40 },

    // Oxytocin (med-5): Facility C has 0 usable units (+ 8 expired) -> zero stock scenario; B has surplus
    { id: 'BAT-A-M5-01', facilityId: 'fac-a', medicineId: 'med-5', quantity: 36, expiryOffsetDays: 65 },
    { id: 'BAT-B-M5-01', facilityId: 'fac-b', medicineId: 'med-5', quantity: 48, expiryOffsetDays: 85 },
    { id: 'BAT-C-M5-EXP', facilityId: 'fac-c', medicineId: 'med-5', quantity: 8, expiryOffsetDays: -2 },

    // Paracetamol IV (med-6): Healthy across all 3 facilities
    { id: 'BAT-A-M6-01', facilityId: 'fac-a', medicineId: 'med-6', quantity: 140, expiryOffsetDays: 95 },
    { id: 'BAT-B-M6-01', facilityId: 'fac-b', medicineId: 'med-6', quantity: 120, expiryOffsetDays: 110 },
    { id: 'BAT-C-M6-01', facilityId: 'fac-c', medicineId: 'med-6', quantity: 110, expiryOffsetDays: 100 },

    // Salbutamol (med-7): Facility C low (~4.5 days), Facility A healthy, Facility B moderate with some expiring
    { id: 'BAT-A-M7-01', facilityId: 'fac-a', medicineId: 'med-7', quantity: 60, expiryOffsetDays: 85 },
    { id: 'BAT-B-M7-01', facilityId: 'fac-b', medicineId: 'med-7', quantity: 70, expiryOffsetDays: 24 },
    { id: 'BAT-C-M7-01', facilityId: 'fac-c', medicineId: 'med-7', quantity: 18, expiryOffsetDays: 50 },

    // Artemether-Lumefantrine (med-8): Facility C low (long 7-day lead time), Facility A & B moderate
    { id: 'BAT-A-M8-01', facilityId: 'fac-a', medicineId: 'med-8', quantity: 36, expiryOffsetDays: 90 },
    { id: 'BAT-B-M8-01', facilityId: 'fac-b', medicineId: 'med-8', quantity: 40, expiryOffsetDays: 95 },
    { id: 'BAT-C-M8-01', facilityId: 'fac-c', medicineId: 'med-8', quantity: 15, expiryOffsetDays: 70 }
  ];

  const batches = batchSpecs.map((spec) => ({
    id: spec.id,
    facilityId: spec.facilityId,
    medicineId: spec.medicineId,
    quantity: spec.quantity,
    expiryDate: addDaysIso(now, spec.expiryOffsetDays)
  }));

  return {
    isSimulated: true,
    seed: SIMULATION_SEED,
    generatedAt: now.toISOString(),
    facilities,
    medicines,
    travelTimesDays,
    consumptionHistory,
    batches,
    transferDecisions: {}
  };
}
