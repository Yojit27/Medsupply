/**
 * Helper functions for FEFO batch allocation and route constraint resolution.
 * @module engine/redistributionHelpers
 */

import { DEFAULT_TRANSFER_CAPACITY_UNITS } from '../constants.js';

function maxUsableBeforeExpiry(batch, travelDays, recipientDemand, earlierRecipientUnits) {
  if (recipientDemand <= 0 || batch.daysUntilExpiry - travelDays < 1) return 0;
  const occupiedDays = earlierRecipientUnits / recipientDemand;
  const availableDays = Math.max(
    0,
    batch.daysUntilExpiry - Math.max(travelDays, occupiedDays)
  );
  return Math.floor(availableDays * recipientDemand);
}

/**
 * Resolve route travel time and capacity limit between two facilities.
 * @param {Record<string, Record<string, object>> | undefined} routeLimits - Route limit table.
 * @param {Record<string, Record<string, number>>} travelTimesDays - Legacy travel time matrix.
 * @param {string} fromId - Donor facility ID.
 * @param {string} toId - Recipient facility ID.
 * @returns {{ travelDays: number, capacityUnits: number }} Route constraints.
 */
export function getRouteConstraint(routeLimits, travelTimesDays, fromId, toId) {
  const configured = routeLimits?.[fromId]?.[toId];
  if (configured) return configured;

  const travelDays = travelTimesDays?.[fromId]?.[toId] ?? Infinity;
  return {
    travelDays,
    capacityUnits: Number.isFinite(travelDays) ? DEFAULT_TRANSFER_CAPACITY_UNITS : 0
  };
}

/**
 * Allocate FEFO batches from one donor to one recipient subject to route capacity.
 * @param {object} params - Allocation inputs.
 * @returns {{ selectedBatches: Array<object>, transferTotal: number }} Allocation result.
 */
export function allocateDonorBatches({
  donorState,
  recipient,
  travelDays,
  capacityUnits,
  neededUnits
}) {
  const selectedBatches = [];
  let transferTotal = 0;
  let remainingNeed = neededUnits;
  let remainingCapacity = capacityUnits;

  for (const batch of donorState.batches) {
    if (
      batch.available <= 0 ||
      remainingNeed <= 0 ||
      donorState.surplusRemaining <= 0 ||
      remainingCapacity <= 0
    ) {
      continue;
    }

    const earlierRecipientUnits = recipient.usableBatches
      .filter((rb) => rb.daysUntilExpiry < batch.daysUntilExpiry)
      .reduce((sum, rb) => sum + rb.quantity, 0);

    const usableCap = maxUsableBeforeExpiry(
      batch,
      travelDays,
      recipient.dailyDemand,
      earlierRecipientUnits
    );
    const take = Math.floor(
      Math.min(
        batch.available,
        donorState.surplusRemaining,
        remainingNeed,
        remainingCapacity,
        usableCap
      )
    );

    if (take >= 1) {
      selectedBatches.push({
        batchId: batch.id,
        quantity: take,
        expiryDate: batch.expiryDate,
        daysUntilExpiry: batch.daysUntilExpiry,
        daysLeftOnArrival: batch.daysUntilExpiry - travelDays
      });
      batch.available -= take;
      donorState.surplusRemaining -= take;
      remainingNeed -= take;
      remainingCapacity -= take;
      transferTotal += take;
    }
  }

  return { selectedBatches, transferTotal };
}

/**
 * Build ranked candidate donors for a single recipient.
 * @param {Array<object>} medForecasts - Forecasts for one medicine.
 * @param {object} recipient - Recipient forecast.
 * @param {Map<string, object>} donorStateMap - Mutable donor surplus pool.
 * @param {object} routeLimits - Route limit table.
 * @param {object} travelTimesDays - Travel times matrix.
 * @returns {Array<object>} Ranked donor entries.
 */
export function findCandidateDonors(
  medForecasts,
  recipient,
  donorStateMap,
  routeLimits,
  travelTimesDays
) {
  return medForecasts
    .filter((d) => d.facilityId !== recipient.facilityId)
    .map((d) => ({
      forecast: d,
      ...getRouteConstraint(routeLimits, travelTimesDays, d.facilityId, recipient.facilityId)
    }))
    .filter(
      ({ forecast: d, travelDays, capacityUnits }) =>
        Number.isFinite(travelDays) &&
        capacityUnits >= 1 &&
        travelDays < recipient.effectiveDaysToStockout &&
        (donorStateMap.get(d.facilityId)?.surplusRemaining ?? 0) >= 1
    )
    .sort((a, b) => {
      const wasteDiff = b.forecast.expiringUnusedUnits - a.forecast.expiringUnusedUnits;
      if (Math.abs(wasteDiff) > 0.5) return wasteDiff;
      if (a.travelDays !== b.travelDays) return a.travelDays - b.travelDays;
      return b.forecast.usableUnits - a.forecast.usableUnits;
    });
}
