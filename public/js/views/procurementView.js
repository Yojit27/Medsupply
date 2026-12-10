/**
 * Gap-based procurement plan page renderer.
 * @module public/js/views/procurementView
 */

import { escapeHtml } from '../charts.js?v=20261210-1';
import { formatRunway, renderBadge, renderWhyButton } from './shared.js?v=20261210-1';

/**
 * Render the Procurement page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderProcurementView(state) {
  const rows = state.predictionsData.procurement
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
          <tbody>${rows || '<tr><td colspan="9">No procurement orders needed right now.</td></tr>'}</tbody>
        </table>
      </div>
    </section>
  `;
}
