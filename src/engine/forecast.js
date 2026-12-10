/**
 * Pure demand forecasting functions using weighted moving average + linear trend.
 * @module engine/forecast
 */

/**
 * Compute a linearly weighted moving average over a series of daily values.
 * More recent observations receive higher weights (1, 2, ..., n).
 * @param {number[]} values - Chronological daily consumption values (oldest first).
 * @returns {number} Weighted moving average (>= 0).
 */
export function computeWeightedMovingAverage(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;

  let weightedSum = 0;
  let weightTotal = 0;
  for (let i = 0; i < values.length; i += 1) {
    const val = Number.isFinite(values[i]) && values[i] > 0 ? values[i] : 0;
    const weight = i + 1;
    weightedSum += val * weight;
    weightTotal += weight;
  }

  return weightTotal > 0 ? weightedSum / weightTotal : 0;
}

/**
 * Compute ordinary least-squares linear trend (slope per day) over a slice.
 * @param {number[]} values - Chronological daily consumption values.
 * @returns {number} Slope in units per day.
 */
export function computeLinearTrend(values) {
  if (!Array.isArray(values) || values.length < 2) return 0;

  const n = values.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i += 1) {
    const y = Number.isFinite(values[i]) && values[i] > 0 ? values[i] : 0;
    sumX += i;
    sumY += y;
    sumXY += i * y;
    sumXX += i * i;
  }

  const denominator = n * sumXX - sumX * sumX;
  if (denominator === 0) return 0;
  return (n * sumXY - sumX * sumY) / denominator;
}

/**
 * Forecast daily consumption rate using a 30-day weighted moving average
 * adjusted by a 21-day linear trend (projected 3.5 days forward, damped).
 * @param {number[]} history - Up to 90 days of daily consumption (oldest first).
 * @returns {{
 *   wma: number,
 *   trendPerDay: number,
 *   dailyDemand: number,
 *   recentAvg7d: number,
 *   priorAvg7d: number
 * }} Demand forecast metrics.
 */
export function forecastDailyDemand(history) {
  if (!Array.isArray(history) || history.length === 0) {
    return {
      wma: 0,
      trendPerDay: 0,
      dailyDemand: 0,
      recentAvg7d: 0,
      priorAvg7d: 0
    };
  }

  const recent30 = history.slice(-30);
  const recent21 = history.slice(-21);
  const wma = computeWeightedMovingAverage(recent30);
  const trendPerDay = computeLinearTrend(recent21);

  const last7 = history.slice(-7);
  const prev7 = history.slice(-14, -7);
  const avg = (arr) =>
    arr.length > 0 ? arr.reduce((sum, v) => sum + Math.max(0, v), 0) / arr.length : 0;

  const projected = Math.max(0, wma + trendPerDay * 3.5);

  return {
    wma: Number(wma.toFixed(3)),
    trendPerDay: Number(trendPerDay.toFixed(4)),
    dailyDemand: Number(projected.toFixed(2)),
    recentAvg7d: Number(avg(last7).toFixed(2)),
    priorAvg7d: Number(avg(prev7).toFixed(2))
  };
}

/**
 * Estimate simple days to stockout from usable stock and daily demand.
 * @param {number} usableUnits - Currently usable (non-expired) units.
 * @param {number} dailyDemand - Forecasted daily consumption rate.
 * @returns {number | null} Days to stockout, or null when demand is 0 and stock > 0.
 */
export function estimateDaysToStockout(usableUnits, dailyDemand) {
  if (usableUnits <= 0) return 0;
  if (dailyDemand <= 0) return null;
  return Number((usableUnits / dailyDemand).toFixed(1));
}
