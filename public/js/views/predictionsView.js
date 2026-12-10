/**
 * Demand predictions and stockout trajectory page renderer.
 * @module public/js/views/predictionsView
 */

import { escapeHtml, renderForecastChartAndTable } from '../charts.js?v=20261210-1';
import { formatRunway, renderBadge, renderWhyButton } from './shared.js?v=20261210-1';

/**
 * Render the Predictions page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderPredictionsView(state) {
  const { predictionsData, forecastChartAsTable } = state;
  const sorted = [...predictionsData.forecasts].sort(
    (a, b) => (a.effectiveDaysToStockout ?? 9999) - (b.effectiveDaysToStockout ?? 9999)
  );

  const rows = sorted
    .map(
      (fc) => `
      <tr>
        <td><strong>${escapeHtml(fc.medicineName)}</strong></td>
        <td>${escapeHtml(fc.facilityName)}</td>
        <td>${escapeHtml(fc.usableUnits)} ${escapeHtml(fc.unit)}</td>
        <td>${escapeHtml(fc.wma)} / day</td>
        <td>${fc.trendPerDay >= 0 ? '+' : ''}${escapeHtml(fc.trendPerDay)}</td>
        <td>${escapeHtml(fc.dailyDemand)} / day</td>
        <td><strong>${formatRunway(fc.effectiveDaysToStockout)}</strong></td>
        <td>${escapeHtml(fc.expiringUnusedUnits)} ${escapeHtml(fc.unit)}</td>
        <td>${renderBadge(fc.riskStatus)}</td>
        <td>${renderWhyButton('forecast', fc.id, `${fc.medicineName} at ${fc.facilityName}`)}</td>
      </tr>`
    )
    .join('');

  return `
    <section class="panel" aria-label="Forecast trajectory chart">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">14-Day Stockout Trajectory</h2>
          <p class="panel-subtitle">Weighted moving average (30d) + linear trend (21d) with FEFO batch expiry</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-chart-table" aria-controls="forecast-chart-table-wrap" aria-pressed="${forecastChartAsTable ? 'true' : 'false'}">
          ${forecastChartAsTable ? 'Show Chart' : 'Text Table'}
        </button>
      </div>
      ${renderForecastChartAndTable(predictionsData.forecasts, forecastChartAsTable)}
    </section>

    <section class="panel" aria-label="Full predictions table">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">All Facility–Medicine Forecasts</h2>
          <p class="panel-subtitle">Sorted by earliest effective stockout date</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Medicine</th>
              <th scope="col">Facility</th>
              <th scope="col">Usable Stock</th>
              <th scope="col">30d WMA</th>
              <th scope="col">21d Trend</th>
              <th scope="col">Forecast Burn</th>
              <th scope="col">Effective Runway</th>
              <th scope="col">Expiring Unused</th>
              <th scope="col">Status</th>
              <th scope="col">Explain</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
  `;
}
