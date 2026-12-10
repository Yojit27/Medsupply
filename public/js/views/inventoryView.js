/**
 * Inventory batch ledger page renderer.
 * @module public/js/views/inventoryView
 */

import { escapeHtml } from '../charts.js?v=20261210-1';
import { renderBadge } from './shared.js?v=20261210-1';

/**
 * Render the Inventory batch-level page.
 * @param {object} state - Client app state.
 * @returns {string} HTML string.
 */
export function renderInventoryView(state) {
  const { inventoryData, inventoryFacilityFilter, inventoryStatusFilter } = state;

  const filtered = inventoryData.inventory.filter((item) => {
    if (inventoryFacilityFilter !== 'all' && item.facilityId !== inventoryFacilityFilter)
      return false;
    if (inventoryStatusFilter === 'has-expired') return item.expiredUnits > 0;
    if (inventoryStatusFilter !== 'all' && item.riskStatus !== inventoryStatusFilter)
      return false;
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
          <td>${escapeHtml(item.expiredUnits)} ${escapeHtml(item.unit)}</td>
          <td>${item.earliestExpiryDate ? `${escapeHtml(item.earliestExpiryDate)} (${escapeHtml(item.earliestExpiryDays)}d)` : '—'}</td>
          <td>${renderBadge(item.riskStatus)}</td>
          <td><div class="batch-pill-list">${usablePills}${expiredPills}</div></td>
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
          <tbody>${rows || '<tr><td colspan="7">No inventory rows match the selected filters.</td></tr>'}</tbody>
        </table>
      </div>
    </section>
  `;
}
