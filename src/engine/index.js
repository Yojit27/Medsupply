/**
 * Pure MedSupply intelligence engine orchestrator.
 * Combines demand forecasting, FEFO expiry analysis, redistribution, and procurement.
 * @module engine
 */

import { forecastDailyDemand, estimateDaysToStockout } from './forecast.js';
import { classifyBatches, simulateFefoUsage } from './expiry.js';
import { computeRedistributionPlan } from './redistribution.js';
import { computeProcurementPlan } from './procurement.js';

/**
 * Classify risk level for a (facility, medicine) pair.
 * @param {number | null} daysToStockout - Effective days until stockout.
 * @param {number} expiringUnusedUnits - Units projected to expire unused.
 * @param {number} safetyDays - Target safety stock days.
 * @returns {'critical' | 'warning' | 'healthy'} Risk status.
 */
export function classifyRiskStatus(daysToStockout, expiringUnusedUnits, safetyDays) {
  if (daysToStockout !== null && daysToStockout <= 5) return 'critical';
  if ((daysToStockout !== null && daysToStockout <= safetyDays + 2) || expiringUnusedUnits > 0) {
    return 'warning';
  }
  return 'healthy';
}

/**
 * Evaluate the complete MedSupply state purely from data inputs.
 * @param {{
 *   facilities: Array<object>,
 *   medicines: Array<object>,
 *   travelTimesDays: Record<string, Record<string, number>>,
 *   consumptionHistory: Record<string, Record<string, number[]>>,
 *   batches: Array<object>,
 *   rejectedTransferIds?: Set<string> | string[]
 * }} state - Current supply state.
 * @param {Date} [now=new Date()] - Reference date for expiry calculations.
 * @returns {{
 *   computedAt: string,
 *   inventory: Array<object>,
 *   forecasts: Array<object>,
 *   transfers: Array<object>,
 *   procurement: Array<object>,
 *   kpis: object
 * }} Complete derived intelligence snapshot.
 */
export function evaluateSupplyNetwork(state, now = new Date()) {
  const rejectedSet =
    state.rejectedTransferIds instanceof Set
      ? state.rejectedTransferIds
      : new Set(state.rejectedTransferIds || []);

  const batchesByCell = new Map();
  for (const batch of state.batches) {
    if (!batch || batch.quantity <= 0) continue;
    const key = `${batch.facilityId}::${batch.medicineId}`;
    let list = batchesByCell.get(key);
    if (!list) {
      list = [];
      batchesByCell.set(key, list);
    }
    list.push(batch);
  }

  const inventory = [];
  const forecasts = [];

  for (const facility of state.facilities) {
    for (const medicine of state.medicines) {
      const history = state.consumptionHistory?.[facility.id]?.[medicine.id] ?? [];
      const demand = forecastDailyDemand(history);

      const cellBatches = batchesByCell.get(`${facility.id}::${medicine.id}`) ?? [];
      const batchSummary = classifyBatches(cellBatches, now);
      const fefo = simulateFefoUsage(batchSummary.usableBatches, demand.dailyDemand, 14);
      const simpleDays = estimateDaysToStockout(batchSummary.usableUnits, demand.dailyDemand);

      const riskStatus = classifyRiskStatus(
        fefo.effectiveDaysToStockout,
        fefo.expiringUnusedUnits,
        medicine.safetyDays
      );

      inventory.push({
        facilityId: facility.id,
        facilityName: facility.shortName,
        medicineId: medicine.id,
        medicineName: medicine.shortName,
        unit: medicine.unit,
        usableUnits: batchSummary.usableUnits,
        expiredUnits: batchSummary.expiredUnits,
        expiringSoonUnits: batchSummary.expiringSoonUnits,
        earliestExpiryDate: batchSummary.earliestExpiryDate,
        earliestExpiryDays: batchSummary.earliestExpiryDays,
        usableBatches: batchSummary.usableBatches,
        expiredBatches: batchSummary.expiredBatches,
        riskStatus
      });

      forecasts.push({
        id: `FC-${medicine.id}-${facility.id}`,
        facilityId: facility.id,
        facilityName: facility.shortName,
        medicineId: medicine.id,
        medicineName: medicine.shortName,
        unit: medicine.unit,
        safetyDays: medicine.safetyDays,
        supplierLeadTimeDays: medicine.supplierLeadTimeDays,
        usableUnits: batchSummary.usableUnits,
        expiredUnits: batchSummary.expiredUnits,
        expiringSoonUnits: batchSummary.expiringSoonUnits,
        usableBatches: batchSummary.usableBatches,
        wma: demand.wma,
        trendPerDay: demand.trendPerDay,
        dailyDemand: demand.dailyDemand,
        recentAvg7d: demand.recentAvg7d,
        priorAvg7d: demand.priorAvg7d,
        simpleDaysToStockout: simpleDays,
        effectiveDaysToStockout: fefo.effectiveDaysToStockout,
        expiringUnusedUnits: fefo.expiringUnusedUnits,
        wasteByBatch: fefo.wasteByBatch,
        projectionSeries: fefo.projectionSeries,
        riskStatus
      });
    }
  }

  const transfers = computeRedistributionPlan({
    facilities: state.facilities,
    medicines: state.medicines,
    travelTimesDays: state.travelTimesDays,
    forecasts,
    rejectedTransferIds: rejectedSet
  });

  const procurement = computeProcurementPlan({
    facilities: state.facilities,
    medicines: state.medicines,
    forecasts,
    transfers
  });

  const atRiskCount = forecasts.filter(
    (f) => f.effectiveDaysToStockout !== null && f.effectiveDaysToStockout <= 7
  ).length;
  const expiringSoonItems = inventory.filter((i) => i.expiringSoonUnits > 0).length;
  const totalUsableUnits = inventory.reduce((sum, i) => sum + i.usableUnits, 0);
  const totalExpiringUnused = forecasts.reduce((sum, f) => sum + f.expiringUnusedUnits, 0);

  const kpis = {
    totalMedicinesTracked: state.medicines.length,
    totalFacilities: state.facilities.length,
    totalUsableUnits,
    atRiskWithin7Days: atRiskCount,
    expiringSoonItems,
    totalExpiringUnused: Number(totalExpiringUnused.toFixed(1)),
    suggestedTransfers: transfers.length,
    procurementOrdersNeeded: procurement.length
  };

  return {
    computedAt: now.toISOString(),
    inventory,
    forecasts,
    transfers,
    procurement,
    kpis
  };
}
