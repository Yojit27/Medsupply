/**
 * Pure procurement planning engine.
 * Orders only the net coverage gap over supplier lead time + target horizon.
 * @module engine/procurement
 */

/**
 * Compute gap-based procurement recommendations across all facilities and medicines.
 * Accounts for already-recommended inbound transfers optionally so planners see
 * both net gap and urgency relative to supplier lead time.
 * @param {{
 *   facilities: Array<object>,
 *   medicines: Array<object>,
 *   forecasts: Array<object>,
 *   transfers: Array<object>
 * }} params - Engine data.
 * @returns {Array<object>} Procurement order recommendations sorted by urgency.
 */
export function computeProcurementPlan({ facilities, medicines, forecasts, transfers }) {
  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const medicineMap = new Map(medicines.map((m) => [m.id, m]));

  // Sum pending/recommended inbound transfers per (facilityId, medicineId)
  const inboundMap = new Map();
  for (const t of transfers) {
    if (t.status !== 'recommended') continue;
    const key = `${t.toFacilityId}::${t.medicineId}`;
    inboundMap.set(key, (inboundMap.get(key) ?? 0) + t.quantity);
  }

  const orders = [];

  for (const forecast of forecasts) {
    if (forecast.dailyDemand <= 0) continue;

    const medicine = medicineMap.get(forecast.medicineId);
    const facility = facilityMap.get(forecast.facilityId);
    if (!medicine || !facility) continue;

    const horizonDays = medicine.supplierLeadTimeDays + medicine.targetCoverageDays;
    const requiredForHorizon = Math.ceil(forecast.dailyDemand * horizonDays);
    const reorderTriggerDays = medicine.supplierLeadTimeDays + medicine.safetyDays;

    const key = `${forecast.facilityId}::${forecast.medicineId}`;
    const inboundTransferUnits = inboundMap.get(key) ?? 0;

    // Usable stock that won't expire unused + incoming transfer units
    const effectiveUsable = Math.max(
      0,
      forecast.usableUnits - forecast.expiringUnusedUnits
    );
    const effectiveAfterTransfers = effectiveUsable + inboundTransferUnits;

    const needsOrder =
      forecast.effectiveDaysToStockout === 0 ||
      (forecast.effectiveDaysToStockout !== null &&
        forecast.effectiveDaysToStockout <= reorderTriggerDays);

    const gapUnits = Math.max(0, Math.ceil(requiredForHorizon - effectiveAfterTransfers));

    if (needsOrder && gapUnits > 0) {
      const days = forecast.effectiveDaysToStockout ?? 0;
      const urgency =
        days === 0 || days <= medicine.supplierLeadTimeDays ? 'critical' : 'high';

      orders.push({
        id: `PROC-${forecast.medicineId}-${forecast.facilityId}`,
        facilityId: forecast.facilityId,
        facilityName: facility.shortName,
        medicineId: forecast.medicineId,
        medicineName: medicine.shortName,
        unit: medicine.unit,
        orderQuantity: gapUnits,
        supplierLeadTimeDays: medicine.supplierLeadTimeDays,
        targetCoverageDays: medicine.targetCoverageDays,
        urgency,
        metrics: {
          usableStock: forecast.usableUnits,
          expiringUnusedUnits: forecast.expiringUnusedUnits,
          inboundTransferUnits,
          dailyDemand: forecast.dailyDemand,
          daysToStockout: forecast.effectiveDaysToStockout,
          requiredForHorizon,
          reorderTriggerDays
        }
      });
    }
  }

  const urgencyRank = { critical: 0, high: 1, medium: 2 };
  return orders.sort((a, b) => {
    const rankDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
    if (rankDiff !== 0) return rankDiff;
    return (a.metrics.daysToStockout ?? 0) - (b.metrics.daysToStockout ?? 0);
  });
}
