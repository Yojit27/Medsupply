/**
 * Pure procurement planning engine.
 * Orders only the net coverage gap over supplier lead time + target horizon.
 * @module engine/procurement
 */

const URGENCY_RANK = { critical: 0, high: 1, medium: 2 };

/**
 * Evaluate a single (facility, medicine) forecast for procurement need.
 * @param {object} forecast - Demand/stock forecast.
 * @param {object} medicine - Medicine metadata.
 * @param {object} facility - Facility metadata.
 * @param {number} inboundTransferUnits - Pending recommended inbound transfer units.
 * @returns {object | null} Procurement order or null when coverage is sufficient.
 */
function buildProcurementOrder(forecast, medicine, facility, inboundTransferUnits) {
  const horizonDays = medicine.supplierLeadTimeDays + medicine.targetCoverageDays;
  const requiredForHorizon = Math.ceil(forecast.dailyDemand * horizonDays);
  const reorderTriggerDays = medicine.supplierLeadTimeDays + medicine.safetyDays;

  const effectiveUsable = Math.max(0, forecast.usableUnits - forecast.expiringUnusedUnits);
  const effectiveAfterTransfers = effectiveUsable + inboundTransferUnits;

  const needsOrder =
    forecast.effectiveDaysToStockout === 0 ||
    (forecast.effectiveDaysToStockout !== null &&
      forecast.effectiveDaysToStockout <= reorderTriggerDays);
  const gapUnits = Math.max(0, Math.ceil(requiredForHorizon - effectiveAfterTransfers));

  if (!needsOrder || gapUnits <= 0) return null;

  const days = forecast.effectiveDaysToStockout ?? 0;
  return {
    id: `PROC-${forecast.medicineId}-${forecast.facilityId}`,
    facilityId: forecast.facilityId,
    facilityName: facility.shortName,
    medicineId: forecast.medicineId,
    medicineName: medicine.shortName,
    unit: medicine.unit,
    orderQuantity: gapUnits,
    supplierLeadTimeDays: medicine.supplierLeadTimeDays,
    targetCoverageDays: medicine.targetCoverageDays,
    urgency: days === 0 || days <= medicine.supplierLeadTimeDays ? 'critical' : 'high',
    metrics: {
      usableStock: forecast.usableUnits,
      expiringUnusedUnits: forecast.expiringUnusedUnits,
      inboundTransferUnits,
      dailyDemand: forecast.dailyDemand,
      daysToStockout: forecast.effectiveDaysToStockout,
      requiredForHorizon,
      reorderTriggerDays
    }
  };
}

/**
 * Compute gap-based procurement recommendations across all facilities and medicines.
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

    const inbound = inboundMap.get(`${forecast.facilityId}::${forecast.medicineId}`) ?? 0;
    const order = buildProcurementOrder(forecast, medicine, facility, inbound);
    if (order) orders.push(order);
  }

  return orders.sort((a, b) => {
    const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    return rankDiff !== 0
      ? rankDiff
      : (a.metrics.daysToStockout ?? 0) - (b.metrics.daysToStockout ?? 0);
  });
}
