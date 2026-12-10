/**
 * Pure inter-facility redistribution recommendation engine.
 *
 * Enforces three invariants on every transfer:
 * 1. Donor keeps at least its required safety stock.
 * 2. Transfer arrives strictly before recipient stockout (travelDays < daysToStockout).
 * 3. Transferred batches (selected FEFO) remain usable after transit and can be
 *    consumed by the recipient before expiry.
 *
 * @module engine/redistribution
 */

/**
 * Determine how many units of a candidate donor batch can be consumed by the
 * recipient before that batch expires, factoring in transit and earlier recipient stock.
 * @param {object} batch - Donor batch with `daysUntilExpiry` and `available`.
 * @param {number} travelDays - Transit duration in days.
 * @param {number} recipientDemand - Recipient daily demand.
 * @param {number} earlierRecipientUnits - Units at recipient that expire sooner than `batch`.
 * @returns {number} Maximum units usable before expiry.
 */
function maxUsableBeforeExpiry(batch, travelDays, recipientDemand, earlierRecipientUnits) {
  if (recipientDemand <= 0) return 0;
  const remainingLifeOnArrival = batch.daysUntilExpiry - travelDays;
  if (remainingLifeOnArrival < 1) return 0;

  const daysOccupiedByEarlierStock = earlierRecipientUnits / recipientDemand;
  const availableWindowDays = Math.max(
    0,
    batch.daysUntilExpiry - Math.max(travelDays, daysOccupiedByEarlierStock)
  );
  return Math.floor(availableWindowDays * recipientDemand);
}

/**
 * Generate redistribution transfer recommendations across facilities.
 * @param {{
 *   facilities: Array<object>,
 *   medicines: Array<object>,
 *   travelTimesDays: Record<string, Record<string, number>>,
 *   forecasts: Array<object>,
 *   rejectedTransferIds?: Set<string>
 * }} params - Engine state snapshot.
 * @returns {Array<object>} Recommended transfers sorted by urgency.
 */
export function computeRedistributionPlan({
  facilities,
  medicines,
  travelTimesDays,
  forecasts,
  rejectedTransferIds = new Set()
}) {
  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const recommendations = [];

  for (const medicine of medicines) {
    const medForecasts = forecasts.filter((f) => f.medicineId === medicine.id);

    // Recipients needing stock: runway <= 7 days (or <= lead time + 2) and > 0
    const recipients = medForecasts
      .filter(
        (f) =>
          f.dailyDemand > 0 &&
          f.effectiveDaysToStockout !== null &&
          f.effectiveDaysToStockout > 0 &&
          f.effectiveDaysToStockout <= Math.max(7, medicine.supplierLeadTimeDays + 2)
      )
      .sort((a, b) => a.effectiveDaysToStockout - b.effectiveDaysToStockout);

    if (recipients.length === 0) continue;

    // Track remaining donatable pool per facility for this medicine
    const donorState = new Map();
    for (const f of medForecasts) {
      const safetyStock = Math.ceil(f.dailyDemand * medicine.safetyDays);
      const surplus = Math.max(0, f.usableUnits - safetyStock);
      donorState.set(f.facilityId, {
        forecast: f,
        safetyStock,
        surplusRemaining: surplus,
        batches: f.usableBatches.map((b) => ({ ...b, available: b.quantity }))
      });
    }

    for (const recipient of recipients) {
      const targetUnits = Math.ceil(recipient.dailyDemand * medicine.targetCoverageDays);
      let stillNeeded = Math.max(0, targetUnits - recipient.usableUnits);
      if (stillNeeded <= 0) continue;

      // Sort candidate donors: prioritize donors with expiring unused stock, then shortest travel
      const candidateDonors = medForecasts
        .filter((d) => d.facilityId !== recipient.facilityId)
        .map((d) => {
          const travelDays = travelTimesDays[d.facilityId]?.[recipient.facilityId] ?? Infinity;
          return { forecast: d, travelDays };
        })
        .filter(
          ({ forecast: d, travelDays }) =>
            Number.isFinite(travelDays) &&
            travelDays < recipient.effectiveDaysToStockout &&
            (donorState.get(d.facilityId)?.surplusRemaining ?? 0) >= 1
        )
        .sort((a, b) => {
          const wasteDiff = b.forecast.expiringUnusedUnits - a.forecast.expiringUnusedUnits;
          if (Math.abs(wasteDiff) > 0.5) return wasteDiff;
          if (a.travelDays !== b.travelDays) return a.travelDays - b.travelDays;
          return b.forecast.usableUnits - a.forecast.usableUnits;
        });

      for (const { forecast: donor, travelDays } of candidateDonors) {
        if (stillNeeded <= 0) break;

        const transferId = `TXF-${medicine.id}-${donor.facilityId}-${recipient.facilityId}`;
        if (rejectedTransferIds.has(transferId)) continue;

        const dState = donorState.get(donor.facilityId);
        if (!dState || dState.surplusRemaining < 1) continue;

        const selectedBatches = [];
        let transferTotal = 0;

        for (const batch of dState.batches) {
          if (batch.available <= 0 || stillNeeded <= 0 || dState.surplusRemaining <= 0) {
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
            Math.min(batch.available, dState.surplusRemaining, stillNeeded, usableCap)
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
            dState.surplusRemaining -= take;
            stillNeeded -= take;
            transferTotal += take;
          }
        }

        if (transferTotal >= 1) {
          const donorFacility = facilityMap.get(donor.facilityId);
          const recipientFacility = facilityMap.get(recipient.facilityId);
          const donorRemaining = donor.usableUnits - transferTotal;
          const projectedRecipientDays = Number(
            ((recipient.usableUnits + transferTotal) / recipient.dailyDemand).toFixed(1)
          );

          recommendations.push({
            id: transferId,
            status: 'recommended',
            medicineId: medicine.id,
            medicineName: medicine.shortName,
            unit: medicine.unit,
            fromFacilityId: donor.facilityId,
            fromFacilityName: donorFacility?.shortName ?? donor.facilityId,
            toFacilityId: recipient.facilityId,
            toFacilityName: recipientFacility?.shortName ?? recipient.facilityId,
            quantity: transferTotal,
            travelDays,
            batches: selectedBatches,
            metrics: {
              recipientCurrentStock: recipient.usableUnits,
              recipientDaysToStockout: recipient.effectiveDaysToStockout,
              recipientProjectedDaysAfter: projectedRecipientDays,
              donorCurrentStock: donor.usableUnits,
              donorSafetyStock: dState.safetyStock,
              donorRemainingStock: donorRemaining,
              donorExpiringUnusedBefore: donor.expiringUnusedUnits
            }
          });
        }
      }
    }
  }

  return recommendations.sort(
    (a, b) => a.metrics.recipientDaysToStockout - b.metrics.recipientDaysToStockout
  );
}
