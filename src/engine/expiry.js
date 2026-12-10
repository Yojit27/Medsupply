/**
 * Pure expiry-aware (FEFO: First Expired, First Out) inventory simulation.
 * @module engine/expiry
 */

const MS_PER_DAY = 86_400_000;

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
  const expUtc = Date.UTC(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate()
  );
  return Math.round((expUtc - nowUtc) / MS_PER_DAY);
}

/**
 * Partition batches into expired and usable (FEFO sorted, earliest expiry first).
 * @param {Array<{id: string, facilityId: string, medicineId: string, quantity: number, expiryDate: string}>} batches - Batches for one facility/medicine.
 * @param {Date} [now=new Date()] - Reference date.
 * @returns {{
 *   usableBatches: Array<object>,
 *   expiredBatches: Array<object>,
 *   usableUnits: number,
 *   expiredUnits: number,
 *   expiringSoonUnits: number,
 *   earliestExpiryDate: string | null,
 *   earliestExpiryDays: number | null
 * }} Partitioned batch metrics.
 */
export function classifyBatches(batches, now = new Date()) {
  const usableBatches = [];
  const expiredBatches = [];

  for (const batch of batches) {
    if (!batch || batch.quantity <= 0) continue;
    const daysLeft = daysUntilExpiry(now, batch.expiryDate);
    const enriched = {
      ...batch,
      daysUntilExpiry: daysLeft,
      status: daysLeft <= 0 ? 'expired' : daysLeft <= 30 ? 'expiring-soon' : 'healthy'
    };
    if (daysLeft <= 0) {
      expiredBatches.push(enriched);
    } else {
      usableBatches.push(enriched);
    }
  }

  usableBatches.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
  expiredBatches.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

  const usableUnits = usableBatches.reduce((sum, b) => sum + b.quantity, 0);
  const expiredUnits = expiredBatches.reduce((sum, b) => sum + b.quantity, 0);
  const expiringSoonUnits = usableBatches
    .filter((b) => b.daysUntilExpiry <= 30)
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
 * Simulate day-by-day FEFO consumption to calculate effective days to stockout,
 * units that will expire unused, and a daily stock projection series.
 * @param {Array<object>} usableBatches - FEFO-sorted usable batches with `daysUntilExpiry`.
 * @param {number} dailyDemand - Forecasted daily consumption rate.
 * @param {number} [horizonDays=14] - Number of projection days to output.
 * @returns {{
 *   effectiveDaysToStockout: number | null,
 *   expiringUnusedUnits: number,
 *   wasteByBatch: Array<{batchId: string, expiryDate: string, daysUntilExpiry: number, unusedUnits: number}>,
 *   projectionSeries: Array<{day: number, projectedStock: number}>
 * }} FEFO simulation outcome.
 */
export function simulateFefoUsage(usableBatches, dailyDemand, horizonDays = 14) {
  const working = usableBatches.map((b) => ({
    id: b.id,
    expiryDate: b.expiryDate,
    daysUntilExpiry: b.daysUntilExpiry,
    remaining: b.quantity
  }));

  const totalUsable = working.reduce((sum, b) => sum + b.remaining, 0);
  if (totalUsable <= 0) {
    const emptySeries = [];
    for (let d = 0; d <= horizonDays; d += 1) {
      emptySeries.push({ day: d, projectedStock: 0 });
    }
    return {
      effectiveDaysToStockout: 0,
      expiringUnusedUnits: 0,
      wasteByBatch: [],
      projectionSeries: emptySeries
    };
  }

  const maxExpiry = Math.max(...working.map((b) => b.daysUntilExpiry), horizonDays);
  const maxSimDays = Math.min(Math.max(maxExpiry + 1, horizonDays + 1), 365);

  let expiringUnusedUnits = 0;
  const wasteByBatch = [];
  let effectiveDaysToStockout = null;
  let remainingStock = totalUsable;
  let activeIdx = 0;
  const projectionSeries = [{ day: 0, projectedStock: Number(totalUsable.toFixed(2)) }];

  for (let day = 0; day < maxSimDays; day += 1) {
    while (activeIdx < working.length && working[activeIdx].remaining <= 0) {
      activeIdx += 1;
    }

    // Expire any batches whose shelf life ends on or before `day`
    for (let i = activeIdx; i < working.length; i += 1) {
      const batch = working[i];
      if (batch.daysUntilExpiry > day) break;
      if (batch.remaining > 0) {
        const wasted = Number(batch.remaining.toFixed(2));
        expiringUnusedUnits += wasted;
        remainingStock -= batch.remaining;
        wasteByBatch.push({
          batchId: batch.id,
          expiryDate: batch.expiryDate,
          daysUntilExpiry: batch.daysUntilExpiry,
          unusedUnits: wasted
        });
        batch.remaining = 0;
      }
    }

    while (activeIdx < working.length && working[activeIdx].remaining <= 0) {
      activeIdx += 1;
    }

    let needToday = dailyDemand;
    if (needToday > 0) {
      let consumedToday = 0;
      for (let i = activeIdx; i < working.length && needToday > 0; i += 1) {
        const batch = working[i];
        if (batch.remaining <= 0) continue;
        const take = Math.min(batch.remaining, needToday);
        batch.remaining -= take;
        remainingStock -= take;
        needToday -= take;
        consumedToday += take;
      }

      if (needToday > 1e-6 && effectiveDaysToStockout === null) {
        effectiveDaysToStockout = Number((day + consumedToday / dailyDemand).toFixed(1));
      }
    }

    const endOfDayStock = Math.max(0, remainingStock);
    if (endOfDayStock <= 1e-6 && effectiveDaysToStockout === null && dailyDemand > 0) {
      effectiveDaysToStockout = Number((day + 1).toFixed(1));
    }

    if (day + 1 <= horizonDays) {
      projectionSeries.push({
        day: day + 1,
        projectedStock: Number(endOfDayStock.toFixed(2))
      });
    }

    if (endOfDayStock <= 1e-6 && day + 1 >= horizonDays) {
      break;
    }
  }

  if (effectiveDaysToStockout === null && dailyDemand > 0) {
    effectiveDaysToStockout = Number((maxSimDays + Math.max(0, remainingStock) / dailyDemand).toFixed(1));
  }

  return {
    effectiveDaysToStockout,
    expiringUnusedUnits: Number(expiringUnusedUnits.toFixed(1)),
    wasteByBatch,
    projectionSeries
  };
}
