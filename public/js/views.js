/**
 * HTML view renderers for Dashboard, Inventory, Predictions, Redistribution, and Procurement.
 * @module public/js/views
 */

import {
  escapeHtml,
  renderFacilityNetworkMap,
  renderForecastChartAndTable
} from './charts.js';

/**
 * Format effective days to stockout for table display.
 * @param {number | null} days - Days to stockout.
 * @returns {string} Display label.
 */
function formatRunway(days) {
  if (days === null || days === undefined) return 'No demand';
  if (days === 0) return '0 days (Out)';
  return `${days} days`;
}

/**
 * Render a status badge element.
 * @param {string} status - Status key.
 * @param {string} [label] - Optional custom label.
 * @returns {string} Badge HTML.
 */
function renderBadge(status, label) {
  const safeStatus = escapeHtml(status);
  const text = escapeHtml(label || status);
  return `<span class="badge badge-${safeStatus}">${text}</span>`;
}

/**
 * Render a "Why?" explanation button.
 * @param {'transfer' | 'procurement' | 'forecast' | 'expiry'} type - Recommendation type.
 * @param {string} id - Recommendation ID.
 * @param {string} label - Accessible label context.
 * @returns {string} Button HTML.
 */
function renderWhyButton(type, id, label) {
  return `<button type="button" class="btn btn-ghost btn-sm" data-action="explain" data-explain-type="${escapeHtml(type)}" data-explain-id="${escapeHtml(id)}" aria-label="Why? Explain ${escapeHtml(label)}">Why?</button>`;
}

/**
 * Render the top 4 KPI cards.
 * @param {object} kpis - KPI metrics from API.
 * @returns {string} HTML string.
 */
function renderKpiRow(kpis) {
  return `
    <section class="kpi-grid" aria-label="Key supply metrics">
      <article class="kpi-card">
        <div class="kpi-icon kpi-icon-blue" aria-hidden="true">Rx</div>
        <div>
          <p class="kpi-label">Medicines Tracked</p>
          <p class="kpi-value">${escapeHtml(kpis.totalMedicinesTracked)}</p>
          <p class="kpi-sub">${escapeHtml(kpis.totalUsableUnits)} total usable units</p>
        </div>
      </article>

      <article class="kpi-card kpi-card-critical">
        <div class="kpi-icon kpi-icon-critical" aria-hidden="true">!</div>
        <div>
          <p class="kpi-label">At Risk of Stockout</p>
          <p class="kpi-value">${escapeHtml(kpis.atRiskWithin7Days)}</p>
          <p class="kpi-sub">Within 7 days across facilities</p>
        </div>
      </article>

      <article class="kpi-card kpi-card-warning">
        <div class="kpi-icon kpi-icon-warning" aria-hidden="true">◷</div>
        <div>
          <p class="kpi-label">Expiring Soon</p>
          <p class="kpi-value">${escapeHtml(kpis.expiringSoonItems)}</p>
          <p class="kpi-sub">${escapeHtml(kpis.totalExpiringUnused)} units projected unused</p>
        </div>
      </article>

      <article class="kpi-card kpi-card-info">
        <div class="kpi-icon kpi-icon-cyan" aria-hidden="true">⇄</div>
        <div>
          <p class="kpi-label">Suggested Transfers</p>
          <p class="kpi-value">${escapeHtml(kpis.suggestedTransfers)}</p>
          <p class="kpi-sub">${escapeHtml(kpis.procurementOrdersNeeded)} procurement gaps</p>
        </div>
      </article>
    </section>
  `;
}

/**
 * Render the Dashboard overview page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderDashboardView(state) {
  const { inventoryData, predictionsData, transfersData, forecastChartAsTable } = state;
  const { kpis } = predictionsData;
  const transfers = transfersData.transfers;
  const procurement = predictionsData.procurement;
  const forecasts = predictionsData.forecasts;

  const criticalForecast = forecasts
    .filter((f) => f.riskStatus === 'critical')
    .sort((a, b) => (a.effectiveDaysToStockout ?? 0) - (b.effectiveDaysToStockout ?? 0))[0];

  const featuredTransfer = transfers[0];
  const featuredProc = procurement[0];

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
  const stockoutsPrevented = transfers.length;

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
                  <p class="rec-card-desc">Transfer ${escapeHtml(featuredTransfer.quantity)} ${escapeHtml(featuredTransfer.unit)} from ${escapeHtml(featuredTransfer.fromFacilityName)} to ${escapeHtml(featuredTransfer.toFacilityName)} (${escapeHtml(featuredTransfer.travelDays)}d transit).</p>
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
    </section>

    <section class="bento-grid" aria-label="Operational actions and impact">
      <article class="panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Inventory &amp; Expiry Analysis</h2>
            <p class="panel-subtitle">Earliest usable expiry (FEFO)</p>
          </div>
          <a href="#inventory" class="btn btn-ghost btn-sm">All Batches</a>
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
        ${
          featuredTransfer
            ? `<div class="transfer-route">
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
                <strong>${escapeHtml(featuredTransfer.medicineName)}</strong> (${escapeHtml(featuredTransfer.travelDays)}d transit).
                Runway improves from ${escapeHtml(featuredTransfer.metrics.recipientDaysToStockout)}d to ${escapeHtml(featuredTransfer.metrics.recipientProjectedDaysAfter)}d.
              </p>
              <div class="card-actions">
                <button type="button" class="btn btn-approve btn-sm" data-action="approve-transfer" data-transfer-id="${escapeHtml(featuredTransfer.id)}">Approve</button>
                <button type="button" class="btn btn-reject btn-sm" data-action="reject-transfer" data-transfer-id="${escapeHtml(featuredTransfer.id)}">Reject</button>
                ${renderWhyButton('transfer', featuredTransfer.id, `${featuredTransfer.medicineName} transfer`)}
              </div>`
            : '<p class="panel-subtitle">No pending transfers right now. Reset simulation or inspect Redistribution history.</p>'
        }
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
            <p class="impact-value">${escapeHtml(stockoutsPrevented)}</p>
            <p class="impact-label">Stockouts Mitigated</p>
          </div>
          <div class="impact-stat">
            <p class="impact-value">${escapeHtml(expiringSaved)}</p>
            <p class="impact-label">Expiring Units Saved</p>
          </div>
          <div class="impact-stat">
            <p class="impact-value">${escapeHtml(transfersData.history.filter((h) => h.status === 'approved').length)}</p>
            <p class="impact-label">Transfers Executed</p>
          </div>
        </div>
        <p class="panel-subtitle">
          Donor facilities retain full safety stock on every transfer, and supplier orders cover only the net lead-time gap.
        </p>
      </article>
    </section>
  `;
}

/**
 * Render the Inventory batch-level page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderInventoryView(state) {
  const { inventoryData, inventoryFacilityFilter, inventoryStatusFilter } = state;

  const filtered = inventoryData.inventory.filter((item) => {
    if (inventoryFacilityFilter !== 'all' && item.facilityId !== inventoryFacilityFilter) {
      return false;
    }
    if (inventoryStatusFilter === 'has-expired') {
      return item.expiredUnits > 0;
    }
    if (inventoryStatusFilter !== 'all' && item.riskStatus !== inventoryStatusFilter) {
      return false;
    }
    return true;
  });

  const rows = filtered
    .map((item) => {
      const usablePills = item.usableBatches
        .map(
          (b) =>
            `<span class="batch-pill">${escapeHtml(b.id)}: ${escapeHtml(b.quantity)} (${escapeHtml(b.daysUntilExpiry)}d)</span>`
        )
        .join('');
      const expiredPills = item.expiredBatches
        .map(
          (b) =>
            `<span class="batch-pill">${escapeHtml(b.id)}: ${escapeHtml(b.quantity)} (EXPIRED)</span>`
        )
        .join('');

      return `
        <tr>
          <td><strong>${escapeHtml(item.medicineName)}</strong></td>
          <td>${escapeHtml(item.facilityName)}</td>
          <td>${escapeHtml(item.usableUnits)} ${escapeHtml(item.unit)}</td>
          <td>${item.expiredUnits > 0 ? `${escapeHtml(item.expiredUnits)} ${escapeHtml(item.unit)}` : '0'}</td>
          <td>${item.earliestExpiryDate ? `${escapeHtml(item.earliestExpiryDate)} (${escapeHtml(item.earliestExpiryDays)}d)` : '—'}</td>
          <td>${renderBadge(item.riskStatus)}</td>
          <td><div class="batch-pill-list">${usablePills}${expiredPills || ''}</div></td>
        </tr>
      `;
    })
    .join('');

  return `
    <section class="panel" aria-label="Batch inventory explorer">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Inventory &amp; FEFO Batch Ledger</h2>
          <p class="panel-subtitle">Expired batches are quarantined and excluded from usable stock calculations.</p>
        </div>
      </div>

      <div class="filter-bar">
        <div class="field-group">
          <label for="filter-facility" class="field-label">Facility</label>
          <select id="filter-facility" class="field-input" data-action="filter-facility">
            <option value="all" ${inventoryFacilityFilter === 'all' ? 'selected' : ''}>All Facilities</option>
            ${inventoryData.facilities
              .map(
                (f) =>
                  `<option value="${escapeHtml(f.id)}" ${inventoryFacilityFilter === f.id ? 'selected' : ''}>${escapeHtml(f.shortName)}</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="field-group">
          <label for="filter-status" class="field-label">Status</label>
          <select id="filter-status" class="field-input" data-action="filter-status">
            <option value="all" ${inventoryStatusFilter === 'all' ? 'selected' : ''}>All Statuses</option>
            <option value="critical" ${inventoryStatusFilter === 'critical' ? 'selected' : ''}>Critical</option>
            <option value="warning" ${inventoryStatusFilter === 'warning' ? 'selected' : ''}>Warning</option>
            <option value="healthy" ${inventoryStatusFilter === 'healthy' ? 'selected' : ''}>Healthy</option>
            <option value="has-expired" ${inventoryStatusFilter === 'has-expired' ? 'selected' : ''}>Has Expired Batches</option>
          </select>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Medicine</th>
              <th scope="col">Facility</th>
              <th scope="col">Usable Stock</th>
              <th scope="col">Expired (Quarantined)</th>
              <th scope="col">Earliest Usable Expiry</th>
              <th scope="col">Risk</th>
              <th scope="col">Batches (FEFO Order)</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="7">No inventory rows match the selected filters.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

/**
 * Render the Predictions page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderPredictionsView(state) {
  const { predictionsData, forecastChartAsTable } = state;

  const sorted = [...predictionsData.forecasts].sort((a, b) => {
    const da = a.effectiveDaysToStockout ?? 9999;
    const db = b.effectiveDaysToStockout ?? 9999;
    return da - db;
  });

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
        <td>${fc.expiringUnusedUnits > 0 ? `${escapeHtml(fc.expiringUnusedUnits)} ${escapeHtml(fc.unit)}` : '0'}</td>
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

/**
 * Render the Redistribution page with Approve, Reject, and Why? actions.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderRedistributionView(state) {
  const { transfersData } = state;
  const activeCards = transfersData.transfers
    .map(
      (t) => `
      <article class="rec-card rec-card-transfer">
        <div class="rec-card-top">
          <div>
            <h3 class="rec-card-title">${escapeHtml(t.medicineName)}: ${escapeHtml(t.quantity)} ${escapeHtml(t.unit)}</h3>
            <p class="panel-subtitle">Transit: ${escapeHtml(t.travelDays)} day(s) · Arrives before ${escapeHtml(t.metrics.recipientDaysToStockout)}d stockout</p>
          </div>
          ${renderBadge('recommended')}
        </div>

        <div class="transfer-route">
          <div class="route-box route-box-donor">
            <p class="route-facility">${escapeHtml(t.fromFacilityName)} (Donor)</p>
            <p class="route-stock">Current: ${escapeHtml(t.metrics.donorCurrentStock)} → Keeps ${escapeHtml(t.metrics.donorRemainingStock)} (Safety: ${escapeHtml(t.metrics.donorSafetyStock)})</p>
          </div>
          <span class="route-arrow" aria-hidden="true">→</span>
          <div class="route-box route-box-recipient">
            <p class="route-facility">${escapeHtml(t.toFacilityName)} (Recipient)</p>
            <p class="route-stock">Current: ${escapeHtml(t.metrics.recipientCurrentStock)} (${escapeHtml(t.metrics.recipientDaysToStockout)}d) → ${escapeHtml(t.metrics.recipientProjectedDaysAfter)}d</p>
          </div>
        </div>

        <div class="batch-pill-list">
          ${t.batches
            .map(
              (b) =>
                `<span class="batch-pill">FEFO Batch ${escapeHtml(b.batchId)}: ${escapeHtml(b.quantity)} ${escapeHtml(t.unit)} (${escapeHtml(b.daysLeftOnArrival)}d shelf life on arrival)</span>`
            )
            .join('')}
        </div>

        <div class="card-actions">
          <button type="button" class="btn btn-approve btn-sm" data-action="approve-transfer" data-transfer-id="${escapeHtml(t.id)}">Approve Transfer</button>
          <button type="button" class="btn btn-reject btn-sm" data-action="reject-transfer" data-transfer-id="${escapeHtml(t.id)}">Reject</button>
          ${renderWhyButton('transfer', t.id, `${t.medicineName} transfer`)}
        </div>
      </article>`
    )
    .join('');

  const historyRows = transfersData.history
    .map(
      (h) => `
      <tr>
        <td>${escapeHtml(h.medicineName)}</td>
        <td>${escapeHtml(h.fromFacilityName)} → ${escapeHtml(h.toFacilityName)}</td>
        <td>${escapeHtml(h.quantity)} ${escapeHtml(h.unit)}</td>
        <td>${renderBadge(h.status)}</td>
        <td>${renderWhyButton('transfer', h.id, `${h.medicineName} ${h.status} transfer`)}</td>
      </tr>`
    )
    .join('');

  return `
    <section class="panel" aria-label="Recommended inter-facility transfers">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Smart Redistribution Recommendations</h2>
          <p class="panel-subtitle">Approving executes FEFO batch transfer immediately and recalculates stock &amp; forecasts.</p>
        </div>
      </div>
      <div class="rec-list">
        ${activeCards || '<p class="panel-subtitle">No pending transfer recommendations. All urgent redistributable shortages are covered or decided.</p>'}
      </div>
    </section>

    <section class="panel" aria-label="Transfer decision history">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Decision History</h2>
          <p class="panel-subtitle">Approved and rejected transfers in this session</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Medicine</th>
              <th scope="col">Route</th>
              <th scope="col">Quantity</th>
              <th scope="col">Decision</th>
              <th scope="col">Explain</th>
            </tr>
          </thead>
          <tbody>
            ${historyRows || '<tr><td colspan="5">No transfers approved or rejected yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

/**
 * Render the Procurement page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderProcurementView(state) {
  const { predictionsData } = state;
  const rows = predictionsData.procurement
    .map(
      (p) => `
      <tr>
        <td><strong>${escapeHtml(p.medicineName)}</strong></td>
        <td>${escapeHtml(p.facilityName)}</td>
        <td>${escapeHtml(p.metrics.usableStock)} ${escapeHtml(p.unit)}</td>
        <td>${escapeHtml(p.metrics.inboundTransferUnits)} ${escapeHtml(p.unit)}</td>
        <td>${formatRunway(p.metrics.daysToStockout)}</td>
        <td>${escapeHtml(p.supplierLeadTimeDays)} days</td>
        <td><strong>${escapeHtml(p.orderQuantity)} ${escapeHtml(p.unit)}</strong></td>
        <td>${renderBadge(p.urgency)}</td>
        <td>${renderWhyButton('procurement', p.id, `${p.medicineName} procurement order`)}</td>
      </tr>`
    )
    .join('');

  return `
    <section class="panel" aria-label="Procurement plan">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Lead-Time Gap Procurement Plan</h2>
          <p class="panel-subtitle">Orders only the net gap across supplier lead time + target coverage, after usable stock and pending transfers.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Medicine</th>
              <th scope="col">Facility</th>
              <th scope="col">Usable Stock</th>
              <th scope="col">Pending Transfer In</th>
              <th scope="col">Runway</th>
              <th scope="col">Supplier Lead Time</th>
              <th scope="col">Order Gap</th>
              <th scope="col">Urgency</th>
              <th scope="col">Explain</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="9">No procurement orders needed right now.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>
  `;
}
