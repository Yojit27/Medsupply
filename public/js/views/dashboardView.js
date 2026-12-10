/**
 * Dashboard overview page renderer.
 * @module public/js/views/dashboardView
 */

import {
  escapeHtml,
  renderFacilityNetworkMap,
  renderForecastChartAndTable
} from '../charts.js?v=20261210-1';
import {
  formatRunway,
  renderBadge,
  renderKpiRow,
  renderWhyButton
} from './shared.js?v=20261210-1';

function renderRecommendationsCard(criticalForecast, featuredTransfer, featuredProc) {
  return `
    <article class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">AI Recommendations</h2>
          <p class="panel-subtitle">Every recommendation is explainable</p>
        </div>
      </div>
      <div class="rec-list">
        ${
          criticalForecast
            ? `<div class="rec-card rec-card-critical">
                <div class="rec-card-top">
                  <h3 class="rec-card-title">Prevent Stockout: ${escapeHtml(criticalForecast.medicineName)}</h3>
                  ${renderBadge('critical')}
                </div>
                <p class="rec-card-desc">${escapeHtml(criticalForecast.facilityName)} has ${escapeHtml(criticalForecast.usableUnits)} ${escapeHtml(criticalForecast.unit)} (${formatRunway(criticalForecast.effectiveDaysToStockout)}).</p>
                <div class="card-actions">
                  ${renderWhyButton('forecast', criticalForecast.id, `${criticalForecast.medicineName} stockout alert`)}
                  <a href="#predictions" class="btn btn-secondary btn-sm">Inspect</a>
                </div>
              </div>`
            : ''
        }
        ${
          featuredTransfer
            ? `<div class="rec-card rec-card-transfer">
                <div class="rec-card-top">
                  <h3 class="rec-card-title">Redistribute: ${escapeHtml(featuredTransfer.medicineName)}</h3>
                  ${renderBadge('recommended', 'Transfer')}
                </div>
                <p class="rec-card-desc">Move ${escapeHtml(featuredTransfer.quantity)} ${escapeHtml(featuredTransfer.unit)} from ${escapeHtml(featuredTransfer.fromFacilityName)} to ${escapeHtml(featuredTransfer.toFacilityName)} (${escapeHtml(featuredTransfer.travelDays)}d · cap ${escapeHtml(featuredTransfer.transport.capacityUnits)}).</p>
                <div class="card-actions">
                  ${renderWhyButton('transfer', featuredTransfer.id, `${featuredTransfer.medicineName} transfer`)}
                  <a href="#redistribution" class="btn btn-secondary btn-sm">View Plan</a>
                </div>
              </div>`
            : ''
        }
        ${
          featuredProc
            ? `<div class="rec-card rec-card-procurement">
                <div class="rec-card-top">
                  <h3 class="rec-card-title">Procure: ${escapeHtml(featuredProc.medicineName)}</h3>
                  ${renderBadge(featuredProc.urgency)}
                </div>
                <p class="rec-card-desc">Order ${escapeHtml(featuredProc.orderQuantity)} ${escapeHtml(featuredProc.unit)} for ${escapeHtml(featuredProc.facilityName)} (Lead time: ${escapeHtml(featuredProc.supplierLeadTimeDays)}d).</p>
                <div class="card-actions">
                  ${renderWhyButton('procurement', featuredProc.id, `${featuredProc.medicineName} procurement`)}
                  <a href="#procurement" class="btn btn-secondary btn-sm">Review</a>
                </div>
              </div>`
            : ''
        }
      </div>
    </article>
  `;
}

function renderFeaturedTransferCard(featuredTransfer) {
  if (!featuredTransfer) {
    return '<p class="panel-subtitle">No pending transfers right now. Reset simulation or inspect Redistribution history.</p>';
  }
  return `
    <div class="transfer-route">
      <div class="route-box route-box-donor">
        <p class="route-facility">${escapeHtml(featuredTransfer.fromFacilityName)}</p>
        <p class="route-stock">${escapeHtml(featuredTransfer.metrics.donorCurrentStock)} ${escapeHtml(featuredTransfer.unit)} (Donor)</p>
      </div>
      <span class="route-arrow" aria-hidden="true">→</span>
      <div class="route-box route-box-recipient">
        <p class="route-facility">${escapeHtml(featuredTransfer.toFacilityName)}</p>
        <p class="route-stock">${escapeHtml(featuredTransfer.metrics.recipientCurrentStock)} ${escapeHtml(featuredTransfer.unit)} (At Risk)</p>
      </div>
    </div>
    <p class="rec-card-desc">
      Move <strong>${escapeHtml(featuredTransfer.quantity)} ${escapeHtml(featuredTransfer.unit)}</strong> of
      <strong>${escapeHtml(featuredTransfer.medicineName)}</strong> (${escapeHtml(featuredTransfer.travelDays)}d transit ·
      ${escapeHtml(featuredTransfer.quantity)}/${escapeHtml(featuredTransfer.transport.capacityUnits)} capacity).
      Runway improves from ${escapeHtml(featuredTransfer.metrics.recipientDaysToStockout)}d to ${escapeHtml(featuredTransfer.metrics.recipientProjectedDaysAfter)}d.
    </p>
    <div class="card-actions">
      <button type="button" class="btn btn-approve btn-sm" data-action="approve-transfer" data-transfer-id="${escapeHtml(featuredTransfer.id)}">Approve</button>
      <button type="button" class="btn btn-reject btn-sm" data-action="reject-transfer" data-transfer-id="${escapeHtml(featuredTransfer.id)}">Reject</button>
      ${renderWhyButton('transfer', featuredTransfer.id, `${featuredTransfer.medicineName} transfer`)}
    </div>
  `;
}

/**
 * Render the Dashboard overview page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderDashboardView(state) {
  const { inventoryData, predictionsData, transfersData, forecastChartAsTable } = state;
  const { kpis, forecasts, procurement } = predictionsData;
  const { transfers, history } = transfersData;

  const criticalForecast = forecasts
    .filter((f) => f.riskStatus === 'critical')
    .sort((a, b) => (a.effectiveDaysToStockout ?? 0) - (b.effectiveDaysToStockout ?? 0))[0];

  const expiryRows = [...inventoryData.inventory]
    .sort((a, b) => (a.earliestExpiryDays ?? 999) - (b.earliestExpiryDays ?? 999))
    .slice(0, 5)
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.medicineName)}</td>
        <td>${escapeHtml(item.facilityName)}</td>
        <td>${escapeHtml(item.usableUnits)} ${escapeHtml(item.unit)}</td>
        <td>${item.earliestExpiryDate ? `${escapeHtml(item.earliestExpiryDate)} (${escapeHtml(item.earliestExpiryDays)}d)` : 'None'}</td>
        <td>${renderBadge(item.riskStatus)}</td>
      </tr>`
    )
    .join('');

  const expiringSaved = transfers.reduce(
    (sum, t) => sum + Math.min(t.quantity, t.metrics.donorExpiringUnusedBefore || 0),
    0
  );

  return `
    ${renderKpiRow(kpis)}
    <section class="bento-grid" aria-label="Predictive intelligence overview">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Predictive Stockout Forecast</h2>
            <p class="panel-subtitle">14-day FEFO trajectory (WMA + trend)</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-chart-table" aria-controls="forecast-chart-table-wrap" aria-pressed="${forecastChartAsTable ? 'true' : 'false'}">
            ${forecastChartAsTable ? 'Show Chart' : 'Text Table'}
          </button>
        </div>
        ${renderForecastChartAndTable(forecasts, forecastChartAsTable)}
      </article>
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Facility Inventory Overview</h2>
            <p class="panel-subtitle">Inter-facility surplus &amp; shortage map</p>
          </div>
        </div>
        ${renderFacilityNetworkMap(inventoryData.facilities, forecasts, transfers)}
      </article>
      ${renderRecommendationsCard(criticalForecast, transfers[0], procurement[0])}
    </section>

    <section class="bento-grid" aria-label="Operational actions and impact">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Inventory &amp; Expiry Analysis</h2>
            <p class="panel-subtitle">Earliest usable expiry (FEFO)</p>
          </div>
          <a href="#expiry" class="btn btn-ghost btn-sm">Expiry Actions</a>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">Medicine</th>
                <th scope="col">Facility</th>
                <th scope="col">Usable</th>
                <th scope="col">Earliest Expiry</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>${expiryRows}</tbody>
          </table>
        </div>
      </article>

      <article class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Smart Redistribution Plan</h2>
            <p class="panel-subtitle">Approve or reject top transfer</p>
          </div>
        </div>
        ${renderFeaturedTransferCard(transfers[0])}
      </article>

      <article class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Expected Impact</h2>
            <p class="panel-subtitle">Projected benefit of active recommendations</p>
          </div>
        </div>
        <div class="impact-grid">
          <div class="impact-stat">
            <p class="impact-value">${escapeHtml(transfers.length)}</p>
            <p class="impact-label">Stockouts Mitigated</p>
          </div>
          <div class="impact-stat">
            <p class="impact-value">${escapeHtml(expiringSaved)}</p>
            <p class="impact-label">Expiring Units Saved</p>
          </div>
          <div class="impact-stat">
            <p class="impact-value">${escapeHtml(history.filter((h) => h.status === 'approved').length)}</p>
            <p class="impact-label">Transfers Executed</p>
          </div>
        </div>
        <p class="panel-subtitle">Donor facilities retain safety stock, transfers respect route capacity, and supplier orders cover only the net gap.</p>
      </article>
    </section>
  `;
}
