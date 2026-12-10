/**
 * Redistribution transfers and decision history page renderer.
 * @module public/js/views/redistributionView
 */

import { escapeHtml } from '../charts.js?v=20261210-1';
import { renderBadge, renderWhyButton } from './shared.js?v=20261210-1';

function renderTransferCard(t) {
  const cap = t.transport?.capacityUnits ?? t.quantity;
  const util = t.transport?.utilizationPct ?? 100;
  return `
    <article class="rec-card rec-card-transfer">
      <div class="rec-card-top">
        <div>
          <h3 class="rec-card-title">${escapeHtml(t.medicineName)}: ${escapeHtml(t.quantity)} ${escapeHtml(t.unit)}</h3>
          <p class="panel-subtitle">
            Transit: ${escapeHtml(t.travelDays)} day(s) · Transport capacity: ${escapeHtml(t.quantity)}/${escapeHtml(cap)} ${escapeHtml(t.unit)} (${escapeHtml(util)}%)
          </p>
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
    </article>
  `;
}

/**
 * Render the Redistribution page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderRedistributionView(state) {
  const { transfersData } = state;
  const activeCards = transfersData.transfers.map(renderTransferCard).join('');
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
          <p class="panel-subtitle">Approving executes FEFO batch transfer within route capacity limits and recalculates stock &amp; forecasts.</p>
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
          <tbody>${historyRows || '<tr><td colspan="5">No transfers approved or rejected yet.</td></tr>'}</tbody>
        </table>
      </div>
    </section>
  `;
}
