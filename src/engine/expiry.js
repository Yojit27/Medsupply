/**
 * Pure expiry-aware (FEFO: First Expired, First Out) inventory simulation.
 * @module engine/expiry
 */

import {
  EXPIRING_SOON_DAYS,
  FORECAST_HORIZON_DAYS,
  MAX_SIMULATION_DAYS,
  MS_PER_DAY,
  STOCK_EPSILON
} from '../constants.js';

/**
 * Compute integer days from `now` UTC midnight to `isoDate` UTC midnight.
 * Positive means future expiry; <= 0 means expired on or before today.
 * @param {Date} now - Reference current date.
 * @param {string} isoDate - Expiry date string (YYYY-MM-DD).
 * @returns {number} Days until expiry.
 */
export function daysUntilExpiry(now, isoDate) {
  const nowUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return 0;
  const expUtc = Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
  return Math.round((expUtc - nowUtc) / MS_PER_DAY);
}

/**
 * Partition batches into expired and usable (FEFO sorted, earliest expiry first).
 * @param {Array<object>} batches - Batches for one facility/medicine.
 * @param {Date} [now=new Date()] - Reference date.
 * @returns {object} Partitioned batch metrics.
 */
export function classifyBatches(batches, now = new Date()) {
  const usableBatches = [];
  const expiredBatches = [];

  for (const batch of batches) {
    if (!batch || batch.quantity <= 0) continue;
    const daysLeft = daysUntilExpiry(now, batch.expiryDate);
    const status =
      daysLeft <= 0 ? 'expired' : daysLeft <= EXPIRING_SOON_DAYS ? 'expiring-soon' : 'healthy';
    const enriched = { ...batch, daysUntilExpiry: daysLeft, status };
    if (daysLeft <= 0) expiredBatches.push(enriched);
    else usableBatches.push(enriched);
  }

  usableBatches.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
  expiredBatches.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

  const usableUnits = usableBatches.reduce((sum, b) => sum + b.quantity, 0);
  const expiredUnits = expiredBatches.reduce((sum, b) => sum + b.quantity, 0);
  const expiringSoonUnits = usableBatches
    .filter((b) => b.daysUntilExpiry <= EXPIRING_SOON_DAYS)
    .reduce((sum, b) => sum + b.quantity, 0);

  return {
    usableBatches,
    expiredBatches,
    usableUnits,
    expiredUnits,
    expiringSoonUnits,
    earliestExpiryDate: usableBatches[0]?.expiryDate ?? null,
    earliestExpiryDays: usableBatches[0]?.daysUntilExpiry ?? null
  };
}

/**
 * Build an all-zero stock projection series when usable stock is 0.
 * @param {number} horizonDays - Projection length.
 * @returns {object} Empty FEFO outcome.
 */
function buildZeroStockOutcome(horizonDays) {
  const projectionSeries = [];
  for (let d = 0; d <= horizonDays; d += 1) {
    projectionSeries.push({ day: d, projectedStock: 0 });
  }
  return {
    effectiveDaysToStockout: 0,
    expiringUnusedUnits: 0,
    wasteByBatch: [],
    projectionSeries
  };
}

/**
 * Expire all batches whose shelf life ends on or before `day`.
 * @param {Array<object>} working - Working FEFO batches.
 * @param {number} activeIdx - First active batch index.
 * @param {number} day - Current simulated day.
 * @param {Array<object>} wasteByBatch - Accumulator for expired waste.
 * @returns {{ nextIdx: number, wastedUnits: number }} Updated cursor and wasted total.
 */
function expireBatchesForDay(working, activeIdx, day, wasteByBatch) {
  let idx = activeIdx;
  let wastedUnits = 0;

  while (idx < working.length && working[idx].remaining <= 0) idx += 1;

  for (let i = idx; i < working.length; i += 1) {
    const batch = working[i];
    if (batch.daysUntilExpiry > day) break;
    if (batch.remaining > 0) {
      const wasted = Number(batch.remaining.toFixed(2));
      wastedUnits += wasted;
      wasteByBatch.push({
        batchId: batch.id,
        expiryDate: batch.expiryDate,
        daysUntilExpiry: batch.daysUntilExpiry,
        unusedUnits: wasted
      });
      batch.remaining = 0;
    }
  }

  while (idx < working.length && working[idx].remaining <= 0) idx += 1;
  return { nextIdx: idx, wastedUnits };
}

/**
 * Consume one day of demand across active FEFO batches.
 * @param {Array<object>} working - Working FEFO batches.
 * @param {number} activeIdx - First active batch index.
 * @param {number} dailyDemand - Daily demand to satisfy.
 * @returns {{ consumedToday: number, unmetDemand: number }} Day consumption metrics.
 */
function consumeDailyDemand(working, activeIdx, dailyDemand) {
  let need = dailyDemand;
  let consumedToday = 0;

  for (let i = activeIdx; i < working.length && need > 0; i += 1) {
    const batch = working[i];
    if (batch.remaining <= 0) continue;
    const take = Math.min(batch.remaining, need);
    batch.remaining -= take;
    need -= take;
    consumedToday += take;
  }

  return { consumedToday, unmetDemand: need };
}

/**
 * Simulate day-by-day FEFO consumption to calculate effective days to stockout,
 * units that will expire unused, and a daily stock projection series.
 * @param {Array<object>} usableBatches - FEFO-sorted usable batches.
 * @param {number} dailyDemand - Forecasted daily consumption rate.
 * @param {number} [horizonDays=FORECAST_HORIZON_DAYS] - Projection days to output.
 * @returns {object} FEFO simulation outcome.
 */
export function simulateFefoUsage(
  usableBatches,
  dailyDemand,
  horizonDays = FORECAST_HORIZON_DAYS
) {
  const working = usableBatches.map((b) => ({
    id: b.id,
    expiryDate: b.expiryDate,
    daysUntilExpiry: b.daysUntilExpiry,
    remaining: b.quantity
  }));
  const totalUsable = working.reduce((sum, b) => sum + b.remaining, 0);
  if (totalUsable <= 0) return buildZeroStockOutcome(horizonDays);

  const maxExpiry = Math.max(...working.map((b) => b.daysUntilExpiry), horizonDays);
  const maxSimDays = Math.min(Math.max(maxExpiry + 1, horizonDays + 1), MAX_SIMULATION_DAYS);

  let expiringUnusedUnits = 0;
  const wasteByBatch = [];
  let effectiveDaysToStockout = null;
  let remainingStock = totalUsable;
  let activeIdx = 0;
  const projectionSeries = [{ day: 0, projectedStock: Number(totalUsable.toFixed(2)) }];

  for (let day = 0; day < maxSimDays; day += 1) {
    const expired = expireBatchesForDay(working, activeIdx, day, wasteByBatch);
    activeIdx = expired.nextIdx;
    expiringUnusedUnits += expired.wastedUnits;
    remainingStock -= expired.wastedUnits;

    if (dailyDemand > 0) {
      const usage = consumeDailyDemand(working, activeIdx, dailyDemand);
      remainingStock -= usage.consumedToday;
      if (usage.unmetDemand > STOCK_EPSILON && effectiveDaysToStockout === null) {
        effectiveDaysToStockout = Number((day + usage.consumedToday / dailyDemand).toFixed(1));
      }
    }

    const endOfDayStock = Math.max(0, remainingStock);
    if (
      endOfDayStock <= STOCK_EPSILON &&
      effectiveDaysToStockout === null &&
      dailyDemand > 0
    ) {
      effectiveDaysToStockout = Number((day + 1).toFixed(1));
    }
    if (day + 1 <= horizonDays) {
      projectionSeries.push({
        day: day + 1,
        projectedStock: Number(endOfDayStock.toFixed(2))
      });
    }
    if (endOfDayStock <= STOCK_EPSILON && day + 1 >= horizonDays) break;
  }

  if (effectiveDaysToStockout === null && dailyDemand > 0) {
    effectiveDaysToStockout = Number(
      (maxSimDays + Math.max(0, remainingStock) / dailyDemand).toFixed(1)
    );
  }

  return {
    effectiveDaysToStockout,
    expiringUnusedUnits: Number(expiringUnusedUnits.toFixed(1)),
    wasteByBatch,
    projectionSeries
  };
}
