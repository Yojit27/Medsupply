/**
 * Explicit Expiry analysis & batch action view renderer.
 * @module public/js/views/expiryView
 */

import { escapeHtml } from '../charts.js?v=20261210-1';
import { renderBadge, renderWhyButton } from './shared.js?v=20261210-1';

const ACTION_BADGE_MAP = {
  'quarantine-dispose': 'critical',
  transfer: 'recommended',
  'reduce-next-order': 'warning',
  'use-first': 'healthy'
};

/**
 * Render the Expiry view listing every at-risk batch and its recommended action.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderExpiryView(state) {
  const actions = state.predictionsData.expiryActions || [];

  const rows = actions
    .map(
      (item) => `
      <tr>
        <td><strong>${escapeHtml(item.batchId)}</strong></td>
        <td>${escapeHtml(item.medicineName)}</td>
        <td>${escapeHtml(item.facilityName)}</td>
        <td>${escapeHtml(item.quantity)} ${escapeHtml(item.unit)}</td>
        <td>${escapeHtml(item.expiryDate)} (${escapeHtml(item.daysUntilExpiry)}d)</td>
        <td>${escapeHtml(item.unusedUnits)} ${escapeHtml(item.unit)}</td>
        <td>${renderBadge(ACTION_BADGE_MAP[item.actionKey] || 'info', item.recommendedAction)}</td>
        <td>${renderWhyButton('expiry', item.id, `${item.batchId} expiry action`)}</td>
      </tr>`
    )
    .join('');

  return `
    <section class="panel" aria-label="Expiry risk and batch actions">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Expiry Risk &amp; Batch Actions</h2>
          <p class="panel-subtitle">Actionable FEFO guidance for every expired, expiring-soon, or projected-waste batch.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">Batch ID</th>
              <th scope="col">Medicine</th>
              <th scope="col">Facility</th>
              <th scope="col">Batch Qty</th>
              <th scope="col">Expiry</th>
              <th scope="col">Projected Unused</th>
              <th scope="col">Recommended Action</th>
              <th scope="col">Explain</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="8">No batches currently at expiry risk.</td></tr>'}</tbody>
        </table>
      </div>
    </section>
  `;
}
