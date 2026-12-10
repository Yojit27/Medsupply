/**
 * Pure inter-facility redistribution recommendation engine.
 * Enforces donor safety stock, arrival before recipient stockout,
 * post-arrival batch usability before expiry, and route transport capacity limits.
 * @module engine/redistribution
 */

import { RECIPIENT_LEAD_TIME_BUFFER_DAYS, RECIPIENT_RUNWAY_FLOOR_DAYS } from '../constants.js';
import { allocateDonorBatches, findCandidateDonors } from './redistributionHelpers.js';

function createTransferProposal({
  transferId,
  medicine,
  donor,
  recipient,
  donorSafetyStock,
  facilityMap,
  travelDays,
  capacityUnits,
  selectedBatches,
  transferTotal
}) {
  return {
    id: transferId,
    status: 'recommended',
    medicineId: medicine.id,
    medicineName: medicine.shortName,
    unit: medicine.unit,
    fromFacilityId: donor.facilityId,
    fromFacilityName: facilityMap.get(donor.facilityId)?.shortName ?? donor.facilityId,
    toFacilityId: recipient.facilityId,
    toFacilityName: facilityMap.get(recipient.facilityId)?.shortName ?? recipient.facilityId,
    quantity: transferTotal,
    travelDays,
    transport: {
      travelDays,
      capacityUnits,
      utilizationPct: Math.round((transferTotal / capacityUnits) * 100)
    },
    batches: selectedBatches,
    metrics: {
      recipientCurrentStock: recipient.usableUnits,
      recipientDaysToStockout: recipient.effectiveDaysToStockout,
      recipientProjectedDaysAfter: Number(
        ((recipient.usableUnits + transferTotal) / recipient.dailyDemand).toFixed(1)
      ),
      donorCurrentStock: donor.usableUnits,
      donorSafetyStock,
      donorRemainingStock: donor.usableUnits - transferTotal,
      donorExpiringUnusedBefore: donor.expiringUnusedUnits
    }
  };
}

/**
 * Generate redistribution transfer recommendations across facilities.
 * @param {{
 *   facilities: Array<object>,
 *   medicines: Array<object>,
 *   travelTimesDays: Record<string, Record<string, number>>,
 *   routeLimits?: Record<string, Record<string, object>>,
 *   forecasts: Array<object>,
 *   rejectedTransferIds?: Set<string>
 * }} params - Engine state snapshot.
 * @returns {Array<object>} Recommended transfers sorted by urgency.
 */
export function computeRedistributionPlan({
  facilities,
  medicines,
  travelTimesDays,
  routeLimits,
  forecasts,
  rejectedTransferIds = new Set()
}) {
  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const recommendations = [];

  for (const medicine of medicines) {
    const medForecasts = forecasts.filter((f) => f.medicineId === medicine.id);
    const maxRunwayTrigger = Math.max(
      RECIPIENT_RUNWAY_FLOOR_DAYS,
      medicine.supplierLeadTimeDays + RECIPIENT_LEAD_TIME_BUFFER_DAYS
    );
    const recipients = medForecasts
      .filter(
        (f) =>
          f.dailyDemand > 0 &&
          f.effectiveDaysToStockout !== null &&
          f.effectiveDaysToStockout > 0 &&
          f.effectiveDaysToStockout <= maxRunwayTrigger
      )
      .sort((a, b) => a.effectiveDaysToStockout - b.effectiveDaysToStockout);

    if (recipients.length === 0) continue;

    const donorStateMap = new Map(
      medForecasts.map((f) => {
        const safetyStock = Math.ceil(f.dailyDemand * medicine.safetyDays);
        return [
          f.facilityId,
          {
            safetyStock,
            surplusRemaining: Math.max(0, f.usableUnits - safetyStock),
            batches: f.usableBatches.map((b) => ({ ...b, available: b.quantity }))
          }
        ];
      })
    );

    for (const recipient of recipients) {
      let stillNeeded = Math.max(
        0,
        Math.ceil(recipient.dailyDemand * medicine.targetCoverageDays) - recipient.usableUnits
      );
      if (stillNeeded <= 0) continue;

      const donors = findCandidateDonors(
        medForecasts,
        recipient,
        donorStateMap,
        routeLimits,
        travelTimesDays
      );

      for (const { forecast: donor, travelDays, capacityUnits } of donors) {
        if (stillNeeded <= 0) break;
        const transferId = `TXF-${medicine.id}-${donor.facilityId}-${recipient.facilityId}`;
        if (rejectedTransferIds.has(transferId)) continue;

        const dState = donorStateMap.get(donor.facilityId);
        const { selectedBatches, transferTotal } = allocateDonorBatches({
          donorState: dState,
          recipient,
          travelDays,
          capacityUnits,
          neededUnits: stillNeeded
        });

        if (transferTotal >= 1) {
          stillNeeded -= transferTotal;
          recommendations.push(
            createTransferProposal({
              transferId,
              medicine,
              donor,
              recipient,
              donorSafetyStock: dState.safetyStock,
              facilityMap,
              travelDays,
              capacityUnits,
              selectedBatches,
              transferTotal
            })
          );
        }
      }
    }
  }

  return recommendations.sort(
    (a, b) => a.metrics.recipientDaysToStockout - b.metrics.recipientDaysToStockout
  );
}
