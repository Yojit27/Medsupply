/**
 * Pure MedSupply intelligence engine orchestrator.
 * Combines demand forecasting, FEFO expiry analysis, redistribution,
 * batch expiry actions, and procurement planning.
 * @module engine
 */

import {
  AT_RISK_RUNWAY_DAYS,
  CRITICAL_RUNWAY_DAYS,
  FORECAST_HORIZON_DAYS,
  SAFETY_WARNING_BUFFER_DAYS
} from '../constants.js';
import { forecastDailyDemand, estimateDaysToStockout } from './forecast.js';
import { classifyBatches, simulateFefoUsage } from './expiry.js';
import { computeRedistributionPlan } from './redistribution.js';
import { computeProcurementPlan } from './procurement.js';
import { computeExpiryActions } from './expiryActions.js';

/**
 * Classify risk level for a (facility, medicine) pair.
 * @param {number | null} daysToStockout - Effective days until stockout.
 * @param {number} expiringUnusedUnits - Units projected to expire unused.
 * @param {number} safetyDays - Target safety stock days.
 * @returns {'critical' | 'warning' | 'healthy'} Risk status.
 */
export function classifyRiskStatus(daysToStockout, expiringUnusedUnits, safetyDays) {
  if (daysToStockout !== null && daysToStockout <= CRITICAL_RUNWAY_DAYS) return 'critical';
  if (
    (daysToStockout !== null && daysToStockout <= safetyDays + SAFETY_WARNING_BUFFER_DAYS) ||
    expiringUnusedUnits > 0
  ) {
    return 'warning';
  }
  return 'healthy';
}

/**
 * Group positive-quantity batches by `${facilityId}::${medicineId}`.
 * @param {Array<object>} batches - All batches in state.
 * @returns {Map<string, Array<object>>} Indexed batches.
 */
function indexBatchesByCell(batches) {
  const map = new Map();
  for (const batch of batches) {
    if (!batch || batch.quantity <= 0) continue;
    const key = `${batch.facilityId}::${batch.medicineId}`;
    const list = map.get(key);
    if (list) list.push(batch);
    else map.set(key, [batch]);
  }
  return map;
}

/**
 * Build inventory and forecast entries for one (facility, medicine) cell.
 * @param {object} params - Cell inputs.
 * @returns {{ inventoryItem: object, forecastItem: object }} Derived cell records.
 */
function evaluateCell({ facility, medicine, history, cellBatches, now }) {
  const demand = forecastDailyDemand(history);
  const batchSummary = classifyBatches(cellBatches, now);
  const fefo = simulateFefoUsage(
    batchSummary.usableBatches,
    demand.dailyDemand,
    FORECAST_HORIZON_DAYS
  );
  const simpleDays = estimateDaysToStockout(batchSummary.usableUnits, demand.dailyDemand);
  const riskStatus = classifyRiskStatus(
    fefo.effectiveDaysToStockout,
    fefo.expiringUnusedUnits,
    medicine.safetyDays
  );

  return {
    inventoryItem: {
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
    },
    forecastItem: {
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
      ...demand,
      simpleDaysToStockout: simpleDays,
      effectiveDaysToStockout: fefo.effectiveDaysToStockout,
      expiringUnusedUnits: fefo.expiringUnusedUnits,
      wasteByBatch: fefo.wasteByBatch,
      projectionSeries: fefo.projectionSeries,
      riskStatus
    }
  };
}

/**
 * Evaluate the complete MedSupply state purely from data inputs.
 * @param {object} state - Current supply state.
 * @param {Date} [now=new Date()] - Reference date for expiry calculations.
 * @returns {object} Complete derived intelligence snapshot.
 */
export function evaluateSupplyNetwork(state, now = new Date()) {
  const rejectedSet =
    state.rejectedTransferIds instanceof Set
      ? state.rejectedTransferIds
      : new Set(state.rejectedTransferIds || []);
  const batchesByCell = indexBatchesByCell(state.batches);

  const inventory = [];
  const forecasts = [];

  for (const facility of state.facilities) {
    for (const medicine of state.medicines) {
      const cell = evaluateCell({
        facility,
        medicine,
        history: state.consumptionHistory?.[facility.id]?.[medicine.id] ?? [],
        cellBatches: batchesByCell.get(`${facility.id}::${medicine.id}`) ?? [],
        now
      });
      inventory.push(cell.inventoryItem);
      forecasts.push(cell.forecastItem);
    }
  }

  const transfers = computeRedistributionPlan({
    facilities: state.facilities,
    medicines: state.medicines,
    travelTimesDays: state.travelTimesDays,
    routeLimits: state.routeLimits,
    forecasts,
    rejectedTransferIds: rejectedSet
  });

  const procurement = computeProcurementPlan({
    facilities: state.facilities,
    medicines: state.medicines,
    forecasts,
    transfers
  });

  const expiryActions = computeExpiryActions({ inventory, forecasts, transfers });

  const kpis = {
    totalMedicinesTracked: state.medicines.length,
    totalFacilities: state.facilities.length,
    totalUsableUnits: inventory.reduce((sum, i) => sum + i.usableUnits, 0),
    atRiskWithin7Days: forecasts.filter(
      (f) =>
        f.effectiveDaysToStockout !== null && f.effectiveDaysToStockout <= AT_RISK_RUNWAY_DAYS
    ).length,
    expiringSoonItems: inventory.filter((i) => i.expiringSoonUnits > 0).length,
    totalExpiringUnused: Number(
      forecasts.reduce((sum, f) => sum + f.expiringUnusedUnits, 0).toFixed(1)
    ),
    suggestedTransfers: transfers.length,
    procurementOrdersNeeded: procurement.length,
    expiryActionsCount: expiryActions.length
  };

  return {
    computedAt: now.toISOString(),
    inventory,
    forecasts,
    transfers,
    procurement,
    expiryActions,
    kpis
  };
}
