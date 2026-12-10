/**
 * Deterministic plain-English explanation template builders.
 * Every explanation explicitly names the affected facility, cause, and action.
 * @module services/explainTemplates
 */

import { TREND_THRESHOLD_PER_DAY } from '../constants.js';
import { createAppError } from '../store/supplyStore.js';

function formatDays(days) {
  if (days === null || days === undefined) return 'no projected stockout';
  return `${days} day${days === 1 ? '' : 's'}`;
}

function buildTransferTemplate(id, evaluation, transferHistory) {
  const transfer =
    evaluation.transfers.find((t) => t.id === id) || transferHistory.find((t) => t.id === id);
  if (!transfer) throw createAppError(404, `Transfer ${id} was not found.`);

  const m = transfer.metrics;
  const capacity = transfer.transport?.capacityUnits ?? transfer.quantity;
  const wasteCause =
    m.donorExpiringUnusedBefore > 0
      ? ` while ${transfer.fromFacilityName} risks ${m.donorExpiringUnusedBefore} ${transfer.unit} expiring unused`
      : '';
  const templateText =
    `Cause: ${transfer.toFacilityName} has only ${m.recipientCurrentStock} ${transfer.unit} of ${transfer.medicineName} ` +
    `(${formatDays(m.recipientDaysToStockout)} runway)${wasteCause}. ` +
    `Suggested action: Transfer ${transfer.quantity} ${transfer.unit} from ${transfer.fromFacilityName} to ` +
    `${transfer.toFacilityName} (${transfer.travelDays}d transit, ${transfer.quantity}/${capacity} ${transfer.unit} route capacity), ` +
    `extending ${transfer.toFacilityName}'s runway to ${m.recipientProjectedDaysAfter} days while keeping ` +
    `${transfer.fromFacilityName} at ${m.donorRemainingStock} ${transfer.unit} (safety stock: ${m.donorSafetyStock}).`;

  return {
    title: `Transfer ${transfer.quantity} ${transfer.unit} of ${transfer.medicineName}`,
    templateText,
    evidence: [
      {
        label: 'Affected Facilities',
        value: `${transfer.fromFacilityName} → ${transfer.toFacilityName}`
      },
      {
        label: 'Recipient Runway',
        value: `${formatDays(m.recipientDaysToStockout)} → ${m.recipientProjectedDaysAfter} days`
      },
      {
        label: 'Transit & Capacity',
        value: `${transfer.travelDays}d · ${transfer.quantity}/${capacity} ${transfer.unit}`
      },
      {
        label: 'Donor After Transfer',
        value: `${m.donorRemainingStock} ${transfer.unit} (min ${m.donorSafetyStock})`
      }
    ]
  };
}

function buildProcurementTemplate(id, evaluation) {
  const order = evaluation.procurement.find((p) => p.id === id);
  if (!order) throw createAppError(404, `Procurement recommendation ${id} was not found.`);

  const m = order.metrics;
  const inboundClause =
    m.inboundTransferUnits > 0
      ? ` and ${m.inboundTransferUnits} ${order.unit} pending inbound transfers`
      : '';
  const templateText =
    `Cause: ${order.facilityName} has ${m.usableStock} usable ${order.unit} of ${order.medicineName} ` +
    `(${formatDays(m.daysToStockout)} at ${m.dailyDemand} ${order.unit}/day)${inboundClause}, below the ` +
    `${m.requiredForHorizon}-${order.unit} requirement for its ${order.supplierLeadTimeDays}-day lead time plus ` +
    `${order.targetCoverageDays}-day coverage. Suggested action: Place an order for ${order.orderQuantity} ${order.unit} ` +
    `for ${order.facilityName} to close only the net gap.`;

  return {
    title: `Procure ${order.orderQuantity} ${order.unit} of ${order.medicineName}`,
    templateText,
    evidence: [
      { label: 'Affected Facility', value: order.facilityName },
      {
        label: 'Usable Stock / Burn',
        value: `${m.usableStock} ${order.unit} (${m.dailyDemand}/day)`
      },
      { label: 'Supplier Lead Time', value: `${order.supplierLeadTimeDays} days` },
      { label: 'Suggested Order Gap', value: `${order.orderQuantity} ${order.unit}` }
    ]
  };
}

function buildForecastTemplate(id, evaluation) {
  const fc = evaluation.forecasts.find((f) => f.id === id);
  if (!fc) throw createAppError(404, `Forecast ${id} was not found.`);

  const trendDir =
    fc.trendPerDay > TREND_THRESHOLD_PER_DAY
      ? 'rising'
      : fc.trendPerDay < -TREND_THRESHOLD_PER_DAY
        ? 'easing'
        : 'steady';
  const action =
    fc.effectiveDaysToStockout !== null &&
    fc.effectiveDaysToStockout <= fc.supplierLeadTimeDays
      ? `Suggested action: Expedite transfer or emergency order for ${fc.facilityName}.`
      : fc.expiringUnusedUnits > 0
        ? `Suggested action: Prioritize FEFO use or transfer surplus from ${fc.facilityName} before expiry.`
        : `Suggested action: Maintain routine monitoring at ${fc.facilityName}.`;

  const templateText =
    `Cause: ${fc.facilityName} holds ${fc.usableUnits} usable ${fc.unit} of ${fc.medicineName} ` +
    `with a ${trendDir} demand rate of ${fc.dailyDemand} ${fc.unit}/day (30d WMA: ${fc.wma}), ` +
    `yielding ${formatDays(fc.effectiveDaysToStockout)} runway and ${fc.expiringUnusedUnits} ${fc.unit} projected unused. ${action}`;

  return {
    title: `${fc.medicineName} at ${fc.facilityName}`,
    templateText,
    evidence: [
      { label: 'Affected Facility', value: fc.facilityName },
      { label: 'Usable Stock', value: `${fc.usableUnits} ${fc.unit}` },
      { label: 'WMA + Trend Burn', value: `${fc.dailyDemand} ${fc.unit}/day` },
      { label: 'Effective Runway', value: formatDays(fc.effectiveDaysToStockout) }
    ]
  };
}

function buildExpiryTemplate(id, evaluation) {
  const batchAction = evaluation.expiryActions.find((a) => a.id === id);
  if (!batchAction) return buildForecastTemplate(id, evaluation);

  const templateText =
    `Cause: At ${batchAction.facilityName}, batch ${batchAction.batchId} (${batchAction.quantity} ${batchAction.unit} of ` +
    `${batchAction.medicineName}, expiring ${batchAction.expiryDate}): ${batchAction.cause} ` +
    `Suggested action: ${batchAction.recommendedAction} at ${batchAction.facilityName}.`;

  return {
    title: `Expiry Action: ${batchAction.batchId} (${batchAction.medicineName})`,
    templateText,
    evidence: [
      { label: 'Affected Facility', value: batchAction.facilityName },
      {
        label: 'Batch & Expiry',
        value: `${batchAction.batchId} (${batchAction.daysUntilExpiry}d)`
      },
      { label: 'Projected Unused', value: `${batchAction.unusedUnits} ${batchAction.unit}` },
      { label: 'Suggested Action', value: batchAction.recommendedAction }
    ]
  };
}

/**
 * Build a deterministic plain-English explanation from engine values.
 * @param {{ type: string, id: string }} request - Recommendation selector.
 * @param {object} snapshot - Current store snapshot.
 * @returns {{ title: string, templateText: string, evidence: Array<object> }} Template bundle.
 */
export function buildEngineTemplate({ type, id }, snapshot) {
  const { evaluation, transferHistory } = snapshot;
  if (type === 'transfer') return buildTransferTemplate(id, evaluation, transferHistory);
  if (type === 'procurement') return buildProcurementTemplate(id, evaluation);
  if (type === 'forecast') return buildForecastTemplate(id, evaluation);
  if (type === 'expiry') return buildExpiryTemplate(id, evaluation);
  throw createAppError(400, 'Unsupported explanation type.');
}
