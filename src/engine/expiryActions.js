/**
 * Pure batch-level expiry action recommender.
 * Assigns a concrete operational action to every expired or at-risk batch:
 * quarantine/dispose, transfer surplus, reduce next order, or use first (FEFO).
 * @module engine/expiryActions
 */

import { EXPIRING_SOON_DAYS } from '../constants.js';

/**
 * Index recommended outbound transfer allocations by donor batch ID.
 * @param {Array<object>} transfers - Recommended transfers.
 * @returns {Map<string, { quantity: number, toFacilityName: string, transferId: string }>} Batch allocation map.
 */
function indexTransferBatches(transfers) {
  const map = new Map();
  for (const transfer of transfers) {
    for (const allocation of transfer.batches) {
      map.set(allocation.batchId, {
        quantity: allocation.quantity,
        toFacilityName: transfer.toFacilityName,
        transferId: transfer.id
      });
    }
  }
  return map;
}

/**
 * Derive an actionable recommendation for a single at-risk batch.
 * @param {object} params - Batch context.
 * @returns {object} Batch expiry action descriptor.
 */
function buildBatchAction({ batch, item, forecast, transferAlloc, wasteEntry }) {
  const unusedUnits = wasteEntry?.unusedUnits ?? 0;
  let actionKey = 'use-first';
  let recommendedAction = 'Use First (FEFO Priority)';
  let cause = `Batch expires in ${batch.daysUntilExpiry} day(s); FEFO dispensing consumes it before expiry.`;

  if (batch.daysUntilExpiry <= 0) {
    actionKey = 'quarantine-dispose';
    recommendedAction = 'Quarantine & Dispose';
    cause = `Batch expired ${Math.abs(batch.daysUntilExpiry)} day(s) ago and is excluded from usable stock.`;
  } else if (transferAlloc) {
    actionKey = 'transfer';
    recommendedAction = `Transfer ${transferAlloc.quantity} ${item.unit} to ${transferAlloc.toFacilityName}`;
    cause = `${unusedUnits} ${item.unit} projected unused at ${item.facilityName} before expiry while ${transferAlloc.toFacilityName} faces shortage.`;
  } else if (unusedUnits > 0) {
    const reduceQty = Math.max(1, Math.ceil(unusedUnits));
    actionKey = 'reduce-next-order';
    recommendedAction = `Reduce Next Order by ${reduceQty} ${item.unit} & Use First`;
    cause = `${unusedUnits} of ${batch.quantity} ${item.unit} will expire unused in ${batch.daysUntilExpiry} day(s) at ${forecast.dailyDemand} ${item.unit}/day.`;
  }

  return {
    id: `EXP-${batch.id}`,
    batchId: batch.id,
    facilityId: item.facilityId,
    facilityName: item.facilityName,
    medicineId: item.medicineId,
    medicineName: item.medicineName,
    unit: item.unit,
    quantity: batch.quantity,
    expiryDate: batch.expiryDate,
    daysUntilExpiry: batch.daysUntilExpiry,
    unusedUnits,
    dailyDemand: forecast.dailyDemand,
    status: batch.status,
    actionKey,
    recommendedAction,
    cause
  };
}

/**
 * Compute per-batch expiry recommendations across all facilities and medicines.
 * @param {{
 *   inventory: Array<object>,
 *   forecasts: Array<object>,
 *   transfers: Array<object>
 * }} params - Evaluated supply network data.
 * @returns {Array<object>} At-risk batch recommendations sorted by earliest expiry.
 */
export function computeExpiryActions({ inventory, forecasts, transfers }) {
  const forecastMap = new Map(forecasts.map((f) => [`${f.facilityId}::${f.medicineId}`, f]));
  const transferBatchMap = indexTransferBatches(transfers);
  const actions = [];

  for (const item of inventory) {
    const forecast = forecastMap.get(`${item.facilityId}::${item.medicineId}`);
    if (!forecast) continue;

    const wasteMap = new Map(forecast.wasteByBatch.map((w) => [w.batchId, w]));
    const candidateBatches = [...item.expiredBatches, ...item.usableBatches];

    for (const batch of candidateBatches) {
      const wasteEntry = wasteMap.get(batch.id);
      const transferAlloc = transferBatchMap.get(batch.id);
      const isAtRisk =
        batch.daysUntilExpiry <= EXPIRING_SOON_DAYS ||
        Boolean(wasteEntry) ||
        Boolean(transferAlloc);
      if (!isAtRisk) continue;

      actions.push(buildBatchAction({ batch, item, forecast, transferAlloc, wasteEntry }));
    }
  }

  return actions.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
}
