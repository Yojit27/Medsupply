/**
 * Recommendation explainability service.
 * Always builds a deterministic plain-English template from engine outputs.
 * When GEMINI_API_KEY is configured, asks Gemini to rephrase the template while
 * preserving all figures, falling back seamlessly to the template on any error.
 * @module services/explainService
 */

import { createAppError } from '../store/supplyStore.js';

/**
 * Format a numeric days-to-stockout value for human-readable prose.
 * @param {number | null} days - Effective days to stockout.
 * @returns {string} Readable duration label.
 */
function formatDays(days) {
  if (days === null || days === undefined) return 'no projected stockout';
  return `${days} day${days === 1 ? '' : 's'}`;
}

/**
 * Build a deterministic plain-English explanation and structured evidence
 * directly from engine values.
 * @param {{ type: string, id: string }} request - Target recommendation selector.
 * @param {object} snapshot - Current store snapshot.
 * @returns {{
 *   title: string,
 *   templateText: string,
 *   evidence: Array<{ label: string, value: string }>
 * }} Deterministic explanation bundle.
 */
export function buildEngineTemplate({ type, id }, snapshot) {
  const { evaluation, transferHistory } = snapshot;

  if (type === 'transfer') {
    const transfer =
      evaluation.transfers.find((t) => t.id === id) ||
      transferHistory.find((t) => t.id === id);

    if (!transfer) {
      throw createAppError(404, `Transfer ${id} was not found.`);
    }

    const m = transfer.metrics;
    const batchSummary = transfer.batches
      .map((b) => `${b.quantity} ${transfer.unit} (expires in ${b.daysUntilExpiry}d)`)
      .join(', ');

    const wasteClause =
      m.donorExpiringUnusedBefore > 0
        ? `At the same time, ${transfer.fromFacilityName} is projected to have ${m.donorExpiringUnusedBefore} ${transfer.unit} expire unused before consumption. `
        : '';

    const templateText =
      `${transfer.toFacilityName} holds ${m.recipientCurrentStock} ${transfer.unit} of ${transfer.medicineName} ` +
      `(${formatDays(m.recipientDaysToStockout)} of stock remaining). ` +
      `${wasteClause}` +
      `Transferring ${transfer.quantity} ${transfer.unit} from ${transfer.fromFacilityName} takes ${transfer.travelDays} day` +
      `${transfer.travelDays === 1 ? '' : 's'}—arriving before stockout, extending ${transfer.toFacilityName}'s runway to ` +
      `${m.recipientProjectedDaysAfter} days while keeping ${transfer.fromFacilityName} at ${m.donorRemainingStock} ${transfer.unit} ` +
      `(above its ${m.donorSafetyStock}-${transfer.unit} safety stock). ` +
      `Earliest-expiring batches selected: ${batchSummary}.`;

    return {
      title: `Transfer ${transfer.quantity} ${transfer.unit} of ${transfer.medicineName}`,
      templateText,
      evidence: [
        { label: 'Recipient Stock', value: `${m.recipientCurrentStock} ${transfer.unit}` },
        { label: 'Recipient Runway', value: formatDays(m.recipientDaysToStockout) },
        { label: 'Runway After Transfer', value: `${m.recipientProjectedDaysAfter} days` },
        { label: 'Transit Time', value: `${transfer.travelDays} day(s)` },
        { label: 'Donor Safety Stock', value: `${m.donorSafetyStock} ${transfer.unit}` },
        { label: 'Donor Remaining', value: `${m.donorRemainingStock} ${transfer.unit}` }
      ]
    };
  }

  if (type === 'procurement') {
    const order = evaluation.procurement.find((p) => p.id === id);
    if (!order) {
      throw createAppError(404, `Procurement recommendation ${id} was not found.`);
    }

    const m = order.metrics;
    const inboundNote =
      m.inboundTransferUnits > 0
        ? `Even after accounting for ${m.inboundTransferUnits} ${order.unit} from suggested transfers, `
        : '';

    const templateText =
      `${order.facilityName} has ${m.usableStock} usable ${order.unit} of ${order.medicineName} ` +
      `(${formatDays(m.daysToStockout)} at ${m.dailyDemand} ${order.unit}/day). ` +
      `${inboundNote}` +
      `covering the ${order.supplierLeadTimeDays}-day supplier lead time plus ${order.targetCoverageDays}-day target coverage ` +
      `requires ${m.requiredForHorizon} ${order.unit}. Ordering only the net gap of ${order.orderQuantity} ${order.unit} ` +
      `prevents stockout without over-ordering.`;

    return {
      title: `Procure ${order.orderQuantity} ${order.unit} of ${order.medicineName}`,
      templateText,
      evidence: [
        { label: 'Usable Stock', value: `${m.usableStock} ${order.unit}` },
        { label: 'Daily Demand (WMA + Trend)', value: `${m.dailyDemand} ${order.unit}/day` },
        { label: 'Days to Stockout', value: formatDays(m.daysToStockout) },
        { label: 'Supplier Lead Time', value: `${order.supplierLeadTimeDays} days` },
        { label: 'Horizon Requirement', value: `${m.requiredForHorizon} ${order.unit}` },
        { label: 'Net Order Gap', value: `${order.orderQuantity} ${order.unit}` }
      ]
    };
  }

  if (type === 'forecast' || type === 'expiry') {
    const fc = evaluation.forecasts.find((f) => f.id === id);
    if (!fc) {
      throw createAppError(404, `Forecast ${id} was not found.`);
    }

    const trendDir =
      fc.trendPerDay > 0.005 ? 'rising' : fc.trendPerDay < -0.005 ? 'easing' : 'steady';
    const expiryNote =
      fc.expiringUnusedUnits > 0
        ? `FEFO simulation projects ${fc.expiringUnusedUnits} ${fc.unit} will expire unused unless redistributed or consumed sooner. `
        : '';
    const expiredNote =
      fc.expiredUnits > 0
        ? `${fc.expiredUnits} expired ${fc.unit} are excluded from usable stock. `
        : '';

    const templateText =
      `${fc.facilityName} holds ${fc.usableUnits} usable ${fc.unit} of ${fc.medicineName}. ` +
      `Based on a 30-day weighted moving average (${fc.wma} ${fc.unit}/day) and ${trendDir} 21-day trend ` +
      `(${fc.trendPerDay >= 0 ? '+' : ''}${fc.trendPerDay}/day), projected demand is ${fc.dailyDemand} ${fc.unit}/day, ` +
      `giving an effective runway of ${formatDays(fc.effectiveDaysToStockout)}. ` +
      `${expiryNote}${expiredNote}`.trim();

    return {
      title: `${fc.medicineName} at ${fc.facilityName}`,
      templateText,
      evidence: [
        { label: 'Usable Stock', value: `${fc.usableUnits} ${fc.unit}` },
        { label: 'Weighted Moving Avg', value: `${fc.wma} ${fc.unit}/day` },
        { label: 'Daily Trend Slope', value: `${fc.trendPerDay >= 0 ? '+' : ''}${fc.trendPerDay}/day` },
        { label: 'Projected Burn Rate', value: `${fc.dailyDemand} ${fc.unit}/day` },
        { label: 'Effective Runway', value: formatDays(fc.effectiveDaysToStockout) },
        { label: 'Projected Unused Expiry', value: `${fc.expiringUnusedUnits} ${fc.unit}` }
      ]
    };
  }

  throw createAppError(400, 'Unsupported explanation type.');
}

/**
 * Ask Gemini to rephrase an engine template in clear plain English without
 * altering any metrics. Returns null on any error so callers fall back cleanly.
 * @param {string} templateText - Deterministic engine explanation.
 * @param {{ apiKey: string, model: string, fetchImpl?: typeof fetch, timeoutMs?: number }} options - Gemini options.
 * @returns {Promise<string | null>} Rephrased text or null on failure.
 */
async function rephraseWithGemini(
  templateText,
  { apiKey, model, fetchImpl = fetch, timeoutMs = 6000 }
) {
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text:
                'You are a healthcare supply-chain coordinator assistant. ' +
                'Rephrase the provided recommendation in 2-3 concise, plain-English sentences. ' +
                'Preserve every number, unit, facility name, and medicine name verbatim. Never invent facts.'
            }
          ]
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: templateText }]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 220
        }
      })
    });

    if (!response.ok) return null;

    const data = await response.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof candidateText !== 'string' || !candidateText.trim()) {
      return null;
    }

    return candidateText.trim();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generate an explanation for a recommendation or forecast.
 * Uses Gemini rephrasing only when GEMINI_API_KEY is present and succeeds;
 * otherwise returns the deterministic engine template.
 * @param {{ type: string, id: string }} request - Target recommendation selector.
 * @param {object} snapshot - Current supply store snapshot.
 * @param {{ geminiApiKey?: string, geminiModel?: string, fetchImpl?: typeof fetch, timeoutMs?: number }} [config] - Config options.
 * @returns {Promise<{
 *   title: string,
 *   explanation: string,
 *   template: string,
 *   source: 'gemini' | 'template',
 *   evidence: Array<{ label: string, value: string }>
 * }>} Explanation response payload.
 */
export async function explainRecommendation(request, snapshot, config = {}) {
  const bundle = buildEngineTemplate(request, snapshot);

  let explanation = bundle.templateText;
  let source = 'template';

  if (config.geminiApiKey) {
    const rephrased = await rephraseWithGemini(bundle.templateText, {
      apiKey: config.geminiApiKey,
      model: config.geminiModel || 'gemini-2.5-flash',
      fetchImpl: config.fetchImpl,
      timeoutMs: config.timeoutMs
    });

    if (rephrased) {
      explanation = rephrased;
      source = 'gemini';
    }
  }

  return {
    title: bundle.title,
    explanation,
    template: bundle.templateText,
    source,
    evidence: bundle.evidence
  };
}
